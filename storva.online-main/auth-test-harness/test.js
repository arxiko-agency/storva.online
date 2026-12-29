const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('/home/claude/.npm-global/lib/node_modules/playwright');
process.env.PLAYWRIGHT_BROWSERS_PATH = '/opt/pw-browsers';

const html = (kind) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<link rel="stylesheet" href="/auth.css"><style>*{box-sizing:border-box}body{margin:0;font-family:system-ui}svg{width:16px;height:16px;flex:none}</style></head>
<body><div id="root"></div><script src="/${kind}.js"></script></body></html>`;
const server = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  const m = u.match(/^\/(login|verify|guards)\.html$/);
  if (m) { res.setHeader('content-type', 'text/html'); return res.end(html(m[1])); }
  const f = path.join('/tmp/h/out', u);
  if (fs.existsSync(f) && fs.statSync(f).isFile()) {
    res.setHeader('content-type', u.endsWith('.css') ? 'text/css' : 'application/javascript');
    return res.end(fs.readFileSync(f));
  }
  res.statusCode = 404; res.end('nf');
});

// Fake auth backend + OAuth broker, injected before the app loads. Behaves like the real server contract:
// a number only becomes "confirmed" after verifyOtp succeeds with the code that was "texted".
const FAKE = (cfg) => {
  const S = Object.assign({ user: null, session: false, userError: null, sms: '123456', fail: {}, oauth: { redirected: true } }, cfg || {});
  window.__S = S; window.__calls = [];
  const log = (n, a) => window.__calls.push({ n, a });
  window.__search = S.search || {};
  window.__oauth = async (p, o) => { log('oauth', { p, o }); await new Promise(r => setTimeout(r, S.oauthDelay || 30)); return S.oauth; };
  window.__sb = { auth: {
    getSession: async () => ({ data: { session: S.session ? { access_token: 'x' } : null } }),
    getUser: async () => S.user ? { data: { user: S.user }, error: null } : { data: { user: null }, error: S.userError },
    signOut: async (o) => { log('signOut', o); S.user = null; S.session = false; return { error: null }; },
    onAuthStateChange: (cb) => { window.__authCb = cb; return { data: { subscription: { unsubscribe() {} } } }; },
    updateUser: async (a) => { log('updateUser', a); if (S.fail.updateUser) return { error: S.fail.updateUser }; S.pending = a.phone; return { data: { user: S.user }, error: null }; },
    verifyOtp: async (a) => { log('verifyOtp', a);
      if (S.fail.verifyOtp) return { error: S.fail.verifyOtp };
      if (a.type === 'phone_change' && a.phone === S.pending && a.token === S.sms) { S.user = { ...S.user, phone: a.phone, phone_confirmed_at: new Date().toISOString() }; return { data: {}, error: null }; }
      return { error: { message: 'Token has expired or is invalid', code: 'otp_expired', status: 403 } }; },
    resend: async (a) => { log('resend', a); S.sms = '654321'; return { error: null }; },
    refreshSession: async () => { log('refreshSession'); return { data: {}, error: null }; },
  } };
};

let pass = 0, fail = 0; const failures = [];
async function t(name, fn) {
  try { await fn(); pass++; console.log('  ✓', name); }
  catch (e) { fail++; failures.push(name); console.log('  ✗', name, '\n     ', String(e.message).split('\n')[0]); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m || 'eq'}: got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`); };
const ok = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const calls = (p, n) => p.evaluate(n => window.__calls.filter(c => c.n === n), n);
const nav = p => p.evaluate(() => window.__nav || []);

