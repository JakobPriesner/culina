import { describe, expect, it, vi } from 'vitest';

import { classifyNavigation, startDirectionalTransition } from './viewTransitions';

describe('directional navigation classification', () => {
  it('keeps top-level tab switches instant', () => {
    expect(classifyNavigation({ from: '/', to: '/week/shopping', type: 'link' })).toBe('none');
    expect(classifyNavigation({ from: '/recipes', to: '/cookbooks', type: 'link' })).toBe('none');
    expect(classifyNavigation({ from: '/week/plan', to: '/cookbooks', type: 'link' })).toBe('none');
    expect(classifyNavigation({ from: '/cookbooks', to: '/diary', type: 'link' })).toBe('none');
  });

  it('slides forward when drilling into a detail or cooking screen', () => {
    expect(classifyNavigation({ from: '/', to: '/recipes/abc', type: 'link' })).toBe('forward');
    expect(
      classifyNavigation({ from: '/recipes/abc', to: '/recipes/abc/cook', type: 'link' })
    ).toBe('forward');
    expect(classifyNavigation({ from: '/cookbooks', to: '/cookbooks/1', type: 'link' })).toBe(
      'forward'
    );
  });

  it('slides backward when returning up the hierarchy or popping history', () => {
    expect(classifyNavigation({ from: '/recipes/abc', to: '/', type: 'link' })).toBe('backward');
    expect(
      classifyNavigation({
        from: '/recipes/abc/cook',
        to: '/recipes/abc',
        type: 'popstate',
        delta: -1
      })
    ).toBe('backward');
  });

  it('skips transitions on same-path query updates', () => {
    expect(classifyNavigation({ from: '/recipes/abc', to: '/recipes/abc', type: 'goto' })).toBe(
      'none'
    );
  });
});

describe('startDirectionalTransition', () => {
  it('passes the directional type to document.startViewTransition', async () => {
    const startViewTransition = vi.fn(({ update }: { update: () => Promise<void> }) => {
      void update();

      return { ready: Promise.resolve(), finished: Promise.resolve() };
    });

    await startDirectionalTransition('forward', Promise.resolve(), {
      startViewTransition
    } as unknown as Document);

    expect(startViewTransition).toHaveBeenCalledWith(
      expect.objectContaining({ types: ['forward'] })
    );
  });

  it('returns undefined when unsupported or direction is none', () => {
    expect(startDirectionalTransition('none', Promise.resolve(), {} as Document)).toBeUndefined();
    expect(
      startDirectionalTransition('forward', Promise.resolve(), {} as Document)
    ).toBeUndefined();
  });
});
