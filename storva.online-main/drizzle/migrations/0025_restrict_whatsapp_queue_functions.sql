-- These run the webhook queue and are only called by the server (service role).
revoke all on function public.process_whatsapp_events(integer) from public, anon, authenticated;
grant execute on function public.process_whatsapp_events(integer) to service_role;
revoke all on function public.reconcile_whatsapp_message(text) from public, anon, authenticated;
grant execute on function public.reconcile_whatsapp_message(text) to service_role;
