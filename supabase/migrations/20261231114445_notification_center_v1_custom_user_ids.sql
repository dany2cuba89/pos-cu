-- Follow-up hardening for installations that briefly used auth.users identities.
ALTER TABLE public.notification_recipients DROP CONSTRAINT IF EXISTS notification_recipients_user_id_fkey;

DROP POLICY IF EXISTS notifications_recipient_read ON public.notifications;
CREATE POLICY notifications_recipient_read ON public.notifications
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.notification_recipients nr
    WHERE nr.notification_id = notifications.id
      AND nr.user_id = public.current_app_user_id()
  ));

DROP POLICY IF EXISTS notification_recipients_own_read ON public.notification_recipients;
CREATE POLICY notification_recipients_own_read ON public.notification_recipients
  FOR SELECT TO authenticated USING (user_id = public.current_app_user_id());

DROP POLICY IF EXISTS notification_recipients_own_update ON public.notification_recipients;
CREATE POLICY notification_recipients_own_update ON public.notification_recipients
  FOR UPDATE TO authenticated
  USING (user_id = public.current_app_user_id())
  WITH CHECK (user_id = public.current_app_user_id());

REVOKE ALL ON FUNCTION public.create_notification_event(uuid,uuid,text,text,text,text[],text,uuid,text,text,text,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dispatch_stock_exhaustion_notification() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dispatch_waiter_call_notification() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dispatch_qr_order_item_notification() FROM PUBLIC, anon, authenticated;
