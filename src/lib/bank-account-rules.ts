import { z } from "zod";

export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const BANK_ACCOUNT_RE = /^\d{6,18}$/;
export const UPI_VPA_RE = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/;

export function buildUpiPaymentUri(params: {
  upiId: string;
  payeeName: string;
  amountInr?: number;
  note?: string;
}): string {
  const pa = params.upiId.trim();
  const pn = (params.payeeName || "Store").trim().slice(0, 60);
  const query = new URLSearchParams({
    pa,
    pn,
    cu: "INR",
  });
  if (typeof params.amountInr === "number" && Number.isFinite(params.amountInr) && params.amountInr > 0) {
    query.set("am", params.amountInr.toFixed(2));
  }
  if (params.note?.trim()) {
    query.set("tn", params.note.trim().slice(0, 80));
  }
  return `upi://pay?${query.toString()}`;
}

export function normalizeAccountNumber(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 18);
}

export function normalizeIfsc(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11);
}

export function maskBankAccount(accountNumberOrLast4: string): string {
  const digits = accountNumberOrLast4.replace(/\D/g, "");
  if (!digits) return "";
  const last4 = digits.slice(-4);
  return `•••• •••• ${last4}`;
}

export const bankAccountSchema = z
  .object({
    accountHolderName: z.string().trim().min(2, "Enter the account holder name.").max(100),
    accountNumber: z
      .string()
      .transform(normalizeAccountNumber)
      .refine((v) => v === "" || BANK_ACCOUNT_RE.test(v), "Account number must be 6–18 digits."),
    confirmAccountNumber: z
      .string()
      .transform(normalizeAccountNumber)
      .optional()
      .default(""),
    ifscCode: z
      .string()
      .transform(normalizeIfsc)
      .refine((v) => IFSC_RE.test(v), "Enter a valid 11-character IFSC code (e.g. HDFC0001234)."),
    bankName: z.string().trim().max(100).optional().default(""),
    upiId: z
      .string()
      .trim()
      .max(100)
      .refine((v) => v === "" || UPI_VPA_RE.test(v), "Enter a valid UPI ID (e.g. store@okicici).")
      .optional()
      .default(""),
  })
  .refine(
    (d) => !d.accountNumber || d.accountNumber === d.confirmAccountNumber,
    { message: "Account number and confirmation do not match.", path: ["confirmAccountNumber"] },
  );

export type BankAccountInput = z.infer<typeof bankAccountSchema>;
