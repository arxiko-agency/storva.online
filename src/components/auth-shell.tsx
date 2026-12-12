import { useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import storvaMarkWhite from '@/assets/storva-mark-white.png';
import { AlertCircle, ArrowLeft, CheckCircle2, Check, Eye, EyeOff, TrendingUp } from 'lucide-react';

/**
 * Shared frame for the sign-in pages (login, signup, mobile verification).
 * Deep forest / emerald / mint gradient page (.auth-bg), frosted-glass form card (.auth-glass).
 */

export const AUTH_INK = '#051F20'; // darkest forest ink
export const AUTH_GREEN = '#163832'; // primary dark green

export const authInputClass =
  'w-full h-12 px-4 rounded-xl border border-[#8EB69B]/45 bg-white text-[#051F20] text-base placeholder:text-[#235347]/45 ' +
  'focus:outline-none focus:border-[#163832] focus:ring-4 focus:ring-[#8EB69B]/25 transition-all duration-200 disabled:opacity-60';

/** Premium green action button; the styling lives in styles.css (.auth-primary). */
export const authPrimaryButtonClass = 'auth-primary';

export function Spinner({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
    </svg>
  );
}

const labelClass = 'text-[13px] font-medium text-[#0B2B26]';

type FieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
};

/** Labelled text/email input in the shared auth style. */
export function AuthField({ type = 'text', inputMode, ...f }: FieldProps & { type?: 'text' | 'email'; inputMode?: 'text' | 'email' }) {
  return (
    <div>
      <label htmlFor={f.id} className={labelClass}>{f.label}</label>
      <input
        id={f.id}
        name={f.id}
        type={type}
        inputMode={inputMode}
        autoComplete={f.autoComplete}
        placeholder={f.placeholder}
        disabled={f.disabled}
        maxLength={f.maxLength}
        value={f.value}
        onChange={e => f.onChange(e.target.value)}
        autoCapitalize={type === 'email' ? 'none' : undefined}
        spellCheck={false}
        className={`${authInputClass} mt-1`}
      />
    </div>
  );
}

