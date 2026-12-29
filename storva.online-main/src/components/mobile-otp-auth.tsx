import { useCallback, useContext, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeft, ChevronDown } from 'lucide-react';
import { OTPInputContext, REGEXP_ONLY_DIGITS } from 'input-otp';
import { supabase } from '@/integrations/supabase/client';
import { SUPABASE_CONFIGURED } from '@/lib/auth-config';
import { AUTH_MESSAGES } from '@/lib/auth-errors';
import {
  COUNTRIES,
  DEFAULT_COUNTRY,
  OTP_LENGTH,
  RESEND_SECONDS,
  countryByIso,
  formatCountdown,
  friendlyOtpError,
  maskMobile,
  secondsLeft,
  validateMobile,
  type Country,
} from '@/lib/mobile-verification';
import { AuthField, AuthNotice, Spinner, authPrimaryButtonClass } from '@/components/auth-shell';
import { InputOTP } from '@/components/ui/input-otp';

type Step = 'phone' | 'code';
type Notice = { tone: 'info' | 'error' | 'success'; text: string } | null;

function OtpSlot({ index }: { index: number }) {
  const { slots } = useContext(OTPInputContext);
  const slot = slots[index];
  const active = slot?.isActive ?? false;
  const char = slot?.char ?? null;
  const caret = slot?.hasFakeCaret ?? false;
  return (
    <div
      className="auth-otp__slot"
      data-active={active ? 'true' : undefined}
      data-filled={char ? 'true' : undefined}
    >
      {char}
      {caret && (
        <span aria-hidden="true" className="pointer-events-none h-5 w-0.5 animate-caret-blink bg-[#163832]" />
      )}
    </div>
  );
}

