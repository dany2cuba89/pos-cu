-- Trigger functions are internal implementation details, not RPC endpoints.
REVOKE ALL ON FUNCTION public.sync_table_item_inventory_reservation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_table_order_inventory_reservations() FROM PUBLIC, anon, authenticated;

-- Only signed-in app users (or trusted backend service role) may dispatch/revert.
REVOKE ALL ON FUNCTION public.dispatch_table_item(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.undispatch_table_item(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dispatch_table_item(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.undispatch_table_item(uuid) TO authenticated, service_role;
