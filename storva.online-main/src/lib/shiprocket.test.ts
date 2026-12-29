import { describe, expect, it } from "vitest";
import { shiprocketConfigured } from "./shiprocket.server";

describe("Shiprocket shipping service", () => {
  it("detects configuration when credentials are missing", () => {
    const originalEmail = process.env["SHIPROCKET_EMAIL"];
    const originalToken = process.env["SHIPROCKET_TOKEN"];
    delete process.env["SHIPROCKET_EMAIL"];
    delete process.env["SHIPROCKET_TOKEN"];

    expect(shiprocketConfigured()).toBe(false);

    if (originalEmail) process.env["SHIPROCKET_EMAIL"] = originalEmail;
    if (originalToken) process.env["SHIPROCKET_TOKEN"] = originalToken;
  });

  it("detects configuration when SHIPROCKET_TOKEN is provided", () => {
    process.env["SHIPROCKET_TOKEN"] = "test-token-123";
    expect(shiprocketConfigured()).toBe(true);
    delete process.env["SHIPROCKET_TOKEN"];
  });

  it("detects configuration when SHIPROCKET_EMAIL and PASSWORD are provided", () => {
    process.env["SHIPROCKET_EMAIL"] = "test@example.com";
    process.env["SHIPROCKET_PASSWORD"] = "password123";
    expect(shiprocketConfigured()).toBe(true);
    delete process.env["SHIPROCKET_EMAIL"];
    delete process.env["SHIPROCKET_PASSWORD"];
  });
});
