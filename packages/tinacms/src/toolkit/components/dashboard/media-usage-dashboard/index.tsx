import type { ScreenComponentProps } from '@toolkit/react-screens';
import { useCMS } from '@toolkit/react-tinacms';
import {
  CheckCircle2,
  Database,
  Image,
  ImageOff,
  RefreshCw,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import {
  MediaUsageDashboardOpenedEvent,
  MediaUsageDashboardRefreshedEvent,
  MediaUsageDashboardRefreshedPayload,
} from '../../../../lib/posthog/posthog';
import { captureEvent } from '../../../../lib/posthog/posthogProvider';
import { Button } from '../../ui/button';
import {
  DashboardErrorState,
  DashboardLoadingState,
  DashboardTitleBar,
} from '../dashboard-ui';
import { MediaLightbox } from './media-lightbox';
import type { MediaUsage } from './media-usage-scanner';
import { MediaUsageTable } from './media-usage-table';
import { useMediaUsageScanner } from './useMediaUsageScanner';

/**
 * Media Usage Dashboard component that displays media files and their usage across the CMS
 */
export const MediaUsageDashboard = ({
  close: onClose,
}: ScreenComponentProps) => {
  useEffect(() => {
    console.log('MediaUsageDashboard');
    captureEvent(MediaUsageDashboardOpenedEvent);
  }, []);

  const {
    mediaItems,
    isLoading,
    errorOccurred,
    progress,
    refresh,
    setMediaItems,
  } = useMediaUsageScanner();
  const [lightboxImage, setLightboxImage] = useState<MediaUsage | null>(null);
  const [pendingDelete, setPendingDelete] = useState<MediaUsage | null>(null);

  const stats = useMemo(() => {
    const unusedCount = mediaItems.filter(
      (usage) => usage.usedIn.length === 0
    ).length;
    const usedCount = mediaItems.length - unusedCount;

    return {
      totalFiles: mediaItems.length,
      unusedCount,
      usedCount,
    };
  }, [mediaItems]);

  if (isLoading) {
    return (
      <DashboardLoadingState
        message='Scanning Media Usage...'
        progress={{ value: progress, label: 'Scanning collections' }}
      />
    );
  }
  if (errorOccurred) {
    return (
      <DashboardErrorState message='Something went wrong, unable to collect media usage statistics' />
    );
  }

  return (
    <div className='p-8 w-full max-w-6xl mx-auto font-sans'>
      <DashboardTitleBar
        title='Media Usage Dashboard'
        icon={<Image />}
        controls={
          <Button
            variant='outline'
            onClick={async () => {
              await refresh();
              const payload = {
                errorOccured: errorOccurred,
              } as MediaUsageDashboardRefreshedPayload;
              captureEvent(MediaUsageDashboardRefreshedEvent, payload);
            }}
            disabled={isLoading}
            className='flex items-center gap-2 shadow-sm font-medium transition-colors'
          >
            <RefreshCw className='w-4 h-4' />
            Refresh
          </Button>
        }
      />
      <div className='grid grid-cols-1 md:grid-cols-3 gap-6 mb-8'>
        <StatCard
          label='Total Media Files'
          icon={<Database className='text-2xl text-gray-700' />}
          iconClassName='bg-gray-100'
          value={stats.totalFiles}
        />
        <StatCard
          label='In Use'
          icon={<CheckCircle2 className='text-2xl text-tina-orange-dark' />}
          iconClassName='bg-tina-orange/10'
          value={stats.usedCount}
        />
        <StatCard
          label='Unused'
          icon={
            <ImageOff
              className={`text-2xl ${stats.unusedCount > 0 ? 'text-orange-600' : 'text-gray-400'}`}
            />
          }
          iconClassName={
            stats.unusedCount > 0 ? 'bg-orange-100' : 'bg-gray-100'
          }
          value={stats.unusedCount}
          valueClassName={
            stats.unusedCount > 0 ? 'text-orange-600' : 'text-gray-800'
          }
        />
      </div>
      <MediaUsageTable
        mediaItems={mediaItems}
        onClose={onClose}
        onPreview={setLightboxImage}
        onDeleteUnused={setPendingDelete}
      />
      <MediaLightbox
        item={lightboxImage}
        onClose={() => setLightboxImage(null)}
      />
      {pendingDelete ? (
        <UnusedDeleteConfirm
          item={pendingDelete}
          onCancel={() => setPendingDelete(null)}
          onDeleted={(deleted) => {
            setMediaItems((current) =>
              current.filter((entry) => entry.media.src !== deleted.media.src)
            );
            setPendingDelete(null);
          }}
        />
      ) : null}
    </div>
  );
};

const UnusedDeleteConfirm = ({
  item,
  onCancel,
  onDeleted,
}: {
  item: MediaUsage;
  onCancel: () => void;
  onDeleted: (item: MediaUsage) => void;
}) => {
  const cms = useCMS();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onProtectedBranch = cms.api?.tina?.usingProtectedBranch?.() === true;

  return (
    <div
      role='dialog'
      aria-modal='true'
      className='fixed inset-0 z-[5000] flex items-center justify-center bg-black/40 p-4'
      onClick={onCancel}
    >
      <div
        className='w-full max-w-md rounded-lg bg-white p-6 shadow-xl'
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className='m-0 mb-3 text-lg font-semibold text-gray-800'>
          Delete {item.media.filename}?
        </h2>
        {onProtectedBranch ? (
          <p className='m-0 mb-4 text-sm text-amber-600'>
            This branch is protected. Delete the file from a working branch
            instead; the change then goes through the branch review workflow.
          </p>
        ) : (
          <p className='m-0 mb-4 text-sm text-gray-600'>
            No saved document or open form references this file. Deleted files
            can&apos;t be brought back from here.
          </p>
        )}
        {error ? (
          <p role='alert' className='mb-4 text-sm text-red-600'>
            {error}
          </p>
        ) : null}
        <div className='flex justify-end gap-3'>
          <Button variant='outline' disabled={deleting} onClick={onCancel}>
            Cancel
          </Button>
          <Button
            variant='destructive'
            disabled={deleting || onProtectedBranch}
            onClick={async () => {
              setDeleting(true);
              setError(null);
              try {
                await cms.media.delete(item.media);
                onDeleted(item);
              } catch (cause) {
                console.error('Error deleting unused media:', cause);
                setError('The file could not be deleted. Please try again.');
                setDeleting(false);
              }
            }}
          >
            {deleting ? 'Deleting…' : 'Delete'}
          </Button>
        </div>
      </div>
    </div>
  );
};

const StatCard = ({
  label,
  icon,
  iconClassName,
  value,
  valueClassName = 'text-gray-800',
}: {
  label: string;
  icon: React.ReactNode;
  iconClassName: string;
  value: number;
  valueClassName?: string;
}) => (
  <div className='bg-white rounded-xl border border-gray-200 shadow-sm flex items-center gap-4 p-6'>
    <div className={`${iconClassName} p-3 rounded-lg flex-shrink-0`}>
      {icon}
    </div>
    <div className='min-w-0'>
      <p className='text-sm text-gray-500 font-medium'>{label}</p>
      <p className={`text-3xl font-bold ${valueClassName}`}>{value}</p>
    </div>
  </div>
);
