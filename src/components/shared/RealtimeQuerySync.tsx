import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenantContext } from "@/hooks/useTenantContext";
import { useAuth } from "@/hooks/useAuth";

// Operational tables carrying tenant_id and enabled in supabase_realtime.
// Every client invalidates its active queries when another authorized session
// changes tenant data; query functions still enforce the selected branch.
const TENANT_TABLES = [
  "branches",
  "branch_products",
  "cash_movements",
  "cash_registers",
  "cash_sessions",
  "categories",
  "customers",
  "delivery_orders",
  "digital_order_items",
  "digital_orders",
  "discount_codes",
  "employee_shifts",
  "employees",
  "expense_categories",
  "expenses",
  "inventory_centers",
  "inventory_movements",
  "inventory_stocks",
  "inventory_transfers",
  "modifier_groups",
  "payments",
  "product_channel_prices",
  "product_complementaries",
  "product_components",
  "production_consumptions",
  "production_orders",
  "products",
  "purchase_order_items",
  "purchase_orders",
  "qr_inventory_reservations",
  "sale_items",
  "sale_returns",
  "sales",
  "suppliers",
  "table_order_items",
  "table_orders",
  "tables",
  "units",
  "user_roles",
  "wa_quick_replies",
  "waiter_calls",
] as const;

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

    let channel = supabase.channel(`tenant-data:${tenantId}`);
    for (const table of TENANT_TABLES) {
      channel = channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table,
          filter: `tenant_id=eq.${tenantId}`,
        } as any,
        refresh,
      );
    }

    channel.subscribe((status) => {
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
