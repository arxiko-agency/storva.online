import { createFileRoute, redirect } from "@tanstack/react-router";

// Sign-in is Google-only at /login. Old /auth links (dashboard shell, marketing pages) land there.
export const Route = createFileRoute("/auth")({
  beforeLoad: () => {
    throw redirect({ to: "/login" });
  },
});
