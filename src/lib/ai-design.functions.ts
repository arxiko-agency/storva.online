import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireVerifiedUser } from "@/integrations/supabase/verified-user-middleware";
import { aiDesignRequestSchema, applyAiDesignPatch } from "./ai-design-rules";
import { assertAndReserveAiOperation, getMerchantEntitlements } from "./entitlements.server";
import { contrastWarnings, parseTheme, themeSchema, type Theme } from "./theme-rules";
import type { Json } from "@/integrations/supabase/types";

async function assertAiDesignAllowed(userId: string) {
  const ent = await getMerchantEntitlements(userId);
  if (!ent.aiStudioAllowed) {
    throw new Error("AI Website Designer requires the Growth (₹249/mo) or Premium (₹899/mo) plan. Upgrade in Billing.");
  }
  return ent;
}

export const listAiDesignSessions = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const [{ data: sessions, error }, ent] = await Promise.all([
      context.supabase
        .from("ai_design_sessions")
        .select("id, title, created_at, updated_at")
        .eq("owner_id", context.userId)
        .order("updated_at", { ascending: false })
        .limit(30),
      getMerchantEntitlements(context.userId),
    ]);
    if (error) throw new Error("Could not load your AI design sessions.");
    return {
      sessions: sessions ?? [],
      aiMonth: ent.aiCreditsUsed,
      aiLimit: ent.aiCreditsMonthly,
      aiCreditsRemaining: ent.aiCreditsRemaining,
      isUnlimitedAi: ent.isUnlimitedAi,
      aiResetAt: ent.aiResetAt,
      planId: ent.planId,
      planName: ent.planName,
      isPaid: ent.isPaid,
      isTrialing: ent.isTrialing,
      isPremium: ent.aiStudioAllowed,
      aiStudioAllowed: ent.aiStudioAllowed,
      premiumCustomizationAllowed: ent.premiumCustomizationAllowed,
      aiConfigured: Boolean(process.env["LOVABLE_API_KEY"]),
    };
  });

export const getAiDesignSession = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({ sessionId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const [{ data: session, error: sErr }, { data: messages, error: mErr }] = await Promise.all([
      context.supabase
        .from("ai_design_sessions")
        .select("id, title, snapshot_theme, created_at, updated_at")
        .eq("id", data.sessionId)
        .eq("owner_id", context.userId)
        .single(),
      context.supabase
        .from("ai_design_messages")
        .select("id, role, content, has_reference_image, image_kind, changes, patch, theme_before, theme_after, created_at")
        .eq("session_id", data.sessionId)
        .eq("owner_id", context.userId)
        .order("created_at", { ascending: true })
        .limit(100),
    ]);
    if (sErr || !session) throw new Error("Design conversation not found.");
    if (mErr) throw new Error("Could not load conversation messages.");
    return {
      session,
      messages: (messages ?? []).map((m) => ({
        ...m,
        changes: Array.isArray(m.changes) ? (m.changes as string[]) : [],
        theme_before: m.theme_before ? parseTheme(m.theme_before) : null,
        theme_after: m.theme_after ? parseTheme(m.theme_after) : null,
      })),
    };
  });

export const createAiDesignSession = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({ title: z.string().trim().min(1).max(120).optional() }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAiDesignAllowed(context.userId);
    const { data: created, error } = await context.supabase
      .from("ai_design_sessions")
      .insert({
        owner_id: context.userId,
        title: data.title ?? "New design session",
      })
      .select("id, title, created_at, updated_at")
      .single();
    if (error || !created) throw new Error("Could not start a new design session.");
    return created;
  });

