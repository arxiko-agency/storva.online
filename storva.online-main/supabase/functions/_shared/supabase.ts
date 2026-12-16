import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

function readEnv(name: string): string {
  const denoEnv = (globalThis as { Deno?: { env?: { get?: (k: string) => string | undefined } } }).Deno?.env;
  const val =
    denoEnv?.get?.(name) ??
    (typeof process !== "undefined" && process.env ? process.env[name] : undefined);
  return (val ?? "").trim();
}

export function getServiceSupabase(): SupabaseClient {
  const url = readEnv("SUPABASE_URL");
  const key = readEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured in Edge Function secrets.");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function requireAuthenticatedStoreId(
  req: Request,
): Promise<{ userId: string; email?: string }> {
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    throw new Error("UNAUTHORIZED: Sign in required.");
  }
  const url = readEnv("SUPABASE_URL");
  const anonKey = readEnv("SUPABASE_ANON_KEY") || readEnv("SUPABASE_SERVICE_ROLE_KEY");
  const client = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) {
    throw new Error("UNAUTHORIZED: Invalid or expired session.");
  }
  return {
    userId: data.user.id,
    ...(data.user.email ? { email: data.user.email } : {}),
  };
}
