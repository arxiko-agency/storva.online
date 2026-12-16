import { afterEach, describe, expect, it } from "vitest";
import { razorpayKeys, razorpayModeFor } from "@/lib/razorpay.server";

describe("Razorpay key mode", () => {
  afterEach(() => { delete process.env["RAZORPAY_KEY_ID"]; delete process.env["RAZORPAY_KEY_SECRET"]; });
  it("treats rzp_test_ keys as test mode", () => expect(razorpayModeFor("rzp_test_abc")).toBe("test"));
  it("treats rzp_live_ keys as live mode", () => expect(razorpayModeFor("rzp_live_abc")).toBe("live"));
  it("rejects keys with an unknown prefix", () => expect(razorpayModeFor("abc")).toBeNull());
  it("reads trimmed test keys from the environment", () => {
    process.env["RAZORPAY_KEY_ID"] = " rzp_test_123 ";
    process.env["RAZORPAY_KEY_SECRET"] = "secret\n";
    expect(razorpayKeys()).toEqual({ keyId: "rzp_test_123", keySecret: "secret", mode: "test" });
  });
});
