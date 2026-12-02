/**
 * Per-tab scroll position memory and native "tap active tab to scroll to top" helper.
 * Returning to a primary tab restores where the cook left off instead of jumping back to the top.
 */

export type TabKey = 'recipes' | 'cookbooks' | 'week' | 'diary';

const positions = new Map<TabKey, number>();

function normalize(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

/** Maps a primary tab root pathname to its tab key; nested detail routes return `null`. */
export function tabKeyFor(pathname: string): TabKey | null {
  const clean = normalize(pathname);

  if (clean === '/') return 'recipes';
  if (clean === '/cookbooks') return 'cookbooks';
  if (clean === '/week' || clean === '/week/plan' || clean === '/week/shopping') return 'week';
  if (clean === '/diary') return 'diary';

  return null;
}

export function rememberTabScroll(pathname: string, scrollY: number): void {
  const key = tabKeyFor(pathname);

  if (key) {
    positions.set(key, Math.max(0, scrollY));
  }
}

export function recallTabScroll(pathname: string): number | null {
  const key = tabKeyFor(pathname);

  return key && positions.has(key) ? (positions.get(key) ?? null) : null;
}

export function clearTabScroll(pathname?: string): void {
  if (!pathname) {
    positions.clear();

    return;
  }

  const key = tabKeyFor(pathname);

  if (key) {
    positions.delete(key);
  }
}

/** Scrolls smoothly to the top of the current page, respecting reduced motion. */
export function scrollPageToTop(): boolean {
  if (typeof window === 'undefined' || window.scrollY <= 0) {
    return false;
  }

  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  window.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' });

  return true;
}
