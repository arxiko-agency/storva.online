import { safeRedirect } from './auth-redirect';

/**
 * Decide whether a protected page must send the visitor to /login.
 * A stored session the server no longer accepts means it expired, so the login page explains that.
 */
export function loginRedirectFor(opts: { hadSession: boolean; user: unknown; href: string }):
  | { redirect: string; reason?: 'session_expired' }
  | null {
  if (opts.user) return null;
  const redirect = safeRedirect(opts.href);
  return opts.hadSession ? { redirect, reason: 'session_expired' } : { redirect };
}

/**
 * Decide where an already-signed-in user on /login should be routed cleanly
 * instead of showing the login screen again (including on browser Back navigation).
 */
export function postAuthRouteFor(opts: {
  user: unknown;
  redirect?: unknown;
  rememberedRedirect?: string | null;
}): { to: string } | null {
  if (!opts.user) return null;
  return { to: safeRedirect(opts.redirect ?? opts.rememberedRedirect) };
}
