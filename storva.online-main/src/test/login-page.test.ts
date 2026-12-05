import { readFileSync } from 'node:fs';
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
    expect(source).toMatch(/signInWithOAuth\('google'/);
  });
  it('handles loading, cancellation and failure for Google', () => {
    expect(source).toMatch(/googleLoading/);
    expect(source).toMatch(/friendlyAuthError\(error, 'oauth'\)/);
    expect(source).toMatch(/friendlyAuthError\(err, 'oauth'\)/);
  });
});

describe('Google-only login', () => {
  it('has no email/password, magic-link or password-reset sign-in left on the page', () => {
    expect(source).not.toMatch(/signInWithPassword|signUp\(|signInWithOtp|resetPasswordForEmail/);
    expect(source).not.toMatch(/<form|<input|type="password"/);
  });
  it('tells people up front that mobile verification is required, and links the legal pages', () => {
    expect(source).toMatch(/Mobile number verification is required/);
    expect(source).toMatch(/to="\/terms"/);
    expect(source).toMatch(/to="\/privacy"/);
  });
  it('still sends unverified accounts to /verify-mobile and keeps the redirect safe', () => {
    expect(source).toMatch(/isMobileVerified\(user\)/);
    expect(source).toMatch(/to: '\/verify-mobile', search: \{ redirect: to \}/);
    expect(source).toMatch(/safeRedirect\(search\.redirect \?\? readRememberedRedirect\(\)\)/);
  });
});

describe('mobile verification page', () => {
  const page = readFileSync(resolve(__dirname, '../routes/verify-mobile.tsx'), 'utf8');
  it('offers Send OTP, Verify OTP, Resend OTP and Change number', () => {
    expect(page).toMatch(/'Send OTP'/);
    expect(page).toMatch(/'Verify OTP'/);
    expect(page).toMatch(/'Resend OTP'/);
    expect(page).toMatch(/Change number/);
  });
  it('uses the flexible segmented code input (no fixed-width boxes that overflow small phones)', () => {
    expect(page).toMatch(/auth-otp__slot/);
    expect(page).not.toMatch(/InputOTPSlot/);
  });
});
