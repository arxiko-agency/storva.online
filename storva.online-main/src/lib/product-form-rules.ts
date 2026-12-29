export function parseAmount(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const cleaned = value.replace(/[^0-9.]/g, "");
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function discountPercent(price: unknown, compareAtPrice: unknown): number {
  const p = parseAmount(price);
  const c = parseAmount(compareAtPrice);
  if (p === null || c === null || c <= 0 || p < 0 || p >= c) return 0;
  return Math.round(((c - p) / c) * 100);
}

export type StockStatusInfo = {
  kind: "in" | "low" | "out" | "unset";
  label: string;
  detail?: string;
  inStock: boolean;
  lowStock: boolean;
};

export function stockStatus(stock: unknown, lowStockThreshold?: number | null): StockStatusInfo {
  if (stock === null || stock === undefined || String(stock).trim() === "") {
    return { kind: "unset", label: "Stock not set", inStock: true, lowStock: false };
  }
  const qty = Number(stock);
  if (!Number.isFinite(qty)) {
    return { kind: "unset", label: "Stock not set", inStock: true, lowStock: false };
  }
  const threshold = typeof lowStockThreshold === "number" && lowStockThreshold >= 0 ? lowStockThreshold : 5;
  if (qty <= 0) {
    return { kind: "out", label: "Out of stock", inStock: false, lowStock: false };
  }
  if (qty <= threshold) {
    return { kind: "low", label: "Low stock", detail: `${qty} left`, inStock: true, lowStock: true };
  }
  return { kind: "in", label: "In stock", detail: `${qty} available`, inStock: true, lowStock: false };
}

export type ClassifiedSaveProblem = {
  kind: "network" | "server";
  title: string;
  text: string;
  retryable: boolean;
};

export function classifySaveProblem(error: unknown, online = true): ClassifiedSaveProblem {
  const msg =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  const lower = msg.toLowerCase();

  if (!online || lower.includes("network") || lower.includes("failed to fetch")) {
    return {
      kind: "network",
      title: "Connection issue",
      text: "Check your internet connection and try saving again.",
      retryable: true,
    };
  }
  if (lower.includes("limit") || lower.includes("upgrade")) {
    return {
      kind: "server",
      title: "Plan limit reached",
      text: msg,
      retryable: false,
    };
  }
  if (lower.includes("permission") || lower.includes("unauthorized") || lower.includes("403")) {
    return {
      kind: "server",
      title: "Permission denied",
      text: "You do not have permission to save this product.",
      retryable: false,
    };
  }
  if (lower.includes("duplicate") || lower.includes("unique") || lower.includes("23505")) {
    return {
      kind: "server",
      title: "Duplicate product",
      text: "A product with this detail already exists.",
      retryable: false,
    };
  }
  return {
    kind: "server",
    title: "Could not save product",
    text: msg || "Something went wrong while saving. Please try again.",
    retryable: true,
  };
}

/**
 * Encodes optional SKU and product variant labels safely into the existing `seo_keywords`
 * text column so full SKU & variant metadata persists without altering the SQL schema.
 */
export function encodeProductMeta(meta: { sku?: string; variants?: string[] }): string | null {
  const sku = (meta.sku ?? "").trim();
  const variants = [...new Set((meta.variants ?? []).map((v) => v.trim()).filter(Boolean))];
  if (!sku && variants.length === 0) return null;
  return JSON.stringify({
    ...(sku ? { sku } : {}),
    ...(variants.length > 0 ? { variants } : {}),
  });
}

export function parseProductMeta(raw: string | null | undefined): { sku: string; variants: string[] } {
  if (!raw) return { sku: "", variants: [] };
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{")) return { sku: "", variants: [] };
  try {
    const parsed = JSON.parse(trimmed) as { sku?: unknown; variants?: unknown };
    const sku = typeof parsed.sku === "string" ? parsed.sku.trim() : "";
    const variants = Array.isArray(parsed.variants)
      ? parsed.variants.filter((v): v is string => typeof v === "string" && v.trim().length > 0).map((v) => v.trim())
      : [];
    return { sku, variants };
  } catch {
    return { sku: "", variants: [] };
  }
}

export function validateProductForm(input: Record<string, unknown> = {}) {
  const errors: Record<string, string> = {};
  const title = String(input['title'] ?? "").trim();

  if (!title) {
    errors['title'] = "Product title is required";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export const PRODUCT_FORM_RULES = {
  maxImages: 10,
  minPrice: 0,
} as const;
