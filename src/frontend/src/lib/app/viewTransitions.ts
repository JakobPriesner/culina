/**
 * Directional View Transitions for SvelteKit navigations.
 *
 * Tab switches between top-level destinations stay instant (zero animation), while hierarchical
 * push/pop navigations (e.g. Library → Recipe Detail → Cook, or back) slide spatially via the
 * View Transitions API with `:active-view-transition-type(forward | backward)`.
 */
export type NavigationDirection = 'forward' | 'backward' | 'none';

const topLevelRoots = new Set([
  '/',
  '/recipes',
  '/cookbooks',
  '/week',
  '/week/plan',
  '/week/shopping',
  '/diary'
]);

function normalize(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

function isTopLevelRoot(pathname: string): boolean {
  return topLevelRoots.has(normalize(pathname));
}

/** Logical hierarchy depth: top-level roots are depth 0, nested screens increase from there. */
export function routeDepth(pathname: string): number {
  const clean = normalize(pathname);

  if (isTopLevelRoot(clean)) {
    return 0;
  }

  return clean.split('/').filter(Boolean).length;
}

/**
 * Classifies a navigation into `forward` (push), `backward` (pop), or `none` (instant tab switch / same page).
 */
export function classifyNavigation(options: {
  from: string | null;
  to: string | null;
  type: string;
  delta?: number;
}): NavigationDirection {
  const { from, to, type, delta } = options;

  if (!from || !to) {
    return 'none';
  }

  const fromPath = normalize(from);
  const toPath = normalize(to);

  if (fromPath === toPath) {
    return 'none';
  }

  // Switching between primary bottom-bar destinations is always instant, as on iOS/Android tab bars.
  if (isTopLevelRoot(fromPath) && isTopLevelRoot(toPath)) {
    return 'none';
  }

  if (type === 'popstate' && typeof delta === 'number') {
    if (delta < 0) return 'backward';
    if (delta > 0) return 'forward';
  }

  const fromDepth = routeDepth(fromPath);
  const toDepth = routeDepth(toPath);

  if (toDepth > fromDepth) {
    return 'forward';
  }

  if (toDepth < fromDepth) {
    return 'backward';
  }

  // Sibling transitions inside a nested section (e.g. /me/profile -> /me/ai) stay crisp without sliding.
  return 'none';
}

type ViewTransitionTarget = Pick<Partial<Document>, 'startViewTransition'>;

/**
 * Progressive enhancement for SvelteKit `onNavigate`: runs a typed directional View Transition when
 * supported and motion is allowed; returns `undefined` for instant navigations or reduced motion.
 */
export function startDirectionalTransition(
  direction: NavigationDirection,
  complete: Promise<void>,
  doc: ViewTransitionTarget = document
): Promise<void> | undefined {
  if (direction === 'none') {
    return undefined;
  }

  if (typeof doc.startViewTransition !== 'function') {
    return undefined;
  }

  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return undefined;
  }

  return new Promise<void>((resolve) => {
    try {
      doc.startViewTransition!({
        update: async () => {
          resolve();
          await complete;
        },
        types: [direction]
      });
    } catch {
      // Older implementations that only accept a callback still complete cleanly without blocking navigation.
      resolve();
    }
  });
}
