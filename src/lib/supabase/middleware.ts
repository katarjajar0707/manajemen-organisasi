import { createServerClient } from '@supabase/ssr';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';

function hasAuthCookie(request: NextRequest) {
  return request.cookies.getAll().some((c) => c.name.startsWith('sb-') && c.name.includes('-auth-token'));
}

function redirectWithSessionCookies(url: URL, responseWithSession: NextResponse) {
  const redirectResponse = NextResponse.redirect(url);

  // Supabase may refresh the session while this proxy is running. Keep those
  // cookies when redirecting so a valid administrator session is not lost.
  responseWithSession.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });

  return redirectResponse;
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const { pathname } = request.nextUrl;
  const isAuthRoute = pathname.startsWith('/login');
  const isPublicRoute =
    pathname === '/' ||
    pathname === '/maintenance' ||
    pathname === '/laporan-keuangan' ||
    pathname === '/kontak' ||
    pathname === '/opengraph-image' ||
    pathname.startsWith('/lanyard/');
  const isHealthRoute = pathname === '/api/health';
  const isSystemRoute = isHealthRoute || pathname === '/api/keep-alive';

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    console.error('[supabase-session] Missing public Supabase environment variables', { pathname });

    if (!isAuthRoute && !isPublicRoute && !isSystemRoute) {
      const url = request.nextUrl.clone();
      url.pathname = '/login';
      url.search = '';
      return redirectWithSessionCookies(url, supabaseResponse);
    }

    return supabaseResponse;
  }

  try {
    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options));
        },
      },
    });

    // Refresh the token if expired and verify the JWT locally (signing-key
    // cache) instead of a network round-trip per request. Sessions revoked on
    // the server are still caught by getProfile()/getUser() in pages and actions.
    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();

    // Supabase unreachable or timing out (e.g. right after a deploy cold start).
    // That says nothing about the session, so don't bounce an authenticated
    // user to /login; pages verify the session themselves.
    if (isAuthRetryableFetchError(claimsError) && hasAuthCookie(request)) {
      console.warn('[supabase-session] Auth service unreachable, passing request through', { pathname });
      return supabaseResponse;
    }

    const user = claimsData?.claims?.sub ? { id: claimsData.claims.sub } : null;

    // Maintenance mode is enforced here, before a page, route handler, or
    // server action can be reached. The setting is intentionally queried
    // directly rather than through the app cache so activating it takes effect
    // on the next request.
    const { data: maintenanceSettings, error: maintenanceError } = await supabase
      .from('pengaturan_sistem')
      .select('mode_maintenance')
      .eq('id', 'default')
      .maybeSingle();

    if (!maintenanceError && maintenanceSettings?.mode_maintenance) {
      let isAdministrator = false;

      if (user) {
        const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
        isAdministrator = profile?.role === 'admin';
      }

      if (!isAdministrator) {
        // Keep public routes (beranda, laporan keuangan, kontak, maintenance, static assets) accessible
        if (isPublicRoute || isSystemRoute) {
          return supabaseResponse;
        }

        // Keep the sign-in form reachable for an unauthenticated administrator
        if (!user && isAuthRoute) {
          return supabaseResponse;
        }

        // Redirect non-admin users trying to access protected or auth routes to the maintenance page
        const url = request.nextUrl.clone();
        url.pathname = '/maintenance';
        url.search = '';
        return redirectWithSessionCookies(url, supabaseResponse);
      }
    } else if (pathname === '/maintenance') {
      // Do not expose a stale maintenance page once the mode is disabled.
      const url = request.nextUrl.clone();
      url.pathname = '/';
      return redirectWithSessionCookies(url, supabaseResponse);
    }

    const isServerAction = request.headers.has('next-action');

    if (!user && !isAuthRoute && !isPublicRoute && !isSystemRoute && !isServerAction) {
      const url = request.nextUrl.clone();
      url.pathname = '/login';
      url.search = '';
      return redirectWithSessionCookies(url, supabaseResponse);
    }

    if (user && isAuthRoute) {
      const url = request.nextUrl.clone();
      url.pathname = '/dashboard';
      url.search = '';
      return redirectWithSessionCookies(url, supabaseResponse);
    }

    return supabaseResponse;
  } catch (error) {
    console.error('[supabase-session] Failed to validate session', {
      pathname,
      message: error instanceof Error ? error.message : String(error),
    });

    // An auth refresh outage must not render a broken protected page. A fresh
    // sign-in can recover a stale cookie once Supabase is reachable again.
    if (!isAuthRoute && !isPublicRoute && !isSystemRoute) {
      const url = request.nextUrl.clone();
      url.pathname = '/login';
      url.search = '';
      return redirectWithSessionCookies(url, supabaseResponse);
    }

    return supabaseResponse;
  }
}
