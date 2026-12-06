/**
 * Reference matching between stored media paths and the values saved (or still
 * unsaved) in documents.
 *
 * A document does not have to store the exact `media.src` string: image
 * fields may hold a relative path, a URL-encoded path, or a delivery URL with
 * resize parameters. Matching on the raw substring therefore misses real
 * references and reports in-use files as orphans. Everything is compared on a
 * normalized, query-free path key instead.
 */

/** Removes the query/hash suffix, e.g. `/uploads/a.jpg?width=320` -> `/uploads/a.jpg`. */
export const stripQueryAndHash = (value: string): string =>
  value.split(/[?#]/, 1)[0] ?? value;

/**
 * The path-shaped keys that may represent one media item inside a document.
 * Both the store-relative key and any URL/relative variants are returned,
 * without a query string, decoded once so encoded references compare equal.
 */
export const mediaReferenceKeys = (src: string): Set<string> => {
  const keys = new Set<string>();
  const add = (raw: string) => {
    const withoutQuery = stripQueryAndHash(raw.trim());
    if (!withoutQuery) return;
    keys.add(withoutQuery);
    const encoded = withoutQuery
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    if (encoded !== withoutQuery) keys.add(encoded);
    try {
      const decoded = decodeURIComponent(withoutQuery);
      if (decoded !== withoutQuery) keys.add(decoded);
    } catch {
      // A malformed percent sequence stays unmatched on the decoded key;
      // the raw key was still registered above.
    }
  };

  add(src);
  const withLeadingSlash = src.startsWith('/') ? src : `/${src}`;
  add(withLeadingSlash);
  const withoutLeadingSlash = withLeadingSlash.slice(1);
  add(withoutLeadingSlash);
  try {
    const absolute = new URL(withLeadingSlash, 'http://tina.local');
    add(absolute.pathname);
  } catch {
    // `src` is always a path fragment in practice; keep the keys collected so far.
  }
  return keys;
};

/** The normalized lookup keys for one string value found inside a document. */
const valueKeys = (value: string): Set<string> => {
  const keys = new Set<string>();
  const add = (raw: string) => {
    const withoutQuery = stripQueryAndHash(raw.trim());
    if (!withoutQuery) return;
    keys.add(withoutQuery);
    keys.add(withoutQuery.replace(/^\/+/, ''));
    try {
      const decoded = decodeURIComponent(withoutQuery);
      if (decoded !== withoutQuery) keys.add(decoded);
    } catch {
      // Keep the raw key when the value is not valid percent-encoding.
    }
  };

  add(value);
  // Rich-text fields hold prose such as "see /uploads/a.jpg here" or an
  // embedded markdown image; pull path-shaped tokens out instead of requiring
  // the whole string to equal the stored path.
  const pathTokens = value.match(/\/?[A-Za-z0-9._~%/-]+\.[A-Za-z0-9]+/g);
  pathTokens?.forEach(add);
  // Absolute delivery URLs only contribute their pathname, so an
  // `https://host/uploads/a.jpg` value matches the stored `/uploads/a.jpg`.
  if (/^https?:\/\//i.test(value.trim())) {
    try {
      add(new URL(value.trim()).pathname);
    } catch {
      // The raw value is already registered above.
    }
  }
  return keys;
};

/**
 * Walks every string in a document's values (arrays and nested objects
 * included, so rich-text and object fields are covered) and returns which
 * media srcs it references. One document counts once per media item no matter
 * how many times the item appears.
 */
export const findReferencedSrcs = (
  values: unknown,
  mediaKeys: ReadonlyMap<string, Set<string>>
): Set<string> => {
  const matched = new Set<string>();
  if (mediaKeys.size === 0) return matched;

  const visit = (node: unknown): void => {
    if (typeof node === 'string') {
      const keys = valueKeys(node);
      for (const [src, referenceKeys] of mediaKeys) {
        if (matched.has(src)) continue;
        for (const key of referenceKeys) {
          if (keys.has(key)) {
            matched.add(src);
            break;
          }
        }
      }
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (typeof node === 'object' && node !== null) {
      Object.values(node).forEach(visit);
    }
  };

  visit(values);
  return matched;
};

/** Builds the src -> normalized reference-key index used by `findReferencedSrcs`. */
export const buildMediaKeyIndex = (
  srcs: readonly string[]
): Map<string, Set<string>> => {
  const index = new Map<string, Set<string>>();
  for (const src of srcs) {
    index.set(src, mediaReferenceKeys(src));
  }
  return index;
};
