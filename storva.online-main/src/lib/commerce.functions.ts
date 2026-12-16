import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireVerifiedUser } from "@/integrations/supabase/verified-user-middleware";
import { commerceSchema, type InternationalCurrency, type Region } from "./pricing-rules";
import { bankAccountSchema, maskBankAccount } from "./bank-account-rules";
import { dbSetupHint, friendlyDbError, parseSchemaError } from "./order-rules";
import type { Json } from "@/integrations/supabase/types";

export const getCommerceSettings = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const [{ data, error }, { razorpayKeys }, { readMerchantUpiConfig }] = await Promise.all([
      context.supabase.from("store_commerce_settings").select("*").eq("owner_id", context.userId).maybeSingle(),
      import("./razorpay.server"),
      import("./upi.server"),
    ]);
    if (error) throw new Error(dbSetupHint(error, "Could not load shipping & GST settings."));
    const upiConfig = await readMerchantUpiConfig(context.userId).catch(() => null);
    const n = (v: number | string | null | undefined) => (v === null || v === undefined ? null : Number(v));
    return {
      legalName: data?.legal_name ?? "", gstin: data?.gstin ?? "", businessAddress: data?.business_address ?? "", businessState: data?.business_state ?? "",
      gstEnabled: data?.gst_enabled ?? false, pricesIncludeGst: data?.prices_include_gst ?? true, defaultGstRate: n(data?.default_gst_rate) ?? 18,
      invoicePrefix: data?.invoice_prefix ?? "INV", shippingFlatRate: n(data?.shipping_flat_rate) ?? 0, freeShippingAbove: n(data?.free_shipping_above),
      codEnabled: data?.cod_enabled ?? true, onlineUpiEnabled: data?.online_upi_enabled ?? true,
      merchantUpiId: upiConfig?.upiId ?? "",
      merchantUpiName: upiConfig?.payeeName ?? "",
      merchantUpiNote: upiConfig?.note ?? "",
      internationalPaymentsEnabled: data?.international_payments_enabled ?? false,
      paypalEnabled: data?.paypal_enabled ?? false,
      internationalCurrency: (data?.international_currency as InternationalCurrency | undefined) ?? "USD",
      gatewayConfigured: Boolean(razorpayKeys()),
      codFee: n(data?.cod_fee) ?? 0, codMaxOrder: n(data?.cod_max_order),
      regions: (Array.isArray(data?.regions) ? data!.regions : []) as unknown as Region[],
    };
  });

export const saveCommerceSettings = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => commerceSchema.extend({ reauthToken: z.string().optional() }).parse(input))
  .handler(async ({ context, data }) => {
    const { readMerchantUpiConfig, writeMerchantUpiConfig } = await import("./upi.server");
    const prevUpi = await readMerchantUpiConfig(context.userId).catch(() => null);
    const incomingUpi = (data.merchantUpiId ?? "").trim();
    const upiChanged = incomingUpi !== (prevUpi?.upiId ?? "").trim();
    if (upiChanged) {
      const { assertReauthOrThrow } = await import("./reauth.server");
      await assertReauthOrThrow(context.userId, data.reauthToken, "updating your UPI ID");
    }

    const fullPayload = {
      owner_id: context.userId, legal_name: data.legalName, gstin: data.gstin || null, business_address: data.businessAddress, business_state: data.businessState,
      gst_enabled: data.gstEnabled, prices_include_gst: data.pricesIncludeGst, default_gst_rate: data.defaultGstRate, invoice_prefix: data.invoicePrefix,
      shipping_flat_rate: data.shippingFlatRate, free_shipping_above: data.freeShippingAbove, cod_enabled: data.codEnabled, online_upi_enabled: data.onlineUpiEnabled,
      international_payments_enabled: data.internationalPaymentsEnabled, paypal_enabled: data.paypalEnabled, international_currency: data.internationalCurrency,
      cod_fee: data.codFee,
      cod_max_order: data.codMaxOrder, regions: data.regions as unknown as Json, updated_at: new Date().toISOString(),
    };
    let schemaWarning: string | null = null;
    const { error } = await context.supabase.from("store_commerce_settings").upsert(fullPayload, { onConflict: "owner_id" });
    if (error) {
      if (["42703", "PGRST204"].includes(error.code ?? "") || /column .* does not exist|schema cache/i.test(error.message ?? "")) {
        const corePayload = {
          owner_id: context.userId, legal_name: data.legalName, gstin: data.gstin || null, business_address: data.businessAddress, business_state: data.businessState,
          gst_enabled: data.gstEnabled, prices_include_gst: data.pricesIncludeGst, default_gst_rate: data.defaultGstRate, invoice_prefix: data.invoicePrefix,
          shipping_flat_rate: data.shippingFlatRate, free_shipping_above: data.freeShippingAbove, cod_enabled: data.codEnabled,
          cod_fee: data.codFee, cod_max_order: data.codMaxOrder, regions: data.regions as unknown as Json, updated_at: new Date().toISOString(),
        };
        const { error: coreErr } = await context.supabase.from("store_commerce_settings").upsert(corePayload, { onConflict: "owner_id" });
        if (coreErr) throw new Error(coreErr.message.includes("gstin") ? "Enter a valid 15-character GSTIN." : dbSetupHint(coreErr, "Could not save shipping & GST settings."));
        schemaWarning = `${dbSetupHint(error, "Some payment toggle columns require database/apply-missing.sql.")} (Shipping, GST, and Direct UPI details were saved.)`;
      } else {
        throw new Error(error.message.includes("gstin") ? "Enter a valid 15-character GSTIN." : dbSetupHint(error, "Could not save shipping & GST settings."));
      }
    }
    await writeMerchantUpiConfig(context.userId, {
      upiId: data.merchantUpiId ?? "",
      payeeName: data.merchantUpiName ?? "",
      note: data.merchantUpiNote ?? "",
    });
    if (upiChanged) {
      const { sendSecurityChangeEmail } = await import("./reauth.server");
      await sendSecurityChangeEmail({
        ownerId: context.userId,
        changeSummary: "Merchant UPI ID updated",
        link: "/payments",
      });
    }
    return { ok: true, schemaWarning };
  });

