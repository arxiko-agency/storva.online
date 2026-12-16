import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
const paths = [
  "/",
  "/products",
  "/orders",
  "/account",
  "/customers",
  "/analytics",
  "/marketing",
  "/discounts",
  "/payments",
  "/shipping",
  "/store",
  "/settings",
  "/design",
  "/billing",
  "/notifications",
  "/whatsapp",
  "/admin",
  "/admin/login",
  "/onboarding",
  "/verify-mobile",
  "/products/new",
  "/products/123",
  "/invoice/1048",
  "/auth",
  "/auth/callback",
  "/login",
  "/signup",
  "/reset-password",
  "/ai-studio",
  "/shop/fieldandhearth",
  "/shop/fieldandhearth/orders",
  "/dashboard",
  "/pricing",
  "/privacy",
  "/terms",
  "/about",
  "/services",
  "/how-it-works",
  "/faq",
];

describe("App routing", () => {
  const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

  it.each(paths)("matches a page for %s instead of falling back to not found", (path) => {
    const matches = router.matchRoutes(path);

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it.each(["/", "/orders", "/products", "/products/new", "/products/123", "/account"])(
    "renders the single _dashboard shell for %s without _authenticated",
    (path) => {
      const matches = router.matchRoutes(path);

      expect(matches.some((m) => m.routeId === "/_dashboard")).toBe(true);
      expect(matches.some((m) => m.routeId.includes("_authenticated"))).toBe(false);
    },
  );
});
