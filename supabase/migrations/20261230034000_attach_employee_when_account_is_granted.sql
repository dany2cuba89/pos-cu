-- When an existing employee later receives an account, attach that account to
-- the unlinked employee record by a unique, exact email match instead of duplicating it.
CREATE OR REPLACE FUNCTION public.ensure_employee_for_user_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_full_name text;
  v_email text;
  v_status public.entity_status := 'active'::public.entity_status;
  v_employee_id uuid;
  v_app_status text;
BEGIN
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

  IF v_app_status IS NOT NULL AND v_app_status <> 'active' THEN
    v_status := 'inactive'::public.entity_status;
  END IF;

  -- Reuse a previously created employee only when the email identifies exactly one
  -- unlinked employee in this tenant. Ambiguous matches are deliberately left alone.
  IF v_email IS NOT NULL THEN
    SELECT e.id INTO v_employee_id
    FROM public.employees e
    WHERE e.tenant_id = NEW.tenant_id
      AND e.user_id IS NULL
      AND lower(trim(e.email)) = lower(trim(v_email))
      AND (
        SELECT count(*)
        FROM public.employees same_email
        WHERE same_email.tenant_id = NEW.tenant_id
          AND same_email.user_id IS NULL
          AND lower(trim(same_email.email)) = lower(trim(v_email))
      ) = 1
    LIMIT 1
    FOR UPDATE;

    IF v_employee_id IS NOT NULL THEN
      UPDATE public.employees
      SET user_id = NEW.user_id,
          branch_id = NEW.branch_id,
          role = NEW.role,
          status = v_status,
          updated_at = now()
      WHERE id = v_employee_id AND user_id IS NULL;
      IF NOT FOUND THEN
        v_employee_id := NULL;
      END IF;
    END IF;
  END IF;

  IF v_employee_id IS NULL THEN
    INSERT INTO public.employees (
      tenant_id, branch_id, user_id, full_name, email, role, status
    )
    VALUES (
      NEW.tenant_id, NEW.branch_id, NEW.user_id, v_full_name, v_email, NEW.role, v_status
    )
    ON CONFLICT (tenant_id, user_id) WHERE user_id IS NOT NULL DO NOTHING
    RETURNING id INTO v_employee_id;
  END IF;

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
