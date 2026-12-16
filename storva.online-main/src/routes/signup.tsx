import { createFileRoute, redirect } from '@tanstack/react-router';

/** Old links to /signup go to /login while preserving any ?redirect= param. */
export const Route = createFileRoute('/signup')({
  validateSearch: (s: Record<string, unknown>) => ({
    ...(typeof s['redirect'] === 'string' ? { redirect: s['redirect'] } : {}),
  }),
  beforeLoad: ({ search }) => {
    throw redirect({ to: '/login', search, replace: true });
  },
});
