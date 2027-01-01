/* KJ Pharmacy POS — Production-Safe Service Worker (Next.js 16 Turbopack compatible) */
const CACHE_VERSION = 'kj-pharmacy-pos-v1';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const PAGE_CACHE = `${CACHE_VERSION}-pages`;

const APP_ROUTES = [
  '/pos',
  '/inventory',
  '/purchases',
  '/expiry',
  '/khata',
  '/compliance',
  '/reports',
  '/settings',
  '/admin',
];

const STATIC_ASSETS = [
  '/manifest.webmanifest',
  '/favicon.ico',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const staticCache = await caches.open(STATIC_CACHE);
      await Promise.allSettled(STATIC_ASSETS.map((url) => staticCache.add(url)));
      self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('kj-pharmacy-pos-') && !key.startsWith(CACHE_VERSION))
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'PRECACHE_ROUTES') {
    const routes = Array.isArray(data.routes) ? data.routes : APP_ROUTES;
    event.waitUntil(
      (async () => {
        const cache = await caches.open(PAGE_CACHE);
        await Promise.allSettled(
          routes.map(async (route) => {
            try {
              const res = await fetch(route, {
                credentials: 'same-origin',
                headers: { 'x-kj-precache': '1' },
              });
              if (res && res.ok && !res.redirected) {
                await cache.put(route, res.clone());
              }
            } catch {
              // Ignore individual precache failures
            }
          }),
        );
      })(),
    );
  }

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isStaticAsset(pathname) {
  return (
    pathname.startsWith('/_next/static/') ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/favicon.ico' ||
    /\.(?:js|css|woff|woff2|ttf|png|jpg|jpeg|svg|webp|ico)$/i.test(pathname)
  );
}

function isAppRoute(pathname) {
  return APP_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}

function normalizePageKey(url) {
  // Match canonical route path for HTML navigations so query strings never miss cache
  return `${url.origin}${url.pathname}`;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept Next.js API or auth endpoints
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) {
    return;
  }

  // 1. Static assets: Cache-First
  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const response = await fetch(request);
          if (response && response.ok) {
            await cache.put(request, response.clone());
          }
          return response;
        } catch {
          return new Response('', { status: 504, statusText: 'Offline static asset unavailable' });
        }
      })(),
    );
    return;
  }

  const isRsc =
    request.headers.get('rsc') === '1' ||
    url.searchParams.has('_rsc') ||
    request.headers.get('next-router-state-tree') !== null;

  // 2. Next.js RSC / prefetch requests: Network-First with graceful cache / empty fallback
  if (isRsc) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(PAGE_CACHE);
        try {
          const response = await fetch(request);
          if (response && response.ok && !response.redirected) {
            await cache.put(request, response.clone());
          }
          return response;
        } catch {
          const cached = await cache.match(request);
          if (cached) return cached;
          // Return a lightweight 504 so Next.js router gracefully falls back without crashing
          return new Response('Offline RSC unavailable', {
            status: 504,
            headers: { 'content-type': 'text/plain; charset=utf-8' },
          });
        }
      })(),
    );
    return;
  }

  // 3. App Route Navigations: Network-First with automatic Cache fallback
  if (request.mode === 'navigate' || isAppRoute(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(PAGE_CACHE);
        const pageKey = normalizePageKey(url);
        try {
          const response = await fetch(request);
          if (response && response.ok && !response.redirected && isAppRoute(url.pathname)) {
            await cache.put(pageKey, response.clone());
          }
          return response;
        } catch {
          const cachedExact = await cache.match(pageKey);
          if (cachedExact) return cachedExact;

          const cachedAny = await cache.match(request);
          if (cachedAny) return cachedAny;

          // Last-resort offline fallback to cached /pos shell if available
          const posFallback = await cache.match(`${url.origin}/pos`);
          if (posFallback) return posFallback;

          return new Response(
            '<!doctype html><html><body style="font-family:system-ui;padding:24px;background:#EEF4F6;color:#14313A"><h2>Offline Mode</h2><p>This page has not been cached yet. Please reconnect briefly so KJ Pharmacy POS can cache all workspace pages.</p><a href="/pos" style="color:#0E7C86;font-weight:600">Return to POS</a></body></html>',
            {
              status: 200,
              headers: { 'content-type': 'text/html; charset=utf-8' },
            },
          );
        }
      })(),
    );
  }
});
