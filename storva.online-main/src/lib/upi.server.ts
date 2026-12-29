import { UPI_VPA_RE } from "./bank-account-rules";

export type MerchantUpiConfig = {
  upiId: string;
  payeeName: string;
  note: string;
};

/**
 * Reads the merchant's direct UPI configuration safely using service-role client.
 * Never exposes bank account numbers or IFSC codes.
 */
export async function readMerchantUpiConfig(ownerId: string): Promise<MerchantUpiConfig | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const [auditRes, bankRes, profileRes] = await Promise.all([
    supabaseAdmin
      .from("audit_log")
      .select("details")
      .eq("owner_id", ownerId)
      .eq("entity", "store_upi_config")
      .eq("action", "upi_config.updated")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then((r) => r, () => ({ data: null })),
    supabaseAdmin
      .from("merchant_bank_accounts")
      .select("upi_id, account_holder_name")
      .eq("owner_id", ownerId)
      .maybeSingle()
      .then((r) => r, () => ({ data: null })),
    supabaseAdmin
      .from("profiles")
      .select("store_name")
      .eq("id", ownerId)
      .maybeSingle()
      .then((r) => r, () => ({ data: null })),
  ]);

  const d = (auditRes?.data?.details ?? null) as Record<string, unknown> | null;
  const auditUpi = typeof d?.["upiId"] === "string" ? d["upiId"].trim().toLowerCase() : "";
  const auditName = typeof d?.["payeeName"] === "string" ? d["payeeName"].trim() : "";
  const auditNote = typeof d?.["note"] === "string" ? d["note"].trim() : "";

  const bankUpi = typeof bankRes?.data?.upi_id === "string" ? bankRes.data.upi_id.trim().toLowerCase() : "";
  const bankHolder = typeof bankRes?.data?.account_holder_name === "string" ? bankRes.data.account_holder_name.trim() : "";
  const storeName = typeof profileRes?.data?.store_name === "string" ? profileRes.data.store_name.trim() : "";

  const resolvedUpi = d ? auditUpi : bankUpi;
  if (!resolvedUpi || !UPI_VPA_RE.test(resolvedUpi)) {
    return null;
  }

  return {
    upiId: resolvedUpi,
    payeeName: auditName || bankHolder || storeName || "STORVA Merchant",
    note: auditNote,
  };
}

export async function writeMerchantUpiConfig(
  ownerId: string,
  config: { upiId: string; payeeName?: string; note?: string },
): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const cleanUpi = config.upiId.trim().toLowerCase();
  const cleanName = (config.payeeName ?? "").trim().slice(0, 100);
  const cleanNote = (config.note ?? "").trim().slice(0, 240);

  await supabaseAdmin.from("audit_log").insert({
    owner_id: ownerId,
    action: "upi_config.updated",
    entity: "store_upi_config",
    entity_id: ownerId,
    actor: ownerId,
    details: {
      upiId: cleanUpi,
      payeeName: cleanName,
      note: cleanNote,
    },
  });

  // Sync to merchant_bank_accounts if a row already exists (best-effort; never breaks if bank not linked yet)
  try {
    const { data: existing } = await supabaseAdmin
      .from("merchant_bank_accounts")
      .select("owner_id")
      .eq("owner_id", ownerId)
      .maybeSingle();
    if (existing) {
      await supabaseAdmin
        .from("merchant_bank_accounts")
        .update({ upi_id: cleanUpi || null, updated_at: new Date().toISOString() })
        .eq("owner_id", ownerId);
    }
  } catch {
    /* optional bank sync */
  }
}
