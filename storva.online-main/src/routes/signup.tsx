import { Link, createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MailCheck } from 'lucide-react';
import { pageHead } from '@/lib/storva';
import { postAuthRouteFor } from '@/lib/auth-guard';
import { supabase } from '@/integrations/supabase/client';
import { AUTH_MESSAGES, friendlyAuthError } from '@/lib/auth-errors';
import { EMAIL_LOGIN_ENABLED, GOOGLE_MODE, SUPABASE_CONFIGURED } from '@/lib/auth-config';
import { loginReturnUrl } from '@/lib/auth-redirect';
import { isMobileVerified } from '@/lib/mobile-verification';
import { AuthField, AuthNotice, AuthShell, PasswordField, Spinner } from '@/components/auth-shell';
import { MobileOtpAuth } from '@/components/mobile-otp-auth';

export const Route = createFileRoute('/signup')({
  beforeLoad: async () => {
    if (typeof window === 'undefined') return;
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) return;
    const { data: userData } = await supabase.auth.getUser();
    const next = postAuthRouteFor({ user: userData.user });
    if (next) throw redirect({ ...next, replace: true });
  },
  head: () => pageHead('Create your STORVA account', 'Create a STORVA account with your name, email and a password to start managing your store.'),
  component: Signup,
});

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
    </svg>
  );
}

