import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BANK_TRANSFER_ACCOUNT_RE,
  IFSC_RE,
  INDIAN_BANKS,
  UPI_VPA_RE,
  bankTransferAccountSchema,
  isValidSafeQrUrl,
  lookupBankFromIfsc,
  maskBankAccountX,
} from "../lib/bank-account-rules";
import {
  extractSubdomainSlug,
  isAdminSubdomainHost,
  rewriteSubdomainInputUrl,
} from "../lib/domain-rules";
import { I18N_MESSAGES, tEditor } from "../lib/i18n";

describe("Part B — Structured bank transfer, Direct UPI & Custom method rules", () => {
  it("validates 9-18 digit account numbers, matching confirmation, uppercase IFSC, and Indian bank lookup", () => {
    expect(BANK_TRANSFER_ACCOUNT_RE.test("12345678")).toBe(false);
    expect(BANK_TRANSFER_ACCOUNT_RE.test("50100012345678")).toBe(true);
    expect(IFSC_RE.test("HDFC0001234")).toBe(true);
    expect(IFSC_RE.test("HDFC1001234")).toBe(false);
    expect(lookupBankFromIfsc("sbin0004321")).toBe("State Bank of India");
    expect(lookupBankFromIfsc("hdfc0001234")).toBe("HDFC Bank");
    expect(INDIAN_BANKS.length).toBeGreaterThan(20);
    expect(maskBankAccountX("50100012345678")).toBe("XXXXXXXXXX5678");
    expect(maskBankAccountX("5678")).toBe("XXXXXX5678");
  });

  it("blocks mismatched account confirmation, bad IFSC, and invalid UPI VPA", () => {
    const badConfirm = bankTransferAccountSchema.safeParse({
      accountHolderName: "Anandhu Krishna",
      bankName: "HDFC Bank",
      accountNumber: "50100012345678",
      confirmAccountNumber: "50100012349999",
      ifscCode: "hdfc0001234",
      accountType: "savings",
    });
    expect(badConfirm.success).toBe(false);

    const badIfsc = bankTransferAccountSchema.safeParse({
      accountHolderName: "Anandhu Krishna",
      bankName: "HDFC Bank",
      accountNumber: "50100012345678",
      confirmAccountNumber: "50100012345678",
      ifscCode: "INVALID1234",
      accountType: "current",
    });
    expect(badIfsc.success).toBe(false);

    const good = bankTransferAccountSchema.safeParse({
      accountHolderName: "Anandhu Krishna",
      bankName: "HDFC Bank",
      accountNumber: "50100012345678",
      confirmAccountNumber: "50100012345678",
      ifscCode: "hdfc0001234",
      accountType: "current",
      branch: "MG Road",
      upiId: "storva@okhdfcbank",
    });
    expect(good.success).toBe(true);
    if (good.success) {
      expect(good.data.ifscCode).toBe("HDFC0001234");
      expect(good.data.accountType).toBe("current");
    }

    expect(UPI_VPA_RE.test("shop@okaxis")).toBe(true);
    expect(UPI_VPA_RE.test("invalid-upi")).toBe(false);
  });

  it("validates custom manual method QR URLs safely against XSS/oversized payloads", () => {
    expect(isValidSafeQrUrl("")).toBe(true);
    expect(isValidSafeQrUrl("https://storva.online/qr.png")).toBe(true);
    expect(isValidSafeQrUrl("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
    expect(isValidSafeQrUrl("javascript:alert(1)")).toBe(false);
    expect(isValidSafeQrUrl("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
  });

  it("includes both English and Malayalam translations for Part B payment labels", () => {
    expect(tEditor("en", "bankTransferTitle")).toContain("Bank transfer");
    expect(tEditor("ml", "bankTransferTitle")).toBeTruthy();
    expect(Object.keys(I18N_MESSAGES.ml).length).toBe(Object.keys(I18N_MESSAGES.en).length);
  });

  it("includes structured multi-bank migration 0032 and customer copy/UTR in apply-missing.sql", () => {
    const root = process.cwd();
    const applySql = readFileSync(path.join(root, "database/apply-missing.sql"), "utf8");
    expect(applySql).toContain("merchant_payout_bank_accounts");
    expect(applySql).toContain("own payout bank accounts");
    expect(applySql).toContain("custom_method_qr_url");
  });
});

describe("Part C — Host routing, admin login, and 404 safety", () => {
  it("routes admin.storva.online/ to /admin/login and keeps storva.online/admin* off tenant lookup", () => {
    expect(extractSubdomainSlug("storva.online", "storva.online")).toBeNull();
    expect(extractSubdomainSlug("www.storva.online", "storva.online")).toBeNull();
    expect(extractSubdomainSlug("admin.storva.online", "storva.online")).toBeNull();
    expect(isAdminSubdomainHost("admin.storva.online", "storva.online")).toBe(true);

    const rootAdminHost = rewriteSubdomainInputUrl(
      new URL("https://admin.storva.online/"),
      "storva.online",
    );
    expect(rootAdminHost?.pathname).toBe("/admin/login");

    const apexAdmin = rewriteSubdomainInputUrl(
      new URL("https://storva.online/admin"),
      "storva.online",
    );
    expect(apexAdmin).toBeUndefined();

    const apexAdminLogin = rewriteSubdomainInputUrl(
      new URL("https://storva.online/admin/login"),
      "storva.online",
    );
    expect(apexAdminLogin).toBeUndefined();

    const shopRoot = rewriteSubdomainInputUrl(
      new URL("https://bodrin.storva.online/"),
      "storva.online",
    );
    expect(shopRoot?.pathname).toBe("/shop/bodrin");
  });
});
