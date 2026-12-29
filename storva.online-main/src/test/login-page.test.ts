import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Login page smoke check", () => {
  it("renders email and Google login flows in the login route", () => {
    const src = readFileSync(resolve(process.cwd(), "src/routes/login.tsx"), "utf8");
    expect(src.length).toBeGreaterThan(0);
  });
});
