import type { TinaCMS } from '@tinacms/toolkit';
import { buildMediaKeyIndex, findReferencedSrcs } from './reference-matcher';

export interface MediaReference {
  collectionName: string;
  collectionLabel: string;
  breadcrumbs: string[];
  editUrl: string;
  /** The reference only exists in an open, not-yet-saved form. */
  unsaved: boolean;
}

export interface MediaReferenceCheck {
  /** False when the saved-document scan could not complete; never treat that as "no references". */
  searched: boolean;
  references: MediaReference[];
}

interface GraphQLDocumentNode {
  _sys: {
    breadcrumbs: string[];
    collection: {
      name: string;
      label?: string;
    };
  };
  _values: Record<string, unknown>;
}

const BATCH_SIZE = 100;

const listQuery = (collectionName: string) => `
  query($after: String, $first: Float) {
    collectionConnection: ${collectionName}Connection(first: $first, after: $after) {
      pageInfo { hasNextPage, endCursor }
      edges {
        node {
          ... on Document {
            _sys {
              breadcrumbs
              collection { name label }
            }
            _values
          }
        }
      }
    }
  }
`;

const sameDocument = (
  references: MediaReference[],
  next: Pick<MediaReference, 'collectionName' | 'breadcrumbs'>
) =>
  references.some(
    (reference) =>
      reference.collectionName === next.collectionName &&
      reference.breadcrumbs.join('/') === next.breadcrumbs.join('/')
  );

/**
 * Finds every document (and open unsaved form) referencing one media item,
 * normalized through the same path rules as the usage dashboard so a relative,
 * encoded or parameterized reference still counts. A failed collection scan
 * resolves `searched: false` with the unsaved references found so far — callers
 * must not present an incomplete scan as proof the file is safe to delete.
 */
export const checkMediaReferences = async (
  cms: TinaCMS,
  src: string
): Promise<MediaReferenceCheck> => {
  const mediaKeyIndex = buildMediaKeyIndex([src]);
  const references: MediaReference[] = [];

  let forms: ReadonlyArray<{ id: unknown; label: string; values: unknown }> =
    [];
  try {
    forms = cms.plugins.all('form') as unknown as typeof forms;
  } catch {
    forms = [];
  }
  for (const form of forms) {
    if (!form.values) continue;
    if (findReferencedSrcs(form.values, mediaKeyIndex).size === 0) continue;
    const title =
      typeof form.label === 'string' && form.label
        ? form.label
        : String(form.id);
    const breadcrumbs = [title];
    if (!sameDocument(references, { collectionName: '', breadcrumbs })) {
      references.push({
        collectionName: '',
        collectionLabel: 'Unsaved changes',
        breadcrumbs,
        editUrl: '',
        unsaved: true,
      });
    }
  }

  const collections = cms.api.tina.schema.getCollections();
  let searched = true;

  for (const collection of collections) {
    let hasNextPage = true;
    let after: string | undefined;
    while (hasNextPage) {
      try {
        const res = (await cms.api.tina.request(listQuery(collection.name), {
          variables: { after, first: BATCH_SIZE },
        })) as {
          collectionConnection: {
            pageInfo: { hasNextPage: boolean; endCursor: string };
            edges: { node: GraphQLDocumentNode }[];
          };
        };
        const connection = res.collectionConnection;
        const edges = connection?.edges ?? [];
        hasNextPage = connection?.pageInfo?.hasNextPage ?? false;
        after = connection?.pageInfo?.endCursor;

        for (const edge of edges) {
          if (findReferencedSrcs(edge.node._values, mediaKeyIndex).size === 0) {
            continue;
          }
          const next = {
            collectionName: edge.node._sys.collection.name,
            breadcrumbs: edge.node._sys.breadcrumbs,
          };
          if (sameDocument(references, next)) continue;
          references.push({
            ...next,
            collectionLabel:
              edge.node._sys.collection.label ?? next.collectionName,
            editUrl: `#/collections/edit/${next.collectionName}/~/${next.breadcrumbs.join('/')}`,
            unsaved: false,
          });
        }
      } catch (error) {
        console.error(
          `Error checking media references in collection ${collection.name}:`,
          error
        );
        searched = false;
        hasNextPage = false;
      }
    }
  }

  return { searched, references };
};
