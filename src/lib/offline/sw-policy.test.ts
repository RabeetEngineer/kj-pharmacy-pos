import { describe, expect, it } from 'vitest';
import { classifySwRequest, shouldPrecacheRoute } from './sw-policy';

describe('Service Worker cache policy', () => {
  it('uses cache-first for static assets, icons, and manifest', () => {
    expect(classifySwRequest({ method: 'GET', pathname: '/_next/static/chunks/app.js' })).toBe(
      'cache-first',
    );
    expect(classifySwRequest({ method: 'GET', pathname: '/manifest.webmanifest' })).toBe(
      'cache-first',
    );
    expect(classifySwRequest({ method: 'GET', pathname: '/favicon.ico' })).toBe('cache-first');
  });

  it('uses network-first for workspace routes and RSC requests', () => {
    expect(classifySwRequest({ method: 'GET', pathname: '/pos', isNavigate: true })).toBe(
      'network-first',
    );
    expect(classifySwRequest({ method: 'GET', pathname: '/inventory', search: '?_rsc=abc' })).toBe(
      'network-first',
    );
    expect(classifySwRequest({ method: 'GET', pathname: '/khata' })).toBe('network-first');
  });

  it('bypasses POST, cross-origin, and API/auth routes', () => {
    expect(classifySwRequest({ method: 'POST', pathname: '/pos' })).toBe('bypass');
    expect(classifySwRequest({ method: 'GET', pathname: '/pos', sameOrigin: false })).toBe('bypass');
    expect(classifySwRequest({ method: 'GET', pathname: '/api/health' })).toBe('bypass');
    expect(classifySwRequest({ method: 'GET', pathname: '/auth/callback' })).toBe('bypass');
  });

  it('precaches all core workspace routes', () => {
    expect(shouldPrecacheRoute('/pos')).toBe(true);
    expect(shouldPrecacheRoute('/inventory')).toBe(true);
    expect(shouldPrecacheRoute('/admin')).toBe(true);
    expect(shouldPrecacheRoute('/login')).toBe(false);
  });
});
