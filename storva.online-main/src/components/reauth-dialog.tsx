import { useEffect, useState } from "react";
import { ShieldCheck, Lock, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { confirmSensitiveReauth } from "@/lib/reauth.functions";

interface ReauthDialogProps {
  open: boolean;
  actionDescription: string;
  onClose: () => void;
  onVerified: (reauthToken: string) => void | Promise<void>;
}

/**
 * Prompts the merchant to re-confirm identity before saving gateway keys,
 * changing UPI IDs, or modifying payout bank details.
 */
export function ReauthDialog({
  open,
  actionDescription,
  onClose,
  onVerified,
}: ReauthDialogProps) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accountEmail, setAccountEmail] = useState<string>("");
  const [isOAuthOnly, setIsOAuthOnly] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPassword("");
    let mounted = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (!mounted) return;
      const user = data?.user;
      setAccountEmail(user?.email ?? "");
      const providers = Array.isArray(user?.app_metadata?.providers)
        ? (user.app_metadata.providers as string[])
        : [];
      const hasEmailPw = providers.includes("email");
      const hasOAuth = providers.some((p) => p !== "email");
      setIsOAuthOnly(!hasEmailPw && hasOAuth);
    });
    return () => {
      mounted = false;
    };
  }, [open]);

  if (!open) return null;

  async function handlePasswordConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!password) {
      setError("Enter your STORVA account password.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await confirmSensitiveReauth({
        data: { mode: "password", password },
      });
      await onVerified(res.reauthToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify password.");
    } finally {
      setBusy(false);
    }
  }

  async function handleOAuthConfirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { error: refreshErr } = await supabase.auth.refreshSession();
      if (refreshErr) {
        throw new Error(refreshErr.message || "Could not refresh your session.");
      }
      const res = await confirmSensitiveReauth({
        data: { mode: "recent_oauth" },
      });
      await onVerified(res.reauthToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Session verification failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reauth-dialog-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E3E3E3] bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F6F6F7] text-[#1A1A1A]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 id="reauth-dialog-title" className="text-[15px] font-semibold text-[#1A1A1A]">
                Confirm your identity
              </h2>
              <p className="text-[12px] text-[#616161]">
                Required to {actionDescription}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close security verification"
            className="rounded-lg p-1.5 text-[#616161] hover:bg-[#F6F6F7] hover:text-[#1A1A1A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 rounded-lg bg-[#F6F6F7] px-3 py-2 text-[12px] text-[#4A4A4A]">
          For your store&apos;s security, we notify{" "}
          <span className="font-medium text-[#1A1A1A]">{accountEmail || "your email"}</span>{" "}
          whenever gateway keys, UPI ID, or bank details change.
        </p>

        {error && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700">
            {error}
          </div>
        )}

        {isOAuthOnly ? (
          <div className="mt-4 space-y-3">
            <p className="text-[12.5px] text-[#4A4A4A]">
              You signed in with Google. Confirm using a fresh session verification check.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="min-h-[40px] rounded-xl border border-[#D4D4D4] px-4 text-[13px] font-medium text-[#1A1A1A] hover:bg-[#F6F6F7]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleOAuthConfirm()}
                disabled={busy}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1A1A1A] px-4 text-[13px] font-medium text-white hover:bg-[#2E2E2E] disabled:opacity-50"
              >
                <Lock className="h-3.5 w-3.5" />
                {busy ? "Verifying..." : "Confirm & save"}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handlePasswordConfirm(e)} className="mt-4 space-y-3">
            <div>
              <label
                htmlFor="reauth-password"
                className="mb-1 block text-[12px] font-medium text-[#303030]"
              >
                Account password
              </label>
              <input
                id="reauth-password"
                type="password"
                autoComplete="current-password"
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-xl border border-[#D4D4D4] px-3 py-2.5 text-[14px] text-[#1A1A1A] focus:border-[#1A1A1A] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleOAuthConfirm()}
                disabled={busy}
                className="text-[12px] font-medium text-[#616161] underline-offset-2 hover:text-[#1A1A1A] hover:underline"
              >
                Signed in via Google? Refresh session
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={busy}
                  className="min-h-[40px] rounded-xl border border-[#D4D4D4] px-4 text-[13px] font-medium text-[#1A1A1A] hover:bg-[#F6F6F7]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1A1A1A] px-4 text-[13px] font-medium text-white hover:bg-[#2E2E2E] disabled:opacity-50"
                >
                  <Lock className="h-3.5 w-3.5" />
                  {busy ? "Verifying..." : "Verify & save"}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
