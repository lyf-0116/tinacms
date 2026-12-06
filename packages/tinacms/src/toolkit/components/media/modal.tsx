import type { TinaCMS } from '@tinacms/toolkit';
import { Input } from '@toolkit/fields';
import { LoadingDots } from '@toolkit/form-builder';
import {
  Modal,
  ModalActions,
  ModalBody,
  ModalHeader,
  PopupModal,
} from '@toolkit/react-modals';
import { Button } from '@toolkit/styles';
import React from 'react';
import {
  checkMediaReferences,
  type MediaReference,
} from './media-reference-check';
import { previewRename, splitFilename } from './utils';

interface DeleteModalProps {
  close(): void;
  deleteFunc(): Promise<void>;
  filename: string;
  cms: TinaCMS;
  src: string;
}
interface NewFolderModalProps {
  onSubmit(filename: string): void;
  close(): void;
}

interface RenameModalProps {
  close(): void;
  renameFunc(newFilename: string): Promise<void>;
  filename: string;
}

const renameErrorMessage = (error: any, attemptedName: string): string => {
  switch (error?.code) {
    case 'NAME_COLLISION':
      return `A file named "${attemptedName}" already exists in this folder. Choose a different name.`;
    case 'NOT_FOUND':
      return 'This file no longer exists. Refresh the media library and try again.';
    case 'INVALID_FILENAME':
    case 'INVALID_PATH':
      return "That name isn't valid. Avoid slashes and special characters.";
    case 'UNAUTHORIZED':
      return "You don't have permission to rename this file.";
    case 'UNSUPPORTED':
      return error?.message || 'This media store does not support renaming.';
    default:
      return error?.message || 'Failed to rename the file. Please try again.';
  }
};

