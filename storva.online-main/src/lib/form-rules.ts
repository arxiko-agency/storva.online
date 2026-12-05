// Pure helpers for the Add / Edit product form. No React or browser imports, so they are easy to test.

/** Reads a typed amount. Empty or malformed text means "not entered" (null), never 0. */
export function parseAmount(text: string): number | null {
  const t = text.trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Percent off shown to shoppers. 0 unless the compare-at price is really higher than the selling price. */
export function discountPercent(price: number | null, compareAt: number | null): number {
  if (price === null || compareAt === null || compareAt <= 0 || compareAt <= price) return 0;
  return Math.round((1 - price / compareAt) * 100);
}

export type StockStatus = { kind: "unset" | "in" | "low" | "out"; label: string; detail: string | null };

/** Stock status from what is typed in the stock field and the store's low-stock alert level (null when unknown). */
export function stockStatus(stockText: string, lowStockThreshold: number | null): StockStatus {
  const stock = parseAmount(stockText);
  if (stock === null || stock < 0) return { kind: "unset", label: "Stock not set", detail: null };
  if (stock <= 0) return { kind: "out", label: "Out of stock", detail: null };
  if (lowStockThreshold !== null && stock <= lowStockThreshold) return { kind: "low", label: "Low stock", detail: `Only ${stock} left` };
  return { kind: "in", label: "In stock", detail: `${stock} available` };
}

export type SaveProblem = {
  kind: "network" | "server" | "message";
  title: string;
  text: string;
  /** Whether trying the same save again can help. */
  retryable: boolean;
};

const NETWORK = /failed to fetch|fetch failed|network ?error|network request failed|load failed|econn|enotfound|etimedout|timed? ?out|offline|err_internet|socket hang up/i;
const TECHNICAL = /undefined|\bnull\b|\bNaN\b|\[object|expected|invalid input|typeerror|referenceerror|syntaxerror|unexpected token|postgres|violates|json|zod/i;

/** Turns whatever a failed save threw into wording a merchant can act on. Raw technical text is never shown. */
export function classifySaveProblem(message: string, online = true): SaveProblem {
  const text = message.trim();
  if (!online || NETWORK.test(text)) {
    return {
      kind: "network",
      title: online ? "Connection problem" : "You're offline",
      text: "Check your internet connection and try again. Your changes are still on this page.",
      retryable: true,
    };
  }
  if (!text || TECHNICAL.test(text)) {
    return {
      kind: "server",
      title: "Couldn't save this product",
      text: "Something went wrong on our side. Your changes are still on this page, so you can try again.",
      retryable: true,
    };
  }
  return { kind: "message", title: "Couldn't save this product", text, retryable: false };
}
