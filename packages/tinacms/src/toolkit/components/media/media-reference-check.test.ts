import type { TinaCMS } from '@tinacms/toolkit';
import { describe, expect, it, vi } from 'vitest';
import { checkMediaReferences } from './media-reference-check';

const edge = (values: Record<string, unknown>, breadcrumbs = ['doc']) => ({
  node: {
    _sys: {
      breadcrumbs,
      collection: { name: 'posts', label: 'Posts' },
    },
    _values: values,
  },
});

const buildCms = ({
  edges,
  openForms = [],
  requestError,
}: {
  edges: ReturnType<typeof edge>[];
  openForms?: { id: string; label: string; values: unknown }[];
  requestError?: Error;
}) => {
  const request = vi.fn().mockImplementation(() => {
    if (requestError) return Promise.reject(requestError);
    return Promise.resolve({
      collectionConnection: {
        pageInfo: { hasNextPage: false, endCursor: '' },
        edges,
      },
    });
  });
  return {
    api: {
      tina: {
        request,
        schema: {
          getCollections: vi.fn().mockReturnValue([{ name: 'posts' }]),
        },
      },
    },
    plugins: {
      all: vi
        .fn()
        .mockImplementation((type: string) =>
          type === 'form' ? openForms : []
        ),
    },
  } as unknown as TinaCMS;
};

describe('checkMediaReferences', () => {
  it('reports no references when nothing matches', async () => {
    const cms = buildCms({ edges: [edge({ hero: '/uploads/other.jpg' })] });
    const result = await checkMediaReferences(cms, '/uploads/hero.jpg');
    expect(result.searched).toBe(true);
    expect(result.references).toHaveLength(0);
  });

  it('finds a saved document through a relative, encoded or parameterized reference', async () => {
    const cms = buildCms({
      edges: [
        edge({ hero: 'uploads/hero.jpg?width=100' }),
        edge({ body: '/uploads/hero%2Ejpg' }, ['second']),
      ],
    });
    const result = await checkMediaReferences(cms, '/uploads/hero.jpg');
    expect(result.searched).toBe(true);
    expect(result.references).toHaveLength(2);
    expect(result.references.every((ref) => ref.unsaved === false)).toBe(true);
  });

  it('marks references that only exist in an open unsaved form', async () => {
    const cms = buildCms({
      edges: [edge({})],
      openForms: [
        {
          id: 'posts/draft.md',
          label: 'Draft',
          values: { hero: '/uploads/hero.jpg' },
        },
      ],
    });
    const result = await checkMediaReferences(cms, '/uploads/hero.jpg');
    expect(result.references).toHaveLength(1);
    expect(result.references[0].unsaved).toBe(true);
  });

  it('returns searched false with partial results when the collection scan fails', async () => {
    const cms = buildCms({
      edges: [],
      openForms: [
        {
          id: 'posts/draft.md',
          label: 'Draft',
          values: { hero: '/uploads/hero.jpg' },
        },
      ],
      requestError: new Error('network down'),
    });
    const result = await checkMediaReferences(cms, '/uploads/hero.jpg');
    expect(result.searched).toBe(false);
    expect(result.references).toHaveLength(1);
    expect(result.references[0].unsaved).toBe(true);
  });
});
