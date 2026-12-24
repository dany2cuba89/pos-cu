-- Database-native employee authentication. Owners and super admins continue using Supabase Auth.
CREATE TABLE public.app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL,
  password_hash text NOT NULL,
  full_name text NOT NULL,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  employee_id uuid,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','locked')),
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
);
CREATE UNIQUE INDEX app_users_username_unique ON public.app_users (lower(username));

CREATE TABLE public.app_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_users, public.app_sessions FROM anon, authenticated, PUBLIC;

-- Resolve a custom employee session from the trusted request header set by PostgREST.
-- If the header is absent, retain normal Supabase Auth identity for owner/super_admin.
CREATE OR REPLACE FUNCTION public.current_app_user_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_headers jsonb;
  v_token text;
  v_client_info text;
  v_user_id uuid;
BEGIN
  BEGIN
    v_headers := COALESCE(current_setting('request.headers', true), '{}')::jsonb;
  EXCEPTION WHEN OTHERS THEN
    v_headers := '{}'::jsonb;
  END;
  v_client_info := v_headers ->> 'x-client-info';
  v_token := substring(v_client_info from 'pos-session=([A-Za-z0-9_-]{40,})');

  IF v_token IS NULL OR length(v_token) < 32 THEN
    RETURN auth.uid();
  END IF;

  SELECT s.app_user_id INTO v_user_id
  FROM public.app_sessions s
  JOIN public.app_users u ON u.id = s.app_user_id
  WHERE s.token_hash = encode(sha256(convert_to(v_token, 'UTF8')), 'hex')
    AND s.expires_at > now()
    AND u.status = 'active'
  LIMIT 1;

  RETURN v_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.current_app_user_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_app_user_id() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _tenant_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = public.current_app_user_id()
      AND ((ur.tenant_id = _tenant_id AND ur.role = _role) OR ur.role = 'super_admin'::public.app_role)
  );
$$;

CREATE OR REPLACE FUNCTION public.has_any_role(_user_id uuid, _tenant_id uuid, _roles public.app_role[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = public.current_app_user_id()
      AND ((ur.tenant_id = _tenant_id AND ur.role = ANY(_roles)) OR ur.role = 'super_admin'::public.app_role)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_tenant_member(_user_id uuid, _tenant_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = public.current_app_user_id()
      AND (ur.tenant_id = _tenant_id OR ur.role = 'super_admin'::public.app_role)
  );
$$;

CREATE OR REPLACE FUNCTION public.has_branch_role(
  _user_id uuid, _tenant_id uuid, _branch_id uuid, _roles public.app_role[]
)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = public.current_app_user_id()
      AND (
        ur.role = 'super_admin'::public.app_role
        OR (ur.tenant_id = _tenant_id AND ur.role = ANY(_roles)
            AND (ur.branch_id IS NULL OR ur.branch_id = _branch_id))
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.has_branch_access(_user_id uuid, _tenant_id uuid, _branch_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = public.current_app_user_id()
      AND (ur.role = 'super_admin'::public.app_role
           OR (ur.tenant_id = _tenant_id AND (ur.branch_id IS NULL OR ur.branch_id = _branch_id)))
  );
$$;

REVOKE ALL ON FUNCTION public.has_role(uuid, uuid, public.app_role) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_any_role(uuid, uuid, public.app_role[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_tenant_member(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_branch_role(uuid, uuid, uuid, public.app_role[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_branch_access(uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, uuid, public.app_role) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_any_role(uuid, uuid, public.app_role[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_tenant_member(uuid, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_branch_role(uuid, uuid, uuid, public.app_role[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_branch_access(uuid, uuid, uuid) TO anon, authenticated;

-- Existing SECURITY DEFINER RPCs often derive the actor from auth.uid().
-- Route those identity reads through the same resolver, preserving Auth for owners.
DO $compat$
DECLARE r record;
DECLARE definition text;
BEGIN
  FOR r IN
    SELECT p.oid
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind = 'f'
      AND p.proname <> 'current_app_user_id'
      AND pg_get_functiondef(p.oid) ILIKE '%auth.uid()%'
  LOOP
    definition := replace(pg_get_functiondef(r.oid),
      'auth.uid()', 'public.current_app_user_id()');
    EXECUTE definition;
  END LOOP;

  -- Only expose RPCs that already enforce authorization through role helpers.
  -- Unchecked SECURITY DEFINER functions remain unavailable to the anon role.
  FOR r IN
    SELECT p.oid
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind = 'f'
      AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
      AND (
        pg_get_functiondef(p.oid) ILIKE '%has_role(%'
        OR pg_get_functiondef(p.oid) ILIKE '%has_any_role(%'
        OR pg_get_functiondef(p.oid) ILIKE '%has_branch_role(%'
        OR pg_get_functiondef(p.oid) ILIKE '%has_branch_access(%'
        OR pg_get_functiondef(p.oid) ILIKE '%is_tenant_member(%'
      )
  LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon', r.oid::regprocedure);
  END LOOP;
END $compat$;

-- Policies continue to enforce tenant, branch and role scope. Anonymous API role is
-- enabled only so custom-session requests can reach those same RLS policies.
DO $$
DECLARE p record;
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND 'authenticated' = ANY(roles)
      AND NOT ('service_role' = ANY(roles))
  LOOP
    EXECUTE format('ALTER POLICY %I ON %I.%I TO anon, authenticated',
      p.policyname, p.schemaname, p.tablename);
  END LOOP;
END $$;

-- Policies that compared auth.uid() directly must recognize the resolved identity too.
DROP POLICY IF EXISTS roles_member_select ON public.user_roles;
CREATE POLICY roles_member_select ON public.user_roles
  FOR SELECT TO anon, authenticated
  USING (is_tenant_member(current_app_user_id(), tenant_id)
         OR user_id = current_app_user_id());

DROP POLICY IF EXISTS profiles_self_select ON public.profiles;
CREATE POLICY profiles_self_select ON public.profiles
  FOR SELECT TO anon, authenticated USING (id = current_app_user_id());
DROP POLICY IF EXISTS profiles_self_insert ON public.profiles;
CREATE POLICY profiles_self_insert ON public.profiles
  FOR INSERT TO anon, authenticated WITH CHECK (id = current_app_user_id());
DROP POLICY IF EXISTS profiles_self_update ON public.profiles;
CREATE POLICY profiles_self_update ON public.profiles
  FOR UPDATE TO anon, authenticated
  USING (id = current_app_user_id())
  WITH CHECK (id = current_app_user_id());

DO $grant$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT DISTINCT schemaname, tablename
    FROM pg_policies
    WHERE schemaname = 'public' AND 'authenticated' = ANY(roles)
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I.%I TO anon',
      t.schemaname, t.tablename);
  END LOOP;
END $grant$;
COMMENT ON TABLE public.app_users IS 'Password-based operational users; never mirrored into Supabase Auth.';
COMMENT ON TABLE public.app_sessions IS 'Hashed opaque sessions for operational users; raw tokens are only returned at login.';