function Signup() {
  const navigate = useNavigate();
  const [method, setMethod] = useState<'email' | 'mobile'>('email');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const leaving = useRef(false);

  function continueToStore(user?: { phone?: string | null; phone_confirmed_at?: string | null } | null) {
    if (leaving.current) return;
    leaving.current = true;
    if (user && !isMobileVerified(user)) {
      void navigate({ to: '/verify-mobile', search: { redirect: '/dashboard' }, replace: true });
      return;
    }
    void navigate({ to: '/dashboard', replace: true });
  }

  // Someone who is already signed in has no reason to register again (including on browser Back navigation).
  useEffect(() => {
    let active = true;
    const checkSession = () => {
      supabase.auth.getSession()
        .then(async ({ data }) => {
          if (!active || !data.session) return;
          const { data: found } = await supabase.auth.getUser();
          if (active && found.user) continueToStore(found.user);
        })
        .catch(() => { /* offline: leave the form visible */ });
    };
    checkSession();
    const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session && active) checkSession();
    });
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        leaving.current = false;
        checkSession();
      }
    };
    window.addEventListener('pageshow', onPageShow);
    return () => {
      active = false;
      authSub.subscription.unsubscribe();
      window.removeEventListener('pageshow', onPageShow);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const name = fullName.trim().replace(/\s+/g, ' ');
    const address = email.trim();
    if (name.length < 2) { setNotice({ tone: 'error', text: 'Enter your full name.' }); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { setNotice({ tone: 'error', text: 'Enter a valid email address.' }); return; }
    if (password.length < 8) { setNotice({ tone: 'error', text: 'Use a password with at least 8 characters.' }); return; }
    if (password !== confirm) { setNotice({ tone: 'error', text: 'The two passwords don’t match.' }); return; }
    if (!SUPABASE_CONFIGURED) { setNotice({ tone: 'error', text: AUTH_MESSAGES.notConfigured }); return; }
    setBusy(true);
    setNotice(null);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: address,
        password,
        options: { data: { full_name: name }, emailRedirectTo: loginReturnUrl(window.location.origin) },
      });
      if (error) { setNotice({ tone: 'error', text: friendlyAuthError(error) }); return; }
      // For an address that is already registered the backend answers with a user that has no identities (and no error).
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setNotice({ tone: 'error', text: AUTH_MESSAGES.accountExists });
        return;
      }
      if (data.session) { continueToStore(data.user); return; }
      setSentTo(address); // email confirmation is on: the link in the email finishes sign-up
    } catch (err) {
      setNotice({ tone: 'error', text: friendlyAuthError(err) });
    } finally {
      setBusy(false);
    }
  }

  async function signUpWithGoogle() {
    if (googleBusy || busy) return;
    if (!SUPABASE_CONFIGURED) {
      setNotice({ tone: 'error', text: AUTH_MESSAGES.notConfigured });
      return;
    }
    setNotice(null);
    setGoogleBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/login` },
      });
      if (error) {
        setNotice({ tone: 'error', text: friendlyAuthError(error, 'oauth') });
        setGoogleBusy(false);
      }
    } catch (err) {
      setNotice({ tone: 'error', text: friendlyAuthError(err, 'oauth') });
      setGoogleBusy(false);
    }
  }

  if (sentTo) {
    return (
      <AuthShell>
        <div className="py-4 text-center" role="status">
          <span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-[#DAF1DE] text-[#163832]">
            <MailCheck className="h-7 w-7" aria-hidden="true" />
          </span>
          <h1 className="font-serif text-[32px] leading-tight font-normal text-[#051F20]">Check your inbox</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-[#235347]">
            We sent a confirmation link to <span className="font-semibold text-[#051F20]">{sentTo}</span>. Open it to finish creating your account, then log in.
          </p>
          <Link to="/login" className="auth-primary mt-6 no-underline">Back to login</Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div className="text-center sm:text-left">
        <h1 className="font-serif text-[34px] leading-[1.08] tracking-tight text-[#051F20] font-normal sm:text-[38px]">
          Create your <span className="italic text-[#163832]">STORVA</span> account
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-[#235347]">
          Sign up with Google, email and password, or mobile OTP to set up your store.
        </p>
      </div>

      {GOOGLE_MODE !== 'off' && (
        <div className="mt-6">
          <button
            type="button"
            onClick={() => void signUpWithGoogle()}
            disabled={googleBusy || busy}
            className="auth-google"
          >
            <span className="auth-google__logo">
              <GoogleMark />
              <span className="auth-google__dot" aria-hidden="true" />
            </span>
            <span>{googleBusy ? 'Connecting to Google…' : 'Continue with Google'}</span>
            <span aria-hidden="true" />
          </button>
          <div className="auth-divider" role="separator" aria-hidden="true">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#235347]/60">or</span>
          </div>
        </div>
      )}

      {EMAIL_LOGIN_ENABLED && (
        <div
          role="tablist"
          aria-label="Sign-up method"
          className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-[#8EB69B]/35 bg-[#DAF1DE]/45 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={method === 'email'}
            onClick={() => { setMethod('email'); setNotice(null); }}
            className={`cursor-pointer rounded-lg py-2 text-[13px] font-semibold transition ${
              method === 'email'
                ? 'bg-white text-[#051F20] shadow-sm ring-1 ring-[#163832]/12'
                : 'text-[#235347] hover:text-[#051F20]'
            }`}
          >
            Email &amp; password
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={method === 'mobile'}
            onClick={() => { setMethod('mobile'); setNotice(null); }}
            className={`cursor-pointer rounded-lg py-2 text-[13px] font-semibold transition ${
              method === 'mobile'
                ? 'bg-white text-[#051F20] shadow-sm ring-1 ring-[#163832]/12'
                : 'text-[#235347] hover:text-[#051F20]'
            }`}
          >
            Mobile OTP
          </button>
        </div>
      )}

      {method === 'mobile' || !EMAIL_LOGIN_ENABLED ? (
        <div className="mt-5">
          <MobileOtpAuth mode="signup" onSuccess={() => continueToStore()} />
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="mt-5 grid gap-4">
          <AuthField id="signup-name" label="Full name" autoComplete="name" placeholder="Your full name" value={fullName} onChange={setFullName} disabled={busy} maxLength={80} />
          <AuthField id="signup-email" label="Email address" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={setEmail} disabled={busy} />
          <PasswordField id="signup-password" label="Password" autoComplete="new-password" placeholder="At least 8 characters" value={password} onChange={setPassword} disabled={busy} />
          <PasswordField id="signup-confirm" label="Confirm password" autoComplete="new-password" placeholder="Re-enter your password" value={confirm} onChange={setConfirm} disabled={busy} />
          {notice && <AuthNotice tone={notice.tone}>{notice.text}</AuthNotice>}
                  {notice?.text === AUTH_MESSAGES.accountExists && (
            <p className="text-center text-[14px]">
              <Link to="/login" className="font-semibold text-[#163832] underline-offset-2 hover:underline">Go to login (Google or password)</Link>
            </p>
          )}
          <button type="submit" disabled={busy} aria-busy={busy} className="auth-primary">
            {busy && <Spinner className="h-4 w-4" />}
            {busy ? 'Creating account…' : 'Create Account'}
          </button>
        </form>
      )}

      <p className="mt-5 text-center text-[14px] text-[#235347]">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-[#163832] underline-offset-2 hover:underline">Login</Link>
      </p>
      <p className="mt-4 text-center text-[12px] leading-relaxed text-[#235347]/80">
        By creating an account, you agree to our{' '}
        <Link to="/terms" className="font-medium text-[#163832] underline-offset-2 hover:underline">Terms</Link>
        {' '}and{' '}
        <Link to="/privacy" className="font-medium text-[#163832] underline-offset-2 hover:underline">Privacy Policy</Link>.
      </p>
    </AuthShell>
  );
}
