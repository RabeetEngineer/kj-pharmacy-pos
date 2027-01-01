export type SwCacheStrategy = 'cache-first' | 'network-first' | 'bypass';

export const APP_ROUTES = [
  '/pos',
  '/inventory',
  '/purchases',
  '/expiry',
  '/khata',
  '/compliance',
  '/reports',
  '/settings',
  '/admin',
] as const;

export const STATIC_ASSET_EXTENSIONS = [
  '.js',
  '.css',
  '.woff',
  '.woff2',
  '.ttf',
  '.png',
  '.jpg',
  '.jpeg',
  '.svg',
  '.webp',
  '.ico',
] as const;

/**
 * Pure cache-routing classifier used by unit tests and aligned with public/sw.js.
 */
export function classifySwRequest(params: {
  method: string;
  pathname: string;
  search?: string;
  isNavigate?: boolean;
  sameOrigin?: boolean;
}): SwCacheStrategy {
  const { method, pathname, search = '', isNavigate = false, sameOrigin = true } = params;

  if (method.toUpperCase() !== 'GET' || !sameOrigin) {
    return 'bypass';
  }

  // Never cache Supabase API/auth calls or Next.js server actions
  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/auth/') ||
    pathname.includes('supabase.co')
  ) {
    return 'bypass';
  }

  // Cache-first for immutable Next.js static bundles, fonts, icons, manifest
  if (
    pathname.startsWith('/_next/static/') ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/favicon.ico' ||
    STATIC_ASSET_EXTENSIONS.some((ext) => pathname.endsWith(ext))
  ) {
    return 'cache-first';
  }

  // Network-first with cache fallback for app routes & RSC requests
  if (
    isNavigate ||
    search.includes('_rsc=') ||
    APP_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`))
  ) {
    return 'network-first';
  }

  return 'bypass';
}

/**
 * Returns whether a URL should be precached after online login/load.
 */
export function shouldPrecacheRoute(pathname: string): boolean {
  return APP_ROUTES.some((r) => pathname === r);
}
