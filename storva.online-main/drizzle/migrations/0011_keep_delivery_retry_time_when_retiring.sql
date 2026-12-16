DO $migration$
DECLARE definition text;
BEGIN
SELECT pg_get_functiondef('public.prepare_outbox()'::regprocedure) INTO definition;
EXECUTE replace(definition, 'next_attempt_at = null', 'next_attempt_at = now()');
END
$migration$;