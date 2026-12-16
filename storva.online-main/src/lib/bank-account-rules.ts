import { z } from "zod";

export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const BANK_ACCOUNT_RE = /^\d{6,18}$/;
export const BANK_TRANSFER_ACCOUNT_RE = /^\d{9,18}$/;
export const UPI_VPA_RE = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/;
export const UPI_UTR_RE = /^\d{12}$/;

/** Normalizes a UPI UTR input by stripping spaces and keeping up to 12 digits. */
export function normalizeUpiUtr(raw: string): string {
  return raw.replace(/\s+/g, "").replace(/\D/g, "").slice(0, 12);
}

/** Validates that a Direct UPI UTR is strictly 12 numeric digits. */
export function validateUpiUtr(raw: string): { ok: true; clean: string } | { ok: false; error: string } {
  const compact = raw.replace(/\s+/g, "");
  if (!compact) {
    return { ok: false, error: "Enter your 12-digit UTR number after paying in your UPI app." };
  }
  if (!UPI_UTR_RE.test(compact)) {
    return { ok: false, error: "UTR must be exactly 12 digits (numbers only, e.g. 412345678901)." };
  }
  return { ok: true, clean: compact };
}

export const INDIAN_BANKS: readonly string[] = [
  "State Bank of India",
  "HDFC Bank",
  "ICICI Bank",
  "Axis Bank",
  "Kotak Mahindra Bank",
  "Punjab National Bank",
  "Bank of Baroda",
  "Canara Bank",
  "Union Bank of India",
  "IndusInd Bank",
  "Yes Bank",
  "IDFC FIRST Bank",
  "Federal Bank",
  "Indian Bank",
  "Central Bank of India",
  "Bank of India",
  "UCO Bank",
  "Indian Overseas Bank",
  "Punjab & Sind Bank",
  "Bank of Maharashtra",
  "RBL Bank",
  "Bandhan Bank",
  "South Indian Bank",
  "Karur Vysya Bank",
  "City Union Bank",
  "Tamilnad Mercantile Bank",
  "CSB Bank",
  "Karnataka Bank",
  "Dhanlaxmi Bank",
  "Federal Bank",
  "AU Small Finance Bank",
  "Equitas Small Finance Bank",
  "Ujjivan Small Finance Bank",
  "ESAF Small Finance Bank",
  "Paytm Payments Bank",
  "Airtel Payments Bank",
  "India Post Payments Bank",
  "Fino Payments Bank",
  "HSBC Bank",
  "Standard Chartered Bank",
  "Deutsche Bank",
  "Citi Bank",
  "Kerala Gramin Bank",
];

export const IFSC_BANK_PREFIXES: Record<string, string> = {
  SBIN: "State Bank of India",
  HDFC: "HDFC Bank",
  ICIC: "ICICI Bank",
  UTIB: "Axis Bank",
  KKBK: "Kotak Mahindra Bank",
  PUNB: "Punjab National Bank",
  BARB: "Bank of Baroda",
  CNRB: "Canara Bank",
  UBIN: "Union Bank of India",
  INDB: "IndusInd Bank",
  YESB: "Yes Bank",
  IDFB: "IDFC FIRST Bank",
  FDRL: "Federal Bank",
  IDIB: "Indian Bank",
  CBIN: "Central Bank of India",
  BKID: "Bank of India",
  UCBA: "UCO Bank",
  IOBA: "Indian Overseas Bank",
  PSIB: "Punjab & Sind Bank",
  MAHB: "Bank of Maharashtra",
  RATN: "RBL Bank",
  BDBL: "Bandhan Bank",
  SIBL: "South Indian Bank",
  KVBL: "Karur Vysya Bank",
  CIUB: "City Union Bank",
  TMBL: "Tamilnad Mercantile Bank",
  CSBK: "CSB Bank",
  KARB: "Karnataka Bank",
  DLXB: "Dhanlaxmi Bank",
  AUBL: "AU Small Finance Bank",
  ESFB: "Equitas Small Finance Bank",
  UJVN: "Ujjivan Small Finance Bank",
  ESMF: "ESAF Small Finance Bank",
  PYTM: "Paytm Payments Bank",
  AIRP: "Airtel Payments Bank",
  IPOS: "India Post Payments Bank",
  FINO: "Fino Payments Bank",
  KLGB: "Kerala Gramin Bank",
  HSBC: "HSBC Bank",
  SCBL: "Standard Chartered Bank",
};

