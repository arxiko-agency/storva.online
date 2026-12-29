import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bell } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { listNotifications, markNotificationsRead } from "@/lib/notifications.functions";

export function NotificationBell() {
  const list = useServerFn(listNotifications), mark = useServerFn(markNotificationsRead);
  const client = useQueryClient();
  const q = useQuery({ queryKey: ["notifications"], queryFn: () => list() });
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null, cancelled = false;
    supabase.auth.getUser().then(({ data }) => {
      if (cancelled || !data.user) return;
      channel = supabase.channel(`notifications-${data.user.id}-${Math.random().toString(36).slice(2)}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `owner_id=eq.${data.user.id}` }, () => client.invalidateQueries({ queryKey: ["notifications"] }))
        .subscribe();
    });
    return () => { cancelled = true; if (channel) supabase.removeChannel(channel); };
  }, [client]);
  const unread = (q.data ?? []).filter(n => !n.read_at);
  async function markAll() { await mark({ data: {} }); await client.invalidateQueries({ queryKey: ["notifications"] }); }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-transparent text-[#616161] transition-colors hover:bg-[#F6F6F7] hover:text-[#1A1A1A] lg:min-h-[36px] lg:min-w-[36px]"
          aria-label={unread.length ? `Notifications, ${unread.length} unread` : "Notifications"}
        >
          <Bell className="size-4" />
          {unread.length > 0 && (
            <span className="absolute right-1.5 top-1.5 min-w-[16px] rounded-full bg-[#1A1A1A] px-1 text-center text-[10px] font-semibold leading-4 text-white lg:right-0.5 lg:top-0.5">
              {unread.length > 99 ? "99+" : unread.length}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 rounded-xl border border-[#E3E3E3] bg-white p-0 text-[#1A1A1A] shadow-md">
        <div className="flex items-center justify-between border-b border-[#E3E3E3] px-4 py-3">
          <p className="text-sm font-semibold text-[#1A1A1A]">Notifications</p>
          {unread.length > 0 && (
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-[#616161] hover:text-[#1A1A1A]" onClick={markAll}>
              Mark all read
            </Button>
          )}
        </div>
        <ul className="max-h-80 divide-y divide-[#E3E3E3] overflow-y-auto">
          {(q.data ?? []).slice(0, 8).map(n => (
            <li key={n.id} className={n.read_at ? "bg-white" : "bg-[#F6F6F7]"}>
              <Link
                to={(n.link as "/orders") ?? "/notifications"}
                onClick={() => {
                  setOpen(false);
                  if (!n.read_at) mark({ data: { ids: [n.id] } }).then(() => client.invalidateQueries({ queryKey: ["notifications"] }));
                }}
                className="block px-4 py-3 text-sm transition-colors hover:bg-[#F6F6F7]"
              >
                <span className="block font-medium text-[#1A1A1A]">{n.title}</span>
                <span className="mt-0.5 block text-xs text-[#616161]">
                  {n.body} · {new Date(n.created_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}
                </span>
              </Link>
            </li>
          ))}
          {!q.data?.length && (
            <li className="px-4 py-6 text-center text-sm text-[#616161]">No notifications yet.</li>
          )}
        </ul>
        <div className="border-t border-[#E3E3E3] p-2">
          <Button variant="ghost" size="sm" className="w-full text-xs text-[#616161] hover:text-[#1A1A1A]" asChild>
            <Link to="/notifications" onClick={() => setOpen(false)}>See all &amp; delivery log</Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
