import { UPI_VPA_RE } from "./bank-account-rules";
import { dbSetupHint } from "./order-rules";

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

  const [commerceRes, auditRes, bankRes, profileRes] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabaseAdmin as any)
      .from("store_commerce_settings")
      .select("merchant_upi_id, merchant_upi_name, merchant_upi_note")
      .eq("owner_id", ownerId)
      .maybeSingle()
      .then(
        (r: { data: Record<string, unknown> | null; error: { code?: string; message?: string } | null }) => {
          if (r.error && !["42703", "PGRST204"].includes(String(r.error.code ?? ""))) {
            console.error("[upi] store_commerce_settings read error:", r.error);
          }
          return r;
        },
        () => ({ data: null, error: null }),
      ),
    supabaseAdmin
      .from("audit_log")
      .select("details")
      .eq("owner_id", ownerId)
      .eq("entity", "store_upi_config")
      .eq("action", "upi_config.updated")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then((r) => {
        if (r.error) console.error("[upi] audit_log read error:", r.error);
        return r;
      }, (err) => {
        console.error("[upi] audit_log read exception:", err);
        return { data: null };
      }),
    supabaseAdmin
      .from("merchant_bank_accounts")
      .select("upi_id, account_holder_name")
      .eq("owner_id", ownerId)
      .maybeSingle()
      .then((r) => {
        if (r.error) console.error("[upi] merchant_bank_accounts read error:", r.error);
        return r;
      }, (err) => {
        console.error("[upi] merchant_bank_accounts read exception:", err);
        return { data: null };
      }),
    supabaseAdmin
      .from("profiles")
      .select("store_name")
      .eq("id", ownerId)
      .maybeSingle()
      .then((r) => {
        if (r.error) console.error("[upi] profiles read error:", r.error);
        return r;
      }, (err) => {
        console.error("[upi] profiles read exception:", err);
        return { data: null };
      }),
  ]);

  const cRow = (!commerceRes?.error ? commerceRes?.data : null) as Record<string, unknown> | null;
  const dbUpi = typeof cRow?.["merchant_upi_id"] === "string" ? cRow["merchant_upi_id"].trim().toLowerCase() : "";
  const dbName = typeof cRow?.["merchant_upi_name"] === "string" ? cRow["merchant_upi_name"].trim() : "";
  const dbNote = typeof cRow?.["merchant_upi_note"] === "string" ? cRow["merchant_upi_note"].trim() : "";

  const d = (auditRes?.data?.details ?? null) as Record<string, unknown> | null;
  const auditUpi = typeof d?.["upiId"] === "string" ? d["upiId"].trim().toLowerCase() : "";
  const auditName = typeof d?.["payeeName"] === "string" ? d["payeeName"].trim() : "";
  const auditNote = typeof d?.["note"] === "string" ? d["note"].trim() : "";

  const bankUpi = typeof bankRes?.data?.upi_id === "string" ? bankRes.data.upi_id.trim().toLowerCase() : "";
  const bankHolder = typeof bankRes?.data?.account_holder_name === "string" ? bankRes.data.account_holder_name.trim() : "";
  const storeName = typeof profileRes?.data?.store_name === "string" ? profileRes.data.store_name.trim() : "";

  const resolvedUpi = dbUpi || (d ? auditUpi : bankUpi);
  if (!resolvedUpi || !UPI_VPA_RE.test(resolvedUpi)) {
    return null;
  }

  return {
    upiId: resolvedUpi,
    payeeName: dbName || auditName || bankHolder || storeName || "STORVA Merchant",
    note: dbNote || auditNote,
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

  const { error: auditErr } = await supabaseAdmin.from("audit_log").insert({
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
  if (auditErr) {
    throw new Error(dbSetupHint(auditErr, "Could not save Direct UPI details."));
  }

  // Persist directly on store_commerce_settings when columns are available
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error: commerceErr } = await (supabaseAdmin as any)
    .from("store_commerce_settings")
    .upsert(
      {
        owner_id: ownerId,
        merchant_upi_id: cleanUpi,
        merchant_upi_name: cleanName,
        merchant_upi_note: cleanNote,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "owner_id" },
    );
  if (commerceErr && !["42703", "PGRST204", "42P01", "PGRST205"].includes(String(commerceErr.code ?? ""))) {
    console.error("[upi] store_commerce_settings UPI sync error:", commerceErr);
  }

  // Sync to merchant_bank_accounts if a row already exists; log failures clearly
  const { data: existing, error: lookupErr } = await supabaseAdmin
    .from("merchant_bank_accounts")
    .select("owner_id")
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (lookupErr) {
    console.error("[upi] bank account sync lookup error:", lookupErr);
    return;
  }
  if (existing) {
    const { error: syncErr } = await supabaseAdmin
      .from("merchant_bank_accounts")
      .update({ upi_id: cleanUpi || null, updated_at: new Date().toISOString() })
      .eq("owner_id", ownerId);
    if (syncErr) {
      console.error("[upi] bank account UPI sync error:", syncErr);
    }
  }
}
