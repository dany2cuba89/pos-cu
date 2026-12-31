import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenantContext } from "@/hooks/useTenantContext";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { Bell, Volume2, VolumeX, ExternalLink } from "lucide-react";

/** QR order inbox + audible and browser notifications for the active waiter session. */
export function QROrderAlerts() {
  const { tenantId, branchId, memberships, roles, isLoading: loadingMemberships } = useTenantContext();
  // A branch-scoped membership grants alerts only for that branch. A membership
  // with branch_id NULL is tenant-wide; platform super-admins remain authorized.
  const canReceiveStockAlerts = !loadingMemberships && !!tenantId && !!branchId && (
    roles.includes("super_admin") || memberships.some((membership) =>
      membership.tenant_id === tenantId && (!membership.branch_id || membership.branch_id === branchId)
    )
  );
  const qc = useQueryClient();
  const navigate = useNavigate();
  const seenItems = useRef<Set<string> | null>(null);
  const seenCalls = useRef<Map<string, boolean> | null>(null);
  const seenStockAlerts = useRef<{ branchId: string; ids: Set<string> } | null>(null);
  const [newStockAlertIds, setNewStockAlertIds] = useState<string[]>([]);
  const audio = useRef<AudioContext | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try { return localStorage.getItem("baryka-qr-sound") === "on"; } catch { return false; }
  });
  const [open, setOpen] = useState(false);

  const { data: orders = [] } = useQuery({
    queryKey: ["global-qr-order-alerts", tenantId, branchId],
    enabled: !!tenantId && !!branchId,
    refetchInterval: 2000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("table_orders")
        .select("id, table_id, notes, status, opened_at, tables(name), table_order_items(id, product_name, quantity)")
        .eq("tenant_id", tenantId!)
        .eq("branch_id", branchId!)
        .in("status", ["open", "sent_to_cashier"])
        .order("opened_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).filter((o: any) => String(o.notes ?? "").includes("[QR]") || (o.table_order_items ?? []).some((i: any) => i.source === "qr"));
    },
  });

  const { data: waiterCalls = [] } = useQuery({
    queryKey: ["global-waiter-calls", branchId],
    enabled: !!branchId,
    refetchInterval: 2000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("waiter_calls" as any)
        .select("id, table_id, status, created_at, is_bill_request, tables(name)")
        .eq("branch_id", branchId!)
        .in("status", ["pending", "accepted"])
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const { data: stockAlerts = [] } = useQuery({
    queryKey: ["stock-exhaustion-alerts", tenantId, branchId],
    enabled: canReceiveStockAlerts,
    refetchInterval: 15000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stock_exhaustion_alerts" as any)
        .select("id, product_name, exhausted_at, stock_after")
        .eq("tenant_id", tenantId!)
        .eq("branch_id", branchId!)
        .order("exhausted_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const enableSound = async () => {
    const Ctx = window.AudioContext;
    if (!Ctx) { toast.error("Este navegador no admite audio web"); return; }
    try {
      if (!audio.current) audio.current = new Ctx();
      await audio.current.resume();
      const ctx = audio.current;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.24);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start();
      oscillator.stop(ctx.currentTime + 0.25);
      localStorage.setItem("baryka-qr-sound", "on");
      setSoundEnabled(true);
      if ("Notification" in window && Notification.permission === "default") {
        try { await Notification.requestPermission(); } catch { /* browser may deny prompt */ }
      }
      toast.success("Sonido de pedidos activado");
    } catch {
      toast.error("No se pudo activar el sonido. Comprueba el volumen y los permisos del navegador.");
    }
  };

  const disableSound = () => {
    localStorage.setItem("baryka-qr-sound", "off");
    setSoundEnabled(false);
    toast.info("Sonido de pedidos desactivado");
  };

  const playAlert = () => {
    const ctx = audio.current;
    if (!soundEnabled || !ctx || ctx.state !== "running") return;
    const start = ctx.currentTime;
    [0, 0.22, 0.44].forEach((offset) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, start + offset);
      gain.gain.exponentialRampToValueAtTime(0.22, start + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.18);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(start + offset);
      oscillator.stop(start + offset + 0.19);
    });
  };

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
      .on("postgres_changes", { event: "*", schema: "public", table: "waiter_calls", filter: `branch_id=eq.${branchId}` }, () => {
        qc.invalidateQueries({ queryKey: ["global-waiter-calls", branchId] });
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [tenantId, branchId, qc]);

  useEffect(() => {
    if (!canReceiveStockAlerts) return;
    const channel = supabase
      .channel(`stock-alerts:${branchId}`)
      .on("broadcast", { event: "stock-exhausted" }, () => {
        qc.invalidateQueries({ queryKey: ["stock-exhaustion-alerts", tenantId, branchId] });
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [canReceiveStockAlerts, tenantId, branchId, qc]);

  useEffect(() => {
    const unlock = async () => {
      if (!soundEnabled) return;
      try {
        if (!audio.current) audio.current = new AudioContext();
        if (audio.current.state === "suspended") await audio.current.resume();
      } catch { /* audio remains unavailable until the browser permits it */ }
    };
    const resume = () => {
      if (document.visibilityState === "visible") void unlock();
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [soundEnabled]);

  useEffect(() => {
    if (!canReceiveStockAlerts) {
      seenStockAlerts.current = null;
      setNewStockAlertIds([]);
      return;
    }
    const current = new Set((stockAlerts as any[]).map((alert) => alert.id));
    if (!seenStockAlerts.current || seenStockAlerts.current.branchId !== branchId) {
      seenStockAlerts.current = { branchId, ids: current };
      setNewStockAlertIds([]);
      return;
    }
    const fresh = (stockAlerts as any[]).filter((alert) => !seenStockAlerts.current!.ids.has(alert.id));
    seenStockAlerts.current = { branchId, ids: current };
    if (!fresh.length) return;
    setNewStockAlertIds((previous) => [...new Set([...previous, ...fresh.map((alert) => alert.id)])]);
    for (const alert of fresh) {
      const message = `${alert.product_name} se agotó en esta sucursal.`;
      toast("⚠️ Producto agotado", {
        description: message,
        duration: 15000,
        action: { label: "Ver inventario", onClick: () => navigate("/inventory") },
      });
      playAlert();
      if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") {
        try {
          const notification = new Notification("Producto agotado", {
            body: message,
            tag: `stock-exhausted-${alert.id}`,
            icon: "/favicon.ico",
          });
          notification.onclick = () => { window.focus(); navigate("/inventory"); notification.close(); };
        } catch { /* system notifications may be unavailable */ }
      }
    }
  }, [stockAlerts, branchId, navigate, soundEnabled, canReceiveStockAlerts]);

  useEffect(() => {
    const current = new Set<string>();
    const fresh: Array<{ order: any; item: any }> = [];
    for (const order of orders as any[]) {
      for (const item of order.table_order_items ?? []) {
        if (!item.id) continue;
        current.add(item.id);
        if (seenItems.current && !seenItems.current.has(item.id)) fresh.push({ order, item });
      }
    }
    if (seenItems.current === null) { seenItems.current = current; return; }
    seenItems.current = current;
    if (!fresh.length) return;
    const grouped = new Map<string, { order: any; items: any[] }>();
    for (const { order, item } of fresh) {
      const group = grouped.get(order.id) ?? { order, items: [] };
      group.items.push(item);
      grouped.set(order.id, group);
    }
    for (const { order, items } of grouped.values()) {
      const tableName = order.tables?.name ?? "Mesa";
      const products = items.map(i => `${i.quantity ?? 1}× ${i.product_name ?? "Producto"}`).join(", ");
      const message = `${tableName} · ${products}`;
      toast("🔔 Nuevo pedido por QR", {
        description: message,
        duration: 12000,
        action: { label: "Abrir pedido", onClick: () => navigate(`/tables/${order.id}`) },
      });
      playAlert();
      if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") {
        try {
          const notification = new Notification("Nuevo pedido por QR", { body: message, tag: `qr-${order.id}`, icon: "/favicon.ico" });
          notification.onclick = () => { window.focus(); navigate(`/tables/${order.id}`); notification.close(); };
        } catch { /* system notifications may be unavailable in installed browsers */ }
      }
    }
  }, [orders, navigate, soundEnabled]);

  useEffect(() => {
    const current = new Map<string, boolean>((waiterCalls as any[]).map((call): [string, boolean] => [call.id, !!call.is_bill_request]));
    if (seenCalls.current === null) { seenCalls.current = current; return; }
    const fresh = (waiterCalls as any[]).filter((call) => {
      const previousBillFlag = seenCalls.current!.get(call.id);
      return previousBillFlag === undefined
        ? call.status === "pending"
        : call.is_bill_request && !previousBillFlag;
    });
    seenCalls.current = current;
    for (const call of fresh) {
      const tableName = call.tables?.name ?? "Mesa";
      const title = call.is_bill_request ? "🔔 Solicitud de cuenta" : "🔔 Llamada de camarero";
      const body = tableName + " · " + (call.is_bill_request ? "El cliente pidió la cuenta" : "El cliente necesita atención");
      toast(title, { description: body, duration: 15000, action: { label: "Abrir camareros", onClick: () => navigate("/waiter") } });
      playAlert();
      if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") {
        try {
          const notification = new Notification(title.replace("🔔 ", ""), { body, tag: `waiter-call-${call.id}`, icon: "/favicon.ico" });
          notification.onclick = () => { window.focus(); navigate("/waiter"); notification.close(); };
        } catch { /* system notifications may be unavailable */ }
      }
    }
  }, [waiterCalls, navigate, soundEnabled]);

  const qrOrders = orders as any[];
  const calls = waiterCalls as any[];
  const recentStockAlerts = canReceiveStockAlerts ? stockAlerts as any[] : [];
  const notificationCount = qrOrders.length + calls.length + newStockAlertIds.length;
  return (
    <div className="relative g-topbar-qr-alerts">
      <button type="button" className="glass g-topbar-bell relative" aria-label="Notificaciones" title="Notificaciones" onClick={() => { setOpen(v => !v); setNewStockAlertIds([]); }}>
        <Bell size={18} />
        {notificationCount > 0 && <span className="g-topbar-bell-dot">{notificationCount > 9 ? "9+" : notificationCount}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 z-[100] w-[min(92vw,380px)] rounded-xl border border-border bg-card text-card-foreground shadow-2xl overflow-hidden">
          <div className="p-3 border-b border-border flex items-center justify-between gap-2">
            <div><div className="font-semibold text-sm">Notificaciones</div><div className="text-xs text-muted-foreground">Pedidos, atención e inventario</div></div>
            <button type="button" onClick={soundEnabled ? disableSound : enableSound} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-2 text-xs font-medium">
              {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
              {soundEnabled ? "Sonido activo" : "Activar sonido"}
            </button>
          </div>
          <div className="max-h-[min(60vh,420px)] overflow-y-auto">
            {recentStockAlerts.map((alert: any) => (
              <button key={alert.id} type="button" onClick={() => { setOpen(false); navigate("/inventory"); }} className="w-full text-left p-3 border-b border-border last:border-0 hover:bg-muted/60 flex items-start gap-3">
                <span className="mt-0.5 rounded-full bg-destructive/10 text-destructive p-2"><Bell size={15} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-sm">Producto agotado · {alert.product_name}</span>
                  <span className="block text-xs text-muted-foreground mt-0.5">{new Date(alert.exhausted_at).toLocaleString("es-CU")}</span>
                </span>
                <ExternalLink size={14} className="shrink-0 text-muted-foreground" />
              </button>
            ))}
            {calls.map((call: any) => (
              <button key={call.id} type="button" onClick={() => { setOpen(false); navigate("/waiter"); }} className="w-full text-left p-3 border-b border-border last:border-0 hover:bg-muted/60 flex items-start gap-3">
                <span className="mt-0.5 rounded-full bg-amber-500/10 text-amber-600 p-2"><Bell size={15} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-sm">{call.is_bill_request ? "Cuenta solicitada" : "Llamada de camarero"} · Mesa {call.tables?.name ?? "—"}</span>
                  <span className="block text-xs text-muted-foreground mt-0.5">{call.status === "pending" ? "Pendiente de atender" : "Tomada por un camarero"}</span>
                </span>
                <ExternalLink size={14} className="shrink-0 text-muted-foreground" />
              </button>
            ))}
            {qrOrders.length === 0 && calls.length === 0 && recentStockAlerts.length === 0 ? <div className="p-5 text-center text-sm text-muted-foreground">No hay notificaciones recientes.</div> :
              qrOrders.map((order: any) => (
                <button key={order.id} type="button" onClick={() => { setOpen(false); navigate(`/tables/${order.id}`); }} className="w-full text-left p-3 border-b border-border last:border-0 hover:bg-muted/60 flex items-start gap-3">
                  <span className="mt-0.5 rounded-full bg-primary/10 text-primary p-2"><Bell size={15} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-sm">Mesa {order.tables?.name ?? "—"}</span>
                    <span className="block text-xs text-muted-foreground mt-0.5">{(order.table_order_items ?? []).map((i: any) => `${i.quantity ?? 1}× ${i.product_name ?? "Producto"}`).join(", ") || "Pedido recibido"}</span>
                  </span>
                  <ExternalLink size={14} className="shrink-0 text-muted-foreground" />
                </button>
              ))
            }
          </div>
          <div className="p-2 border-t border-border text-[11px] text-muted-foreground text-center">Se conservan los últimos avisos de agotamiento y las comandas activas.</div>
        </div>
      )}
    </div>
  );
}
