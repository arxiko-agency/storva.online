import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { ExternalLink, LogOut, ShieldAlert, ShieldCheck } from "lucide-react";

import { useAccount } from "@/components/account";
import {
  AuthField,
  AuthNotice,
  AuthShell,
  PasswordField,
  Spinner,
} from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { getIsPlatformAdmin } from "@/lib/admin.functions";
import { GOOGLE_MODE, SUPABASE_CONFIGURED } from "@/lib/auth-config";
import { AUTH_MESSAGES, friendlyAuthError } from "@/lib/auth-errors";
import {
  authCallbackUrl,
  forgetRememberedRedirect,
  markAdminLoginPending,
  markOAuthPending,
  rememberRedirect,
} from "@/lib/auth-redirect";
import { buildOpenInChromeUrl, detectInAppBrowser } from "@/lib/in-app-browser";
import { pageHead } from "@/lib/storva";

export const Route = createFileRoute("/admin_/login")({
  head: () =>
    pageHead(
      "Admin Login · STORVA",
      "Sign in to the STORVA platform administration panel.",
    ),
  component: AdminLoginPage,
});

function AdminLoginPage() {
  const navigate = useNavigate();
  const { user, signOut } = useAccount();
  const [authChecked, setAuthChecked] = useState(false);

  const [checkingAdmin, setCheckingAdmin] = useState(false);
  const [forbiddenEmail, setForbiddenEmail] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const [inAppInfo, setInAppInfo] = useState<{
    isInApp: boolean;
    appName: string | null;
    platform: "android" | "ios" | "other";
  }>({ isInApp: false, appName: null, platform: "other" });
  const [openInChromeHref, setOpenInChromeHref] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    let active = true;
    const ua = navigator.userAgent || "";
    setInAppInfo(detectInAppBrowser(ua));
    setOpenInChromeHref(buildOpenInChromeUrl(window.location.href, ua));
    void (async () => {
      const { data: sessData } = await supabase.auth.getSession();
      if (!sessData.session) {
        if (active) setAuthChecked(true);
        return;
      }
      const { data: userData, error } = await supabase.auth.getUser();
      const status = (error as { status?: number } | null)?.status;
      if (!userData.user && (status === 401 || status === 403 || error?.name === "AuthSessionMissingError")) {
        await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      }
      if (active) setAuthChecked(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!authChecked || !user) {
      setForbiddenEmail(null);
      return;
    }
    let active = true;
    setCheckingAdmin(true);
    void getIsPlatformAdmin()
      .then((res) => {
        if (!active) return;
        if (res.isAdmin) {
          void navigate({ to: "/admin", replace: true });
        } else {
          setForbiddenEmail(user.email ?? "this account");
        }
      })
      .catch((err) => {
        if (!active) return;
        setNotice({
          tone: "error",
          text: err instanceof Error ? err.message : "Could not verify admin privileges.",
        });
      })
      .finally(() => {
        if (active) setCheckingAdmin(false);
      });
    return () => {
      active = false;
    };
  }, [authChecked, user, navigate]);

  async function signInWithGoogle() {
    if (!SUPABASE_CONFIGURED) {
      setNotice({ tone: "error", text: AUTH_MESSAGES.notConfigured });
      return;
    }
    setGoogleLoading(true);
    setNotice(null);
    rememberRedirect("/admin");
    try {
      if (GOOGLE_MODE !== "supabase") {
        setNotice({ tone: "error", text: "Google sign-in is disabled for this deployment." });
        return;
      }
      markAdminLoginPending();
      markOAuthPending();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: authCallbackUrl(window.location.origin),
          queryParams: { prompt: "select_account" },
        },
      });
      if (error) {
        setNotice({ tone: "error", text: friendlyAuthError(error, "oauth") });
      }
    } catch (err) {
      setNotice({ tone: "error", text: friendlyAuthError(err, "oauth") });
    } finally {
      setGoogleLoading(false);
    }
  }

  async function submitPassword(e: FormEvent) {
    e.preventDefault();
    if (pwBusy) return;
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setNotice({ tone: "error", text: "Enter a valid admin email address." });
      return;
    }
    if (!password) {
      setNotice({ tone: "error", text: "Enter your password." });
      return;
    }
    if (!SUPABASE_CONFIGURED) {
      setNotice({ tone: "error", text: AUTH_MESSAGES.notConfigured });
      return;
    }
    setPwBusy(true);
    setNotice(null);
    try {
      const { checkLoginAttempt } = await import("@/lib/auth-rate-limit.functions");
      const gate = await checkLoginAttempt({ data: { email: address } });
      if (!gate.allowed) {
        setNotice({ tone: "error", text: gate.message });
        return;
      }
      forgetRememberedRedirect();
      const { data: authData, error } = await supabase.auth.signInWithPassword({ email: address, password });
      if (error) {
        setNotice({ tone: "error", text: friendlyAuthError(error) });
        return;
      }
      if (authData.session) {
        const res = await getIsPlatformAdmin();
        if (res.isAdmin) {
          void navigate({ to: "/admin", replace: true });
        } else {
          setForbiddenEmail(authData.user?.email ?? address);
        }
      }
    } catch (err) {
      setNotice({ tone: "error", text: friendlyAuthError(err) });
    } finally {
      setPwBusy(false);
    }
  }

  return (
    <AuthShell>
      <div className="text-center sm:text-left">
        <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#163832] text-[#DAF1DE] shadow-[0_10px_24px_-12px_rgba(5,31,32,0.7)] sm:mx-0">
          <ShieldCheck className="h-[22px] w-[22px]" aria-hidden="true" />
        </span>
        <h1 className="mt-5 font-serif text-[32px] leading-[1.1] tracking-tight text-[#051F20] font-normal">
          STORVA <span className="italic text-[#163832]">Admin Login</span>
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[#235347]">
          Sign in with an authorized platform administrator account to open the Super Admin panel.
        </p>
      </div>

      {checkingAdmin ? (
        <div className="mt-8 flex items-center justify-center gap-2 rounded-2xl border border-[#8EB69B]/40 bg-white/80 p-6 text-sm text-[#051F20]">
          <Spinner className="h-4 w-4" /> Verifying administrator access…
        </div>
      ) : forbiddenEmail ? (
        <div
          role="alert"
          className="mt-8 space-y-4 rounded-2xl border border-red-200 bg-red-50/90 p-5 text-[#051F20]"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-red-700" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-red-900">
                403 — Admin access restricted
              </p>
              <p className="text-xs leading-relaxed text-red-800">
                Signed in as <strong>{forbiddenEmail}</strong>, which does not have platform administrator permissions.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={async () => {
                await signOut("/admin/login");
                setForbiddenEmail(null);
              }}
              className="min-h-11 bg-[#163832] text-white hover:bg-[#0B2B26]"
            >
              <LogOut className="size-4" /> Switch account
            </Button>
            <Button asChild variant="outline" className="min-h-11">
              <Link to="/dashboard">Back to Merchant Dashboard</Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-8 space-y-4">
          {inAppInfo.isInApp ? (
            <div className="space-y-2 rounded-2xl border border-[#163832]/20 bg-[#DAF1DE]/70 p-4 text-[#051F20]">
              <p className="text-xs font-semibold">
                Open in Chrome to sign in with Google ({inAppInfo.appName ?? "in-app browser"} blocks OAuth)
              </p>
              <a
                href={openInChromeHref || "#"}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#163832] px-3.5 py-2 text-xs font-semibold text-white"
              >
                <ExternalLink className="size-3.5" /> Open in Chrome
              </a>
            </div>
          ) : null}

          {notice ? <AuthNotice tone={notice.tone}>{notice.text}</AuthNotice> : null}

          <button
            type="button"
            disabled={googleLoading}
            onClick={() => void signInWithGoogle()}
            className="flex min-h-12 w-full items-center justify-center gap-2.5 rounded-xl border border-[#8EB69B]/55 bg-white px-4 text-sm font-semibold text-[#051F20] shadow-xs transition hover:bg-[#F5FAF6] disabled:opacity-60"
          >
            {googleLoading ? <Spinner className="h-4 w-4" /> : null}
            <span>Continue with Google</span>
          </button>

          <div className="relative py-1 text-center text-xs text-[#235347]/70">
            <span className="bg-transparent px-2">or sign in with email</span>
          </div>

          <form className="space-y-3.5" onSubmit={(e) => void submitPassword(e)}>
            <AuthField
              id="admin-email"
              label="Admin email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="Enter administrator email"
              value={email}
              onChange={setEmail}
              disabled={pwBusy}
            />
            <PasswordField
              id="admin-password"
              label="Password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={setPassword}
              disabled={pwBusy}
            />
            <button
              type="submit"
              disabled={pwBusy}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#163832] px-4 text-sm font-semibold text-white transition hover:bg-[#0B2B26] disabled:opacity-60"
            >
              {pwBusy ? <Spinner className="h-4 w-4" /> : null}
              <span>Sign in to Admin</span>
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-[#235347]">
            <Link to="/" className="underline hover:text-[#051F20]">
              Back to Home
            </Link>
            <Link to="/login" className="underline hover:text-[#051F20]">
              Merchant Login
            </Link>
          </div>
        </div>
      )}
    </AuthShell>
  );
}
