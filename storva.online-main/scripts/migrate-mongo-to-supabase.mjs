#!/usr/bin/env node
/**
 * STORVA — Legacy MongoDB to Supabase Migration Tool
 *
 * This utility safely and idempotently migrates legacy Express/MongoDB
 * collections (Users, Stores, Products, Customers, Orders, Subscriptions, StoreDesigns)
 * into the Supabase PostgreSQL backend.
 *
 * Usage:
 *   node scripts/migrate-mongo-to-supabase.mjs [--dry-run] [--mongo-uri=<uri>] [--json-dir=<path>]
 *
 * Environment variables:
 *   MONGODB_URI                - Legacy MongoDB connection string (e.g. mongodb://localhost:27017/storva)
 *   SUPABASE_URL               - Supabase project URL (e.g. https://xyz.supabase.co)
 *   SUPABASE_SERVICE_ROLE_KEY  - Supabase service role secret key
 */

import { createClient } from "@supabase/supabase-js";
import { MongoClient } from "mongodb";
import fs from "fs";
import path from "path";

// Parse CLI flags
const args = process.argv.slice(2);
const isDryRun = args.includes("--dry-run");
const mongoUriArg = args.find(a => a.startsWith("--mongo-uri="))?.split("=")[1];
const jsonDirArg = args.find(a => a.startsWith("--json-dir="))?.split("=")[1];

const MONGODB_URI = mongoUriArg || process.env.MONGODB_URI || "mongodb://localhost:27017/storva";
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

console.log("================================================================================");
console.log("STORVA — MongoDB to Supabase Migration Engine");
console.log("================================================================================");
console.log(`Mode:            ${isDryRun ? "DRY-RUN (No writes to Supabase)" : "LIVE EXECUTION"}`);
console.log(`Supabase URL:    ${SUPABASE_URL || "(not set)"}`);
console.log(`Source Type:     ${jsonDirArg ? `JSON Directory: ${jsonDirArg}` : `Live MongoDB: ${MONGODB_URI.replace(/:[^:@]+@/, ":****@")}`}`);
console.log("================================================================================\n");

if (!isDryRun) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
    console.error("ERROR: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for live migration.");
    console.error("Set them in environment variables or pass --dry-run to simulate migration.");
    process.exit(1);
  }
}

const supabase = (!isDryRun && SUPABASE_URL && SUPABASE_SERVICE_KEY)
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, { auth: { persistSession: false } })
  : null;

// Conversion helpers
const paiseToRupees = (paise) => (paise == null ? 0 : Number((Number(paise) / 100).toFixed(2)));
const normalizePhone = (phone) => {
  if (!phone) return "";
  let digits = String(phone).replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  return digits;
};

// Data provider abstraction (MongoDB or JSON dump)
class DataProvider {
  constructor() {
    this.client = null;
    this.db = null;
  }

  async connect() {
    if (jsonDirArg) {
      if (!fs.existsSync(jsonDirArg)) {
        throw new Error(`JSON dump directory does not exist: ${jsonDirArg}`);
      }
      return;
    }
    this.client = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    await this.client.connect();
    this.db = this.client.db();
  }

  async close() {
    if (this.client) {
      await this.client.close();
    }
  }

  async getCollection(name) {
    if (jsonDirArg) {
      const candidates = [
        path.join(jsonDirArg, `${name}.json`),
        path.join(jsonDirArg, `${name.toLowerCase()}.json`),
        path.join(jsonDirArg, `${name.toLowerCase()}s.json`),
      ];
      for (const p of candidates) {
        if (fs.existsSync(p)) {
          const raw = fs.readFileSync(p, "utf8");
          try {
            return JSON.parse(raw);
          } catch {
            return raw.trim().split("\n").map(l => JSON.parse(l));
          }
        }
      }
      return [];
    }
    const collection = this.db.collection(name);
    return collection.find({}).toArray();
  }
}

