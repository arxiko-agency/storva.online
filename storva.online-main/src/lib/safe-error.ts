import { friendlyDbError } from "./order-rules";

/**
 * Error to throw to the browser for a failed database call. Messages raised on purpose by our own SQL
 * functions (RAISE EXCEPTION = code P0001) are meant for people and pass through; anything else (table,
 * column or constraint names) is logged on the server only and replaced with the fallback text.
 */
export function safeDbError(error: { code?: string; message?: string }, fallback = "Could not complete this request. Please try again."): Error {
  if (error.code === "P0001" && error.message) return new Error(friendlyDbError(error.message));
  console.error("Database error:", error.code ?? "", error.message ?? "");
  return new Error(fallback);
}
