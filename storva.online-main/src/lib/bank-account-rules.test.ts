import { describe, expect, it } from "vitest";
import { bankAccountSchema, maskBankAccount, normalizeAccountNumber, normalizeIfsc } from "./bank-account-rules";

describe("Merchant bank account validation rules", () => {
  it("normalizes IFSC codes and strips non-alphanumeric noise", () => {
    expect(normalizeIfsc(" hdfc0001234 ")).toBe("HDFC0001234");
    expect(normalizeIfsc("sbin-0004321")).toBe("SBIN0004321");
  });

  it("normalizes and masks account numbers cleanly without leaking full digits", () => {
    expect(normalizeAccountNumber("1234 5678 9012")).toBe("123456789012");
    expect(maskBankAccount("123456789012")).toBe("•••• •••• 9012");
    expect(maskBankAccount("9012")).toBe("•••• •••• 9012");
    expect(maskBankAccount("")).toBe("");
  });

  it("accepts valid Indian bank details with optional UPI ID", () => {
    const ok = bankAccountSchema.safeParse({
      accountHolderName: "Aarav Sharma",
      accountNumber: "50100234567890",
      confirmAccountNumber: "50100234567890",
      ifscCode: "hdfc0001234",
      bankName: "HDFC Bank",
      upiId: "aaravshop@okaxis",
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.ifscCode).toBe("HDFC0001234");
      expect(ok.data.accountNumber).toBe("50100234567890");
    }
  });

  it("rejects mismatched account number confirmation, bad IFSC, and bad UPI ID", () => {
    expect(
      bankAccountSchema.safeParse({
        accountHolderName: "Aarav Sharma",
        accountNumber: "50100234567890",
        confirmAccountNumber: "50100234567899",
        ifscCode: "HDFC0001234",
      }).success,
    ).toBe(false);

    expect(
      bankAccountSchema.safeParse({
        accountHolderName: "Aarav Sharma",
        accountNumber: "50100234567890",
        confirmAccountNumber: "50100234567890",
        ifscCode: "BADIFSC",
      }).success,
    ).toBe(false);

    expect(
      bankAccountSchema.safeParse({
        accountHolderName: "Aarav Sharma",
        accountNumber: "",
        confirmAccountNumber: "",
        ifscCode: "HDFC0001234",
        upiId: "not-a-upi",
      }).success,
    ).toBe(false);
  });

  it("allows empty account number on update when keeping existing masked account", () => {
    const updateExisting = bankAccountSchema.safeParse({
      accountHolderName: "Aarav Sharma",
      accountNumber: "",
      confirmAccountNumber: "",
      ifscCode: "ICIC0000104",
      bankName: "ICICI Bank",
      upiId: "",
    });
    expect(updateExisting.success).toBe(true);
  });
});
