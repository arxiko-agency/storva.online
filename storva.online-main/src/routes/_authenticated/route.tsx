import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { supabase } from '@/integrations/supabase/client';
import { loginRedirectFor } from '@/lib/auth-guard';

export const Route = createFileRoute('/_authenticated')({
  ssr: false,
  beforeLoad: async ({ location }) => {
    // Call getSession() first so expired access tokens refresh via the persisted refresh_token before calling getUser().
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      const target = loginRedirectFor({ hadSession: false, user: null, href: location.href });
      if (target) throw redirect({ to: '/login', search: target });
    }

    const { data: userData, error: userErr } = await supabase.auth.getUser();
    const errStatus = (userErr as { status?: number } | null)?.status;
    const isAuthRejection =
      errStatus === 401 || errStatus === 403 || userErr?.name === 'AuthSessionMissingError';

    // Preserve active local session during brief offline/transient server blips instead of forcing re-login.
    const resolvedUser = userData.user ?? (!isAuthRejection ? sessionData.session?.user ?? null : null);
    const target = loginRedirectFor({ hadSession: !!sessionData.session, user: resolvedUser, href: location.href });
    if (target) throw redirect({ to: '/login', search: target });
  },
  component: () => <Outlet />,
});
