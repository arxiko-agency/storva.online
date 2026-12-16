import { createServerFn } from "@tanstack/react-start";
import { requireVerifiedUser } from "@/integrations/supabase/verified-user-middleware";
import { aiInput } from "./ai-tools";
import { assertAndReserveAiOperation, getMerchantEntitlements } from "./entitlements.server";
import { safeDbError } from "./safe-error";

export const getAiCreditsSummary = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    return getMerchantEntitlements(context.userId);
  });

export const getAiHistory = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("ai_requests")
      .select("id,kind,input,output,status,error,created_at")
      .eq("owner_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw safeDbError(error);
    return data ?? [];
  });

export const generateAi = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((d: unknown) => aiInput.parse(d))
  .handler(async ({ data, context }) => {
    const key = process.env["LOVABLE_API_KEY"];
    if (!key) return { text: null, error: "AI is not configured for this store.", requestId: null };

    let reservation: Awaited<ReturnType<typeof assertAndReserveAiOperation>>;
    try {
      reservation = await assertAndReserveAiOperation({
        userId: context.userId,
        kind: data.kind,
        payloadSummary: { details: data.details, language: data.language, tone: data.tone, hasImage: !!data.image },
      });
    } catch (err) {
      return {
        text: null,
        error: err instanceof Error ? err.message : "Could not verify AI plan access.",
        requestId: null,
      };
    }

    const { requestId, creditCost } = reservation;
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { generateGemini, safeAiError } = await import("./ai.server");

    try {
      let catalog: unknown[] = [];
      if (data.kind === "recommendations") {
        const { data: products, error } = await context.supabase
          .from("products")
          .select("id,title,category,price,description")
          .eq("owner_id", context.userId)
          .gt("stock", 0)
          .limit(100);
        if (error) throw safeDbError(error);
        catalog = products ?? [];
        if (!catalog.length) throw new Error("No in-stock products are available in your catalog.");
      }

      const result = await generateGemini(data, key, catalog);
      const { error } = await db
        .from("ai_requests")
        .update({
          output: { text: result.text, credits_used: creditCost },
          status: "success",
          finished_at: new Date().toISOString(),
        })
        .eq("id", requestId)
        .eq("owner_id", context.userId);
      if (error) {
        throw new Error("The result could not be saved. Check request history before starting another request.");
      }
      return { text: result.text, error: null, requestId, creditsUsed: creditCost };
    } catch (error) {
      const failure = safeAiError(error);
      await db
        .from("ai_requests")
        .update({ status: "error", error: failure.message, finished_at: new Date().toISOString() })
        .eq("id", requestId)
        .eq("owner_id", context.userId);
      if ([402, 403].includes(failure.status)) {
        await db
          .from("ai_service_state")
          .upsert({ id: "gateway", reason: failure.message, status_code: failure.status, blocked: true });
      }
      return { text: null, error: failure.message, requestId };
    }
  });
