import { createFileRoute, redirect } from '@tanstack/react-router';

/** STORVA signs people in with Google only. Old links to this page go to the Google sign-in page. */
export const Route = createFileRoute('/reset-password')({
  beforeLoad: () => {
    throw redirect({ to: '/login', replace: true });
  },
});
