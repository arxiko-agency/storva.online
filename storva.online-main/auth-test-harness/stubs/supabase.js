export const supabase = new Proxy({}, { get: (_, k) => window.__sb[k] });
