-- Custom employee sessions use PostgREST's anon database role. Keep the same
-- recipient-only RLS rules while granting that role the minimum inbox privileges.
-- current_app_user_id() resolves the opaque employee session from x-client-info;
-- without a valid session it falls back to auth.uid(), so this does not expose
-- anonymous or cross-user notification data.

REVOKE ALL ON TABLE public.notifications, public.notification_recipients FROM anon;

GRANT SELECT ON TABLE public.notifications, public.notification_recipients TO anon;
GRANT UPDATE (read_at, archived_at) ON TABLE public.notification_recipients TO anon;

DROP POLICY IF EXISTS notifications_recipient_read ON public.notifications;
CREATE POLICY notifications_recipient_read ON public.notifications
  FOR SELECT TO anon, authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.notification_recipients nr
    WHERE nr.notification_id = notifications.id
      AND nr.user_id = public.current_app_user_id()
  ));

DROP POLICY IF EXISTS notification_recipients_own_read ON public.notification_recipients;
CREATE POLICY notification_recipients_own_read ON public.notification_recipients
  FOR SELECT TO anon, authenticated
  USING (user_id = public.current_app_user_id());

DROP POLICY IF EXISTS notification_recipients_own_update ON public.notification_recipients;
CREATE POLICY notification_recipients_own_update ON public.notification_recipients
  FOR UPDATE TO anon, authenticated
  USING (user_id = public.current_app_user_id())
  WITH CHECK (user_id = public.current_app_user_id());

-- No INSERT/DELETE or notification creation privileges are granted to anon.
