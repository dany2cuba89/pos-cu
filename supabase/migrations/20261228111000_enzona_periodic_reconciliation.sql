-- Secret-authenticated background reconciliation for EnZona payment intents.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name='enzona_reconcile_token') THEN
    PERFORM vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text,
      'enzona_reconcile_token', 'Private token for the EnZona reconciliation cron job');
  END IF;
END;
$$;
CREATE OR REPLACE FUNCTION public.verify_enzona_reconcile_token(_token text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=public,vault AS $$
 SELECT EXISTS(SELECT 1 FROM vault.decrypted_secrets WHERE name='enzona_reconcile_token' AND decrypted_secret=_token);
$$;
REVOKE ALL ON FUNCTION public.verify_enzona_reconcile_token(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.verify_enzona_reconcile_token(text) TO service_role;
DO $$
DECLARE v_job_id bigint;
BEGIN
 SELECT jobid INTO v_job_id FROM cron.job WHERE jobname='enzona-payment-reconciliation' LIMIT 1;
 IF v_job_id IS NOT NULL THEN PERFORM cron.unschedule(v_job_id); END IF;
 PERFORM cron.schedule('enzona-payment-reconciliation','* * * * *',$job$
  SELECT net.http_post(
   url := 'https://xasfeqcbihjtgzmxgesa.supabase.co/functions/v1/enzona-reconcile',
   headers := jsonb_build_object(
    'Content-Type','application/json',
    'apikey','sb_publishable_HjAft45WVwIw7mYbKb7WmA_l-LVb53d',
    'x-enzona-reconcile-token',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='enzona_reconcile_token')
   ),
   body := '{"source":"pg_cron"}'::jsonb,
   timeout_milliseconds := 25000
  );
 $job$);
END;
$$;
