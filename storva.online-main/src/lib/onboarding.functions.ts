import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireVerifiedUser } from "@/integrations/supabase/verified-user-middleware";
import { UPI_VPA_RE } from "./bank-account-rules";
import { isValidStoreSlug, slugifyStoreName, storefrontHost, STORE_SLUG_RE } from "./domain-rules";

const SLUG_RE = STORE_SLUG_RE;

const COUNTRY_CODES: Record<string, string> = {
  India: "IN",
  "United States": "US",
  "United Kingdom": "GB",
  "United Arab Emirates": "AE",
  Singapore: "SG",
  Australia: "AU",
  Canada: "CA",
};

const TIMEZONES: Record<string, string> = {
  IN: "Asia/Kolkata",
  US: "America/New_York",
  GB: "Europe/London",
  AE: "Asia/Dubai",
  SG: "Asia/Singapore",
  AU: "Australia/Sydney",
  CA: "America/Toronto",
};

const CATEGORY_LABELS: Record<string, string> = {
  fashion: "Fashion & Apparel",
  food: "Food & Beverages",
  electronics: "Electronics",
  home: "Home & Living",
  beauty: "Beauty & Wellness",
  jewellery: "Jewellery & Accessories",
  books: "Books & Stationery",
  fitness: "Sports & Fitness",
  kids: "Kids & Baby",
  pets: "Pet Supplies",
  auto: "Automotive",
  art: "Art & Crafts",
  garden: "Plants & Garden",
  gifts: "Gifts & Handmade",
  other: "Other",
};

const text = (max: number) => z.string().max(max).nullable().optional();

const stepSchema = z.object({
  step: z.number().int().min(0).max(4),
  values: z
    .object({
      store_name: text(60),
      store_slug: text(30),
      business_country: text(2),
      business_currency: text(3),
      phone_country_code: text(6),
      business_phone: text(12),
      address_street: text(200),
      address_city: text(80),
      address_state: text(80),
      address_pincode: text(10),
      address_country: text(60),
      business_category: text(30),
      recommended_theme: text(30),
      referral_source: text(40),
    })
    .strict(),
});

// The new columns are not in the generated Supabase types yet, so the profiles table is used untyped here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const profiles = (ctx: { supabase: unknown }) => (ctx.supabase as any).from("profiles");

/** The signed-in merchant's saved onboarding answers. */
export const getOnboardingProgress = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const { data, error } = await profiles(context).select("*").eq("id", context.userId).single();
    if (error || !data) throw new Error("Could not load your setup progress.");
    // The database fills a placeholder link like "store-ab12cd34"; don't show that as the merchant's own choice.
    const placeholder = !data.onboarding_completed && /^store-[0-9a-f]{8}$/.test(data.store_slug ?? "");
    const claims = context.claims as Record<string, unknown>;
    return {
      ...data,
      store_slug: placeholder ? "" : data.store_slug,
      first_name: data.display_name ?? "",
      email: typeof claims["email"] === "string" ? claims["email"] : "",
      verified_phone: typeof claims["phone"] === "string" ? claims["phone"] : "",
    };
  });

/** Is this store address free? (Your own current address counts as free.) */
export const checkStoreSlugAvailability = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({ slug: z.string().trim().toLowerCase().max(40) }).parse(input))
  .handler(async ({ context, data }) => {
    const valid = isValidStoreSlug(data.slug);
    if (!valid.ok) return { available: false, reason: valid.reason };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("store_slug", data.slug)
      .neq("id", context.userId)
      .maybeSingle();
    if (error) throw new Error("Could not check that address right now.");
    return { available: !row, ...(row ? { reason: "Already taken by another store." } : {}) };
  });

/** Generates a clean URL-safe, unique store slug derived from the store name. */
export const generateAvailableStoreSlug = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => z.object({ storeName: z.string().trim().max(120) }).parse(input))
  .handler(async ({ context, data }) => {
    const base = slugifyStoreName(data.storeName);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    for (let i = 0; i < 12; i++) {
      const candidate = i === 0 ? base : `${base.slice(0, 26)}-${i + 1}`;
      if (!isValidStoreSlug(candidate).ok) continue;
      const { data: existing, error } = await supabaseAdmin
        .from("profiles")
        .select("id")
        .eq("store_slug", candidate)
        .neq("id", context.userId)
        .maybeSingle();
      if (error) throw new Error("Could not check available store addresses right now.");
      if (!existing) return { slug: candidate };
    }
    return { slug: `${base.slice(0, 21)}-${context.userId.replace(/-/g, "").slice(0, 6)}` };
  });

/** Saves one wizard step and remembers which step the merchant is on. */
export const saveOnboardingStep = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) => stepSchema.parse(input))
  .handler(async ({ context, data }) => {
    const v = data.values;
    if (v.store_slug != null) {
      const valid = isValidStoreSlug(v.store_slug);
      if (!valid.ok) throw new Error(valid.reason);
    }
    const { error } = await profiles(context)
      .update({ ...v, onboarding_step: data.step })
      .eq("id", context.userId);
    if (error) throw new Error(error.code === "23505" ? "slug already taken" : "Could not save your progress.");
    return { ok: true };
  });

/** Saves an optional Merchant UPI ID during store creation so direct UPI checkout is ready immediately. */
export const saveOnboardingUpi = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        merchantUpiId: z
          .union([z.literal(""), z.string().trim().max(100).regex(UPI_VPA_RE, "Enter a valid UPI ID (e.g. store@okaxis).")])
          .optional()
          .default(""),
        payeeName: z.string().trim().max(100).optional().default(""),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const cleanUpi = data.merchantUpiId.trim().toLowerCase();
    if (!cleanUpi) return { ok: true };
    const { writeMerchantUpiConfig } = await import("./upi.server");
    await writeMerchantUpiConfig(context.userId, {
      upiId: cleanUpi,
      payeeName: data.payeeName,
    });
    return { ok: true };
  });

/** Finishes setup: checks the required answers and copies them into the store profile used by Settings and the dashboard. */
export const completeOnboarding = createServerFn({ method: "POST" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const { data: p, error } = await profiles(context).select("*").eq("id", context.userId).single();
    if (error || !p) throw new Error("Could not load your details.");
    if (
      !p.store_name?.trim() ||
      !isValidStoreSlug(p.store_slug ?? "").ok ||
      !p.business_phone ||
      !p.address_street ||
      !p.address_city ||
      !p.address_state ||
      !p.address_pincode
    ) {
      throw new Error("Some required details are missing.");
    }
    const code = p.business_country || COUNTRY_CODES[p.address_country] || "IN";
    const { error: upErr } = await profiles(context)
      .update({
        onboarding_completed: true,
        onboarding_step: 4,
        country_code: code,
        country_name: p.address_country,
        currency: p.business_currency,
        timezone: TIMEZONES[code] ?? "UTC",
        calling_code: p.phone_country_code,
        phone: p.business_phone,
        street_address: p.address_street,
        city: p.address_city,
        state: p.address_state,
        pin_code: p.address_pincode,
        category: CATEGORY_LABELS[p.business_category ?? ""] ?? null,
      })
      .eq("id", context.userId);
    if (upErr) throw new Error("Could not finish setting up your store.");
    const { notifyOwnerEvent } = await import("./notifications.server");
    await notifyOwnerEvent({
      ownerId: context.userId,
      kind: "store_activity",
      title: `Store "${p.store_name}" is ready`,
      body: `Your store setup is complete (${storefrontHost(p.store_slug ?? "")}). You can now add products and start accepting orders.`,
      link: "/dashboard",
      sendEmail: true,
    });
    return { ok: true };
  });
