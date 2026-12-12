import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { getProfile, saveProfile } from "@/lib/profile.functions";
import { pageHead } from "@/lib/head";
import { PageHeader, Field } from "@/components/dash";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccount } from "@/components/account";

const profileOptions = queryOptions({
  queryKey: ["profile"],
  queryFn: async () => {
    const p = await getProfile();
    return { display_name: p?.display_name ?? "", avatar_url: p?.avatar_url ?? "" };
  },
});
export const Route = createFileRoute("/_dashboard/account")({
  head: () => pageHead("Your profile", "Manage your STORVA account display name and avatar."),
  loader: ({ context }) => context.queryClient.ensureQueryData(profileOptions),
  errorComponent: () => <p role="alert">Unable to load your profile. Please refresh and try again.</p>,
  notFoundComponent: () => <p>Profile not found.</p>,
  component: Profile,
});
function Profile() {
  const { data } = useSuspenseQuery(profileOptions);
  const [form, setForm] = useState(data);
  const [busy, setBusy] = useState(false);
  const save = useServerFn(saveProfile);
  const cache = useQueryClient();
  const { user } = useAccount();
  return <div className="space-y-6">
    <PageHeader title="Your profile" description={user?.email ?? "Your account"} />
    <form className="max-w-md space-y-4" onSubmit={async e => {
      e.preventDefault(); if (busy) return; setBusy(true);
      try {
        await save({ data: form });
        await cache.invalidateQueries({ queryKey: ["profile"] });
        toast.success("Profile saved");
      }
      catch (error) { toast.error(error instanceof Error ? error.message : "Unable to save profile"); }
      finally { setBusy(false); }
    }}>
      <Field id="profile-name" label="Display name"><Input id="profile-name" maxLength={100} value={form.display_name} onChange={e => setForm({ ...form, display_name: e.target.value })} /></Field>
      <Field id="profile-avatar" label="Avatar image URL"><Input id="profile-avatar" type="url" placeholder="https://" value={form.avatar_url} onChange={e => setForm({ ...form, avatar_url: e.target.value })} /></Field>
      {form.avatar_url.startsWith("https://") && <img src={form.avatar_url} alt="Your avatar" className="size-16 rounded-full object-cover" />}
      <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save profile"}</Button>
    </form>
  </div>;
}