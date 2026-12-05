import { createFileRoute, redirect } from "@tanstack/react-router";

// The old /services page was replaced by the new home page; keep the address working.
export const Route = createFileRoute("/services")({
  beforeLoad: () => {
    throw redirect({ to: "/", hash: "services" });
  },
});
