import { createFileRoute, redirect } from "@tanstack/react-router";

// The old /faq page was replaced by the new home page; keep the address working.
export const Route = createFileRoute("/faq")({
  beforeLoad: () => {
    throw redirect({ to: "/landing" });
  },
});
