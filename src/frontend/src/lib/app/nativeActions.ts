import { keepSharedRecipe } from '$features/import/sharedRecipe';

export interface NativeRouteAction {
  readonly kind: 'route';
  readonly path: string;
}

export interface NativeSharedPhoto {
  readonly name: string;
  readonly mimeType: string;
  readonly base64: string;
}

export interface NativeShareAction {
  readonly kind: 'share';
  readonly title?: string;
  readonly text?: string;
  readonly url?: string;
  readonly photos?: readonly NativeSharedPhoto[];
}

export type NativeShellAction = NativeRouteAction | NativeShareAction;

const shortcutPaths: Record<string, string> = {
  shopping: '/week/shopping',
  plan: '/week/plan',
  cookbooks: '/cookbooks',
  diary: '/diary',
  today: '/week/plan',
  'recipes/new': '/recipes/new'
};

/** Validates that a native-supplied path stays strictly inside the app's own routes. */
export function safeInternalPath(raw: string): string | null {
  const trimmed = raw.trim();

  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return null;
  }

  try {
    const parsed = new URL(trimmed, 'https://culina.invalid');

    if (parsed.origin !== 'https://culina.invalid') {
      return null;
    }

    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

/**
 * Resolves a `culina://` custom URL (from widgets, quick actions, or extensions) to an internal route path.
 */
export function routeFromCustomUrl(raw: string): string | null {
  let parsed: URL;

  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'culina:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const rest = parsed.pathname.replace(/^\/+/, '');
  const combined = rest ? `${host}/${rest}` : host;

  if (combined in shortcutPaths) {
    return `${shortcutPaths[combined]}${parsed.search}`;
  }

  if (!combined) {
    return '/';
  }

  return safeInternalPath(`/${combined}${parsed.search}${parsed.hash}`);
}

function decodeBase64Photo(photo: NativeSharedPhoto): File | null {
  try {
    const binary = atob(photo.base64);
    const bytes = new Uint8Array(binary.length);

    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    return new File([bytes], photo.name || 'shared.jpg', {
      type: photo.mimeType || 'image/jpeg'
    });
  } catch {
    return null;
  }
}

/**
 * Turns a native share handoff (Android `ACTION_SEND` / iOS Share Extension) into the `/recipes/new` URL
 * that Culina's recipe creation page already understands.
 */
export async function targetForNativeShare(action: NativeShareAction): Promise<string> {
  const title = action.title?.trim() ?? '';
  const text = action.text?.trim() ?? '';
  const url = action.url?.trim() ?? '';
  const photos = (action.photos ?? [])
    .map(decodeBase64Photo)
    .filter((file): file is File => file !== null);

  if (photos.length > 0) {
    const form = new FormData();
    form.set('title', title);
    form.set('text', text);
    form.set('url', url);

    for (const photo of photos) {
      form.append('photos', photo);
    }

    try {
      const id = await keepSharedRecipe(form);

      return `/recipes/new?share=${encodeURIComponent(id)}`;
    } catch {
      return '/recipes/new?shareError=1';
    }
  }

  const params = new URLSearchParams();

  if (title) params.set('title', title);
  if (url) params.set('url', url);
  if (text) params.set('text', text);

  const query = params.toString();

  return query ? `/recipes/new?${query}` : '/recipes/new';
}
