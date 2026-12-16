import { createFileRoute, redirect } from "@tanstack/react-router";

// Sign-in is at /login. Old /auth links (dashboard shell, marketing pages) land there while preserving ?redirect=.
export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>) => ({
    ...(typeof s["redirect"] === "string" ? { redirect: s["redirect"] } : {}),
  }),
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/login", search });
  },
});