export const runAiDesignAssistant = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => aiDesignRequestSchema.parse(input))
  .handler(async ({ context, data }) => {
    await assertAiDesignAllowed(context.userId);
    const key = process.env["LOVABLE_API_KEY"];
    if (!key) {
      throw new Error("AI Website Designer is not configured on the server yet (LOVABLE_API_KEY missing).");
    }

    if (data.uploadedAsset) {
      const { isOwnImagePath } = await import("./images.server");
      if (!isOwnImagePath(data.uploadedAsset.path, context.userId)) {
        throw new Error("Uploaded asset does not belong to your store.");
      }
    }

    const { requestId, creditCost } = await assertAndReserveAiOperation({
      userId: context.userId,
      kind: "website_design",
      payloadSummary: {
        message: data.message,
        hasReferenceImage: !!data.referenceImage,
        uploadedAssetTarget: data.uploadedAsset?.target ?? null,
      },
    });

    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { generateAiDesignPlan } = await import("./ai-design.server");
    const { safeAiError } = await import("./ai.server");

    try {
      let sessionId = data.sessionId;
      if (sessionId) {
        const { data: existing, error: exErr } = await context.supabase
          .from("ai_design_sessions")
          .select("id")
          .eq("id", sessionId)
          .eq("owner_id", context.userId)
          .single();
        if (exErr || !existing) throw new Error("Design conversation not found.");
      } else {
        const title = data.message.replace(/\s+/g, " ").trim().slice(0, 80) || "Design session";
        const { data: created, error: cErr } = await context.supabase
          .from("ai_design_sessions")
          .insert({ owner_id: context.userId, title })
          .select("id")
          .single();
        if (cErr || !created) throw new Error("Could not create AI design session.");
        sessionId = created.id;
      }

      const [{ data: profile }, { data: products }, { data: pastMsgs }] = await Promise.all([
        context.supabase.from("profiles").select("store_name").eq("id", context.userId).single(),
        context.supabase.from("products").select("category").eq("owner_id", context.userId).limit(200),
        context.supabase
          .from("ai_design_messages")
          .select("role, content")
          .eq("session_id", sessionId)
          .eq("owner_id", context.userId)
          .order("created_at", { ascending: false })
          .limit(8),
      ]);

      const categories = [...new Set((products ?? []).map((p) => p.category).filter((c): c is string => !!c))];
      const history = (pastMsgs ?? [])
        .reverse()
        .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

      const { plan, runId } = await generateAiDesignPlan({
        key,
        storeName: profile?.store_name ?? "My Store",
        categories,
        currentTheme: data.currentTheme,
        history,
        userMessage: data.message,
        referenceImage: data.referenceImage,
        uploadedAssetTarget: data.uploadedAsset?.target,
      });

      const nextTheme: Theme = applyAiDesignPatch(data.currentTheme, plan.patch, {
        ownerId: context.userId,
        ...(data.uploadedAsset ? { uploadedAsset: data.uploadedAsset } : {}),
      });

      const now = new Date().toISOString();

      await Promise.all([
        db
          .from("ai_requests")
          .update({
            output: { summary: plan.summary, changes: plan.changes, runId, credits_used: creditCost } as unknown as Json,
            status: "success",
            finished_at: now,
          })
          .eq("id", requestId)
          .eq("owner_id", context.userId),
        ...(data.previewOnly === false
          ? [
              context.supabase
                .from("store_themes")
                .upsert({ owner_id: context.userId, draft: nextTheme as unknown as Json, updated_at: now }, { onConflict: "owner_id" }),
            ]
          : []),
        context.supabase
          .from("ai_design_sessions")
          .update({ snapshot_theme: nextTheme as unknown as Json, updated_at: now })
          .eq("id", sessionId)
          .eq("owner_id", context.userId),
      ]);

      await context.supabase.from("ai_design_messages").insert({
        session_id: sessionId,
        owner_id: context.userId,
        role: "user",
        content: data.message,
        has_reference_image: !!data.referenceImage,
        image_kind: data.referenceImage ? "reference" : data.uploadedAsset?.target ?? null,
      });

      const { data: assistantMsg } = await context.supabase
        .from("ai_design_messages")
        .insert({
          session_id: sessionId,
          owner_id: context.userId,
          role: "assistant",
          content: plan.summary,
          changes: plan.changes as unknown as Json,
          patch: plan.patch as unknown as Json,
          theme_before: data.currentTheme as unknown as Json,
          theme_after: nextTheme as unknown as Json,
          ai_request_id: requestId,
        })
        .select("id, created_at")
        .single();

      await db.from("audit_log").insert({
        owner_id: context.userId,
        action: "ai_design.applied",
        entity: "store_theme",
        entity_id: context.userId,
        details: { session_id: sessionId, changes: plan.changes, has_reference_image: !!data.referenceImage } as unknown as Json,
        actor: context.userId,
      });

      return {
        sessionId,
        messageId: assistantMsg?.id ?? null,
        summary: plan.summary,
        changes: plan.changes,
        nextTheme,
        themeBefore: data.currentTheme,
        warnings: contrastWarnings(nextTheme.colors),
        previewOnly: data.previewOnly !== false,
      };
    } catch (error) {
      const failure = safeAiError(error);
      await db
        .from("ai_requests")
        .update({ status: "error", error: failure.message, finished_at: new Date().toISOString() })
        .eq("id", requestId)
        .eq("owner_id", context.userId);
      if ([402, 403].includes(failure.status)) {
        await db.from("ai_service_state").upsert({ id: "gateway", reason: failure.message, status_code: failure.status, blocked: true });
      }
      throw new Error(failure.message);
    }
  });