export function MobileOtpAuth({
  mode = 'signin',
  onSuccess,
}: {
  mode?: 'signin' | 'signup';
  onSuccess?: () => void;
}) {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('phone');
  const [fullName, setFullName] = useState('');
  const [country, setCountry] = useState<Country>(DEFAULT_COUNTRY);
  const [national, setNational] = useState('');
  const [e164, setE164] = useState('');
  const [code, setCode] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const verifyingRef = useRef(false);

  useEffect(() => {
    if (resendAt <= Date.now()) return;
    setNow(Date.now());
    const id = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= resendAt) window.clearInterval(id);
    }, 1000);
    return () => window.clearInterval(id);
  }, [resendAt]);

  const remaining = secondsLeft(resendAt, now);

  async function sendOtp(e: FormEvent) {
    e.preventDefault();
    if (sending) return;
    setNotice(null);
    const check = validateMobile(country, national);
    if (!check.ok) {
      setPhoneError(check.error);
      return;
    }
    if (!SUPABASE_CONFIGURED) {
      setNotice({ tone: 'error', text: AUTH_MESSAGES.notConfigured });
      return;
    }

    setPhoneError(null);
    setSending(true);
    try {
      const cleanName = fullName.trim();
      const { error } = await supabase.auth.signInWithOtp({
        phone: check.e164,
        options: {
          shouldCreateUser: true,
          ...(mode === 'signup' && cleanName ? { data: { full_name: cleanName } } : {}),
        },
      });
      if (error) {
        setNotice({ tone: 'error', text: friendlyOtpError(error) });
        return;
      }
      setE164(check.e164);
      setNational(check.national);
      setCode('');
      const target = Date.now() + RESEND_SECONDS * 1000;
      setNow(Date.now());
      setResendAt(target);
      setStep('code');
    } catch (err) {
      setNotice({ tone: 'error', text: friendlyOtpError(err) });
    } finally {
      setSending(false);
    }
  }

  async function resendOtp() {
    if (resending || remaining > 0 || !e164) return;
    if (!SUPABASE_CONFIGURED) {
      setNotice({ tone: 'error', text: AUTH_MESSAGES.notConfigured });
      return;
    }
    setResending(true);
    setNotice(null);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        phone: e164,
        options: { shouldCreateUser: true },
      });
      if (error) {
        setNotice({ tone: 'error', text: friendlyOtpError(error) });
        return;
      }
      setCode('');
      const target = Date.now() + RESEND_SECONDS * 1000;
      setNow(Date.now());
      setResendAt(target);
      setNotice({ tone: 'info', text: `A new code is on its way to ${maskMobile(e164)}.` });
    } catch (err) {
      setNotice({ tone: 'error', text: friendlyOtpError(err) });
    } finally {
      setResending(false);
    }
  }

  const verifyOtp = useCallback(
    async (token: string) => {
      if (verifyingRef.current || token.length !== OTP_LENGTH || !e164) return;
      if (!SUPABASE_CONFIGURED) {
        setNotice({ tone: 'error', text: AUTH_MESSAGES.notConfigured });
        return;
      }
      verifyingRef.current = true;
      setVerifying(true);
      setNotice(null);
      try {
        const { data, error } = await supabase.auth.verifyOtp({
          phone: e164,
          token,
          type: 'sms',
        });
        if (error || !data.session) {
          setCode('');
          setNotice({ tone: 'error', text: friendlyOtpError(error) });
          return;
        }
        if (onSuccess) {
          onSuccess();
        } else {
          void navigate({ to: '/dashboard', replace: true });
        }
      } catch (err) {
        setCode('');
        setNotice({ tone: 'error', text: friendlyOtpError(err) });
      } finally {
        verifyingRef.current = false;
        setVerifying(false);
      }
    },
    [e164, navigate, onSuccess],
  );

  function changeNumber() {
    setStep('phone');
    setCode('');
    setNotice(null);
    setResendAt(0);
  }

  if (step === 'code') {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-[#8EB69B]/35 bg-[#DAF1DE]/45 px-3.5 py-2.5 text-[13px] text-[#051F20]">
          Enter the 6-digit SMS code sent to <span className="font-semibold">{maskMobile(e164)}</span>
        </div>

        <div>
          <label htmlFor="mobile-auth-otp" className="sr-only">
            One-time code
          </label>
          <InputOTP
            id="mobile-auth-otp"
            maxLength={OTP_LENGTH}
            value={code}
            onChange={(value) => {
              setCode(value);
              if (notice?.tone === 'error') setNotice(null);
            }}
            onComplete={(value) => void verifyOtp(value)}
            pattern={REGEXP_ONLY_DIGITS}
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            disabled={verifying}
            containerClassName="w-full"
          >
            <div className="auth-otp" data-error={notice?.tone === 'error' ? 'true' : undefined}>
              {Array.from({ length: OTP_LENGTH }, (_, i) => (
                <OtpSlot key={i} index={i} />
              ))}
            </div>
          </InputOTP>
        </div>

        {notice && <AuthNotice tone={notice.tone}>{notice.text}</AuthNotice>}

        <button
          type="button"
          onClick={() => void verifyOtp(code)}
          disabled={verifying || code.length !== OTP_LENGTH}
          className={authPrimaryButtonClass}
        >
          {verifying ? (
            <span className="inline-flex items-center gap-2">
              <Spinner className="h-4 w-4" />
              Verifying…
            </span>
          ) : mode === 'signup' ? (
            'Verify & Create Account'
          ) : (
            'Verify & Login'
          )}
        </button>

        <div className="flex flex-wrap items-center justify-between gap-x-4 text-[13px]">
          <button
            type="button"
            onClick={changeNumber}
            disabled={verifying}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 text-[#235347] hover:text-[#051F20] focus:outline-none focus-visible:underline disabled:opacity-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Change number
          </button>

          {remaining > 0 ? (
            <span className="text-[#235347]" aria-live="polite">
              Resend in <span className="font-semibold tabular-nums text-[#051F20]">{formatCountdown(remaining)}</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => void resendOtp()}
              disabled={resending || verifying}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 font-semibold text-[#163832] hover:underline focus:outline-none focus-visible:underline disabled:opacity-50"
            >
              {resending && <Spinner className="h-3.5 w-3.5" />}
              {resending ? 'Sending…' : 'Resend OTP'}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void sendOtp(e)} noValidate className="grid gap-4">
      {mode === 'signup' && (
        <AuthField
          id="mobile-signup-name"
          label="Full name (optional)"
          autoComplete="name"
          placeholder="Your full name"
          value={fullName}
          onChange={setFullName}
          disabled={sending}
          maxLength={80}
        />
      )}

      <div className="space-y-1.5">
        <label htmlFor="mobile-auth-number" className="text-[13px] font-medium text-[#0B2B26]">
          Mobile number
        </label>
        <div className="auth-phone" data-invalid={phoneError ? 'true' : undefined}>
          <div className="auth-phone__country">
            <div
              className="flex h-[52px] items-center justify-between gap-1 px-3 text-[15px] font-semibold text-[#051F20]"
              aria-hidden="true"
            >
              <span className="flex items-center gap-1.5">
                <span className="text-lg leading-none">{country.flag}</span>+{country.dial}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-[#235347]/65" />
            </div>
            <select
              aria-label="Country code"
              value={country.iso}
              disabled={sending}
              onChange={(e) => {
                setCountry(countryByIso(e.target.value));
                setPhoneError(null);
              }}
              className="absolute inset-0 h-full w-full cursor-pointer rounded-l-[13px] text-base opacity-0 disabled:cursor-not-allowed"
            >
              {COUNTRIES.map((c) => (
                <option key={c.iso} value={c.iso}>
                  {c.flag} {c.name} (+{c.dial})
                </option>
              ))}
            </select>
          </div>
          <input
            id="mobile-auth-number"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder={country.example}
            maxLength={20}
            value={national}
            disabled={sending}
            aria-invalid={phoneError ? true : undefined}
            aria-describedby={phoneError ? 'mobile-auth-error' : 'mobile-auth-hint'}
            onChange={(e) => {
              setNational(e.target.value.replace(/[^\d\s\-().+]/g, ''));
              if (phoneError) setPhoneError(null);
            }}
            className="auth-phone__input"
          />
        </div>
        {phoneError ? (
          <p id="mobile-auth-error" role="alert" className="text-xs font-medium text-rose-700">
            {phoneError}
          </p>
        ) : (
          <p id="mobile-auth-hint" className="text-xs text-[#235347]/75">
            We’ll send a 6-digit verification code to sign you in instantly.
          </p>
        )}
      </div>

      {notice && <AuthNotice tone={notice.tone}>{notice.text}</AuthNotice>}

      <button type="submit" disabled={sending} aria-busy={sending} className={authPrimaryButtonClass}>
        {sending && <Spinner className="h-4 w-4" />}
        {sending ? 'Sending code…' : 'Send OTP'}
      </button>
    </form>
  );
}