export function lookupBankFromIfsc(rawIfsc: string): string | null {
  const clean = normalizeIfsc(rawIfsc);
  if (clean.length < 4) return null;
  return IFSC_BANK_PREFIXES[clean.slice(0, 4)] ?? null;
}

export function buildUpiPaymentUri(params: {
  upiId: string;
  payeeName: string;
  amountInr?: number;
  note?: string;
}): string {
  return buildUpiDeepLinks({
    upiId: params.upiId,
    payeeName: params.payeeName,
    amount: params.amountInr ?? null,
    note: params.note ?? null,
  }).upiUri;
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

/** Formats an account number as partially masked XXXXXX1234. */
export function maskBankAccountX(accountNumberOrLast4: string): string {
  const digits = accountNumberOrLast4.replace(/\D/g, "");
  if (!digits) return "";
  const last4 = digits.slice(-4);
  const maskLen = Math.max(6, digits.length - 4);
  return `${"X".repeat(maskLen)}${last4}`;
}

export function isValidSafeQrUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > 350_000) return false;
  if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  try {
    const u = new URL(trimmed);
    return u.protocol === "https:";
  } catch {
    return false;
  }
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

export const bankTransferAccountSchema = z
  .object({
    id: z.string().uuid().optional(),
    accountHolderName: z.string().trim().min(2, "Enter the account holder name.").max(100),
    bankName: z.string().trim().min(2, "Select or enter the bank name.").max(100),
    accountNumber: z
      .string()
      .transform(normalizeAccountNumber)
      .refine(
        (v) => v === "" || BANK_TRANSFER_ACCOUNT_RE.test(v),
        "Account number must be 9–18 numeric digits.",
      ),
    confirmAccountNumber: z
      .string()
      .transform(normalizeAccountNumber)
      .optional()
      .default(""),
    ifscCode: z
      .string()
      .transform(normalizeIfsc)
      .refine(
        (v) => IFSC_RE.test(v),
        "Enter a valid 11-character IFSC code (e.g. HDFC0001234).",
      ),
    accountType: z.enum(["savings", "current"]).default("savings"),
    branch: z.string().trim().max(120).optional().default(""),
    upiId: z
      .string()
      .trim()
      .max(100)
      .refine((v) => v === "" || UPI_VPA_RE.test(v), "Enter a valid UPI ID (e.g. store@okicici).")
      .optional()
      .default(""),
    instructions: z.string().trim().max(1000).optional().default(""),
    isDefault: z.boolean().optional().default(false),
  })
  .refine((d) => Boolean(d.id) || BANK_TRANSFER_ACCOUNT_RE.test(d.accountNumber), {
    message: "Enter a 9–18 digit bank account number.",
    path: ["accountNumber"],
  })
  .refine((d) => !d.accountNumber || d.accountNumber === d.confirmAccountNumber, {
    message: "Account number and confirmation do not match.",
    path: ["confirmAccountNumber"],
  });

export function buildUpiDeepLinks(input: {
  upiId: string;
  payeeName?: string | null;
  amount?: number | null;
  note?: string | null;
}) {
  const pa = input.upiId.trim();
  const pn = (input.payeeName ?? "").trim() || "Merchant";
  const amount =
    typeof input.amount === "number" && Number.isFinite(input.amount) && input.amount > 0
      ? input.amount.toFixed(2)
      : null;
  const note = (input.note ?? "").trim().slice(0, 80);

  // Build query manually with encodeURIComponent so spaces encode as %20 instead of '+' (NPCI/Google Pay renders '+' literally).
  const queryParts = [
    `pa=${encodeURIComponent(pa)}`,
    `pn=${encodeURIComponent(pn)}`,
  ];
  if (amount) queryParts.push(`am=${encodeURIComponent(amount)}`);
  queryParts.push("cu=INR");
  if (note) queryParts.push(`tn=${encodeURIComponent(note)}`);

  const query = queryParts.join("&");
  return {
    upiUri: `upi://pay?${query}`,
    googlePayUri: `tez://upi/pay?${query}`,
    phonePeUri: `phonepe://pay?${query}`,
    paytmUri: `paytmmp://pay?${query}`,
  };
}

export type BankTransferAccountInput = z.infer<typeof bankTransferAccountSchema>;