export const RenameModal = ({
  close,
  renameFunc,
  filename,
}: RenameModalProps) => {
  const [nextBase, setNextBase] = React.useState(
    () => splitFilename(filename).base
  );
  const [processing, setProcessing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const { sanitized, extension, valid, preview, hint } = previewRename(
    nextBase,
    filename
  );
  const canSubmit = !processing && valid;

  return (
    <Modal>
      <PopupModal>
        <ModalHeader close={close}>Rename {filename}</ModalHeader>
        <ModalBody padded={true}>
          <p className='text-sm text-gray-500 mb-4 italic'>
            <span className='font-bold'>Note</span> &ndash; Renaming this file
            will not update existing content that references the old path.
          </p>
          <div className='flex items-center gap-2'>
            <Input
              value={nextBase}
              placeholder='File name'
              required
              disabled={processing}
              onChange={(e) => {
                setNextBase(e.target.value);
                setError(null);
              }}
            />
            {extension && (
              <span className='text-base text-gray-500 shrink-0'>
                {extension}
              </span>
            )}
          </div>
          {preview && (
            <p className='text-sm text-gray-500 mt-2'>
              Will be saved as <strong>{preview}</strong>
            </p>
          )}
          {hint && <p className='text-sm text-gray-500 mt-2'>{hint}</p>}
          {error && (
            <p role='alert' className='text-sm text-red-500 mt-2'>
              {error}
            </p>
          )}
        </ModalBody>
        <ModalActions>
          <Button style={{ flexGrow: 2 }} disabled={processing} onClick={close}>
            Cancel
          </Button>
          <Button
            style={{ flexGrow: 3 }}
            variant='primary'
            disabled={!canSubmit}
            onClick={async () => {
              setProcessing(true);
              setError(null);
              try {
                await renameFunc(sanitized);
                close();
              } catch (e) {
                // Dismissing the branch prompt isn't a failure to report.
                if (e?.ERR_TYPE === 'MediaRenameCancelled') {
                  close();
                  return;
                }
                setError(renameErrorMessage(e, sanitized));
                setProcessing(false);
              }
            }}
          >
            <span className='mr-1'>Rename</span>
            {processing && <LoadingDots />}
          </Button>
        </ModalActions>
      </PopupModal>
    </Modal>
  );
};

export const DeleteModal = ({
  close,
  deleteFunc,
  filename,
  cms,
  src,
}: DeleteModalProps) => {
  const [processing, setProcessing] = React.useState(false);
  const [check, setCheck] = React.useState<{
    searched: boolean;
    references: MediaReference[];
  } | null>(null);

  React.useEffect(() => {
    let active = true;
    checkMediaReferences(cms, src)
      .then((result) => {
        if (active) setCheck(result);
      })
      .catch((error) => {
        console.error('Error checking media references:', error);
        if (active) setCheck({ searched: false, references: [] });
      });
    return () => {
      active = false;
    };
  }, [cms, src]);

  const checking = check === null;
  const blockingReferences = check?.references ?? [];
  const blocked = !checking && check.searched && blockingReferences.length > 0;
  const onProtectedBranch = cms.api?.tina?.usingProtectedBranch?.() === true;
  return (
    <Modal>
      <PopupModal>
        <ModalHeader close={close}>Delete {filename}</ModalHeader>
        <ModalBody padded={true}>
          {onProtectedBranch ? (
            <p className='text-amber-600'>
              This branch is protected. Delete it from a working branch instead;
              the change then goes through the branch review workflow.
            </p>
          ) : checking ? (
            <p className='flex items-center gap-2 text-gray-500'>
              Checking where this file is used
              <LoadingDots />
            </p>
          ) : blocked ? (
            <div className='flex flex-col gap-3'>
              <p className='text-red-600 font-medium'>
                This file is used by {blockingReferences.length}{' '}
                {blockingReferences.length === 1 ? 'document' : 'documents'} and
                can&apos;t be deleted until those references are removed or
                replaced.
              </p>
              <ul className='m-0 max-h-48 overflow-y-auto list-none p-0 flex flex-col gap-1.5'>
                {blockingReferences.map((reference) => (
                  <li
                    key={`${reference.collectionName}:${reference.breadcrumbs.join('/')}`}
                    className='rounded border border-gray-200 px-3 py-2 text-sm'
                  >
                    <span className='font-medium'>
                      {reference.breadcrumbs.join('/')}
                    </span>
                    <span className='text-gray-500'>
                      {' '}
                      — {reference.collectionLabel}
                      {reference.unsaved ? ' (unsaved)' : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className='flex flex-col gap-2'>
              <p>
                Are you sure you want to delete <strong>{filename}</strong>?
              </p>
              {!check.searched ? (
                <p className='text-sm text-amber-600'>
                  The reference check didn&apos;t complete, so some documents
                  using this file may not be listed. Deleting it could break
                  their images.
                </p>
              ) : null}
            </div>
          )}
        </ModalBody>
        <ModalActions>
          <Button style={{ flexGrow: 2 }} disabled={processing} onClick={close}>
            {blocked || onProtectedBranch ? 'Close' : 'Cancel'}
          </Button>
          {!blocked && !onProtectedBranch ? (
            <Button
              style={{ flexGrow: 3 }}
              disabled={processing || checking}
              variant='danger'
              onClick={async () => {
                setProcessing(true);
                try {
                  await deleteFunc();
                } catch (e) {
                  console.error(e);
                } finally {
                  close();
                }
              }}
            >
              <span className='mr-1'>Delete</span>
              {processing && <LoadingDots />}
            </Button>
          ) : null}
        </ModalActions>
      </PopupModal>
    </Modal>
  );
};

export const NewFolderModal = ({ onSubmit, close }: NewFolderModalProps) => {
  const [folderName, setFolderName] = React.useState('');
  return (
    <Modal>
      <PopupModal>
        <ModalHeader close={close}>New Folder</ModalHeader>
        <ModalBody padded={true}>
          <p className='text-base text-gray-700 mb-2'>
            Please provide a name for your folder.
          </p>
          <p className='text-sm text-gray-500 mb-4 italic'>
            <span className='font-bold'>Note</span> &ndash; If you navigate away
            before uploading a media item, the folder will disappear.
          </p>
          <Input
            value={folderName}
            placeholder='Folder Name'
            required
            onChange={(e) => setFolderName(e.target.value)}
          />
        </ModalBody>
        <ModalActions>
          <Button style={{ flexGrow: 2 }} onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={!folderName}
            style={{ flexGrow: 3 }}
            variant='primary'
            onClick={() => {
              if (!folderName) return;
              onSubmit(folderName);
              close();
            }}
          >
            Create New Folder
          </Button>
        </ModalActions>
      </PopupModal>
    </Modal>
  );
};