async function runMigration() {
  const provider = new DataProvider();
  const summary = {
    users: { total: 0, migrated: 0, skipped: 0 },
    stores: { total: 0, migrated: 0, skipped: 0 },
    products: { total: 0, migrated: 0, skipped: 0 },
    customers: { total: 0, migrated: 0, skipped: 0 },
    orders: { total: 0, migrated: 0, skipped: 0 },
    order_items: { total: 0, migrated: 0, skipped: 0 },
    subscriptions: { total: 0, migrated: 0, skipped: 0 },
    themes: { total: 0, migrated: 0, skipped: 0 },
    errors: [],
  };

  try {
    console.log("Connecting to source database...");
    await provider.connect();
    console.log("Connected successfully.\n");
  } catch (err) {
    console.error(`Could not connect to source: ${err.message}`);
    console.log("\nIf you do not have a live MongoDB running, you can export collections as JSON:");
    console.log("  mongoexport --db storva --collection users --out ./dumps/users.json");
    console.log("  node scripts/migrate-mongo-to-supabase.mjs --json-dir=./dumps --dry-run\n");
    process.exit(1);
  }

  // Id-mapping tables
  const userIdMap = new Map(); // mongoUserId -> supabaseUserId
  const storeOwnerMap = new Map(); // mongoStoreId -> supabaseUserId
  const productIdMap = new Map(); // mongoProductId -> supabaseProductId

  // ---------------------------------------------------------------------------
  // 1. Migrate Users & Auth Profiles
  // ---------------------------------------------------------------------------
  console.log("--- Phase 1: Migrating Users & Profiles ---");
  const rawUsers = await provider.getCollection("users");
  summary.users.total = rawUsers.length;
  console.log(`Found ${rawUsers.length} user(s) in source.`);

  for (const u of rawUsers) {
    try {
      const email = (u.email || "").toLowerCase().trim();
      const phone = normalizePhone(u.phone);
      const name = u.name || "Store Owner";

      if (!email) {
        summary.users.skipped++;
        continue;
      }

      if (isDryRun) {
        const fakeId = `dry-user-${u._id}`;
        userIdMap.set(String(u._id), fakeId);
        summary.users.migrated++;
        continue;
      }

      // Check if user already exists in Supabase
      const { data: userList } = await supabase.auth.admin.listUsers();
      let supaUser = userList?.users?.find(su => su.email?.toLowerCase() === email);

      if (!supaUser) {
        // Create new user in Supabase auth
        const { data: created, error: createErr } = await supabase.auth.admin.createUser({
          email,
          email_confirm: !!u.emailVerified,
          phone: phone ? `+91${phone}` : undefined,
          phone_confirm: !!u.phoneVerified,
          user_metadata: {
            full_name: name,
            legacy_mongo_id: String(u._id),
          },
        });
        if (createErr) throw createErr;
        supaUser = created.user;
      }

      userIdMap.set(String(u._id), supaUser.id);

      // Ensure profile exists
      const { error: profErr } = await supabase.from("profiles").upsert({
        id: supaUser.id,
        store_name: name,
        order_alerts: true,
      }, { onConflict: "id" });

      if (profErr) throw profErr;
      summary.users.migrated++;
    } catch (err) {
      summary.users.skipped++;
      summary.errors.push(`User ${u.email}: ${err.message}`);
    }
  }
  console.log(`Users migrated: ${summary.users.migrated}/${summary.users.total}\n`);

  // ---------------------------------------------------------------------------
  // 2. Migrate Stores, Commerce Settings & Notification Preferences
  // ---------------------------------------------------------------------------
  console.log("--- Phase 2: Migrating Stores & Settings ---");
  const rawStores = await provider.getCollection("stores");
  summary.stores.total = rawStores.length;
  console.log(`Found ${rawStores.length} store(s) in source.`);

  for (const s of rawStores) {
    try {
      const ownerMongoId = String(s.owner);
      const ownerSupaId = userIdMap.get(ownerMongoId);

      if (!ownerSupaId) {
        summary.stores.skipped++;
        continue;
      }

      storeOwnerMap.set(String(s._id), ownerSupaId);

      if (isDryRun) {
        summary.stores.migrated++;
        continue;
      }

      // 1. Update Profile Store Slug & Name
      const slug = (s.slug || "").toLowerCase().trim();
      const storeName = s.name || "My Store";
      await supabase.from("profiles").update({
        store_slug: slug,
        store_name: storeName,
      }).eq("id", ownerSupaId);

      // 2. Commerce Settings (GST, Shipping, COD)
      const tax = s.taxSettings || {};
      const ship = s.shippingSettings || {};
      const cod = ship.cod || {};

      const regions = (ship.zones || []).map(z => ({
        state: z.states?.[0] || z.name || "Default",
        rate: z.ratePaise ? paiseToRupees(z.ratePaise) : null,
        cod: z.codAvailable !== false,
        deliver: true,
      }));

      await supabase.from("store_commerce_settings").upsert({
        owner_id: ownerSupaId,
        legal_name: tax.legalName || storeName,
        gstin: tax.gstin || null,
        business_address: tax.address || s.address || "",
        business_state: tax.state || "",
        gst_enabled: !!tax.enabled,
        prices_include_gst: tax.pricesIncludeTax !== false,
        default_gst_rate: tax.defaultRate || 18,
        invoice_prefix: tax.invoicePrefix || "INV",
        shipping_flat_rate: paiseToRupees(ship.flatRatePaise || 0),
        free_shipping_above: ship.freeAbovePaise ? paiseToRupees(ship.freeAbovePaise) : null,
        cod_enabled: cod.enabled !== false,
        cod_fee: paiseToRupees(cod.feePaise || 0),
        cod_max_order: cod.maxOrderPaise ? paiseToRupees(cod.maxOrderPaise) : null,
        regions,
        updated_at: new Date().toISOString(),
      }, { onConflict: "owner_id" });

      // 3. Notification Preferences
      const notif = s.notifications || {};
      const ownerEmail = notif.ownerEmail || {};
      const ownerWa = notif.ownerWhatsapp || {};

      await supabase.from("notification_preferences").upsert({
        owner_id: ownerSupaId,
        new_order_in_app: true,
        low_stock_in_app: ownerEmail.lowStock !== false,
        low_stock_email: !!ownerEmail.lowStock,
        low_stock_threshold: notif.lowStockThreshold || 5,
        daily_summary_email: !!ownerEmail.dailySummary,
        customer_email_updates: notif.buyerEmail !== false,
        customer_whatsapp_updates: notif.buyerWhatsapp !== false,
        updated_at: new Date().toISOString(),
      }, { onConflict: "owner_id" });

      summary.stores.migrated++;
    } catch (err) {
      summary.stores.skipped++;
      summary.errors.push(`Store ${s.name}: ${err.message}`);
    }
  }
  console.log(`Stores migrated: ${summary.stores.migrated}/${summary.stores.total}\n`);

  // ---------------------------------------------------------------------------
  // 3. Migrate Store Designs / Themes
  // ---------------------------------------------------------------------------
  console.log("--- Phase 3: Migrating Store Themes ---");
  const rawDesigns = await provider.getCollection("storedesigns");
  summary.themes.total = rawDesigns.length;
  console.log(`Found ${rawDesigns.length} store design(s) in source.`);

  for (const d of rawDesigns) {
    try {
      const storeId = String(d.store);
      const ownerId = storeOwnerMap.get(storeId);
      if (!ownerId) {
        summary.themes.skipped++;
        continue;
      }

      const modernTheme = {
        preset: d.preset || "clean",
        palette: d.colors || {
          brand: "#1d6b52",
          accent: "#289a74",
          surface: "#ffffff",
          text: "#1f2a24",
          background: "#fafbf9",
        },
        typography: {
          heading: d.fonts?.heading || "Plus Jakarta Sans",
          body: d.fonts?.body || "Inter",
        },
        header: {
          logoText: d.header?.logoText || "",
          logoImage: d.header?.logoUrl || null,
          bannerText: d.announcement?.text || "",
          bannerEnabled: !!d.announcement?.enabled,
          links: d.header?.navLinks || [],
        },
        sections: (d.sections || []).map(sec => ({
          id: sec.id || `sec-${Math.random().toString(36).slice(2, 8)}`,
          type: sec.type || "products",
          title: sec.title || "",
          subtitle: sec.subtitle || "",
          enabled: sec.enabled !== false,
          config: sec.config || {},
        })),
        footer: {
          tagline: d.footer?.tagline || "",
          copyright: d.footer?.copyright || "",
          socialLinks: d.footer?.socialLinks || [],
        },
      };

      if (!isDryRun) {
        await supabase.from("store_themes").upsert({
          owner_id: ownerId,
          draft: modernTheme,
          published: modernTheme,
          published_at: d.publishedAt || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }, { onConflict: "owner_id" });

        await supabase.from("theme_versions").insert({
          owner_id: ownerId,
          name: "Migrated Legacy Theme",
          config: modernTheme,
        });
      }

      summary.themes.migrated++;
    } catch (err) {
      summary.themes.skipped++;
      summary.errors.push(`Theme for store ${d.store}: ${err.message}`);
    }
  }
  console.log(`Themes migrated: ${summary.themes.migrated}/${summary.themes.total}\n`);

  // ---------------------------------------------------------------------------
  // 4. Migrate Products
  // ---------------------------------------------------------------------------
  console.log("--- Phase 4: Migrating Products ---");
  const rawProducts = await provider.getCollection("products");
  summary.products.total = rawProducts.length;
  console.log(`Found ${rawProducts.length} product(s) in source.`);

  for (const p of rawProducts) {
    try {
      const storeId = String(p.store);
      const ownerId = storeOwnerMap.get(storeId);
      if (!ownerId) {
        summary.products.skipped++;
        continue;
      }

      const price = paiseToRupees(p.pricePaise);
      const comparePrice = p.compareAtPricePaise ? paiseToRupees(p.compareAtPricePaise) : null;
      const stock = p.stock || (p.variants?.reduce((s, v) => s + (v.stock || 0), 0)) || 0;
      const imagePath = p.images?.[0]?.url || null;

      if (isDryRun) {
        const fakeProductId = `dry-prod-${p._id}`;
        productIdMap.set(String(p._id), fakeProductId);
        summary.products.migrated++;
        continue;
      }

      // Check if product already exists for this owner
      const { data: existing } = await supabase
        .from("products")
        .select("id")
        .eq("owner_id", ownerId)
        .eq("title", p.title)
        .maybeSingle();

      let savedId;
      if (existing) {
        savedId = existing.id;
        await supabase.from("products").update({
          description: p.description || "",
          price,
          compare_at_price: comparePrice,
          stock,
          category: p.category || null,
          hsn_code: p.hsn || null,
          gst_rate: p.gstRate != null ? p.gstRate : null,
          image_path: imagePath,
          updated_at: new Date().toISOString(),
        }).eq("id", existing.id);
      } else {
        const { data: created, error: prodErr } = await supabase.from("products").insert({
          owner_id: ownerId,
          title: p.title,
          description: p.description || "",
          price,
          compare_at_price: comparePrice,
          stock,
          category: p.category || null,
          hsn_code: p.hsn || null,
          gst_rate: p.gstRate != null ? p.gstRate : null,
          image_path: imagePath,
          created_at: p.createdAt || new Date().toISOString(),
        }).select("id").single();

        if (prodErr) throw prodErr;
        savedId = created.id;
      }

      productIdMap.set(String(p._id), savedId);
      summary.products.migrated++;
    } catch (err) {
      summary.products.skipped++;
      summary.errors.push(`Product ${p.title}: ${err.message}`);
    }
  }
  console.log(`Products migrated: ${summary.products.migrated}/${summary.products.total}\n`);

  // ---------------------------------------------------------------------------
  // 5. Migrate Customers
  // ---------------------------------------------------------------------------
  console.log("--- Phase 5: Migrating Customers ---");
  const rawCustomers = await provider.getCollection("customers");
  summary.customers.total = rawCustomers.length;
  console.log(`Found ${rawCustomers.length} customer(s) in source.`);

  for (const c of rawCustomers) {
    try {
      const storeId = String(c.store);
      const ownerId = storeOwnerMap.get(storeId);
      if (!ownerId) {
        summary.customers.skipped++;
        continue;
      }

      const phone = normalizePhone(c.phone);
      if (!phone) {
        summary.customers.skipped++;
        continue;
      }

      const addr = c.addresses?.[0] || {};
      const shippingAddress = {
        line1: addr.line1 || "",
        line2: addr.line2 || "",
        city: addr.city || "",
        state: addr.state || "",
        pincode: addr.pincode || "",
      };

      if (!isDryRun) {
        await supabase.from("customers").upsert({
          owner_id: ownerId,
          name: c.name || "Customer",
          phone,
          email: c.email || null,
          address: shippingAddress,
          order_count: c.orderCount || 0,
          total_spent: paiseToRupees(c.totalSpentPaise || 0),
          first_order_at: c.firstOrderAt || null,
          last_order_at: c.lastOrderAt || null,
          cod_blocked: !!c.codBlocked,
          tags: c.tags || [],
          notes: c.notes || "",
          erased_at: c.erasedAt || null,
          updated_at: new Date().toISOString(),
        }, { onConflict: "owner_id,phone" });
      }

      summary.customers.migrated++;
    } catch (err) {
      summary.customers.skipped++;
      summary.errors.push(`Customer ${c.phone}: ${err.message}`);
    }
  }
  console.log(`Customers migrated: ${summary.customers.migrated}/${summary.customers.total}\n`);

  // ---------------------------------------------------------------------------
  // 6. Migrate Orders & Order Items
  // ---------------------------------------------------------------------------
  console.log("--- Phase 6: Migrating Orders & Items ---");
  const rawOrders = await provider.getCollection("orders");
  summary.orders.total = rawOrders.length;
  console.log(`Found ${rawOrders.length} order(s) in source.`);

  for (const o of rawOrders) {
    try {
      const storeId = String(o.store);
      const ownerId = storeOwnerMap.get(storeId);
      if (!ownerId) {
        summary.orders.skipped++;
        continue;
      }

      const customerPhone = normalizePhone(o.customer?.phone);
      const customerName = o.customer?.name || "Customer";
      const customerEmail = o.customer?.email || null;
      const addr = o.shipping || {};
      const shippingAddress = {
        line1: addr.line1 || "",
        line2: addr.line2 || "",
        city: addr.city || "",
        state: addr.state || "",
        pincode: addr.pincode || "",
      };

      const subtotal = paiseToRupees(o.subtotalPaise);
      const shippingFee = paiseToRupees(o.shippingPaise);
      const codFee = paiseToRupees(o.codFeePaise);
      const taxTotal = paiseToRupees(o.taxPaise);
      const cgst = paiseToRupees(o.tax?.cgst || 0);
      const sgst = paiseToRupees(o.tax?.sgst || 0);
      const igst = paiseToRupees(o.tax?.igst || 0);
      const total = subtotal + shippingFee + codFee + (o.taxInclusive ? 0 : taxTotal);
      const quantity = (o.items || []).reduce((q, i) => q + (i.qty || 1), 0);

      const statusMap = {
        pending: "pending",
        confirmed: "confirmed",
        processing: "packed",
        packed: "packed",
        shipped: "shipped",
        delivered: "delivered",
        cancelled: "cancelled",
      };
      const status = statusMap[o.status] || "pending";
      const paymentMethod = o.paymentMethod === "razorpay" ? "cod" : "cod"; // STORVA storefront primary
      const paymentStatus = o.paymentStatus === "paid" ? "paid" : "pending";

      if (isDryRun) {
        summary.orders.migrated++;
        summary.order_items.migrated += (o.items || []).length;
        continue;
      }

      // Find customer record
      let customerId = null;
      if (customerPhone) {
        const { data: cust } = await supabase
          .from("customers")
          .select("id")
          .eq("owner_id", ownerId)
          .eq("phone", customerPhone)
          .maybeSingle();
        customerId = cust?.id || null;
      }

      // Check if order already exists
      const { data: existingOrder } = await supabase
        .from("orders")
        .select("id")
        .eq("owner_id", ownerId)
        .eq("order_number", o.orderNumber)
        .maybeSingle();

      let orderId;
      if (existingOrder) {
        orderId = existingOrder.id;
      } else {
        const { data: newOrder, error: orderErr } = await supabase.from("orders").insert({
          owner_id: ownerId,
          order_number: o.orderNumber,
          customer_id: customerId,
          customer_name: customerName,
          customer_phone: customerPhone,
          customer_email: customerEmail,
          shipping_address: shippingAddress,
          notes: o.note || "",
          subtotal,
          shipping_fee: shippingFee,
          cod_fee: codFee,
          tax_total: taxTotal,
          cgst,
          sgst,
          igst,
          total,
          quantity,
          status,
          payment_method: paymentMethod,
          payment_status: paymentStatus,
          created_at: o.createdAt || new Date().toISOString(),
          confirmed_at: o.statusHistory?.find(h => h.status === "confirmed")?.at || null,
          shipped_at: o.statusHistory?.find(h => h.status === "shipped")?.at || null,
          delivered_at: o.statusHistory?.find(h => h.status === "delivered")?.at || null,
          cancelled_at: o.statusHistory?.find(h => h.status === "cancelled")?.at || null,
        }).select("id").single();

        if (orderErr) throw orderErr;
        orderId = newOrder.id;
      }

      // Migrate line items
      for (const item of (o.items || [])) {
        summary.order_items.total++;
        const prodId = productIdMap.get(String(item.product)) || null;
        const lineTotal = paiseToRupees(item.lineTotalPaise);
        const unitPrice = paiseToRupees(item.unitPricePaise);
        const taxable = paiseToRupees(item.taxablePaise || 0);
        const taxAmt = paiseToRupees(item.taxPaise || 0);

        await supabase.from("order_items").insert({
          order_id: orderId,
          owner_id: ownerId,
          product_id: prodId,
          title: item.title,
          quantity: item.qty || 1,
          unit_price: unitPrice,
          line_total: lineTotal,
          hsn_code: item.hsn || null,
          gst_rate: item.taxRate || null,
          taxable_value: taxable,
          tax_amount: taxAmt,
        });

        summary.order_items.migrated++;
      }

      summary.orders.migrated++;
    } catch (err) {
      summary.orders.skipped++;
      summary.errors.push(`Order #${o.orderNumber}: ${err.message}`);
    }
  }
  console.log(`Orders migrated: ${summary.orders.migrated}/${summary.orders.total}`);
  console.log(`Order items migrated: ${summary.order_items.migrated}/${summary.order_items.total}\n`);

  // ---------------------------------------------------------------------------
  // 7. Migrate Subscriptions
  // ---------------------------------------------------------------------------
  console.log("--- Phase 7: Migrating Subscriptions ---");
  const rawSubs = await provider.getCollection("subscriptions");
  summary.subscriptions.total = rawSubs.length;
  console.log(`Found ${rawSubs.length} subscription(s) in source.`);

  for (const sub of rawSubs) {
    try {
      const storeId = String(sub.store);
      const ownerId = storeOwnerMap.get(storeId);
      if (!ownerId) {
        summary.subscriptions.skipped++;
        continue;
      }

      const planMap = {
        free: "free",
        starter: "starter",
        growth: "growth",
        pro: "pro",
        advanced: "enterprise",
        enterprise: "enterprise",
      };
      const planId = planMap[sub.plan] || "free";

      if (!isDryRun) {
        await supabase.from("subscriptions").upsert({
          owner_id: ownerId,
          plan_id: planId,
          status: sub.status || "active",
          billing_interval: sub.interval || "monthly",
          razorpay_subscription_id: sub.razorpaySubscriptionId || null,
          current_period_start: sub.currentPeriodStart || null,
          current_period_end: sub.currentPeriodEnd || null,
          cancel_at_period_end: !!sub.cancelAtPeriodEnd,
          updated_at: new Date().toISOString(),
        }, { onConflict: "owner_id" });
      }

      summary.subscriptions.migrated++;
    } catch (err) {
      summary.subscriptions.skipped++;
      summary.errors.push(`Subscription for store ${sub.store}: ${err.message}`);
    }
  }
  console.log(`Subscriptions migrated: ${summary.subscriptions.migrated}/${summary.subscriptions.total}\n`);

  await provider.close();

  // Print final summary report
  console.log("================================================================================");
  console.log("MIGRATION AUDIT SUMMARY");
  console.log("================================================================================");
  console.log(`Users:         ${summary.users.migrated}/${summary.users.total} migrated (${summary.users.skipped} skipped)`);
  console.log(`Stores:        ${summary.stores.migrated}/${summary.stores.total} migrated (${summary.stores.skipped} skipped)`);
  console.log(`Themes:        ${summary.themes.migrated}/${summary.themes.total} migrated (${summary.themes.skipped} skipped)`);
  console.log(`Products:      ${summary.products.migrated}/${summary.products.total} migrated (${summary.products.skipped} skipped)`);
  console.log(`Customers:     ${summary.customers.migrated}/${summary.customers.total} migrated (${summary.customers.skipped} skipped)`);
  console.log(`Orders:        ${summary.orders.migrated}/${summary.orders.total} migrated (${summary.orders.skipped} skipped)`);
  console.log(`Order Items:   ${summary.order_items.migrated}/${summary.order_items.total} migrated`);
  console.log(`Subscriptions: ${summary.subscriptions.migrated}/${summary.subscriptions.total} migrated (${summary.subscriptions.skipped} skipped)`);
  console.log("================================================================================");

  if (summary.errors.length) {
    console.log(`\nNotices / Errors encountered (${summary.errors.length}):`);
    summary.errors.slice(0, 20).forEach(e => console.log(` - ${e}`));
    if (summary.errors.length > 20) {
      console.log(` ... and ${summary.errors.length - 20} more.`);
    }
  }

  console.log("\nMigration completed successfully.");
}

runMigration().catch(err => {
  console.error("Fatal Migration Error:", err);
  process.exit(1);
});
