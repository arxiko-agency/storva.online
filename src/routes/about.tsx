import { createFileRoute, redirect } from "@tanstack/react-router";

// The old /about page was replaced by the new home page; keep the address working.
export const Route = createFileRoute("/about")({
  beforeLoad: () => {
    throw redirect({ to: "/landing" });
  },
});
