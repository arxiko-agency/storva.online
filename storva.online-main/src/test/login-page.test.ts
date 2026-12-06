import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync(resolve(__dirname, '../routes/login.tsx'), 'utf8');

describe('login page', () => {
  it('shows no Lovable login option or branding', () => {
    expect(source).not.toMatch(/Continue with Lovable/i);
    expect(source).not.toMatch(/LovableMark/);
    expect(source).not.toMatch(/'lovable'/);
  });
  it('offers Google as the primary sign-in and starts the real OAuth flow', () => {
    expect(source).toMatch(/Continue with Google/);
    expect(source).toMatch(/signInWithOAuth\(\{ provider: 'google'/);
  });
  it('handles loading, cancellation and failure for Google', () => {
    expect(source).toMatch(/googleLoading/);
    expect(source).toMatch(/friendlyAuthError\(error, 'oauth'\)/);
    expect(source).toMatch(/friendlyAuthError\(err, 'oauth'\)/);
  });
});

describe('Google plus email & password login', () => {
  it('offers email & password sign-in and sign-up under Google, with no magic-link, mobile OTP or reset flow', () => {
    expect(source).toMatch(/signInWithPassword\(\{ email: address, password \}\)/);
    expect(source).toMatch(/supabase\.auth\.signUp\(/);
    expect(source).toMatch(/<PasswordField/);
    expect(source).not.toMatch(/signInWithOtp|resetPasswordForEmail/);
    expect(source).not.toMatch(/type="tel"/);
    expect(source).not.toMatch(/EmailLogin|MobileOtpAuth|Send OTP|verify-mobile|isMobileVerified/);
  });
  it('links the legal pages and keeps the post-login redirect safe', () => {
    expect(source).toMatch(/to="\/terms"/);
    expect(source).toMatch(/to="\/privacy"/);
    expect(source).toMatch(/safeRedirect\(search\.redirect \?\? readRememberedRedirect\(\)\)/);
  });
  it('has no mobile verification page, and old signup / reset links go back to the Google page', () => {
    const root = resolve(__dirname, '..');
    expect(existsSync(resolve(root, 'routes/verify-mobile.tsx'))).toBe(false);
    expect(existsSync(resolve(root, 'components/email-login.tsx'))).toBe(false);
    for (const f of ['signup', 'reset-password']) {
      expect(readFileSync(resolve(root, `routes/${f}.tsx`), 'utf8')).toMatch(/redirect\(\{ to: '\/login'/);
    }
  });
});
