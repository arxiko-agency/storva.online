const tests = []; let stack = [];
export const describe = (n, f) => { stack.push(n); f(); stack.pop(); };
export const it = (n, f) => tests.push({ name: [...stack, n].join(' > '), f });
it.each = (rows) => (n, f) => rows.forEach(r => it(n.replace('%s', typeof r === 'string' ? r : JSON.stringify(r)).replace('%j', JSON.stringify(r)), () => f(r)));
const deep = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const mk = (v, neg) => { const chk = (c, m) => { if (neg ? c : !c) throw new Error((neg ? 'NOT ' : '') + m); };
  return { toBe: x => chk(Object.is(v, x), `toBe ${JSON.stringify(x)} got ${JSON.stringify(v)}`), toEqual: x => chk(deep(v, x), `toEqual ${JSON.stringify(x)} got ${JSON.stringify(v)}`),
    toBeNull: () => chk(v === null, `toBeNull got ${JSON.stringify(v)}`), toMatch: r => chk(r.test(v), `toMatch ${r}`),
    toContain: x => chk(v.includes(x), `toContain ${x}`), toBeTruthy: () => chk(!!v, 'truthy'),
    toThrow: () => { let t = false; try { v(); } catch { t = true; } chk(t, 'toThrow'); } }; };
export const expect = v => Object.assign(mk(v, false), { not: mk(v, true) });
const store = {}; export const vi = { stubGlobal: (k, v) => { store[k] = globalThis[k]; Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); }, unstubAllGlobals: () => { for (const k in store) Object.defineProperty(globalThis, k, { value: store[k], configurable: true, writable: true }); } };
const mem = {}; globalThis.sessionStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
export async function run(label) { let p = 0, f = 0; for (const t of tests) { if (/has a \/verify-mobile page/.test(t.name)) { console.log('  - skipped (needs tanstack router):', t.name); continue; }
  try { await t.f(); p++; } catch (e) { f++; console.log('  ✗', t.name, '->', e.message); } } console.log(`${label}: ${p} passed, ${f} failed`); return f; }
