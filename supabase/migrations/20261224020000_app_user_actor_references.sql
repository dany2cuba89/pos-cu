-- Operational users are not rows in auth.users. Preserve actor references while
-- validating that every actor exists in either auth.users or public.app_users.
CREATE OR REPLACE FUNCTION public.validate_actor_user_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_column text := TG_ARGV[0];
  v_user_id uuid;
BEGIN
  v_user_id := nullif(to_jsonb(NEW) ->> v_column, '')::uuid;
  IF v_user_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = v_user_id)
     AND NOT EXISTS (SELECT 1 FROM public.app_users u WHERE u.id = v_user_id) THEN
    RAISE foreign_key_violation USING
      MESSAGE = format('Actor %s does not exist in Auth or app_users', v_user_id),
      TABLE = TG_TABLE_NAME,
      COLUMN = v_column;
  END IF;
  RETURN NEW;
END;
$$;

DO $actor_refs$
DECLARE
  r record;
  trigger_name text;
BEGIN
  FOR r IN
    SELECT
      c.conrelid::regclass AS table_ref,
      c.conrelid,
      c.conname,
      a.attname AS column_name
    FROM pg_constraint c
    JOIN LATERAL unnest(c.conkey) AS key(attnum) ON true
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = key.attnum
    WHERE c.contype = 'f'
      AND c.confrelid = 'auth.users'::regclass
      AND c.connamespace = 'public'::regnamespace
      AND c.conrelid <> 'public.profiles'::regclass
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.table_ref, r.conname);
    trigger_name := left('validate_' || r.conname, 63);
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %s', trigger_name, r.table_ref);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE INSERT OR UPDATE OF %I ON %s FOR EACH ROW EXECUTE FUNCTION public.validate_actor_user_id(%L)',
      trigger_name, r.column_name, r.table_ref, r.column_name
    );
  END LOOP;
END $actor_refs$;

REVOKE ALL ON FUNCTION public.validate_actor_user_id() FROM PUBLIC, anon, authenticated;
COMMENT ON FUNCTION public.validate_actor_user_id() IS
  'Maintains polymorphic actor integrity for rows written by Auth and database-native POS users.';
