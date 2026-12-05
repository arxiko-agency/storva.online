import { createFileRoute } from "@tanstack/react-router";
import { StoreShell } from "@/components/store-shell";
import { AdminWorkspace } from "@/components/admin-workspace";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "STORVA — Central Admin Panel" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => (
    <StoreShell>
      <AdminWorkspace />
    </StoreShell>
  ),
});
