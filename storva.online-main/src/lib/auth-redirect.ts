/** The one place the login page path is spelled. The route file is `src/routes/login.tsx`, so it is `/login`, never `/Login`. */
export const LOGIN_PATH = '/login';

/** Dedicated admin login path. */
export const ADMIN_LOGIN_PATH = '/admin/login';

/** Dedicated OAuth callback route for Google / email confirmation redirects. */
export const AUTH_CALLBACK_PATH = '/auth/callback';

/** The mobile verification page. Like /login it is never a destination, or the redirect would loop. */
export const VERIFY_MOBILE_PATH = '/verify-mobile';

function isLoginPath(value: string): boolean {
  let path = value.split(/[?#]/)[0] ?? '';
  try { path = decodeURIComponent(path); } catch { /* keep the raw path */ }
  const clean = path.toLowerCase().replace(/\/+$/, '');
  return (
    clean === LOGIN_PATH ||
    clean === ADMIN_LOGIN_PATH ||
    clean === AUTH_CALLBACK_PATH ||
    clean === VERIFY_MOBILE_PATH
  );
}

/**
 * Only allow same-origin relative paths after sign-in (prevents open redirects).
 * The login page itself is never a destination: "/login?redirect=/login" would otherwise
 * send a signed-in visitor from /login to /login forever.
 */
export function safeRedirect(value: unknown, fallback = '/dashboard'): string {
  if (typeof value !== 'string' || value.length > 512) return fallback;
  // Browsers drop tabs/newlines and treat "\\" like "/", so "/\t/evil.com" or "/\\evil.com" would become "//evil.com".
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return fallback;
  if (!value.startsWith('/') || value.startsWith('//')) return fallback;
  if (isLoginPath(value)) return fallback;
  return value;
}

const REDIRECT_KEY = 'storva-after-login';
const REDIRECT_TTL_MS = 15 * 60_000;

/**
 * Remember where to go after sign-in across the full-page Google redirect. Stores in both sessionStorage
 * and a short-lived localStorage fallback so mobile tab switches do not drop the return page.
 */
export function rememberRedirect(path: string): void {
  const clean = safeRedirect(path);
  try { sessionStorage.setItem(REDIRECT_KEY, clean); } catch { /* best effort */ }
  try { localStorage.setItem(REDIRECT_KEY, JSON.stringify({ path: clean, at: Date.now() })); } catch { /* best effort */ }
}
export function readRememberedRedirect(): string | null {
  try {
    const s = sessionStorage.getItem(REDIRECT_KEY);
    if (s) return s;
  } catch { /* ignore */ }
  try {
    const raw = localStorage.getItem(REDIRECT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { path?: unknown; at?: unknown };
    if (typeof parsed.path === 'string' && typeof parsed.at === 'number' && Date.now() - parsed.at < REDIRECT_TTL_MS) {
      return parsed.path;
    }
    localStorage.removeItem(REDIRECT_KEY);
  } catch { /* ignore */ }
  return null;
}
export function forgetRememberedRedirect(): void {
  try { sessionStorage.removeItem(REDIRECT_KEY); } catch { /* nothing stored */ }
  try { localStorage.removeItem(REDIRECT_KEY); } catch { /* nothing stored */ }
}

const OAUTH_PENDING_KEY = 'storva-oauth-pending';
const ADMIN_LOGIN_PENDING_KEY = 'storva-admin-login-pending';

/** Marks "a Google sign-in is in flight" so a bounce to "/" can be recognised even after the client has stripped the code/hash from the URL. */
export function markOAuthPending(): void {
  try { sessionStorage.setItem(OAUTH_PENDING_KEY, String(Date.now())); } catch { /* best effort */ }
}
/** True (once) if a Google sign-in was started within the last 5 minutes. */
export function takeOAuthPending(): boolean {
  try {
    const at = Number(sessionStorage.getItem(OAUTH_PENDING_KEY));
    sessionStorage.removeItem(OAUTH_PENDING_KEY);
    return Number.isFinite(at) && Date.now() - at < 5 * 60_000;
  } catch { return false; }
}

/** Marks that the current auth flow was initiated from /admin/login so callbacks route directly to /admin. */
export function markAdminLoginPending(): void {
  try { sessionStorage.setItem(ADMIN_LOGIN_PENDING_KEY, String(Date.now())); } catch { /* best effort */ }
}
export function clearAdminLoginPending(): void {
  try { sessionStorage.removeItem(ADMIN_LOGIN_PENDING_KEY); } catch { /* best effort */ }
}
export function takeAdminLoginPending(): boolean {
  try {
    const at = Number(sessionStorage.getItem(ADMIN_LOGIN_PENDING_KEY));
    sessionStorage.removeItem(ADMIN_LOGIN_PENDING_KEY);
    return Number.isFinite(at) && Date.now() - at < 5 * 60_000;
  } catch { return false; }
}

/** Dedicated callback URL that Supabase OAuth sends the user back to after Google sign-in. */
export function authCallbackUrl(origin: string): string {
  return `${origin.replace(/\/+$/, '')}${AUTH_CALLBACK_PATH}`;
}

/** Absolute URL that sign-in links, magic links and OAuth providers send the user back to. */
export function loginReturnUrl(origin: string): string {
  return `${origin.replace(/\/+$/, '')}${LOGIN_PATH}`;
}

/**
 * True on a developer's own machine (localhost, loopback, private LAN address).
 * Lovable's OAuth broker (`/~oauth/initiate`) is only served on Lovable-hosted domains, so it
 * does not exist on these hosts and requesting it ends on the app's 404 page.
 */
export function isLocalDevHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h === '127.0.0.1' ||
    h === '::1' ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h)
  );
}

/** Friendly message for an auth error sent back in the URL. Null when there is none. */
export { readCallbackError as readAuthError } from './auth-errors';
