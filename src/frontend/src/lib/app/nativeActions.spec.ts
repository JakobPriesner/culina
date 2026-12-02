import { describe, expect, it } from 'vitest';

import { routeFromCustomUrl, safeInternalPath, targetForNativeShare } from './nativeActions';

describe('native action routing', () => {
  it('accepts safe internal paths and rejects open redirects', () => {
    expect(safeInternalPath('/week/shopping')).toBe('/week/shopping');
    expect(safeInternalPath('/recipes/new?start=paste')).toBe('/recipes/new?start=paste');
    expect(safeInternalPath('//evil.example/phish')).toBeNull();
    expect(safeInternalPath('https://evil.example/phish')).toBeNull();
  });

  it('maps culina:// deep links from shortcuts and widgets', () => {
    expect(routeFromCustomUrl('culina://shopping')).toBe('/week/shopping');
    expect(routeFromCustomUrl('culina://plan')).toBe('/week/plan');
    expect(routeFromCustomUrl('culina://recipes/new')).toBe('/recipes/new');
    expect(routeFromCustomUrl('culina://cookbooks')).toBe('/cookbooks');
    expect(routeFromCustomUrl('culina://diary?scan=1')).toBe('/diary?scan=1');
    expect(routeFromCustomUrl('https://culina.example/week/shopping')).toBeNull();
  });

  it('converts a text/url share handoff into a /recipes/new query route', async () => {
    const target = await targetForNativeShare({
      kind: 'share',
      title: 'Pasta',
      url: 'https://example.org/pasta'
    });

    expect(target).toBe('/recipes/new?title=Pasta&url=https%3A%2F%2Fexample.org%2Fpasta');
  });
});
