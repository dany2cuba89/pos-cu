-- Every account in a tenant has one employee record; employees may exist without accounts.
-- First link legacy employee records by an unambiguous exact email/username match.
WITH account_identities AS (
  SELECT DISTINCT ON (source.tenant_id, source.user_id)
    source.tenant_id, source.user_id, source.full_name, source.email, source.branch_id, source.role
  FROM (
    SELECT au.tenant_id, au.id AS user_id, au.full_name,
           CASE WHEN position('@' in au.username) > 1 THEN au.username ELSE NULL END AS email,
           COALESCE(au.branch_id, role_row.branch_id) AS branch_id,
           COALESCE(role_row.role, 'staff'::public.app_role) AS role,
           1 AS source_priority
    FROM public.app_users au
    LEFT JOIN LATERAL (
      SELECT ur.role, ur.branch_id
      FROM public.user_roles ur
      WHERE ur.tenant_id = au.tenant_id
        AND ur.user_id = au.id
        AND ur.role <> 'super_admin'::public.app_role
      ORDER BY CASE ur.role
        WHEN 'owner'::public.app_role THEN 1
        WHEN 'admin'::public.app_role THEN 2
        WHEN 'manager'::public.app_role THEN 3
        WHEN 'cashier'::public.app_role THEN 4
        WHEN 'inventory'::public.app_role THEN 5
        WHEN 'kitchen'::public.app_role THEN 6
        WHEN 'waiter'::public.app_role THEN 7
        WHEN 'courier'::public.app_role THEN 8
        ELSE 9 END
      LIMIT 1
    ) role_row ON true

    UNION ALL

    SELECT ur.tenant_id, ur.user_id,
           COALESCE(NULLIF(p.full_name, ''), p.email, 'Empleado'),
           p.email, ur.branch_id, ur.role, 2 AS source_priority
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.role <> 'super_admin'::public.app_role
  ) source
  ORDER BY source.tenant_id, source.user_id, source.source_priority,
    CASE source.role
      WHEN 'owner'::public.app_role THEN 1
      WHEN 'admin'::public.app_role THEN 2
      WHEN 'manager'::public.app_role THEN 3
      WHEN 'cashier'::public.app_role THEN 4
      WHEN 'inventory'::public.app_role THEN 5
      WHEN 'kitchen'::public.app_role THEN 6
      WHEN 'waiter'::public.app_role THEN 7
      WHEN 'courier'::public.app_role THEN 8
      ELSE 9 END
)
UPDATE public.employees e
SET user_id = candidate.user_id,
    updated_at = now()
FROM account_identities candidate
WHERE e.user_id IS NULL
  AND e.tenant_id = candidate.tenant_id
  AND candidate.email IS NOT NULL
  AND lower(trim(e.email)) = lower(trim(candidate.email))
  AND (
    SELECT count(*)
    FROM account_identities other
    WHERE other.tenant_id = e.tenant_id
      AND lower(trim(other.email)) = lower(trim(candidate.email))
  ) = 1
  AND NOT EXISTS (
    SELECT 1 FROM public.employees already_linked
    WHERE already_linked.tenant_id = candidate.tenant_id
      AND already_linked.user_id = candidate.user_id
  );

-- Backfill every existing operational account and every Supabase-auth tenant member.
WITH account_identities AS (
  SELECT DISTINCT ON (source.tenant_id, source.user_id)
    source.tenant_id, source.user_id, source.full_name, source.email,
    source.branch_id, source.role, source.status
  FROM (
    SELECT au.tenant_id, au.id AS user_id,
           COALESCE(NULLIF(au.full_name, ''), au.username, 'Empleado') AS full_name,
           CASE WHEN position('@' in au.username) > 1 THEN au.username ELSE NULL END AS email,
           COALESCE(au.branch_id, role_row.branch_id) AS branch_id,
           COALESCE(role_row.role, 'staff'::public.app_role) AS role,
           CASE WHEN au.status = 'active' THEN 'active'::public.entity_status ELSE 'inactive'::public.entity_status END AS status,
           1 AS source_priority
    FROM public.app_users au
    LEFT JOIN LATERAL (
      SELECT ur.role, ur.branch_id
      FROM public.user_roles ur
      WHERE ur.tenant_id = au.tenant_id
        AND ur.user_id = au.id
        AND ur.role <> 'super_admin'::public.app_role
      ORDER BY CASE ur.role
        WHEN 'owner'::public.app_role THEN 1
        WHEN 'admin'::public.app_role THEN 2
        WHEN 'manager'::public.app_role THEN 3
        WHEN 'cashier'::public.app_role THEN 4
        WHEN 'inventory'::public.app_role THEN 5
        WHEN 'kitchen'::public.app_role THEN 6
        WHEN 'waiter'::public.app_role THEN 7
        WHEN 'courier'::public.app_role THEN 8
        ELSE 9 END
      LIMIT 1
    ) role_row ON true

    UNION ALL

    SELECT ur.tenant_id, ur.user_id,
           COALESCE(NULLIF(p.full_name, ''), p.email, 'Empleado'),
           p.email, ur.branch_id, ur.role, 'active'::public.entity_status,
           2 AS source_priority
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.role <> 'super_admin'::public.app_role
  ) source
  ORDER BY source.tenant_id, source.user_id, source.source_priority,
    CASE source.role
      WHEN 'owner'::public.app_role THEN 1
      WHEN 'admin'::public.app_role THEN 2
      WHEN 'manager'::public.app_role THEN 3
      WHEN 'cashier'::public.app_role THEN 4
      WHEN 'inventory'::public.app_role THEN 5
      WHEN 'kitchen'::public.app_role THEN 6
      WHEN 'waiter'::public.app_role THEN 7
      WHEN 'courier'::public.app_role THEN 8
      ELSE 9 END
)
INSERT INTO public.employees (
  tenant_id, branch_id, user_id, full_name, email, role, status
)
SELECT candidate.tenant_id, candidate.branch_id, candidate.user_id,
       candidate.full_name, candidate.email, candidate.role, candidate.status
