'use client';

import { useEffect } from 'react';
import { APP_ROUTES } from '@/lib/offline/sw-policy';

/**
 * Registers /sw.js cleanly on production (or next start) and triggers
 * background precaching of all workspace routes so switching tabs works 100% offline.
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    const register = async () => {
      try {
        const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });

        const precache = () => {
          if (!navigator.onLine) return;
          const worker = reg.active ?? navigator.serviceWorker.controller;
          worker?.postMessage({ type: 'PRECACHE_ROUTES', routes: [...APP_ROUTES] });
        };

        if (reg.active) {
          precache();
        }
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'activated') {
              precache();
            }
          });
        });

        window.addEventListener('online', precache);
        return () => window.removeEventListener('online', precache);
      } catch {
        // Service worker registration failure should never block POS usage
      }
    };

    let cleanup: (() => void) | undefined;
    void register().then((fn) => {
      cleanup = fn;
    });

    return () => {
      cleanup?.();
    };
  }, []);

  return null;
}
