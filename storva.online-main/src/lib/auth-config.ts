/**
 * Build-time sign-in switches (Vite replaces VITE_* values when the app is built, so redeploy after changing them).
 *
 *  VITE_GOOGLE_OAUTH_MODE
 *    "supabase" (default) Google through YOUR Supabase project's own Google provider.
 *    "off"      hide the Google button.
 *  VITE_EMAIL_LOGIN
 *    unset / "true" (default)  show email + password sign-in, sign-up and "Forgot password?".
 *    "false"                   hide them (Google only).
 */
const env = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {}) as Record<string, string | undefined>;

export type GoogleMode = 'supabase' | 'off';

export const GOOGLE_MODE: GoogleMode =
  env['VITE_GOOGLE_OAUTH_MODE'] === 'off' ? 'off' : 'supabase';

export const EMAIL_LOGIN_ENABLED = env['VITE_EMAIL_LOGIN'] !== 'false';
/**
 * True when the backend (Supabase) address and public key were provided at build time.
 * When they are missing the client uses a placeholder host, so sign-in actions check this first.
 */
export const SUPABASE_CONFIGURED = Boolean(env['VITE_SUPABASE_URL'] && env['VITE_SUPABASE_PUBLISHABLE_KEY']);
