import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Copy, Check } from 'lucide-react';
import { AuthNotice, AuthShell, Spinner } from '@/components/auth-shell';
import { supabase } from '@/integrations/supabase/client';
import { AUTH_MESSAGES, friendlyAuthError, readCallbackError } from '@/lib/auth-errors';
import {
  forgetRememberedRedirect,
  readRememberedRedirect,
  safeRedirect,
  takeAdminLoginPending,
  takeOAuthPending,
} from '@/lib/auth-redirect';
import { buildOpenInChromeUrl, detectInAppBrowser, isGoogleDisallowedUserAgentError } from '@/lib/in-app-browser';
import { getOnboardingStatus } from '@/lib/onboarding.functions';
import { pageHead } from '@/lib/storva';

export const Route = createFileRoute('/auth_/callback')({
  ssr: false,
  head: () => pageHead('Signing you in', 'Completing your Google sign-in to STORVA.'),
  component: AuthCallbackPage,
});

function AuthCallbackPage() {
  const navigate = useNavigate();
  const [errorText, setErrorText] = useState<string | null>(null);
  const [showChromeHelp, setShowChromeHelp] = useState(false);
  const [copied, setCopied] = useState(false);
  const handled = useRef(false);

  const inAppInfo =
    typeof navigator !== 'undefined'
      ? detectInAppBrowser(navigator.userAgent)
      : { isInApp: false, appName: null, platform: 'other' as const };
  const currentHref = typeof window !== 'undefined' ? window.location.href : '';
  const openChromeHref = buildOpenInChromeUrl(
    currentHref.replace(/\/auth\/callback.*/, '/login'),
    typeof navigator !== 'undefined' ? navigator.userAgent : '',
  );

  useEffect(() => {
    let active = true;

    async function completeSignIn() {
      if (handled.current) return;
      const { data: userRes, error: userErr } = await supabase.auth.getUser();
      if (!active) return;
      if (userErr || !userRes.user) {
        setErrorText(friendlyAuthError(userErr ?? new Error('session_expired'), 'oauth'));
        return;
      }

      handled.current = true;
      takeOAuthPending();
      const fromAdminLogin = takeAdminLoginPending();
      const remembered = readRememberedRedirect();
      const target = fromAdminLogin ? '/admin' : safeRedirect(remembered, '/dashboard');
      forgetRememberedRedirect();

      if (fromAdminLogin || target === '/admin' || target.startsWith('/admin?')) {
        void navigate({ to: '/admin', replace: true });
        return;
      }

      if (target !== '/dashboard') {
        void navigate({ to: target, replace: true });
        return;
      }

      try {
        const status = await getOnboardingStatus();
        if (!active) return;
        void navigate({ to: status.onboardingCompleted ? '/dashboard' : '/onboarding', replace: true });
      } catch {
        if (!active) return;
        void navigate({ to: '/dashboard', replace: true });
      }
    }

    async function run() {
      const search = window.location.search;
      const hash = window.location.hash;
      const rawError = `${search} ${hash}`;
      const callbackError = readCallbackError(search, hash);

      if (callbackError) {
        if (!active) return;
        setErrorText(callbackError);
        if (isGoogleDisallowedUserAgentError(rawError) || inAppInfo.isInApp) {
          setShowChromeHelp(true);
        }
        return;
      }

      // Let Supabase process #access_token or ?code first, and fall back to explicit exchangeCodeForSession if needed.
      const params = new URLSearchParams(search);
      const code = params.get('code');

      let { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
      if (!sessionData.session && code) {
        const exchanged = await supabase.auth.exchangeCodeForSession(code);
        if (exchanged.error) {
          // Another listener (detectSessionInUrl) may have just consumed the PKCE code; re-check getSession before failing.
          const retry = await supabase.auth.getSession();
          sessionData = retry.data;
          sessionErr = sessionData.session ? null : exchanged.error;
        } else {
          sessionData = exchanged.data;
        }
      }

      if (!active) return;

      if (sessionData.session) {
        await completeSignIn();
        return;
      }

      if (sessionErr) {
        setErrorText(friendlyAuthError(sessionErr, 'oauth'));
        return;
      }

      // Wait briefly for onAuthStateChange (e.g., implicit hash token parsing) before showing an error.
      const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
        if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session) {
          sub.subscription.unsubscribe();
          void completeSignIn();
        }
      });

      const timer = window.setTimeout(async () => {
        sub.subscription.unsubscribe();
        if (!active || handled.current) return;
        const { data: finalSession } = await supabase.auth.getSession();
        if (finalSession.session) {
          await completeSignIn();
        } else {
          setErrorText(AUTH_MESSAGES.googleFailed);
        }
      }, 4000);

      return () => {
        window.clearTimeout(timer);
        sub.subscription.unsubscribe();
      };
    }

    let cleanup: (() => void) | undefined;
    void run().then((fn) => {
      cleanup = fn;
    });

    return () => {
      active = false;
      cleanup?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AuthShell>
      {errorText ? (
        <div className="space-y-4">
          <h1 className="font-serif text-[28px] leading-tight text-[#051F20]">Sign-in needs another try</h1>
          <AuthNotice tone="error">{errorText}</AuthNotice>

          {(showChromeHelp || inAppInfo.isInApp) && (
            <div className="space-y-3 rounded-2xl border border-[#163832]/20 bg-[#DAF1DE]/65 p-4 text-[#051F20]">
              <p className="text-sm font-semibold">Open in Chrome to finish Google sign-in</p>
              <p className="text-xs leading-relaxed text-[#235347]">
                Google blocks sign-in inside {inAppInfo.appName ?? 'in-app'} browsers. Open STORVA in Chrome or Safari.
              </p>
              <div className="flex flex-wrap gap-2">
                <a
                  href={openChromeHref}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#163832] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0B2B26]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open in Chrome
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(currentHref.replace(/\/auth\/callback.*/, '/login'));
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 2000);
                    } catch {
                      /* ignore */
                    }
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#163832]/25 bg-white px-3.5 py-2 text-xs font-semibold text-[#163832]"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Link copied' : 'Copy link'}
                </button>
              </div>
            </div>
          )}

          <Link to="/login" className="auth-primary inline-flex w-full items-center justify-center">
            Back to sign in
          </Link>
        </div>
      ) : (
        <div className="py-8 text-center" role="status">
          <Spinner className="mx-auto h-7 w-7 text-[#163832]" />
          <h1 className="mt-5 font-serif text-[28px] leading-tight text-[#051F20]">Signing you in…</h1>
          <p className="mt-2 text-sm text-[#235347]">Taking you into your STORVA workspace automatically.</p>
        </div>
      )}
    </AuthShell>
  );
}
