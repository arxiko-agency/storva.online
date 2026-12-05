import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useState, type FormEvent } from 'react';
import { pageHead } from '@/lib/storva';
import { friendlyAuthError } from '@/lib/auth-errors';
import { supabase } from '@/integrations/supabase/client';
import { AuthNotice, AuthShell, PasswordField, Spinner } from '@/components/auth-shell';

export const Route = createFileRoute('/reset-password')({
  head: () => pageHead('Choose a new password', 'Set a new password for your STORVA account.'),
  component: ResetPassword,
});

function ResetPassword() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

  useEffect(() => {
    // An expired or already-used recovery link comes back with an error instead of a session.
    const p = new URLSearchParams(window.location.hash.replace(/^#/, '') || window.location.search);
    if (p.get('error')) {
      setFailed(true);
      setNotice({ tone: 'error', text: 'This reset link has expired or was already used. Please request a new one.' });
      return;
    }
    let active = true;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (active && (event === 'PASSWORD_RECOVERY' || session)) setReady(true);
    });
    supabase.auth.getSession().then(({ data: s }) => { if (active && s.session) setReady(true); });
    // No session after a few seconds: stop "verifying" forever and show the help text instead.
    const timer = window.setTimeout(() => { if (active) setFailed(true); }, 6000);
    return () => { active = false; window.clearTimeout(timer); data.subscription.unsubscribe(); };
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (password.length < 8) { setNotice({ tone: 'error', text: 'Choose a password with at least 8 characters.' }); return; }
    if (password !== confirm) { setNotice({ tone: 'error', text: 'The two passwords don’t match.' }); return; }
    setBusy(true);
    setNotice(null);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) { setNotice({ tone: 'error', text: friendlyAuthError(error) }); return; }
      void navigate({ to: '/dashboard', replace: true });
    } catch (err) {
      setNotice({ tone: 'error', text: friendlyAuthError(err) });
    } finally {
      setBusy(false);
    }
  }

  const subtitle = ready
    ? 'Enter a new password for your STORVA account.'
    : failed
      ? 'We couldn’t verify a password reset link.'
      : 'Verifying your reset link…';

  return (
    <AuthShell backTo="/">
      <div className="text-center sm:text-left">
        <h1 className="font-serif text-[34px] leading-[1.08] tracking-tight text-[#051F20] font-normal sm:text-[38px]">
          Choose a new <span className="italic text-[#163832]">password</span>
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-[#235347]">{subtitle}</p>
      </div>

      {ready ? (
        <form onSubmit={onSubmit} noValidate className="mt-7 grid gap-4">
          <PasswordField id="reset-new-password" label="New password" autoComplete="new-password" placeholder="At least 8 characters" value={password} onChange={setPassword} disabled={busy} />
          <PasswordField id="reset-confirm-password" label="Confirm new password" autoComplete="new-password" placeholder="Re-enter your password" value={confirm} onChange={setConfirm} disabled={busy} />
          {notice && <AuthNotice tone={notice.tone}>{notice.text}</AuthNotice>}
          <button type="submit" disabled={busy} aria-busy={busy} className="auth-primary">
            {busy && <Spinner className="h-4 w-4" />}
            {busy ? 'Saving…' : 'Save new password'}
          </button>
        </form>
      ) : (
        <div className="mt-7 grid gap-4">
          {notice && <AuthNotice tone={notice.tone}>{notice.text}</AuthNotice>}
          {failed && (
            <p className="text-[13px] leading-relaxed text-[#1F2A24]/65">
              Open this page from the reset link in your email. Reset links expire after 1 hour, and each link works once.
            </p>
          )}
          {!failed && <div className="flex justify-center py-2"><Spinner className="h-5 w-5 text-[#163832]" /></div>}
          <Link to="/login" className="auth-primary no-underline">Back to login</Link>
        </div>
      )}

      <p className="mt-5 text-center text-[14px] text-[#235347]">
        Remembered it?{' '}
        <Link to="/login" className="font-semibold text-[#163832] underline-offset-2 hover:underline">Log in</Link>
      </p>
    </AuthShell>
  );
}
