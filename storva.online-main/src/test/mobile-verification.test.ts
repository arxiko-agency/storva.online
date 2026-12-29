import { describe, expect, it } from 'vitest';
import {
  COUNTRIES, DEFAULT_COUNTRY, OTP_MESSAGES, classifyOtpError, countryByIso, formatCountdown, friendlyOtpError,
  maskMobile, secondsLeft, validateMobile,
} from '@/lib/mobile-verification';

const IN = DEFAULT_COUNTRY;

describe('country code and number validation', () => {
  it('defaults to India (+91)', () => {
    expect(IN.iso).toBe('IN');
    expect(IN.dial).toBe('91');
    expect(COUNTRIES[0]).toBe(IN);
  });
  it('accepts a valid Indian number and builds E.164', () => {
    expect(validateMobile(IN, '98765 43210')).toEqual({ ok: true, national: '9876543210', e164: '+919876543210' });
  });
  it.each(['+91 98765-43210', '09876543210', '919876543210', '(98765) 43210'])('normalises %s', v => {
    const r = validateMobile(IN, v);
    expect(r.ok && r.e164).toBe('+919876543210');
  });
  it.each(['', '98765', '5876543210', '98765abcde', '98765432101234'])('rejects %j', v => expect(validateMobile(IN, v).ok).toBe(false));
  it('validates other countries by their own length', () => {
    const r = validateMobile(countryByIso('AE'), '050 123 4567');
    expect(r.ok && r.e164).toBe('+971501234567');
    expect(validateMobile(countryByIso('AE'), '12345').ok).toBe(false);
  });
  it('masks all but the last four digits', () => expect(maskMobile('+919876543210')).toBe('+91••••••3210'));
});

describe('OTP errors and resend timer', () => {
  it('maps backend errors to fixed messages', () => {
    expect(classifyOtpError({ code: 'phone_exists', message: 'Phone number already registered' })).toBe('phoneTaken');
    expect(classifyOtpError({ code: 'sms_send_failed' })).toBe('smsUnavailable');
    expect(classifyOtpError({ code: 'otp_expired', message: 'Token has expired or is invalid' })).toBe('invalidOtp');
    expect(classifyOtpError({ status: 429 })).toBe('rateLimited');
    expect(classifyOtpError(new TypeError('Failed to fetch'))).toBe('network');
  });
  it('never echoes raw backend text', () => {
    const msg = friendlyOtpError(new Error('duplicate key value violates "users_pkey" SUPABASE_SERVICE_ROLE_KEY=abc'));
    expect(msg).not.toContain('duplicate');
    expect(Object.values(OTP_MESSAGES)).toContain(msg);
  });
  it('counts down and never goes negative', () => {
    expect(secondsLeft(10_000, 4_500)).toBe(6);
    expect(secondsLeft(1_000, 5_000)).toBe(0);
    expect(formatCountdown(59)).toBe('0:59');
    expect(formatCountdown(60)).toBe('1:00');
  });
});