FROM account_identities candidate
WHERE NOT EXISTS (
  SELECT 1 FROM public.employees e
  WHERE e.tenant_id = candidate.tenant_id AND e.user_id = candidate.user_id
);

-- Enforce one employee per account per tenant and maintain the app_users reverse reference.
CREATE UNIQUE INDEX IF NOT EXISTS employees_tenant_user_unique
  ON public.employees (tenant_id, user_id)
  WHERE user_id IS NOT NULL;

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.app_users'::regclass
      AND conname = 'app_users_employee_id_fkey'
  ) THEN
    ALTER TABLE public.app_users
      ADD CONSTRAINT app_users_employee_id_fkey
      FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE SET NULL;
  END IF;
END
$constraint$;

UPDATE public.app_users au
SET employee_id = e.id,
    updated_at = now()
FROM public.employees e
WHERE e.tenant_id = au.tenant_id
  AND e.user_id = au.id
  AND au.employee_id IS DISTINCT FROM e.id;

-- Every newly granted tenant role creates or reuses its employee record.
CREATE OR REPLACE FUNCTION public.ensure_employee_for_user_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_full_name text;
  v_email text;
  v_phone text;
  v_status public.entity_status := 'active'::public.entity_status;
  v_employee_id uuid;
  v_app_status text;
BEGIN
  -- A platform-only super-admin assignment is not employment in a tenant.
  IF NEW.role = 'super_admin'::public.app_role THEN
    RETURN NEW;
  END IF;

  SELECT
    COALESCE(NULLIF(au.full_name, ''), NULLIF(p.full_name, ''), p.email, au.username, 'Empleado'),
    COALESCE(p.email, CASE WHEN position('@' in au.username) > 1 THEN au.username ELSE NULL END),
    au.status
  INTO v_full_name, v_email, v_app_status
  FROM (SELECT 1) seed
  LEFT JOIN public.app_users au
    ON au.id = NEW.user_id AND au.tenant_id = NEW.tenant_id
  LEFT JOIN public.profiles p
    ON p.id = NEW.user_id;

  IF v_full_name IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_app_status IS NOT NULL AND v_app_status <> 'active' THEN
    v_status := 'inactive'::public.entity_status;
  END IF;

  INSERT INTO public.employees (
    tenant_id, branch_id, user_id, full_name, email, phone, role, status
  )
  VALUES (
    NEW.tenant_id, NEW.branch_id, NEW.user_id, v_full_name, v_email, v_phone, NEW.role, v_status
  )
  ON CONFLICT (tenant_id, user_id) WHERE user_id IS NOT NULL DO NOTHING
  RETURNING id INTO v_employee_id;

  IF v_employee_id IS NULL THEN
    SELECT e.id INTO v_employee_id
    FROM public.employees e
    WHERE e.tenant_id = NEW.tenant_id AND e.user_id = NEW.user_id
    LIMIT 1;
  END IF;

  UPDATE public.app_users
  SET employee_id = v_employee_id, updated_at = now()
  WHERE id = NEW.user_id AND tenant_id = NEW.tenant_id
    AND employee_id IS DISTINCT FROM v_employee_id;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.ensure_employee_for_user_role() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS user_roles_create_employee ON public.user_roles;
CREATE TRIGGER user_roles_create_employee
AFTER INSERT ON public.user_roles
FOR EACH ROW
EXECUTE FUNCTION public.ensure_employee_for_user_role();
