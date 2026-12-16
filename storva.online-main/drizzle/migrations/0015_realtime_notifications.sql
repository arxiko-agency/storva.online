-- 0015: make new orders and in-app notifications appear live in the dashboard.
-- The bell (notification-bell.tsx) and the orders list subscribe to Postgres changes, which only work for tables
-- that are members of the supabase_realtime publication. Only `orders` was ever added (and only by the legacy
-- schema); `notifications` never was, so the bell only updated after a manual refresh. Safe to re-run.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'orders') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
    END IF;
  END IF;
END $$;
