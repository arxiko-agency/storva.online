import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { supabase } from '@/integrations/supabase/client';
import { AUTH_MESSAGES, friendlyAuthError } from '@/lib/auth-errors';
import { SUPABASE_CONFIGURED } from '@/lib/auth-config';
import { AuthField, AuthNotice, PasswordField, Spinner } from '@/components/auth-shell';
import { MobileOtpAuth } from '@/components/mobile-otp-auth';

type Mode = 'signin' | 'forgot';
type Method = 'email' | 'mobile';
type Notice = { tone: 'info' | 'error' | 'success'; text: string } | null;

export function EmailLogin({ alternative }: { alternative?: ReactNode } = {}) {
  const [method, setMethod] = useState<Method>('email');
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  function switchMode(next: Mode) {
    setNotice(null);
    setMode(next);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { setNotice({ tone: 'error', text: 'Enter a valid email address.' }); return; }
    if (mode === 'signin' && password.length === 0) { setNotice({ tone: 'error', text: 'Enter your password.' }); return; }
    if (!SUPABASE_CONFIGURED) { setNotice({ tone: 'error', text: AUTH_MESSAGES.notConfigured }); return; }
    setBusy(true);
    setNotice(null);
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email: address, password });
        if (error) setNotice({ tone: 'error', text: friendlyAuthError(error) });
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(address, { redirectTo: `${window.location.origin}/reset-password` });
        if (error && /rate|too many|network|fetch/i.test(`${error.message} ${(error as { code?: string }).code ?? ''}`)) setNotice({ tone: 'error', text: friendlyAuthError(error) });
        else setNotice({ tone: 'success', text: 'If an account exists for that email, a password reset link is on its way.' });
      }
    } catch (err) {
      setNotice({ tone: 'error', text: friendlyAuthError(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="email-login-title">
      <h2 id="email-login-title" className={mode === 'forgot' ? 'mt-5 text-base font-semibold text-[#051F20]' : 'sr-only'}>
        {mode === 'forgot' ? 'Reset your password' : method === 'mobile' ? 'Log in with mobile OTP' : 'Log in with email'}
      </h2>
      {mode === 'signin' && (
        <div
          role="tablist"
          aria-label="Sign-in method"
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
      {mode === 'forgot' && (
        <p className="mt-1 text-[13px] leading-relaxed text-[#235347]">Enter your email and we’ll send you a link to choose a new password.</p>
      )}
      {mode === 'signin' && method === 'mobile' ? (
        <div className="mt-5">
          <MobileOtpAuth mode="signin" />
        </div>
      ) : (
        <>
          <form onSubmit={submit} noValidate className="mt-5 grid gap-4">
            <AuthField
              id="login-email" label="Email address" type="email" inputMode="email" autoComplete="email"
              placeholder="you@example.com" value={email} onChange={setEmail} disabled={busy}
            />
            {mode === 'signin' && (
              <div>
                <PasswordField
                  id="login-password" label="Password" autoComplete="current-password"
                  placeholder="Your password" value={password} onChange={setPassword} disabled={busy}
                />
                <div className="mt-1.5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="inline-flex min-h-[36px] items-center text-[13px] font-medium text-[#163832] underline-offset-2 hover:underline focus:outline-none focus-visible:underline"
                  >
                    Forgot password?
                  </button>
                </div>
              </div>
            )}
            <button type="submit" disabled={busy} aria-busy={busy} className="auth-primary">
              {busy && <Spinner className="h-4 w-4" />}
              {mode === 'signin' ? (busy ? 'Logging in…' : 'Login') : (busy ? 'Sending…' : 'Send reset link')}
            </button>
          </form>
          {notice && <div className="mt-4"><AuthNotice tone={notice.tone}>{notice.text}</AuthNotice></div>}
        </>
      )}
      {mode === 'signin' && alternative && (
        <>
          <div className="auth-divider" role="separator" aria-hidden="true">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#235347]/60">or</span>
          </div>
          {alternative}
        </>
      )}
      <p className="mt-5 text-center text-[14px] text-[#235347]">
        {mode === 'signin' ? (
          <>
            Don’t have an account?{' '}
            <Link to="/signup" className="font-semibold text-[#163832] underline-offset-2 hover:underline">Create Account</Link>
          </>
        ) : (
          <button type="button" onClick={() => switchMode('signin')} className="inline-flex min-h-[36px] items-center font-semibold text-[#163832] underline-offset-2 hover:underline">
            Back to login
          </button>
        )}
      </p>
    </section>
  );
}
      
