import { Link, createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Copy, ExternalLink, Lock, Mail, Phone, ShieldCheck, Store, Zap } from 'lucide-react';
import type { FormEvent } from 'react';
import { pageHead } from '@/lib/storva';
import { postAuthRouteFor } from '@/lib/auth-guard';
import {
  authCallbackUrl, clearAdminLoginPending, forgetRememberedRedirect, markOAuthPending, readAuthError, takeOAuthPending, readRememberedRedirect, rememberRedirect, safeRedirect,
} from '@/lib/auth-redirect';
import { buildOpenInChromeUrl, detectInAppBrowser, isGoogleDisallowedUserAgentError } from '@/lib/in-app-browser';
import { getOnboardingStatus } from '@/lib/onboarding.functions';
import { supabase } from '@/integrations/supabase/client';
import { AUTH_MESSAGES, friendlyAuthError } from '@/lib/auth-errors';
import { GOOGLE_MODE, SUPABASE_CONFIGURED } from '@/lib/auth-config';
import { AuthField, AuthNotice, AuthShell, PasswordField, Spinner } from '@/components/auth-shell';

type Search = { redirect?: string | undefined; reason?: 'session_expired' | undefined };

export const Route = createFileRoute('/login')({
  validateSearch: (s: Record<string, unknown>): Search => ({
    ...(typeof s['redirect'] === 'string' ? { redirect: s['redirect'] } : {}),
    ...(s['reason'] === 'session_expired' ? { reason: 'session_expired' as const } : {}),
  }),
  beforeLoad: async ({ search }) => {
    if (typeof window === 'undefined') return;
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) return;
    const { data: userData } = await supabase.auth.getUser();
    const rawRemembered = readRememberedRedirect();
    const sanitizedRemembered = rawRemembered && !rawRemembered.startsWith('/admin') ? rawRemembered : null;
    if (rawRemembered && rawRemembered.startsWith('/admin') && !search.redirect) {
      forgetRememberedRedirect();
    }
    const next = postAuthRouteFor({
      user: userData.user,
      redirect: search.redirect,
      rememberedRedirect: sanitizedRemembered,
    });
    if (next) {
      forgetRememberedRedirect();
      throw redirect({ ...next, replace: true });
    }
  },
  head: () => pageHead('Welcome to STORVA', 'Securely sign in to your STORVA store with your Google account.'),
  component: Login,
});

function GoogleLogo() {
  return (
    <svg aria-hidden="true" width="18" height="18" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
  );
}