/** Merchant-only bank account lookup: never returns the raw account number to the browser. */
export const getBankAccount = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("merchant_bank_accounts")
      .select("account_holder_name, account_number_last4, ifsc_code, bank_name, upi_id, updated_at")
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (error) {
      const parsed = parseSchemaError(error);
      console.error("[bank-account] load error:", error);
      if (parsed.code === "42P01" || parsed.code === "PGRST205") {
        return {
          linked: false,
          accountHolderName: "",
          maskedAccountNumber: "",
          last4: "",
          ifscCode: "",
          bankName: "",
          upiId: "",
          updatedAt: null as string | null,
          schemaError: parsed.userMessage,
        };
      }
      throw new Error(dbSetupHint(error, "Could not load payout bank details."));
    }
    if (!data) {
      return {
        linked: false,
        accountHolderName: "",
        maskedAccountNumber: "",
        last4: "",
        ifscCode: "",
        bankName: "",
        upiId: "",
        updatedAt: null as string | null,
        schemaError: null as string | null,
      };
    }
    return {
      linked: true,
      accountHolderName: data.account_holder_name,
      maskedAccountNumber: maskBankAccount(data.account_number_last4),
      last4: data.account_number_last4,
      ifscCode: data.ifsc_code,
      bankName: data.bank_name ?? "",
      upiId: data.upi_id ?? "",
      updatedAt: data.updated_at,
      schemaError: null as string | null,
    };
  });

