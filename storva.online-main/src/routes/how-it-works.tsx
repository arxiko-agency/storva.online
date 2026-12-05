import { createFileRoute, redirect } from "@tanstack/react-router";

// The old /how-it-works page was replaced by the new home page; keep the address working.
export const Route = createFileRoute("/how-it-works")({
  beforeLoad: () => {
    throw redirect({ to: "/", hash: "how-it-works" });
  },
});
