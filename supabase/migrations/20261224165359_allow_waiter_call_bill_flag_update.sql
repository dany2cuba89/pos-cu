CREATE OR REPLACE FUNCTION public.guard_waiter_call_update()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF NEW.id<>OLD.id OR NEW.tenant_id<>OLD.tenant_id OR NEW.branch_id<>OLD.branch_id
     OR NEW.table_id<>OLD.table_id OR NEW.created_at<>OLD.created_at THEN
    RAISE EXCEPTION 'No se permite modificar la identidad de una llamada';
  END IF;
  IF NEW.status NOT IN ('pending','accepted','attended','cancelled') THEN
    RAISE EXCEPTION 'Estado de llamada no válido';
  END IF;
  NEW.accepted_at:=OLD.accepted_at; NEW.accepted_by:=OLD.accepted_by;
  NEW.attended_at:=OLD.attended_at; NEW.attended_by:=OLD.attended_by;
  IF OLD.status='pending' AND NEW.status='accepted' THEN
    NEW.accepted_at:=now(); NEW.accepted_by:=public.current_app_user_id();
  ELSIF OLD.status IN ('pending','accepted') AND NEW.status IN ('attended','cancelled') THEN
    NEW.attended_at:=CASE WHEN NEW.status='attended' THEN now() ELSE NULL END;
    NEW.attended_by:=CASE WHEN NEW.status='attended' THEN public.current_app_user_id() ELSE NULL END;
  ELSIF NEW.status<>OLD.status THEN
    RAISE EXCEPTION 'Transición de estado no permitida';
  END IF;
  RETURN NEW;
END;
$$;