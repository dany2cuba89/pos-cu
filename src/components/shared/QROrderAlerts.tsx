import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenantContext } from "@/hooks/useTenantContext";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";

/**
 * Global QR-order listener. It lives in AppShell so it remains mounted while
 * navigating between the tables board and an individual table order.
 */
export function QROrderAlerts() {
  const { tenantId, branchId } = useTenantContext();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const seenItems = useRef<Set<string> | null>(null);
  const audio = useRef<AudioContext | null>(null);

  const { data: orders } = useQuery({
    queryKey: ["global-qr-order-alerts", tenantId, branchId],
    enabled: !!tenantId && !!branchId,
    refetchInterval: 2000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("table_orders")
        .select("id, table_id, notes, status, tables(name), table_order_items(id, product_name, quantity)")
        .eq("tenant_id", tenantId!)
        .eq("branch_id", branchId!)
        .in("status", ["open", "sent_to_cashier"]);
      if (error) throw error;
      return data ?? [];
    },
  });

  useEffect(() => {
    if (!tenantId || !branchId) return;
    const channel = supabase
      .channel(`global-qr-order-alerts-${branchId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "table_orders", filter: `branch_id=eq.${branchId}` }, () => {
        qc.invalidateQueries({ queryKey: ["global-qr-order-alerts", tenantId, branchId] });
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "table_order_items", filter: `tenant_id=eq.${tenantId}` }, () => {
        qc.invalidateQueries({ queryKey: ["global-qr-order-alerts", tenantId, branchId] });
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [tenantId, branchId, qc]);

  useEffect(() => {
    const unlock = () => {
      const Ctx = window.AudioContext;
      if (!Ctx) return;
      if (!audio.current) audio.current = new Ctx();
      if (audio.current.state === "suspended") void audio.current.resume();
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    if (!orders) return;
    const current = new Set<string>();
    const fresh: Array<{ order: any; item: any }> = [];
    for (const order of orders as any[]) {
      for (const item of order.table_order_items ?? []) {
        if (!item.id) continue;
        current.add(item.id);
        if (seenItems.current && !seenItems.current.has(item.id)) fresh.push({ order, item });
      }
    }
    if (seenItems.current === null) {
      seenItems.current = current;
      return;
    }
    seenItems.current = current;
    if (!fresh.length) return;

    const grouped = new Map<string, { order: any; items: any[] }>();
    for (const { order, item } of fresh) {
      const group = grouped.get(order.id) ?? { order, items: [] };
      group.items.push(item);
      grouped.set(order.id, group);
    }
    for (const { order, items } of grouped.values()) {
      const products = items.map(i => `${i.quantity ?? 1}× ${i.product_name ?? "Producto"}`).join(", ");
      toast("🔔 Nuevo pedido por QR", {
        description: `${order.tables?.name ?? "Mesa"} · ${products}`,
        duration: 12000,
        action: { label: "Abrir pedido", onClick: () => navigate(`/tables/${order.id}`) },
      });
      const ctx = audio.current;
      if (ctx?.state === "running") {
        const start = ctx.currentTime;
        [0, 0.24, 0.48].forEach((offset) => {
          const oscillator = ctx.createOscillator();
          const gain = ctx.createGain();
          oscillator.type = "sine";
          oscillator.frequency.value = 880;
          gain.gain.setValueAtTime(0.0001, start + offset);
          gain.gain.exponentialRampToValueAtTime(0.2, start + offset + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.18);
          oscillator.connect(gain);
          gain.connect(ctx.destination);
          oscillator.start(start + offset);
          oscillator.stop(start + offset + 0.19);
        });
      }
    }
  }, [orders, navigate]);

  return null;
}
