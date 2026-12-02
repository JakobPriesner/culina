/**
 * The browser's colour around the page (the status bar, the tab strip) follows the mode chosen in the app, not only the
 * system's: app.html offers one `theme-color` per scheme by media query, and a chosen mode turns the other one off.
 * `null` is "as the system", which puts the media queries back.
 */
let lastMode: 'light' | 'dark' | null = null;
let nativeAppearance: ((mode: 'light' | 'dark' | null) => void) | null = null;

/** Registered by the installed app so the native status bar, navigation bar and WebView background follow the chosen mode. */
export function useNativeAppearance(sync: ((mode: 'light' | 'dark' | null) => void) | null): void {
  nativeAppearance = sync;
  nativeAppearance?.(lastMode);
}

export function followMode(mode: 'light' | 'dark' | null, doc: Document = document): void {
  lastMode = mode;

  for (const meta of doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const scheme = (meta.dataset['scheme'] ??= /dark/.test(meta.getAttribute('media') ?? '')
      ? 'dark'
      : 'light');

    meta.setAttribute(
      'media',
      mode === null ? `(prefers-color-scheme: ${scheme})` : scheme === mode ? 'all' : 'not all'
    );
  }

  nativeAppearance?.(mode);
}