/** Password input with a Show / Hide toggle. */
export function PasswordField(f: FieldProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={f.id} className={labelClass}>{f.label}</label>
      <div className="relative mt-1">
        <input
          id={f.id}
          name={f.id}
          type={visible ? 'text' : 'password'}
          autoComplete={f.autoComplete}
          placeholder={f.placeholder}
          disabled={f.disabled}
          maxLength={f.maxLength}
          value={f.value}
          onChange={e => f.onChange(e.target.value)}
          autoCapitalize="none"
          spellCheck={false}
          className={authInputClass}
          style={{ paddingRight: 52 }}
        />
        <button
          type="button"
          onClick={() => setVisible(v => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-[#235347]/70 transition-colors hover:text-[#051F20] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163832]/30"
        >
          {visible ? <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" /> : <Eye className="h-[18px] w-[18px]" aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}

export function AuthNotice({ tone, children }: { tone: 'info' | 'error' | 'success'; children: ReactNode }) {
  const styles =
    tone === 'error'
      ? 'bg-rose-50 border-rose-200 text-rose-800'
      : 'bg-[#DAF1DE]/70 border-[#163832]/20 text-[#051F20]';
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`p-3.5 rounded-xl text-[13px] leading-relaxed flex items-start gap-2.5 border ${styles}`}>
      {tone === 'error'
        ? <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
        : <CheckCircle2 className="w-4 h-4 text-[#163832] shrink-0 mt-0.5" aria-hidden="true" />}
      <div className="flex-1 font-medium">{children}</div>
    </div>
  );
}

function BrandLockup({ light = false }: { light?: boolean }) {
  return (
    <Link to="/landing" aria-label="STORVA home" className="inline-flex items-center gap-2.5 focus:outline-none">
      <span
        className={`inline-flex items-center justify-center ${
          light ? 'size-10 rounded-xl bg-white/15 p-1.5 ring-1 ring-[#DAF1DE]/25' : 'size-10 rounded-xl bg-[#163832] p-1.5 shadow-sm'
        }`}
      >
        <img
          src={storvaMarkWhite}
          alt="STORVA"
          width={512}
          height={512}
          draggable={false}
          decoding="async"
          className="h-full w-full select-none object-contain"
        />
      </span>
      <span className={`font-display text-lg font-extrabold tracking-tight ${light ? 'text-white' : 'text-[#051F20]'}`}>
        STORVA
      </span>
    </Link>
  );
}

const POINTS = [
  'Products, orders and customers in one calm workspace',
  'Online payments, shipping and WhatsApp built in',
  'A storefront that looks as good as your brand',
];

function BrandPanel() {
  return (
    <aside
      className="relative hidden lg:flex flex-col justify-between overflow-hidden rounded-[28px] p-11 xl:p-14 text-white
                 bg-[linear-gradient(155deg,#163832_0%,#0B2B26_52%,#051F20_100%)] ring-1 ring-[#8EB69B]/25 shadow-[0_30px_70px_-30px_rgba(5,31,32,0.85)]"
    >
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -top-24 -right-24 h-[360px] w-[360px] rounded-full bg-[#235347]/45 blur-[90px]" />
        <div className="absolute -bottom-28 -left-20 h-[320px] w-[320px] rounded-full bg-[#8EB69B]/16 blur-[90px]" />
        <div className="absolute inset-0 opacity-[0.07] [background-image:linear-gradient(#DAF1DE_1px,transparent_1px),linear-gradient(90deg,#DAF1DE_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_70%_60%_at_30%_30%,#000,transparent)]" />
        <div className="absolute right-[-180px] top-1/2 h-[520px] w-[520px] -translate-y-1/2 rounded-full border border-[#8EB69B]/15" />
        <div className="absolute right-[-260px] top-1/2 h-[700px] w-[700px] -translate-y-1/2 rounded-full border border-[#8EB69B]/10" />
      </div>

      <div className="relative">
        <BrandLockup light />
      </div>

      <div className="relative max-w-[460px]">
        <p className="text-[11px] font-semibold tracking-[0.18em] text-[#8EB69B]">FOR MODERN MERCHANTS</p>
        <h2 className="mt-4 font-serif text-[46px] xl:text-[54px] leading-[1.04] tracking-tight text-white">
          Run your store <span className="italic text-[#DAF1DE]">beautifully.</span>
        </h2>
        <ul className="mt-8 space-y-3.5">
          {POINTS.map(text => (
            <li key={text} className="flex items-start gap-3 text-[15px] leading-snug text-[#DAF1DE]/85">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#235347]/75 ring-1 ring-[#8EB69B]/35">
                <Check className="h-3 w-3 text-[#DAF1DE]" strokeWidth={3} />
              </span>
              {text}
            </li>
          ))}
        </ul>
      </div>

      <div className="relative" aria-hidden="true">
        <div className="max-w-[340px] rounded-2xl border border-[#8EB69B]/25 bg-[#163832]/55 p-5 backdrop-blur-md shadow-[0_20px_40px_-20px_rgba(0,0,0,0.5)]">
          <div className="flex items-center justify-between text-[11px] text-[#8EB69B]">
            <span>Sample preview</span>
            <span className="inline-flex items-center gap-1 text-[#DAF1DE]"><TrendingUp className="h-3 w-3" /> Today</span>
          </div>
          <div className="mt-3 flex items-end gap-1.5">
            {[38, 52, 44, 66, 58, 82, 74].map((h, i) => (
              <span key={i} className="flex-1 rounded-md bg-gradient-to-t from-[#235347] to-[#DAF1DE]" style={{ height: `${h * 0.62}px` }} />
            ))}
          </div>
          <div className="mt-3 h-1.5 w-2/3 rounded-full bg-[#8EB69B]/30" />
          <div className="mt-2 h-1.5 w-1/3 rounded-full bg-[#8EB69B]/20" />
        </div>
      </div>
    </aside>
  );
}

export function AuthShell({ children, backTo = '/landing' }: { children: ReactNode; backTo?: '/landing' }) {
  return (
    <main className="auth-bg min-h-[100dvh] w-full text-[#051F20] selection:bg-[#DAF1DE] selection:text-[#051F20]">
      <div className="mx-auto grid min-h-[100dvh] max-w-[1400px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)] gap-0 lg:gap-6 lg:p-5">
        <BrandPanel />

        <section className="relative flex min-h-[100dvh] flex-col px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-8 lg:min-h-0 lg:px-10">
          <div className="pointer-events-none absolute inset-0 -z-0 overflow-hidden" aria-hidden="true">
            <div className="auth-glow absolute left-1/2 top-1/2 h-[420px] w-[620px] max-w-[140%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#8EB69B]/25 blur-[110px]" />
          </div>

          <header className="relative z-10 flex items-center justify-between">
            <Link
              to={backTo}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium text-[#DAF1DE]/85 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus:ring-2 focus:ring-[#8EB69B]/40"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to home
            </Link>
            <div className="lg:hidden"><BrandLockup light /></div>
          </header>

          <div className="relative z-10 flex flex-1 items-center justify-center py-8">
            <div className="auth-glass w-full max-w-[460px] rounded-3xl p-5 animate-in fade-in-50 slide-in-from-bottom-2 duration-500 min-[400px]:p-7 sm:p-9">
              {children}
            </div>
          </div>

          <footer className="relative z-10 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs text-[#DAF1DE]/70">
            <span>© 2026 STORVA</span>
            <Link to="/terms" className="inline-flex min-h-[44px] items-center px-1 hover:text-white hover:underline">Terms of Service</Link>
            <Link to="/privacy" className="inline-flex min-h-[44px] items-center px-1 hover:text-white hover:underline">Privacy Policy</Link>
          </footer>
        </section>
      </div>
    </main>
  );
}
