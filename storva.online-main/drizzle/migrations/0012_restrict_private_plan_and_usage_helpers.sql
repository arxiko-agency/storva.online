REVOKE ALL ON FUNCTION public.usage_summary(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.usage_summary(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.effective_plan_id(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.effective_plan_id(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.my_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_usage() TO authenticated, service_role;