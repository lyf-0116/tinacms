import { describe, expect, it } from 'vitest';
import {
  buildMediaKeyIndex,
  findReferencedSrcs,
  mediaReferenceKeys,
} from './reference-matcher';

describe('mediaReferenceKeys', () => {
  it('registers the src, its leading-slash variant and a decoded copy', () => {
    const keys = mediaReferenceKeys('uploads/a b.jpg');
    expect(keys.has('uploads/a b.jpg')).toBe(true);
    expect(keys.has('/uploads/a b.jpg')).toBe(true);
    expect(keys.has('/uploads/a%20b.jpg')).toBe(true);
    expect(keys.has('uploads/a%20b.jpg')).toBe(true);
  });

  it('drops query and hash suffixes', () => {
    const keys = mediaReferenceKeys('/uploads/a.jpg?width=320&crop=top#frag');
    expect(keys.has('/uploads/a.jpg')).toBe(true);
    expect(keys.has('/uploads/a.jpg?width=320&crop=top#frag')).toBe(false);
  });
});

describe('findReferencedSrcs', () => {
  const index = buildMediaKeyIndex([
    '/uploads/hero.jpg',
    '/uploads/weird name.png',
  ]);

  it('matches an exact stored src', () => {
    const matched = findReferencedSrcs({ hero: '/uploads/hero.jpg' }, index);
    expect([...matched]).toEqual(['/uploads/hero.jpg']);
  });

  it('matches a relative path without the leading slash', () => {
    const matched = findReferencedSrcs({ hero: 'uploads/hero.jpg' }, index);
    expect(matched.has('/uploads/hero.jpg')).toBe(true);
  });

  it('matches a URL-encoded reference', () => {
    const matched = findReferencedSrcs(
      { hero: '/uploads/weird%20name.png' },
      index
    );
    expect(matched.has('/uploads/weird name.png')).toBe(true);
  });

  it('matches a reference with resize query parameters', () => {
    const matched = findReferencedSrcs(
      { hero: '/uploads/hero.jpg?width=320&height=240' },
      index
    );
    expect(matched.has('/uploads/hero.jpg')).toBe(true);
  });

  it('matches an absolute delivery URL by its pathname', () => {
    const matched = findReferencedSrcs(
      { hero: 'https://cdn.example.com/uploads/hero.jpg?width=100' },
      index
    );
    expect(matched.has('/uploads/hero.jpg')).toBe(true);
  });

  it('matches references nested in arrays and rich-text objects', () => {
    const matched = findReferencedSrcs(
      {
        blocks: [
          { type: 'image', attrs: { src: 'uploads/hero.jpg?w=10' } },
          {
            type: 'rich-text',
            children: [{ text: 'see /uploads/weird%20name.png here' }],
          },
        ],
      },
      index
    );
    expect(matched.has('/uploads/hero.jpg')).toBe(true);
    expect(matched.has('/uploads/weird name.png')).toBe(true);
  });

  it('does not match a different file with a prefix-similar name', () => {
    const matched = findReferencedSrcs({ hero: '/uploads/hero-2.jpg' }, index);
    expect(matched.size).toBe(0);
  });

  it('counts one media item once even when it appears repeatedly', () => {
    const matched = findReferencedSrcs(
      {
        a: '/uploads/hero.jpg',
        b: ['/uploads/hero.jpg', '/uploads/hero.jpg?w=20'],
      },
      index
    );
    expect([...matched]).toEqual(['/uploads/hero.jpg']);
  });

  it('ignores non-string values without throwing', () => {
    const matched = findReferencedSrcs(
      { count: 3, enabled: true, empty: null, missing: undefined },
      index
    );
    expect(matched.size).toBe(0);
  });
});