export const saveBankAccount = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => bankAccountSchema.extend({ reauthToken: z.string().optional() }).parse(input))
  .handler(async ({ context, data }) => {
    const { assertReauthOrThrow, sendSecurityChangeEmail } = await import("./reauth.server");
    await assertReauthOrThrow(
      context.userId,
      data.reauthToken,
      "updating your payout bank account details",
    );

    let resolvedAcc = data.accountNumber;
    if (!resolvedAcc) {
      const { data: existing, error: fetchErr } = await context.supabase
        .from("merchant_bank_accounts")
        .select("account_number")
        .eq("owner_id", context.userId)
        .maybeSingle();
      if (fetchErr) throw new Error(dbSetupHint(fetchErr, "Could not verify existing bank account."));
      if (!existing?.account_number) {
        throw new Error("Enter your bank account number.");
      }
      resolvedAcc = existing.account_number;
    }

    const last4 = resolvedAcc.slice(-4);
    const { error } = await context.supabase.from("merchant_bank_accounts").upsert({
      owner_id: context.userId,
      account_holder_name: data.accountHolderName,
      account_number: resolvedAcc,
      account_number_last4: last4,
      ifsc_code: data.ifscCode,
      bank_name: data.bankName ?? "",
      upi_id: data.upiId || null,
      updated_at: new Date().toISOString(),
    }, { onConflict: "owner_id" });
    if (error) {
      if (error.message.includes("ifsc")) {
        console.error("[bank-account] validation error (IFSC):", error);
        throw new Error("Enter a valid 11-character IFSC code (e.g. HDFC0001234).");
      }
      if (error.message.includes("account_number")) {
        console.error("[bank-account] validation error (account_number):", error);
        throw new Error("Bank account number must be 6 to 18 digits.");
      }
      throw new Error(dbSetupHint(error, "Could not save payout bank details."));
    }

    const { error: auditErr } = await context.supabase.from("audit_log").insert({
      owner_id: context.userId,
      action: "merchant_bank_account.updated",
      entity: "merchant_bank_accounts",
      entity_id: context.userId,
      actor: context.userId,
      details: { last4, ifsc_code: data.ifscCode, has_upi: Boolean(data.upiId) },
    });
    if (auditErr) {
      console.error("[bank-account] audit_log insert error:", auditErr);
    }

    if (data.upiId !== undefined) {
      const { writeMerchantUpiConfig } = await import("./upi.server");
      await writeMerchantUpiConfig(context.userId, {
        upiId: data.upiId,
        payeeName: data.accountHolderName,
      });
    }

    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: existingDefault } = await (supabaseAdmin as any)
        .from("merchant_payout_bank_accounts")
        .select("id")
        .eq("owner_id", context.userId)
        .eq("is_default", true)
        .maybeSingle();
      if (existingDefault?.id) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (supabaseAdmin as any)
          .from("merchant_payout_bank_accounts")
          .update({
            account_holder_name: data.accountHolderName,
            bank_name: data.bankName ?? "",
            account_number: resolvedAcc,
            account_number_last4: last4,
            ifsc_code: data.ifscCode,
            upi_id: data.upiId || null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existingDefault.id)
          .eq("owner_id", context.userId);
      } else {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (supabaseAdmin as any)
          .from("merchant_payout_bank_accounts")
          .insert({
            owner_id: context.userId,
            account_holder_name: data.accountHolderName,
            bank_name: data.bankName ?? "",
            account_number: resolvedAcc,
            account_number_last4: last4,
            ifsc_code: data.ifscCode,
            account_type: "savings",
            upi_id: data.upiId || null,
            is_default: true,
          });
      }
    } catch {
      /* optional sync before 0032 migration */
    }

    await sendSecurityChangeEmail({
      ownerId: context.userId,
      changeSummary: `Payout bank account updated (••••${last4})`,
      link: "/settings",
    });

    return {
      ok: true,
      maskedAccountNumber: maskBankAccount(last4),
      last4,
    };
  });

/** Everything needed to print a tax invoice / bill of supply for one order. */
export const getInvoice = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({ orderId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const [order, seller, profile] = await Promise.all([
      context.supabase.from("orders").select("*, order_items(title, quantity, unit_price, line_total, hsn_code, gst_rate, taxable_value, tax_amount)").eq("id", data.orderId).eq("owner_id", context.userId).single(),
      context.supabase.from("store_commerce_settings").select("legal_name, gstin, business_address, business_state").eq("owner_id", context.userId).maybeSingle(),
      context.supabase.from("profiles").select("store_name").eq("id", context.userId).single(),
    ]);
    if (order.error || !order.data) throw new Error("Order not found.");
    if (!order.data.invoice_number) throw new Error("This order has no invoice yet. Confirm the order to issue one.");
    return { order: order.data, seller: seller.data, storeName: profile.data?.store_name ?? "" };
  });

export const updateOrderShipping = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({
    id: z.string().uuid(), courier: z.string().trim().max(60), trackingNumber: z.string().trim().max(60),
    trackingUrl: z.union([z.literal(""), z.string().trim().url().max(300).refine(u => u.startsWith("https://"), "Tracking link must start with https://")]),
  }).parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("update_order_shipping", { _order_id: data.id, _courier: data.courier, _tracking_number: data.trackingNumber, _tracking_url: data.trackingUrl });
    if (error) throw new Error(friendlyDbError(error.message));
    return { ok: true };
  });

