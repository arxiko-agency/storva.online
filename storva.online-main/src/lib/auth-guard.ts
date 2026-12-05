import { isMobileVerified } from './mobile-verification';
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
 * Decide where an already-signed-in user on /login or /signup should be routed cleanly
 * instead of showing the login/signup screen again (including on browser Back navigation).
 */
export function postAuthRouteFor(opts: {
  user: { phone?: string | null; phone_confirmed_at?: string | null } | null | undefined;
  redirect?: unknown;
  rememberedRedirect?: string | null;
}): { to: '/verify-mobile'; search: { redirect: string } } | { to: string } | null {
  if (!opts.user) return null;
  const to = safeRedirect(opts.redirect ?? opts.rememberedRedirect);
  if (!isMobileVerified(opts.user)) {
    return { to: '/verify-mobile', search: { redirect: to } };
  }
  return { to };
}
