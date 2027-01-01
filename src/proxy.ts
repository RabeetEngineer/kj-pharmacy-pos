import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const PROTECTED_PREFIXES = [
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

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function hasSupabaseAuthCookie(request: NextRequest): boolean {
  return request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith('sb-') && cookie.name.includes('auth-token'));
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return response;
  }

  const hasAuthCookie = hasSupabaseAuthCookie(request);
  const { pathname } = request.nextUrl;

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({
          request: {
            headers: request.headers,
          },
        });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  let user = null;
  let authLookupFailed = false;

  try {
    const result = await supabase.auth.getUser();
    user = result.data.user;
    if (!user && result.error && /fetch|network|timeout|enotfound|econnrefused/i.test(result.error.message)) {
      authLookupFailed = true;
    }
  } catch {
    authLookupFailed = true;
  }

  // Offline-safe session guard: if Supabase auth is unreachable but the user already holds
  // a session cookie, do NOT bounce them to /login — let cached routes continue working.
  if (authLookupFailed && hasAuthCookie) {
    return response;
  }

  if (!user && (isProtectedPath(pathname) || pathname === '/setup')) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