export const setCustomerCodBlock = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), blocked: z.boolean() }).parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.from("customers").update({ cod_blocked: data.blocked, updated_at: new Date().toISOString() }).eq("id", data.id).eq("owner_id", context.userId).select("id").single();
    if (error) throw new Error("Could not update this customer.");
    return { ok: true };
  });

export const getShippingServicesStatus = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async () => {
    const { shiprocketConfigured } = await import("./shiprocket.server");
    return {
      shiprocketConfigured: shiprocketConfigured(),
    };
  });

export const createShiprocketShipment = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({ orderId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { shiprocketConfigured, createShiprocketOrder, assignShiprocketAwb } = await import("./shiprocket.server");
    if (!shiprocketConfigured()) {
      throw new Error("Shiprocket is not configured. Add SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD to secrets.");
    }

    const { data: order, error } = await context.supabase
      .from("orders")
      .select("*, order_items(*)")
      .eq("id", data.orderId)
      .eq("owner_id", context.userId)
      .single();

    if (error || !order) throw new Error("Order not found.");
    if (!order.shipping_address) throw new Error("This order has no shipping address.");

    const rawAddr = (order.shipping_address ?? {}) as {
      line1?: string;
      line2?: string;
      city?: string;
      state?: string;
      pincode?: string;
    };

    const shippingAddress: {
      line1: string;
      line2?: string;
      city: string;
      state: string;
      pincode: string;
    } = {
      line1: rawAddr.line1 || "Customer Address",
      ...(rawAddr.line2 ? { line2: rawAddr.line2 } : {}),
      city: rawAddr.city || "Kochi",
      state: rawAddr.state || "Kerala",
      pincode: rawAddr.pincode || "682001",
    };

    const items = (order.order_items ?? []).map(
      (i: { id: string; title: string; quantity: number; unit_price: number | string; hsn_code: string | null }) => ({
        id: i.id,
        title: i.title,
        quantity: i.quantity,
        price: Number(i.unit_price),
        hsn: i.hsn_code,
      }),
    );

    // 1. Create order in Shiprocket
    const created = await createShiprocketOrder({
      orderId: order.id,
      orderNumber: order.order_number ?? 1000,
      orderDate: order.created_at,
      customerName: order.customer_name,
      customerPhone: order.customer_phone,
      customerEmail: order.customer_email,
      shippingAddress,
      items,
      subtotal: Number(order.subtotal),
      shippingFee: Number(order.shipping_fee || 0),
      paymentMethod: order.payment_status === "paid" ? "Prepaid" : "COD",
    });

    // 2. Assign AWB
    let courierName = "Shiprocket Express";
    let awbCode = "";
    try {
      const assigned = await assignShiprocketAwb(created.shipmentId);
      courierName = assigned.courierName;
      awbCode = assigned.awbCode;
    } catch {
      // If assignment is delayed, use shipment ID
      awbCode = `SR-${created.shipmentId}`;
    }

    const trackingUrl = `https://shiprocket.co//tracking/${awbCode}`;

    // 3. Save courier and tracking to order
    await context.supabase.rpc("update_order_shipping", {
      _order_id: order.id,
      _courier: courierName,
      _tracking_number: awbCode,
      _tracking_url: trackingUrl,
    });

    return {
      courier: courierName,
      trackingNumber: awbCode,
      trackingUrl,
    };
  });

export const syncShiprocketTracking = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({ orderId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { shiprocketConfigured, trackShiprocketShipment } = await import("./shiprocket.server");
    if (!shiprocketConfigured()) {
      throw new Error("Shiprocket is not configured.");
    }

    const { data: order, error } = await context.supabase
      .from("orders")
      .select("id, tracking_number, status")
      .eq("id", data.orderId)
      .eq("owner_id", context.userId)
      .single();

    if (error || !order) throw new Error("Order not found.");
    if (!order.tracking_number) throw new Error("This order has no tracking number yet.");

    const track = await trackShiprocketShipment(order.tracking_number);

    // If marked delivered in Shiprocket, update STORVA status
    const isDelivered = track.currentStatus.toLowerCase().includes("delivered") || track.statusCode === 7;
    if (isDelivered && order.status !== "delivered" && order.status !== "cancelled") {
      await context.supabase.rpc("set_order_status", {
        _order_id: order.id,
        _status: "delivered",
      });
    }

    return track;
  });
