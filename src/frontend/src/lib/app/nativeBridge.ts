/**
 * Lightweight hooks between the web shell and the optional Capacitor host (`nativeShell.ts`).
 * Keeping them here ensures the website bundle never imports Capacitor plugins.
 */

let readyHook: (() => void) | null = null;
let shellIsReady = false;

/** Registered by the native shell to release its launch cover once the app mounts. */
export function useNativeReady(onReady: (() => void) | null): void {
  readyHook = onReady;

  if (shellIsReady) {
    readyHook?.();
  }
}

/** Called once by the root layout right as `#boot` is removed. */
export function signalShellReady(): void {
  shellIsReady = true;
  readyHook?.();
}

let openOverlayCount = 0;
let overlayObserver: ((open: boolean) => void) | null = null;

/** Registered by the native shell to pause pull-to-refresh while a modal dialog or sheet is open. */
export function useNativeOverlayObserver(observe: ((open: boolean) => void) | null): void {
  overlayObserver = observe;
  overlayObserver?.(openOverlayCount > 0);
}

/** Tracks modal overlay nesting so native gestures (pull-to-refresh) never fight an open sheet. */
export function notifyOverlayState(open: boolean): void {
  const before = openOverlayCount > 0;
  openOverlayCount = Math.max(0, openOverlayCount + (open ? 1 : -1));
  const after = openOverlayCount > 0;

  if (before !== after) {
    overlayObserver?.(after);
  }
}

/** Event fired when the user triggers native pull-to-refresh; stores may listen to refresh live data. */
export const NATIVE_REFRESH_EVENT = 'culina:refresh';
