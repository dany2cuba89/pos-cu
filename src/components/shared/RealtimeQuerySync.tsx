import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenantContext } from "@/hooks/useTenantContext";
import { useAuth } from "@/hooks/useAuth";

export function RealtimeQuerySync() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenantContext();
  const { user } = useAuth();

  useEffect(() => {
    if (!tenantId || !user) return;

    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        void queryClient.invalidateQueries();
      }, 120);
    };

    // A public Broadcast channel carries only a tenant-scoped invalidation signal,
    // never business rows. This also supports operational app_users sessions,
    // which authenticate REST requests with x-client-info rather than a Supabase JWT.
    const channel = supabase
      .channel(`tenant-data:${tenantId}`, { config: { private: false } })
      .on("broadcast", { event: "tenant-data-changed" }, refresh)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          // Reconcile any changes made while this client was disconnected.
          void queryClient.invalidateQueries();
        }
      });

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [tenantId, user?.id, queryClient]);

  return null;
}