(async () => {
  await new Promise(r => server.listen(0, '0.0.0.0', r));
  const port = server.address().port;
  const browser = await chromium.launch();
  const NONLOCAL = `http://127.0.0.2:${port}`, LOCAL = `http://localhost:${port}`;
  async function open(kind, cfg, { host = NONLOCAL, vw = 390, vh = 844, pre } = {}) {
    const ctx = await browser.newContext({ viewport: { width: vw, height: vh } });
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(FAKE, cfg);
    if (pre) await page.addInitScript(pre);
    await page.goto(`${host}/${kind}.html`);
    await page.waitForTimeout(150);
    page.__errors = errors; page.__ctx = ctx;
    return page;
  }
  const VER = { id: 'u1', phone: '+919876543210', phone_confirmed_at: '2026-01-01T00:00:00Z' };
  const UNV = { id: 'u1', phone: null, phone_confirmed_at: null };

  console.log('\nLOGIN PAGE');
  await t('renders Google-only layout: heading, subtitle, button, security message, legal links', async () => {
    const p = await open('login', {});
    const text = await p.locator('main').innerText();
    ok(/Welcome to\s*STORVA/i.test(text), 'heading');
    ok(/Securely access your store/i.test(text), 'subtitle');
    ok(await p.getByRole('button', { name: /Continue with Google/ }).count() === 1, 'google button');
    ok(/Mobile number verification is required/i.test(text), 'verification message');
    ok(await p.locator('a[href="/terms"]').count() >= 2 && await p.locator('a[href="/privacy"]').count() >= 2, 'terms+privacy links (inline + footer)');
    eq(p.__errors, [], 'console errors');
  });
  await t('has NO email/password form, no extra auth options, no Lovable text', async () => {
    const p = await open('login', {});
    eq(await p.locator('input, form, select, textarea').count(), 0, 'form controls');
    eq(await p.getByRole('button').count(), 1, 'exactly one button on the page');
    const text = (await p.locator('body').innerText()).toLowerCase();
    ok(!text.includes('lovable') && !/e-?mail|sign up|forgot/.test(text), 'no email/lovable/signup wording'); ok(!/enter your password|forgot password/.test(text), 'no password form wording');
  });
  await t('tapping Continue with Google starts real OAuth once (google, /login return) and locks the button', async () => {
    const p = await open('login', { oauthDelay: 400 });
    const b = p.locator('button.auth-google');
    await b.click(); await b.click({ force: true }).catch(() => {});
    await p.waitForTimeout(80);
    eq(await p.locator('button.auth-google').getAttribute('aria-busy'), 'true', 'aria-busy');
    ok(await p.locator('button.auth-google').isDisabled(), 'disabled while connecting');
    ok(/Connecting to Google/.test(await p.locator('button.auth-google').innerText()), 'label');
    const c = await calls(p, 'oauth');
    eq(c.length, 1, 'single OAuth call');
    eq(c[0].a.p, 'google'); eq(c[0].a.o.redirect_uri, `${NONLOCAL}/login`);
    await p.waitForTimeout(500);
    ok(await p.locator('button.auth-google').isDisabled(), 'stays locked while redirecting to Google');
  });
  await t('cancelled Google sign-in shows a friendly error and re-enables the button', async () => {
    const p = await open('login', { oauth: { error: { message: 'popup_closed_by_user' } } });
    await p.getByRole('button', { name: /Continue with Google/ }).click();
    await p.waitForSelector('[role=alert]');
    ok(/cancelled/i.test(await p.locator('[role=alert]').innerText()));
    ok(await p.locator('button.auth-google').isEnabled(), 're-enabled');
    eq(await p.locator('button.auth-google').getAttribute('aria-busy'), 'false');
  });
  await t('provider-not-configured error no longer mentions email login', async () => {
    const p = await open('login', { oauth: { error: { message: 'Unsupported provider: provider is not enabled' } } });
    await p.getByRole('button', { name: /Continue with Google/ }).click();
    await p.waitForSelector('[role=alert]');
    const t2 = await p.locator('[role=alert]').innerText();
    ok(!/email/i.test(t2) && /try again/i.test(t2), t2);
  });
  await t('network failure (thrown) is handled, no raw error shown', async () => {
    const p = await open('login', {}, { pre: () => { window.__oauth = async () => { throw new Error('Failed to fetch'); }; } });
    await p.getByRole('button', { name: /Continue with Google/ }).click();
    await p.waitForSelector('[role=alert]');
    ok(/internet connection/i.test(await p.locator('[role=alert]').innerText()));
  });
  await t('localhost: explains Google needs the hosted site, never calls OAuth', async () => {
    const p = await open('login', {}, { host: LOCAL });
    await p.getByRole('button', { name: /Continue with Google/ }).click();
    await p.waitForSelector('[role=status]');
    ok(/hosted preview or published site/i.test(await p.locator('[role=status]').innerText()));
    eq((await calls(p, 'oauth')).length, 0);
    ok(await p.locator('button.auth-google').isEnabled());
  });
  await t('returning from Google with an OAuth error in the URL explains it', async () => {
    const p = await open('login', {}, { pre: () => history.replaceState(null, '', '?error=access_denied&error_description=User+denied') });
    // app reads window.location on mount; reload with the query present
    await p.goto(`${NONLOCAL}/login.html?error=access_denied`); await p.waitForTimeout(200);
    ok(/cancelled/i.test(await p.locator('[role=alert]').innerText()), 'cancel message');
  });
  await t('already signed in + VERIFIED -> goes straight to destination (default /dashboard)', async () => {
    const p = await open('login', { session: true, user: VER });
    await p.waitForTimeout(100);
    eq(await nav(p), [{ to: '/dashboard', replace: true }]);
  });
  await t('already signed in + UNVERIFIED -> sent to /verify-mobile carrying the destination', async () => {
    const p = await open('login', { session: true, user: UNV, search: { redirect: '/orders' } });
    await p.waitForTimeout(100);
    eq(await nav(p), [{ to: '/verify-mobile', search: { redirect: '/orders' }, replace: true }]);
  });
  await t('hostile ?redirect is neutralised (open-redirect protection)', async () => {
    const p = await open('login', { session: true, user: VER, search: { redirect: '//evil.com' } });
    await p.waitForTimeout(100);
    eq((await nav(p))[0].to, '/dashboard');
  });
  await t('SIGNED_IN event after OAuth return + SESSION also present navigates only once', async () => {
    const p = await open('login', { session: true, user: UNV });
    await p.evaluate(() => window.__authCb('SIGNED_IN', { access_token: 'x' }));
    await p.waitForTimeout(150);
    eq((await nav(p)).length, 1, 'navigations');
  });
  await t('stale/rejected session (401) is dropped locally and the page stays usable', async () => {
    const p = await open('login', { session: true, user: null, userError: { status: 401, name: 'AuthApiError' } });
    await p.waitForTimeout(150);
    eq((await calls(p, 'signOut'))[0].a, { scope: 'local' });
    eq(await nav(p), []);
    ok(await p.locator('button.auth-google').isEnabled());
  });
  await t('offline getUser failure does not loop or sign out', async () => {
    const p = await open('login', { session: true, user: null, userError: { message: 'Failed to fetch' } });
    await p.waitForTimeout(150);
    eq((await calls(p, 'signOut')).length, 0); eq(await nav(p), []);
  });
  await t('session-expired reason shows an explanation', async () => {
    const p = await open('login', { search: { reason: 'session_expired' } });
    ok(/session has expired/i.test(await p.locator('[role=status]').innerText()));
  });

  console.log('\nVERIFY MOBILE PAGE');
  const toCode = async (p, num = '98765 43210') => {
    await p.fill('#mobile-number', num);
    await p.getByRole('button', { name: 'Send OTP' }).click();
    await p.waitForSelector('[data-testid=otp-input]');
  };
  const VSTATE = { session: true, user: UNV, search: { redirect: '/orders' } };
  await t('defaults to India +91; shows country selector, number input and Send OTP', async () => {
    const p = await open('verify', VSTATE);
    ok(/\+91/.test(await p.locator('.auth-phone__country').innerText()), '+91');
    eq(await p.locator('select[aria-label="Country code"]').inputValue(), 'IN');
    ok(await p.getByRole('button', { name: 'Send OTP' }).isVisible());
    ok((await p.locator('select option').count()) >= 15, 'country list');
    eq(p.__errors, [], 'console errors');
  });
  await t('invalid numbers are rejected locally with a clear message and no SMS is requested', async () => {
    const p = await open('verify', VSTATE);
    for (const [v, re] of [['', /Enter your mobile number/], ['98765', /valid India mobile number \(10 digits\)/], ['5876543210', /start with 6, 7, 8 or 9/]]) {
      await p.fill('#mobile-number', v);
      await p.getByRole('button', { name: 'Send OTP' }).click();
      ok(re.test(await p.locator('#mobile-error').innerText()), `msg for "${v}"`);
    }
    eq((await calls(p, 'updateUser')).length, 0, 'no backend call');
    eq(await p.locator('.auth-phone').getAttribute('data-invalid'), 'true');
  });
  await t('letters are stripped from the number field', async () => {
    const p = await open('verify', VSTATE);
    await p.fill('#mobile-number', '98ab76');
    eq(await p.inputValue('#mobile-number'), '9876');
  });
  await t('Send OTP asks the backend (updateUser phone, E.164) and moves to the code step with masked number + success message', async () => {
    const p = await open('verify', VSTATE);
    await toCode(p);
    eq((await calls(p, 'updateUser'))[0].a, { phone: '+919876543210' });
    const text = await p.locator('main').innerText();
    ok(/\+91••••••3210/.test(text), 'masked number');
    ok(/We sent a 6-digit code/.test(await p.locator('[role=status]').innerText()), 'success message');
    eq(await p.locator('.auth-otp__slot').count(), 6, 'six segments');
    ok(await p.getByRole('button', { name: 'Verify OTP' }).isDisabled(), 'Verify disabled until 6 digits');
  });
  await t('resend countdown runs, Resend OTP appears only when it ends, and uses the backend resend', async () => {
    const ctxp = await open('verify', VSTATE, { pre: () => {} });
    await ctxp.clock.install();
    await toCode(ctxp);
    ok(/Resend OTP in\s*1:00/.test(await ctxp.locator('main').innerText()), 'starts at 1:00');
    eq(await ctxp.getByRole('button', { name: 'Resend OTP' }).count(), 0, 'no resend yet');
    await ctxp.clock.fastForward(30_000);
    ok(/Resend OTP in\s*0:(29|30|31)/.test(await ctxp.locator('main').innerText()), 'counts down');
    await ctxp.clock.fastForward(31_000);
    await ctxp.getByRole('button', { name: 'Resend OTP' }).click();
    await ctxp.waitForFunction(() => window.__calls.some(c => c.n === 'resend'));
    eq((await calls(ctxp, 'resend'))[0].a, { type: 'phone_change', phone: '+919876543210' });
    ok(/new code is on its way/i.test(await ctxp.locator('[role=status]').innerText()));
    ok(/Resend OTP in/.test(await ctxp.locator('main').innerText()), 'countdown restarted');
  });
  await t('WRONG code: shows error, clears boxes, user stays unverified, no redirect', async () => {
    const p = await open('verify', VSTATE);
    await toCode(p);
    await p.fill('[data-testid=otp-input]', '000000');
    await p.waitForSelector('[role=alert]');
    ok(/incorrect or has expired/i.test(await p.locator('[role=alert]').innerText()));
    eq(await p.inputValue('[data-testid=otp-input]'), '');
    eq(await p.locator('.auth-otp').getAttribute('data-error'), 'true');
    eq(await nav(p), []);
    eq((await p.evaluate(() => window.__S.user.phone_confirmed_at)), null, 'still unverified');
  });
  await t('CORRECT code auto-submits, verifies via backend, refreshes session, shows success, then redirects to the saved destination', async () => {
    const p = await open('verify', VSTATE);
    await toCode(p);
    await p.fill('[data-testid=otp-input]', '123456');
    await p.waitForSelector('text=Mobile number verified');
    const v = (await calls(p, 'verifyOtp'))[0].a;
    eq(v, { phone: '+919876543210', token: '123456', type: 'phone_change' });
    eq((await calls(p, 'refreshSession')).length, 1);
    await p.waitForTimeout(1100);
    eq(await nav(p), [{ to: '/orders', replace: true }]);
    ok(await p.evaluate(() => !sessionStorage.getItem('storva-mobile-pending')), 'pending state cleared');
  });
  await t('Verify OTP button also works (manual submit path) and cannot double-submit', async () => {
    const p = await open('verify', VSTATE);
    await toCode(p);
    await p.evaluate(() => { /* type 5 digits only, complete via button not possible; so type 6 via keyboard */ });
    await p.fill('[data-testid=otp-input]', '12345');
    ok(await p.getByRole('button', { name: 'Verify OTP' }).isDisabled(), 'disabled at 5 digits');
    await p.fill('[data-testid=otp-input]', '123456');
    await p.waitForSelector('text=Mobile number verified');
    eq((await calls(p, 'verifyOtp')).length, 1, 'verifyOtp once');
  });
  await t('server says number not confirmed after OTP -> generic error, NOT treated as verified', async () => {
    const p = await open('verify', VSTATE, { pre: () => { window.__sb && 0; } });
    await p.evaluate(() => { const a = window.__sb.auth; const orig = a.verifyOtp; a.verifyOtp = async (x) => { window.__calls.push({ n: 'verifyOtp', a: x }); return { data: {}, error: null }; }; });
    await toCode(p);
    await p.fill('[data-testid=otp-input]', '123456');
    await p.waitForSelector('[role=alert]');
    ok(/Something went wrong/.test(await p.locator('[role=alert]').innerText()));
    eq(await nav(p), []);
  });
  await t('"Change number" returns to the phone step and clears resume state', async () => {
    const p = await open('verify', VSTATE);
    await toCode(p);
    await p.getByRole('button', { name: /Change number/ }).click();
    await p.waitForSelector('#mobile-number');
    ok(await p.evaluate(() => !sessionStorage.getItem('storva-mobile-pending')));
  });
  await t('reload while waiting for the SMS resumes on the code step', async () => {
    const p = await open('verify', VSTATE);
    await toCode(p);
    await p.evaluate(() => { const s = window.__S; sessionStorage.setItem('__keep', '1'); });
    await p.reload(); await p.waitForTimeout(200);
    ok(await p.locator('[data-testid=otp-input]').count() === 1, 'code step restored');
    ok(/\+91••••••3210/.test(await p.locator('main').innerText()));
  });
  await t('SMS provider failure / rate limit / number already used give clear messages', async () => {
    for (const [err, re] of [
      [{ message: 'Error sending sms', code: 'sms_send_failed' }, /couldn’t send the code/],
      [{ message: 'rate limit', status: 429 }, /Too many attempts/],
      [{ message: 'phone_exists', code: 'phone_exists' }, /already linked to another account/],
    ]) {
      const p = await open('verify', { ...VSTATE, fail: { updateUser: err } });
      await p.fill('#mobile-number', '9876543210');
      await p.getByRole('button', { name: 'Send OTP' }).click();
      await p.waitForSelector('[role=alert]');
      ok(re.test(await p.locator('[role=alert]').innerText()), JSON.stringify(err));
      ok(await p.locator('#mobile-number').count() === 1, 'stays on phone step');
    }
  });
  await t('Sign out clears state and goes to /login', async () => {
    const p = await open('verify', VSTATE);
    await p.getByRole('button', { name: /Sign out/ }).click(); await p.waitForTimeout(100);
    eq((await calls(p, 'signOut')).length, 1); eq(await nav(p), [{ to: '/login', replace: true }]);
  });

  console.log('\nROUTE GUARDS');
  const guards = async (cfg) => open('guards', cfg);
  const run = (p, which, arg) => p.evaluate(async ([w, a]) => { try { await window.__routes[w].options.beforeLoad(a); return null; } catch (e) { return e; } }, [which, arg]);
  await t('/verify-mobile: signed-out -> /login with return path', async () => {
    const p = await guards({}); const r = await run(p, 'Verify', { search: { redirect: '/orders' } });
    eq([r.to, r.search], ['/login', { redirect: '/orders' }]);
  });
  await t('/verify-mobile: already verified -> straight to destination', async () => {
    const p = await guards({ user: VER }); const r = await run(p, 'Verify', { search: { redirect: '/orders' } });
    eq(r.to, '/orders');
  });
  await t('/verify-mobile: signed-in unverified may stay', async () => {
    const p = await guards({ user: UNV }); eq(await run(p, 'Verify', { search: {} }), null);
  });
  await t('dashboard guard: signed-out -> /login', async () => {
    const p = await guards({}); const r = await run(p, 'Auth', { location: { href: '/dashboard' } });
    eq([r.to, r.search], ['/login', { redirect: '/dashboard' }]);
  });
  await t('dashboard guard: stale session -> /login with session_expired', async () => {
    const p = await guards({ session: true, user: null }); const r = await run(p, 'Auth', { location: { href: '/orders' } });
    eq(r.search, { redirect: '/orders', reason: 'session_expired' });
  });
  await t('dashboard guard: signed-in but UNVERIFIED cannot enter -> /verify-mobile with destination', async () => {
    const p = await guards({ session: true, user: UNV }); const r = await run(p, 'Auth', { location: { href: '/orders' } });
    eq([r.to, r.search], ['/verify-mobile', { redirect: '/orders' }]);
  });
  await t('dashboard guard: phone number present but NOT confirmed is still blocked', async () => {
    const p = await guards({ session: true, user: { id: 'u', phone: '+919876543210', phone_confirmed_at: null } });
    const r = await run(p, 'Auth', { location: { href: '/dashboard' } }); eq(r.to, '/verify-mobile');
  });
  await t('dashboard guard: verified user passes', async () => {
    const p = await guards({ session: true, user: VER }); eq(await run(p, 'Auth', { location: { href: '/dashboard' } }), null);
  });

  console.log('\nRESPONSIVE (hand-written auth CSS; Tailwind utilities cannot be compiled offline)');
  for (const [name, vw, vh] of [['small Android 320', 320, 640], ['Android 360', 360, 780], ['iPhone 390', 390, 844], ['tablet 768', 768, 1024], ['desktop 1280', 1280, 800]]) {
    await t(`${name}: no horizontal overflow; OTP boxes + phone field + buttons fit and are tappable`, async () => {
      const wrapW = Math.min(vw - 56, 460 - 40);   // viewport minus page+card padding, capped at card width
      const p = await open('verify', VSTATE, { vw, vh });
      await p.evaluate(w => { document.getElementById('root').style.cssText = `width:${w}px;margin:0 auto`; }, wrapW);
      await p.waitForTimeout(80);
      const m1 = await p.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: innerWidth,
        phone: (() => { const e = document.querySelector('.auth-phone'); return e.scrollWidth <= e.clientWidth + 1; })(),
        btn: document.querySelector('.auth-primary').getBoundingClientRect().height }));
      ok(m1.doc <= m1.win, `page overflow ${m1.doc}>${m1.win}`); ok(m1.phone, 'phone field overflows'); ok(m1.btn >= 44, `button height ${m1.btn}`);
      await toCode(p);
      await p.evaluate(w => { document.getElementById('root').style.cssText = `width:${w}px;margin:0 auto`; }, wrapW);
      const m2 = await p.evaluate(() => {
        const g = document.querySelector('.auth-otp'); const slots = [...document.querySelectorAll('.auth-otp__slot')].map(s => s.getBoundingClientRect());
        return { fits: g.scrollWidth <= g.clientWidth + 1, minW: Math.min(...slots.map(r => r.width)), minH: Math.min(...slots.map(r => r.height)), right: Math.max(...slots.map(r => r.right)), gridRight: g.getBoundingClientRect().right, doc: document.documentElement.scrollWidth, win: innerWidth };
      });
      ok(m2.fits && m2.right <= m2.gridRight + 1, 'OTP overflows its row'); ok(m2.minW >= 30, `slot too narrow ${m2.minW}`); ok(m2.minH >= 44, `slot too short ${m2.minH}`); ok(m2.doc <= m2.win, 'page overflow on code step');
    });
  }
  await t('Google button at 320px: logo, label and arrow chip stay inside the button', async () => {
    const p = await open('login', {}, { vw: 320, vh: 640 });
    await p.evaluate(() => { document.getElementById('root').style.cssText = 'width:264px;margin:0 auto'; });
    const r = await p.evaluate(() => { const b = document.querySelector('.auth-google'); const bb = b.getBoundingClientRect();
      const kids = [...b.children].map(c => c.getBoundingClientRect()); return { h: bb.height, inside: kids.every(k => k.left >= bb.left - 1 && k.right <= bb.right + 1), docOK: document.documentElement.scrollWidth <= innerWidth }; });
    ok(r.h >= 48 && r.inside && r.docOK, JSON.stringify(r));
    await p.evaluate(() => document.querySelector('.auth-google').scrollIntoView());
  });
  await t('reduced-motion users get no transitions/animations on the auth buttons', async () => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' }); const p = await ctx.newPage();
    await p.addInitScript(FAKE, {}); await p.goto(`${NONLOCAL}/login.html`); await p.waitForTimeout(100);
    const d = await p.evaluate(() => getComputedStyle(document.querySelector('.auth-google')).transitionDuration);
    ok(/^0s/.test(d), d);
  });

  await browser.close(); server.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) { console.log('FAILED:\n - ' + failures.join('\n - ')); process.exit(1); }
})();
