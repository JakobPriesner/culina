import { afterEach, describe, expect, it, vi } from 'vitest';

import { pickCandidate, sourced, useImageSource } from './imageSources';

/* What `srcset` would have chosen, for the app, which has to fetch a photo before showing it. */
const srcset = '/p?w=400 400w, /p?w=800 800w, /p?w=1600 1600w';

describe('choosing a photo width by hand', () => {
  it('takes the smallest candidate that fills the box on this screen', () => {
    expect(pickCandidate('/p?w=1600', srcset, 300, 2)).toBe('/p?w=800');
    expect(pickCandidate('/p?w=1600', srcset, 380, 1)).toBe('/p?w=400');
  });

  it('takes the widest when none is wide enough', () => {
    expect(pickCandidate('/p?w=400', srcset, 1200, 2)).toBe('/p?w=1600');
  });

  it('falls back to the plain source without candidates or a measured box', () => {
    expect(pickCandidate('/p?w=800', undefined, 300, 2)).toBe('/p?w=800');
    expect(pickCandidate('/p?w=800', srcset, 0, 2)).toBe('/p?w=800');
  });
});

describe('a bare image fetched through the app’s photo source', () => {
  afterEach(() => useImageSource(null));

  it('keeps a visible photo until its attachment is removed', async () => {
    const released = vi.fn();
    useImageSource(() => Promise.resolve('blob:photo'), released);
    const image = document.createElement('img');
    const detach = sourced('/api/photo')(image);

    await vi.waitFor(() => expect(image).toHaveAttribute('src', 'blob:photo'));
    expect(released).not.toHaveBeenCalled();

    detach?.();
    expect(released).toHaveBeenCalledExactlyOnceWith('/api/photo');
  });

  it('releases a pending photo if its attachment is removed before the answer', async () => {
    const pending = Promise.withResolvers<string>();
    const released = vi.fn();
    useImageSource(() => pending.promise, released);
    const image = document.createElement('img');
    const detach = sourced('/api/photo')(image);

    detach?.();
    pending.resolve('blob:too-late');
    await pending.promise;

    expect(image).not.toHaveAttribute('src');
    expect(released).toHaveBeenCalledExactlyOnceWith('/api/photo');
  });
});
