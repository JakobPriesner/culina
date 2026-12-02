import { beforeEach, describe, expect, it } from 'vitest';

import { clearTabScroll, recallTabScroll, rememberTabScroll, tabKeyFor } from './tabMemory';

beforeEach(() => clearTabScroll());

describe('tab scroll memory', () => {
  it('maps primary tabs and ignores detail routes', () => {
    expect(tabKeyFor('/')).toBe('recipes');
    expect(tabKeyFor('/cookbooks')).toBe('cookbooks');
    expect(tabKeyFor('/week/plan')).toBe('week');
    expect(tabKeyFor('/week/shopping')).toBe('week');
    expect(tabKeyFor('/diary')).toBe('diary');
    expect(tabKeyFor('/recipes/abc')).toBeNull();
  });

  it('remembers and recalls scroll positions per tab', () => {
    rememberTabScroll('/', 420);
    rememberTabScroll('/cookbooks', 180);

    expect(recallTabScroll('/')).toBe(420);
    expect(recallTabScroll('/cookbooks')).toBe(180);
    expect(recallTabScroll('/diary')).toBeNull();
  });
});
