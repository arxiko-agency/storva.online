import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

import { forgetRememberedRedirect } from "@/lib/auth-redirect";

const AccountContext = createContext<{ user: User | null; signOut: (redirectTo?: string) => Promise<void> }>({
  user: null,
  signOut: async () => {},
});
export const useAccount = () => useContext(AccountContext);

const hasSupabaseEnv = Boolean(
  import.meta.env["VITE_SUPABASE_URL"] && import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
);

export function AccountProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const router = useRouter();
  const cache = useQueryClient();
  useEffect(() => {
    if (!hasSupabaseEnv) return;
    let active = true;
    try {
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === "INITIAL_SESSION") {
          setUser(session?.user ?? null);
          return;
        }
        if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
        setUser(session?.user ?? null);
        void router.invalidate();
        if (event !== "SIGNED_OUT") void cache.invalidateQueries();
      });
      void supabase.auth.getUser().then(({ data }) => {
        if (active) setUser(data.user);
      });
      return () => {
        active = false;
        subscription.unsubscribe();
      };
    } catch {
      return undefined;
    }
  }, [router, cache]);
  const signOut = async (redirectTo = "/login") => {
    forgetRememberedRedirect();
    if (!hasSupabaseEnv) {
      await router.navigate({ to: redirectTo, replace: true });
      return;
    }
    await cache.cancelQueries();
    cache.clear();
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setUser(null);
    await router.navigate({ to: redirectTo, replace: true });
  };
  return <AccountContext.Provider value={{ user, signOut }}>{children}</AccountContext.Provider>;
}
