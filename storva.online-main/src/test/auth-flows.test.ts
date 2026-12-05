import { describe, expect, it } from 'vitest';
import { AUTH_MESSAGES, classifyAuthError, friendlyAuthError, readCallbackError } from '@/lib/auth-errors';
import { loginRedirectFor, postAuthRouteFor } from '@/lib/auth-guard';
import { loginReturnUrl, safeRedirect } from '@/lib/auth-redirect';
import { isMobileVerified } from '@/lib/mobile-verification';

describe('Google login error messages', () => {
  it('generic Google failure', () => expect(friendlyAuthError(new Error('boom 500 at x.ts:12'), 'oauth')).toBe(AUTH_MESSAGES.googleFailed));
  it('cancelled', () => expect(classifyAuthError({ message: 'Popup closed by user' }, 'oauth')).toBe('googleCancelled'));
  it('provider not configured', () => expect(classifyAuthError({ message: 'Unsupported provider: provider is not enabled' }, 'oauth')).toBe('providerNotConfigured'));
  it('invalid callback', () => expect(classifyAuthError({ message: 'redirect_uri mismatch' }, 'oauth')).toBe('invalidCallback'));
  it('network', () => expect(classifyAuthError(new TypeError('Failed to fetch'), 'oauth')).toBe('network'));
  it('session expired', () => expect(classifyAuthError({ code: 'session_not_found', message: 'x' })).toBe('sessionExpired'));
  it('account exists', () => expect(classifyAuthError({ code: 'user_already_exists', message: 'User already registered' })).toBe('accountExists'));
  it('email verification', () => expect(classifyAuthError({ code: 'email_not_confirmed', message: 'Email not confirmed' })).toBe('emailNotVerified'));
  it('never echoes raw backend text', () => {
    const raw = 'duplicate key value violates constraint "users_pkey" SUPABASE_SERVICE_ROLE_KEY=abc';
    const msg = friendlyAuthError(new Error(raw));
    expect(msg).not.toContain('duplicate');
    expect(Object.values(AUTH_MESSAGES)).toContain(msg);
  });
});

describe('authentication callbacks', () => {
  it('no error in URL', () => expect(readCallbackError('?code=abc', '')).toBeNull());
  it('Google consent denied', () => expect(readCallbackError('?error=access_denied&error_description=User+denied', '')).toBe(AUTH_MESSAGES.googleCancelled));
  it('expired email link in hash', () => expect(readCallbackError('', '#error=access_denied&error_code=otp_expired')).toBe(AUTH_MESSAGES.linkExpired));
  it('provider disabled', () => expect(readCallbackError('?error=validation_failed&error_description=Unsupported+provider:+provider+is+not+enabled', '')).toBe(AUTH_MESSAGES.providerNotConfigured));
  it('session expired reason', () => expect(readCallbackError('?reason=session_expired', '')).toBe(AUTH_MESSAGES.sessionExpired));
  it('Google returns to /login', () => expect(loginReturnUrl('https://storva.app/')).toBe('https://storva.app/login'));
});

describe('safe redirects', () => {
  it.each(['https://evil.com', '//evil.com', '/\\evil.com', '/\t/evil.com', 'javascript:alert(1)'])('blocks %s', v => expect(safeRedirect(v)).toBe('/dashboard'));
  it('keeps same-site paths', () => expect(safeRedirect('/orders?x=1')).toBe('/orders?x=1'));
});

describe('protected routes and session restoration', () => {
  it('signed-in user stays', () => expect(loginRedirectFor({ hadSession: true, user: { id: 'u' }, href: '/orders' })).toBeNull());
  it('signed-out visitor goes to login with return path', () => expect(loginRedirectFor({ hadSession: false, user: null, href: '/orders' })).toEqual({ redirect: '/orders' }));
  it('stale session is reported as expired', () => expect(loginRedirectFor({ hadSession: true, user: null, href: '/orders' })).toEqual({ redirect: '/orders', reason: 'session_expired' }));
  it('after logout (no session) protected page redirects', () => expect(loginRedirectFor({ hadSession: false, user: null, href: '/dashboard' })).not.toBeNull());
  it('hostile return path is neutralised', () => expect(loginRedirectFor({ hadSession: false, user: null, href: '//evil.com' })).toEqual({ redirect: '/dashboard' }));
  it('routes already-signed-in users away from login/signup cleanly on navigation or Back', () => {
    expect(postAuthRouteFor({ user: null, redirect: '/orders' })).toBeNull();
    expect(
      postAuthRouteFor({ user: { phone: '919876543210', phone_confirmed_at: '2026-01-01T00:00:00Z' }, redirect: '/orders' }),
    ).toEqual({ to: '/orders' });
    const unconfirmed = { phone: '', phone_confirmed_at: null };
    expect(postAuthRouteFor({ user: unconfirmed, rememberedRedirect: '/analytics' })).toEqual(
      isMobileVerified(unconfirmed)
        ? { to: '/analytics' }
        : { to: '/verify-mobile', search: { redirect: '/analytics' } },
    );
    expect(
      postAuthRouteFor({ user: { phone: '919876543210', phone_confirmed_at: '2026-01-01T00:00:00Z' }, redirect: '//evil.com' }),
    ).toEqual({ to: '/dashboard' });
  });
});

describe('password recovery', () => {
  it('expired recovery link', () => expect(readCallbackError('?error=access_denied&error_code=otp_expired', '')).toBe(AUTH_MESSAGES.linkExpired));
  it('weak new password', () => expect(classifyAuthError({ code: 'weak_password', message: 'Password should be at least 8' })).toBe('weakPassword'));
});
