-- Explicit Data API privileges for projects created after Supabase's 2026 exposure change.
-- RLS remains the row-level authorization boundary for every public table.
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- Remove implicit PUBLIC RPC access. Authenticated RPCs remain available to the app;
-- only the explicitly public QR/bootstrap endpoints remain callable by anon.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

GRANT SELECT ON TABLE public.tenants TO anon;
GRANT EXECUTE ON FUNCTION public.get_branch_menu(uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.create_qr_order(uuid, jsonb, uuid, text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.request_waiter_call(uuid, uuid, uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.is_bootstrap_available() TO anon;

-- Keep future migrations from creating inaccessible Data API objects.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO authenticated;

-- SECURITY DEFINER authorization helpers must not answer questions about arbitrary users.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _tenant_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT _user_id IS NOT DISTINCT FROM auth.uid() AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = _user_id
      AND ((ur.tenant_id = _tenant_id AND ur.role = _role) OR ur.role = 'super_admin'::public.app_role)
  );
$$;

CREATE OR REPLACE FUNCTION public.has_any_role(_user_id uuid, _tenant_id uuid, _roles public.app_role[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT _user_id IS NOT DISTINCT FROM auth.uid() AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = _user_id
      AND ((ur.tenant_id = _tenant_id AND ur.role = ANY(_roles)) OR ur.role = 'super_admin'::public.app_role)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_tenant_member(_user_id uuid, _tenant_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT _user_id IS NOT DISTINCT FROM auth.uid() AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = _user_id
      AND (ur.tenant_id = _tenant_id OR ur.role = 'super_admin'::public.app_role)
  );
$$;

CREATE OR REPLACE FUNCTION public.has_branch_role(
  _user_id uuid, _tenant_id uuid, _branch_id uuid, _roles public.app_role[]
)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT _user_id IS NOT DISTINCT FROM auth.uid() AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = _user_id
      AND (
        ur.role = 'super_admin'::public.app_role
        OR (ur.tenant_id = _tenant_id AND ur.role = ANY(_roles)
            AND (ur.branch_id IS NULL OR ur.branch_id = _branch_id))
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.has_branch_access(_user_id uuid, _tenant_id uuid, _branch_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT _user_id IS NOT DISTINCT FROM auth.uid() AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = _user_id
      AND (ur.role = 'super_admin'::public.app_role
           OR (ur.tenant_id = _tenant_id AND (ur.branch_id IS NULL OR ur.branch_id = _branch_id)))
  );
$$;

-- Fix the only remaining mutable search_path warning on a trigger function.
CREATE OR REPLACE FUNCTION public.sync_table_status()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' OR TG_OP = 'UPDATE' THEN
    IF NEW.status IN ('open', 'sent_to_cashier') THEN
      UPDATE public.tables SET status = 'occupied'::public.table_status WHERE id = NEW.table_id;
    ELSE
      IF NOT EXISTS (
        SELECT 1 FROM public.table_orders
        WHERE table_id = NEW.table_id
          AND status IN ('open', 'sent_to_cashier')
          AND id <> NEW.id
      ) THEN
        UPDATE public.tables SET status = 'available'::public.table_status WHERE id = NEW.table_id;
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.table_orders
      WHERE table_id = OLD.table_id
        AND status IN ('open', 'sent_to_cashier')
    ) THEN
      UPDATE public.tables SET status = 'available'::public.table_status WHERE id = OLD.table_id;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

-- Keep the public QR request function callable without exposing the table itself.
ALTER FUNCTION public.request_waiter_call(uuid, uuid, uuid) SET search_path = public, pg_temp;
