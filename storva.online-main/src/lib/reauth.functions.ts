import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireVerifiedUser } from "@/integrations/supabase/verified-user-middleware";

const reauthInputSchema = z.object({
  mode: z.enum(["password", "recent_oauth"]),
  password: z.string().min(1).max(200).optional(),
});

/** Re-authenticates the signed-in merchant before sensitive payment or payout edits. */
export const confirmSensitiveReauth = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => reauthInputSchema.parse(input))
  .handler(async ({ context, data }) => {
    const { withinRateLimit, clientInfo } = await import("./request.server");
    const { ip } = await clientInfo();
    const allowed = await withinRateLimit("login", `reauth:${ip}:${context.userId}`);
    if (!allowed) {
      throw new Error("Too many verification attempts. Please wait a few minutes and try again.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { createReauthToken, verifyPasswordWithSupabase } = await import("./reauth.server");

    const { data: userRes, error: userErr } = await supabaseAdmin.auth.admin.getUserById(
      context.userId,
    );
    const user = userRes?.user;
    if (userErr || !user?.email) {
      throw new Error("Unable to verify your account details.");
    }

    if (data.mode === "password") {
      if (!data.password) {
        throw new Error("Enter your account password to continue.");
      }
      const ok = await verifyPasswordWithSupabase(user.email, data.password);
      if (!ok) {
        throw new Error("Incorrect password. Please try again.");
      }
    } else {
      // Allow OAuth/passwordless accounts after a fresh session refresh (token issued within 10 minutes).
      const iatSeconds = Number((context.claims as Record<string, unknown> | undefined)?.["iat"] ?? 0);
      const tokenAgeSeconds = iatSeconds > 0 ? Math.floor(Date.now() / 1000) - iatSeconds : Infinity;
      const providers = Array.isArray(user.app_metadata?.providers)
        ? (user.app_metadata.providers as string[])
        : [];
      const hasOAuth = providers.some((p) => p !== "email");
      if (!hasOAuth && !Number.isFinite(tokenAgeSeconds)) {
        throw new Error("Please enter your password to confirm this change.");
      }
      if (tokenAgeSeconds > 10 * 60) {
        throw new Error("Please refresh your Google session and confirm again.");
      }
    }

    const { token, expiresAt } = await createReauthToken(context.userId);
    return { ok: true as const, reauthToken: token, expiresAt };
  });