function Login() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [notice, setNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [pwMode, setPwMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwNotice, setPwNotice] = useState<{ tone: 'info' | 'error' | 'success'; text: string } | null>(null);
  const [inAppInfo, setInAppInfo] = useState<{ isInApp: boolean; appName: string | null; platform: 'android' | 'ios' | 'other' }>({
    isInApp: false,
    appName: null,
    platform: 'other',
  });
  const [openInChromeHref, setOpenInChromeHref] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const destination = () => {
    const candidate = safeRedirect(search.redirect ?? readRememberedRedirect());
    // Merchant login never inherits a stale /admin redirect unless explicitly requested via ?redirect=
    if (!search.redirect && (candidate === '/admin' || candidate.startsWith('/admin?'))) {
      return '/dashboard';
    }
    return candidate;
  };
  const leaving = useRef(false);
  const oauthBusy = useRef(false);
  async function goToStore() {
    // getSession() and the SIGNED_IN event can both fire for the same sign-in; navigate only once.
    if (leaving.current) return;
    leaving.current = true;
    const to = destination();
    forgetRememberedRedirect();
    if (to !== '/dashboard') {
      void navigate({ to, replace: true });
      return;
    }
    try {
      const status = await getOnboardingStatus();
      void navigate({ to: status.onboardingCompleted ? '/dashboard' : '/onboarding', replace: true });
    } catch {
      void navigate({ to, replace: true });
    }
  }

  // The protected-page guard asks the server (getUser); getSession only reads local storage. Trusting the local
  // session here would bounce between /login and /dashboard whenever a stored session is rejected, so confirm first.
  async function continueIfSessionValid(isActive: () => boolean) {
    const { data, error } = await supabase.auth.getUser();
    if (!isActive()) return;
    if (data.user) { await goToStore(); return; }
    const status = (error as { status?: number } | null)?.status;
    if (status === 401 || status === 403 || error?.name === 'AuthSessionMissingError') {
      await supabase.auth.signOut({ scope: 'local' }); // drop the dead session so the button works
    }
    // Any other failure (offline) leaves the page visible instead of looping.
  }

  // Already signed in (or returning from Google): continue to the store.
  useEffect(() => {
    let active = true;
    const isActive = () => active;
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const detected = detectInAppBrowser(ua);
    setInAppInfo(detected);
    setOpenInChromeHref(buildOpenInChromeUrl(window.location.href, ua));

    clearAdminLoginPending();
    takeOAuthPending(); // we are on /login: the marker has done its job
    if (search.redirect) rememberRedirect(safeRedirect(search.redirect));
    // Returning from a cancelled Google sign-in, or a session the server rejected: explain, then tidy the address bar.
    const rawCallbackText = `${window.location.search} ${window.location.hash}`;
    const authError = readAuthError(window.location.search, window.location.hash);
    if (authError) {
      setNotice({ tone: 'error', text: authError });
      if (isGoogleDisallowedUserAgentError(rawCallbackText)) {
        setInAppInfo((prev) => ({ ...prev, isInApp: true }));
      }
    } else if (search.reason === 'session_expired') {
      setNotice({ tone: 'info', text: AUTH_MESSAGES.sessionExpired });
    }
    if (authError || search.reason) {
      const clean = new URL(window.location.href);
      ['error', 'error_code', 'error_description', 'reason'].forEach(k => clean.searchParams.delete(k));
      clean.hash = '';
      window.history.replaceState(null, '', clean.pathname + clean.search);
    }

    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    void (async () => {
      let { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session && code) {
        await supabase.auth.exchangeCodeForSession(code).catch(() => undefined);
        const retry = await supabase.auth.getSession();
        sessionData = retry.data;
      }
      if (sessionData.session && isActive()) {
        await continueIfSessionValid(isActive);
      }
    })();

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Defer: calling the auth API inside this callback can deadlock the client.
      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session) {
        setTimeout(() => void continueIfSessionValid(isActive), 0);
      }
    });
    // Coming back with the browser Back button (page restored from bfcache) must not stay on /login or leave Google stuck.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        oauthBusy.current = false;
        leaving.current = false;
        setGoogleLoading(false);
        void supabase.auth.getSession().then(({ data: sessionData }) => {
          if (sessionData.session && isActive()) void continueIfSessionValid(isActive);
        });
      }
    };
    window.addEventListener('pageshow', onPageShow);
    return () => { active = false; data.subscription.unsubscribe(); window.removeEventListener('pageshow', onPageShow); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function signInWithGoogle() {
   if (oauthBusy.current) return; // ignore double taps while the provider is opening
   if (!SUPABASE_CONFIGURED) { setNotice({ tone: 'error', text: AUTH_MESSAGES.notConfigured }); return; }
    oauthBusy.current = true;
    setGoogleLoading(true);
    setNotice(null);
    rememberRedirect(destination());
    const returnUrl = authCallbackUrl(window.location.origin);
    let leavingForProvider = false;
    try {
      // No network probe before starting: an await before the redirect/popup makes mobile Safari block it.
      if (GOOGLE_MODE === 'supabase') {
        // Your own Supabase project's Google provider (works on any host). Full-page redirect; /login finishes on return.
        markOAuthPending();
        const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: returnUrl, queryParams: { prompt: 'select_account' } } });
        if (error) { takeOAuthPending(); setNotice({ tone: 'error', text: friendlyAuthError(error, 'oauth') }); return; }
        leavingForProvider = true;
        return;
      }
      // Google sign-in is only available through your own Supabase project (VITE_GOOGLE_OAUTH_MODE=supabase).
      setNotice({ tone: 'error', text: 'Google sign-in is not enabled for this site yet. Please contact support.' });
      return;
    } catch (err) {
      setNotice({ tone: 'error', text: friendlyAuthError(err, 'oauth') });
    } finally {
      if (!leavingForProvider) {
        oauthBusy.current = false;
        setGoogleLoading(false);
      }
    }
  }

  async function submitPassword(e: FormEvent) {
    e.preventDefault();
    if (pwBusy) return;
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { setPwNotice({ tone: 'error', text: 'Enter a valid email address.' }); return; }
    if (password.length === 0) { setPwNotice({ tone: 'error', text: 'Enter your password.' }); return; }
    if (pwMode === 'signup' && password.length < 8) { setPwNotice({ tone: 'error', text: AUTH_MESSAGES.weakPassword }); return; }
    if (!SUPABASE_CONFIGURED) { setPwNotice({ tone: 'error', text: AUTH_MESSAGES.notConfigured }); return; }
    setPwBusy(true);
    setPwNotice(null);
    setNotice(null);
    try {
      const { checkLoginAttempt } = await import('@/lib/auth-rate-limit.functions');
      const gate = await checkLoginAttempt({ data: { email: address } });
      if (!gate.allowed) {
        setPwNotice({ tone: 'error', text: gate.message });
        return;
      }
      if (pwMode === 'signin') {
        // On success the SIGNED_IN listener above sends the merchant to their store.
        const { error } = await supabase.auth.signInWithPassword({ email: address, password });
        if (error) setPwNotice({ tone: 'error', text: friendlyAuthError(error) });
      } else {
        const { data, error } = await supabase.auth.signUp({ email: address, password, options: { emailRedirectTo: authCallbackUrl(window.location.origin) } });
        if (error) { setPwNotice({ tone: 'error', text: friendlyAuthError(error) }); return; }
        // An address that is already registered comes back with no identities instead of an error.
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setPwNotice({ tone: 'error', text: AUTH_MESSAGES.accountExists });
          return;
        }
        if (!data.session) setPwNotice({ tone: 'success', text: 'Account created. Open the confirmation email we just sent, then come back and sign in.' });
      }
    } catch (err) {
      setPwNotice({ tone: 'error', text: friendlyAuthError(err) });
    } finally {
      setPwBusy(false);
    }
  }

  return (
    <AuthShell>
      <div className="text-center sm:text-left">
        <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#163832] text-[#DAF1DE] shadow-[0_10px_24px_-12px_rgba(5,31,32,0.7)] sm:mx-0">
          <Store className="h-[22px] w-[22px]" aria-hidden="true" />
        </span>
        <h1 className="mt-5 font-serif text-[34px] leading-[1.08] tracking-tight text-[#051F20] font-normal sm:text-[38px]">
          Welcome to <span className="italic text-[#163832]">STORVA</span>
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-[#235347]">
          Sign in with your Google account to manage your products, orders and customers.
        </p>
      </div>

      <div className="mt-8">
        {inAppInfo.isInApp && (
          <div className="mb-4 space-y-3 rounded-2xl border border-[#163832]/20 bg-[#DAF1DE]/70 p-4 text-[#051F20]">
            <div className="space-y-1">
              <p className="text-sm font-semibold">
                Open in Chrome to sign in with Google
              </p>
              <p className="text-xs leading-relaxed text-[#235347]">
                Google blocks sign-in inside {inAppInfo.appName ?? 'in-app'} browsers. Open this page in Chrome{inAppInfo.platform === 'ios' ? ' or Safari' : ''} to continue straight into your store.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={openInChromeHref || '#'}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#163832] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0B2B26]"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Open in Chrome
              </a>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(window.location.href);
                    setCopiedLink(true);
                    window.setTimeout(() => setCopiedLink(false), 2000);
                  } catch {
                    /* ignore */
                  }
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#163832]/25 bg-white px-3.5 py-2 text-xs font-semibold text-[#163832]"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                {copiedLink ? 'Link copied' : 'Copy link'}
              </button>
            </div>
          </div>
        )}

        {GOOGLE_MODE !== 'off' && <>
        <button
          type="button"
          onClick={() => void signInWithGoogle()}
          disabled={googleLoading}
          aria-busy={googleLoading}
          className="auth-google"
        >
          <span className="auth-google__logo">
            {googleLoading ? <Spinner className="h-[18px] w-[18px] text-[#163832]" /> : <GoogleLogo />}
            <span className="auth-google__dot" aria-hidden="true" />
          </span>
          <span className="auth-google__label">{googleLoading ? 'Connecting to Google…' : 'Continue with Google'}</span>
          <span className="auth-google__arrow" aria-hidden="true"><ArrowRight /></span>
          <span className="auth-google__bar" aria-hidden="true" />
        </button>

        <p className="mt-3.5 flex items-center justify-center gap-1.5 text-center text-[12px] text-[#235347]/80">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#163832]" aria-hidden="true" />
          <span>Secure sign-in. We never see your Google password.</span>
        </p>
        </>}

        {GOOGLE_MODE === 'off' && (
          <AuthNotice tone="error">Google sign-in is turned off for this site.</AuthNotice>
        )}

        {notice && <div className="mt-4"><AuthNotice tone={notice.tone}>{notice.text}</AuthNotice></div>}

        <div className="my-6 flex items-center gap-3 text-[12px] font-medium uppercase tracking-wide text-[#235347]/70" aria-hidden="true">
          <span className="h-px flex-1 bg-[#163832]/15" />
          or use email &amp; password
          <span className="h-px flex-1 bg-[#163832]/15" />
        </div>

        <form onSubmit={(e) => void submitPassword(e)} noValidate className="grid gap-4">
          <AuthField
            id="login-email" label="Email (Gmail)" type="email" inputMode="email" autoComplete="email"
            placeholder="you@gmail.com" value={email} onChange={setEmail} disabled={pwBusy}
          />
          <PasswordField
            id="login-password" label={pwMode === 'signup' ? 'Create a password' : 'Password'}
            autoComplete={pwMode === 'signup' ? 'new-password' : 'current-password'}
            placeholder={pwMode === 'signup' ? 'At least 8 characters' : 'Your password'}
            value={password} onChange={setPassword} disabled={pwBusy}
          />
          {pwNotice && <AuthNotice tone={pwNotice.tone}>{pwNotice.text}</AuthNotice>}
          <button type="submit" disabled={pwBusy} aria-busy={pwBusy} className="auth-primary">
            {pwBusy ? <Spinner className="h-4 w-4" /> : null}
            {pwMode === 'signup' ? 'Create account' : 'Sign in'}
          </button>
          <p className="text-center text-[13px] text-[#235347]">
            {pwMode === 'signin' ? 'New to STORVA?' : 'Already have an account?'}{' '}
            <button
              type="button"
              onClick={() => { setPwMode(pwMode === 'signin' ? 'signup' : 'signin'); setPwNotice(null); }}
              className="font-semibold text-[#163832] underline-offset-2 hover:underline"
            >
              {pwMode === 'signin' ? 'Create an account' : 'Sign in'}
            </button>
          </p>
          <p className="text-center text-[12px] leading-relaxed text-[#235347]/80">
            This is a STORVA password for your email address. It is not your Google password, which STORVA never sees.
          </p>
        </form>
      </div>

      <ul className="mt-6 grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2" aria-label="Why sign in with Google">
        {[{ icon: Lock, label: 'No password to remember' }, { icon: Zap, label: 'One tap to your store' }].map(({ icon: Icon, label }) => (
          <li key={label} className="flex items-center gap-2.5 rounded-xl bg-[#DAF1DE]/55 px-3 py-2.5 text-[12px] font-medium leading-tight text-[#0B2B26] ring-1 ring-[#163832]/10">
            <Icon className="h-4 w-4 shrink-0 text-[#163832]" aria-hidden="true" />
            <span className="min-w-0">{label}</span>
          </li>
        ))}
      </ul>

      <div className="mt-5 rounded-2xl border border-[#163832]/12 bg-[#F4FAF5]/85 px-4 py-3 text-xs text-[#235347]">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#051F20]">Contact us</p>
        <div className="mt-2 flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-1.5">
          <a
            href="mailto:storvaonline@gmail.com"
            className="inline-flex min-h-8 items-center gap-1.5 font-medium text-[#163832] transition-colors hover:text-[#051F20] hover:underline"
          >
            <Mail className="h-3.5 w-3.5 shrink-0 text-[#163832]" aria-hidden="true" />
            <span className="break-all">storvaonline@gmail.com</span>
          </a>
          <a
            href="tel:+918129161124"
            className="inline-flex min-h-8 items-center gap-1.5 font-medium text-[#163832] transition-colors hover:text-[#051F20] hover:underline"
          >
            <Phone className="h-3.5 w-3.5 shrink-0 text-[#163832]" aria-hidden="true" />
            <span>8129161124</span>
          </a>
        </div>
      </div>

      <p className="mt-5 text-center text-[12px] leading-relaxed text-[#235347]/80">
        By continuing, you agree to our{' '}
        <Link to="/terms" className="font-medium text-[#163832] underline-offset-2 hover:underline">Terms</Link>
        {' '}and{' '}
        <Link to="/privacy" className="font-medium text-[#163832] underline-offset-2 hover:underline">Privacy Policy</Link>.
      </p>
    </AuthShell>
  );
}
