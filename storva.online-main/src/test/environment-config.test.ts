// @vitest-environment node
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("environment safety", () => {
  it("excludes real environment files from source archives, including nested files", () => {
    for (const path of [".env", ".env.production", "src/.env", "src/.env.local"]) {
      const output = execFileSync("git", ["check-attr", "export-ignore", "--", path], {
        encoding: "utf8",
      });
      expect(output.trim()).toBe(`${path}: export-ignore: set`);
    }
  });

  it("keeps placeholder examples in source archives", () => {
    for (const path of [".env.example", "src/.env.example"]) {
      const output = execFileSync("git", ["check-attr", "export-ignore", "--", path], {
        encoding: "utf8",
      });
      expect(output.trim()).toBe(`${path}: export-ignore: unset`);
    }
  });

  it("contains only empty or explicit placeholder values in the example", () => {
    const assignments = readFileSync(".env.example", "utf8")
      .split("\n")
      .filter((line) => line.includes("=") && !line.trimStart().startsWith("#"));
    expect(assignments.length).toBeGreaterThan(0);
    // Non-secret switches / placeholders that the example documents on purpose. Anything else must be empty or YOUR_*.
    const safeSwitches: Record<string, RegExp> = {
      VITE_GOOGLE_OAUTH_MODE: /^(off|lovable|supabase)$/,
      VITE_EMAIL_LOGIN: /^(true|false)$/,
      MAIL_FROM: /^"[^"<]*<[^@\s>]+@example\.com>"$/,
    };
    for (const line of assignments) {
      const key = line.slice(0, line.indexOf("="));
      const value = line.slice(line.indexOf("=") + 1);
      expect(
        value === "" ||
          /^YOUR_[A-Z_]+$/.test(value) ||
          value === "https://YOUR_PROJECT.lovable.cloud" ||
          (safeSwitches[key]?.test(value) ?? false),
      ).toBe(true);
    }
  });
});
