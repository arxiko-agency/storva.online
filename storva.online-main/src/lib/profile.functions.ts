import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { safeDbError } from "./safe-error";

export const getProfile = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.from("profiles").select("display_name,avatar_url").eq("id", context.userId).maybeSingle();
  if (error) {
    if (["42703", "PGRST204"].includes(error.code ?? "")) return { display_name: "", avatar_url: "" };
    throw safeDbError(error);
  }
  return data ?? { display_name: "", avatar_url: "" };
});
export const profileSchema = z.object({ display_name: z.string().trim().max(100), avatar_url: z.union([z.literal(""), z.url().refine(url => url.startsWith("https://"), "Use an HTTPS image URL")]) });
export const saveProfile = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => profileSchema.parse(input)).handler(async ({ context, data }) => {
  const { error } = await context.supabase.from("profiles").upsert({ id: context.userId, ...data }, { onConflict: "id" }).select("id").single();
  if (error) throw safeDbError(error);
});