export const applyAiDesignSnapshot = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({ messageId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAiDesignAllowed(context.userId);
    const { data: msg, error } = await context.supabase
      .from("ai_design_messages")
      .select("id, theme_after")
      .eq("id", data.messageId)
      .eq("owner_id", context.userId)
      .single();
    if (error || !msg || !msg.theme_after) {
      throw new Error("AI design preview snapshot not found.");
    }
    const theme = themeSchema.parse(parseTheme(msg.theme_after));
    const { isOwnImagePath } = await import("./images.server");
    const { themeImagePaths } = await import("./theme-rules");
    for (const p of themeImagePaths(theme)) {
      if (!isOwnImagePath(p, context.userId)) throw new Error("Theme images must belong to your store.");
    }
    const now = new Date().toISOString();
    const { error: saveErr } = await context.supabase
      .from("store_themes")
      .upsert({ owner_id: context.userId, draft: theme as unknown as Json, updated_at: now }, { onConflict: "owner_id" });
    if (saveErr) throw new Error("Could not apply this AI design to your store draft.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    await db.from("audit_log").insert({
      owner_id: context.userId,
      action: "ai_design.applied_from_preview",
      entity: "store_theme",
      entity_id: context.userId,
      details: { message_id: msg.id } as unknown as Json,
      actor: context.userId,
    });
    return { theme };
  });

export const restoreAiDesignSnapshot = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({ messageId: z.string().uuid(), which: z.enum(["before", "after"]) }).parse(input))
  .handler(async ({ context, data }) => {
    await assertAiDesignAllowed(context.userId);
    const { data: msg, error } = await context.supabase
      .from("ai_design_messages")
      .select("id, theme_before, theme_after")
      .eq("id", data.messageId)
      .eq("owner_id", context.userId)
      .single();
    if (error || !msg) throw new Error("Design snapshot not found.");
    const raw = data.which === "before" ? msg.theme_before : msg.theme_after;
    if (!raw) throw new Error("This message does not have a saved design snapshot.");
    const theme = themeSchema.parse(parseTheme(raw));
    const now = new Date().toISOString();
    const { error: saveErr } = await context.supabase
      .from("store_themes")
      .upsert({ owner_id: context.userId, draft: theme as unknown as Json, updated_at: now }, { onConflict: "owner_id" });
    if (saveErr) throw new Error("Could not restore this AI snapshot.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    await db.from("audit_log").insert({
      owner_id: context.userId,
      action: "ai_design.restored",
      entity: "store_theme",
      entity_id: context.userId,
      details: { message_id: msg.id, which: data.which } as unknown as Json,
      actor: context.userId,
    });
    return { theme };
  });
