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

/**
 * Ensures the signed-in merchant has a profiles row (with a unique default slug) and free subscription row,
 * even if the database auth signup trigger wasn't installed when their account was created.
 */
async function ensureMerchantProfile(
  userId: string,
  claims: Record<string, unknown>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<Record<string, any>> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const adminProfiles = (supabaseAdmin as any).from("profiles");
  const { data: existing, error: readErr } = await adminProfiles.select("*").eq("id", userId).maybeSingle();
  if (readErr) {
    throw new Error("Could not load your store profile.");
  }
  if (existing) {
    return existing;
  }

  const email = typeof claims["email"] === "string" ? claims["email"] : "";
  const metaName =
    typeof claims["name"] === "string"
      ? claims["name"]
      : typeof claims["full_name"] === "string"
        ? claims["full_name"]
        : "";
  const displayName = (metaName || (email ? email.split("@")[0] : "") || "").trim() || null;
  const defaultSlug = `store-${userId.replace(/-/g, "").slice(0, 8)}`;

  const { data: inserted, error: insertErr } = await adminProfiles
    .upsert(
      {
        id: userId,
        display_name: displayName,
        store_name: "My Store",
        store_slug: defaultSlug,
      },
      { onConflict: "id" },
    )
    .select("*")
    .single();

  if (insertErr || !inserted) {
    throw new Error("Could not initialize your store profile.");
  }

  await supabaseAdmin
    .from("subscriptions")
    .upsert(
      { owner_id: userId, plan_id: "free", billing_interval: "monthly", status: "free" },
      { onConflict: "owner_id", ignoreDuplicates: true },
    )
    .then(() => undefined, () => undefined);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (supabaseAdmin as any)
    .from("store_settings")
    .upsert({ owner_id: userId }, { onConflict: "owner_id", ignoreDuplicates: true })
    .then(() => undefined, () => undefined);

  return inserted;
}

/** Ensures a store has a published storefront theme so its public link opens immediately after registration. */
export async function ensureInitialPublishedTheme(ownerId: string, recommendedTheme?: string | null) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: existing } = await supabaseAdmin
    .from("store_themes")
    .select("owner_id, published")
    .eq("owner_id", ownerId)
    .maybeSingle();

  if (existing?.published) return;

  const { parseTheme } = await import("./theme-rules");
  const baseTheme = parseTheme(null);
  const now = new Date().toISOString();
  const payload = {
    owner_id: ownerId,
    draft: baseTheme as unknown as import("@/integrations/supabase/types").Json,
    published: baseTheme as unknown as import("@/integrations/supabase/types").Json,
    published_at: now,
    updated_at: now,
  };

  if (existing) {
    await supabaseAdmin
      .from("store_themes")
      .update({ published: payload.published, published_at: now, updated_at: now })
      .eq("owner_id", ownerId);
  } else {
    void recommendedTheme;
    await supabaseAdmin
      .from("store_themes")
      .upsert(payload, { onConflict: "owner_id" });
  }
}

/** Lightweight onboarding check used immediately after sign-in to route new merchants to /onboarding. */
export const getOnboardingStatus = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const profile = await ensureMerchantProfile(
      context.userId,
      context.claims as Record<string, unknown>,
    );
    return {
      onboardingCompleted: Boolean(profile["onboarding_completed"]),
      storeSlug: typeof profile["store_slug"] === "string" ? profile["store_slug"] : null,
    };
  });

/** The signed-in merchant's saved onboarding answers. */
export const getOnboardingProgress = createServerFn({ method: "GET" })
  .middleware([requireVerifiedUser])
  .handler(async ({ context }) => {
    const claims = context.claims as Record<string, unknown>;
    const data = await ensureMerchantProfile(context.userId, claims);
    const rawSlug = typeof data["store_slug"] === "string" ? data["store_slug"] : "";
    const placeholder = !data["onboarding_completed"] && /^store-[0-9a-f]{8}$/.test(rawSlug);
    return {
      ...data,
      store_slug: placeholder ? "" : rawSlug,
      first_name: typeof data["display_name"] === "string" ? data["display_name"] : "",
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
    await ensureMerchantProfile(context.userId, context.claims as Record<string, unknown>);
    const v = { ...data.values };
    if (v.store_slug != null) {
      v.store_slug = v.store_slug.trim().toLowerCase();
      const valid = isValidStoreSlug(v.store_slug);
      if (!valid.ok) throw new Error(valid.reason);
    }
    const { error } = await profiles(context)
      .update({ ...v, onboarding_step: data.step })
      .eq("id", context.userId);
    if (error) {
      if (error.code === "23505") throw new Error("slug already taken");
      if (["42703", "PGRST204"].includes(error.code ?? "") || /column .* does not exist|schema cache/i.test(error.message ?? "")) {
        // Persist core store_name & store_slug even before migration 0027 is run, and tell caller setup is incomplete.
        if (v.store_name != null || v.store_slug != null) {
          await context.supabase
            .from("profiles")
            .update({
              ...(v.store_name != null ? { store_name: v.store_name } : {}),
              ...(v.store_slug != null ? { store_slug: v.store_slug } : {}),
            })
            .eq("id", context.userId);
        }
        throw new Error("Database setup incomplete: run migration 0027 in Supabase SQL Editor.");
      }
      throw new Error("Could not save your progress.");
    }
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
    const cleanSlug = (p.store_slug ?? "").trim().toLowerCase();
    if (
      !p.store_name?.trim() ||
      !isValidStoreSlug(cleanSlug).ok ||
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
        store_slug: cleanSlug,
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
    await ensureInitialPublishedTheme(context.userId, p.recommended_theme).catch((e) =>
      console.error("Could not seed initial storefront theme:", e),
    );
    const { notifyOwnerEvent } = await import("./notifications.server");
    await notifyOwnerEvent({
      ownerId: context.userId,
      kind: "store_activity",
      title: `Store "${p.store_name}" is ready`,
      body: `Your store setup is complete (${storefrontHost(cleanSlug)}). You can now add products and start accepting orders.`,
      link: "/dashboard",
      sendEmail: true,
    });
    return { ok: true, slug: cleanSlug };
  });
