import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenantContext } from "@/hooks/useTenantContext";
import { Link } from "react-router-dom";
import { formatCurrency } from "@/lib/format";
import { TrendingUp, Wallet, Package, Factory, ShoppingCart, BarChart3, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import "./dashboard.css";

type SaleRow = { id: string; ticket_number: number | null; total: number; created_at: string; channel: string | null };
type ProductRow = { product_name: string; quantity: number; line_total: number };
type DashboardBranch = { id: string; name: string; status: "active" | "inactive" };

function Metric({ label, value, detail, icon }: { label: string; value: string; detail: string; icon: React.ReactNode }) {
  return (
    <div className="glass dashboard-metric flex min-w-0 flex-col g-kpi gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="h-label">{label}</span>
        <span className="orb g-orb-38">{icon}</span>
      </div>
      <div className="h-num g-val-28 dashboard-metric-value">{value}</div>
      <span className="h-meta">{detail}</span>
    </div>
  );
}

function BarRow({ label, sub, pct, value }: { label: string; sub: string; pct: number; value: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between items-baseline gap-2">
        <span className="text-[13px] font-semibold text-ink-900 truncate">{label}</span>
        <span className="g-num-14 shrink-0">{value}</span>
      </div>
      <div className="g-bar"><i style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>
      <span className="h-meta">{sub}</span>
    </div>
  );
}

function localDayStart(date: Date) {
  const value = new Date(date);
  value.setHours(0, 0, 0, 0);
  return value;
}

export default function Dashboard() {
  const { tenantId, branchId, branches } = useTenantContext();
  const branchName = branches.find((b) => b.id === branchId)?.name ?? "—";

  // Dashboard directory includes inactive branches too; the operational selector
  // intentionally keeps only active branches.
  const {
    data: dashboardBranches = [],
    isLoading: branchesLoading,
    isError: branchesError,
    error: branchesLoadError,
    refetch: refetchBranches,
  } = useQuery({
    queryKey: ["dashboard-branches", tenantId],
    enabled: !!tenantId,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("branches")
        .select("id,name,status")
        .eq("tenant_id", tenantId!)
        .order("name");
      if (error) throw error;
      return (data ?? []) as DashboardBranch[];
    },
  });

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["home-real-metrics", tenantId, branchId],
    enabled: !!tenantId && !!branchId,
    refetchInterval: 30_000,
    queryFn: async () => {
      const now = new Date();
      const todayStart = localDayStart(now);
      const tomorrow = new Date(todayStart);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const [salesRes, itemsRes, stockRes, sessionRes, productionRes, paymentsRes] = await Promise.all([
        supabase.from("sales").select("id,ticket_number,total,created_at,channel")
          .eq("branch_id", branchId!).eq("status", "completed")
          .gte("created_at", monthStart.toISOString()).lt("created_at", tomorrow.toISOString())
          .order("created_at", { ascending: false }),
        supabase.from("sale_items").select("product_name,quantity,line_total,sales!inner(branch_id,created_at,status)")
          .eq("sales.branch_id", branchId!).eq("sales.status", "completed")
          .gte("sales.created_at", monthStart.toISOString()).lt("sales.created_at", tomorrow.toISOString()),
        supabase.from("inventory_stocks").select("product_id,quantity,products!inner(name,min_stock,status)")
          .eq("branch_id", branchId!).eq("products.status", "active"),
        supabase.from("cash_sessions").select("id,expected_amount,opening_amount,total_cash,total_in,total_out")
          .eq("branch_id", branchId!).eq("status", "open").maybeSingle(),
        supabase.from("production_orders").select("produced_quantity,created_at")
          .eq("branch_id", branchId!).gte("created_at", todayStart.toISOString()).lt("created_at", tomorrow.toISOString()),
        supabase.from("payments").select("method,amount,sales!inner(branch_id,created_at,status)")
          .eq("sales.branch_id", branchId!).eq("sales.status", "completed")
          .gte("sales.created_at", monthStart.toISOString()).lt("sales.created_at", tomorrow.toISOString()),
      ]);
      for (const result of [salesRes, itemsRes, stockRes, sessionRes, productionRes, paymentsRes]) {
        if (result.error) throw result.error;
      }

      const sales = (salesRes.data ?? []) as SaleRow[];
      const todaySales = sales.filter((sale) => new Date(sale.created_at) >= todayStart);
      const totalToday = todaySales.reduce((sum, sale) => sum + Number(sale.total ?? 0), 0);
      const totalMonth = sales.reduce((sum, sale) => sum + Number(sale.total ?? 0), 0);

      const dailyTotals = new Map<string, number>();
      for (const sale of sales) {
        const key = new Date(sale.created_at).toLocaleDateString("es", { day: "2-digit", month: "short" });
        dailyTotals.set(key, (dailyTotals.get(key) ?? 0) + Number(sale.total ?? 0));
      }
      const dailySales = [...dailyTotals.entries()].slice(-10).map(([day, amount]) => ({ day, amount }));
      const peakDay = Math.max(1, ...dailySales.map((row) => row.amount));

      const productTotals = new Map<string, { quantity: number; revenue: number }>();
      for (const item of (itemsRes.data ?? []) as ProductRow[]) {
        const current = productTotals.get(item.product_name) ?? { quantity: 0, revenue: 0 };
        current.quantity += Number(item.quantity ?? 0);
        current.revenue += Number(item.line_total ?? 0);
        productTotals.set(item.product_name, current);
      }
      const topProducts = [...productTotals.entries()]
        .map(([name, values]) => ({ name, ...values }))
        .sort((a, b) => b.quantity - a.quantity).slice(0, 5);
      const maxProductQty = Math.max(1, ...topProducts.map((p) => p.quantity));

      const stockByProduct = new Map<string, { quantity: number; minStock: number; name: string }>();
      for (const row of (stockRes.data ?? []) as any[]) {
        const p = row.products;
        const current = stockByProduct.get(row.product_id) ?? { quantity: 0, minStock: Number(p?.min_stock ?? 0), name: p?.name ?? "" };
        current.quantity += Number(row.quantity ?? 0);
        stockByProduct.set(row.product_id, current);
      }
      const stockRows = [...stockByProduct.values()];
      const outOfStock = stockRows.filter((row) => row.quantity <= 0).length;
      const lowStock = stockRows.filter((row) => row.quantity > 0 && row.quantity <= row.minStock).length;

      const channelTotals = new Map<string, number>();
      for (const sale of sales) {
        const channel = sale.channel || "Sin especificar";
        channelTotals.set(channel, (channelTotals.get(channel) ?? 0) + Number(sale.total ?? 0));
      }
      const channels = [...channelTotals.entries()].sort((a, b) => b[1] - a[1]);
      const paymentTotals = new Map<string, number>();
      for (const payment of paymentsRes.data ?? []) {
        const method = String(payment.method ?? "Sin especificar");
        paymentTotals.set(method, (paymentTotals.get(method) ?? 0) + Number(payment.amount ?? 0));
      }
      const payments = [...paymentTotals.entries()].sort((a, b) => b[1] - a[1]);
      const productionToday = (productionRes.data ?? []).reduce((sum, row) => sum + Number(row.produced_quantity ?? 0), 0);
      const cash = sessionRes.data;
      const expectedCash = cash ? Number(cash.expected_amount ?? (Number(cash.opening_amount ?? 0) + Number(cash.total_cash ?? 0) + Number(cash.total_in ?? 0) - Number(cash.total_out ?? 0))) : null;

      return {
        salesCount: todaySales.length, totalToday, totalMonth, salesMonthCount: sales.length,
        dailySales, peakDay, topProducts, stockCount: stockRows.length, outOfStock, lowStock,
        channels, payments, productionToday, expectedCash, cashOpen: !!cash, recentSales: sales.slice(0, 5),
      };
    },
  });

  const money = (value: number) => formatCurrency(value);
  return (
    <div className="dashboard-page flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-ink-900">Inicio</h1>
          <p className="h-meta">Resumen real de {branchName}</p>
        </div>
        <span className="h-meta">Datos actualizados automáticamente</span>
      </div>

      {isError ? (
        <div className="glass p-4 text-sm text-destructive">
          No se pudieron cargar los datos de Inicio: {(error as Error)?.message ?? "Error de consulta"}.
        </div>
      ) : null}
      {!branchId ? (
        <div className="glass p-6 text-center h-meta">Selecciona una sucursal para consultar sus datos.</div>
      ) : isLoading ? (
        <div className="glass p-6 text-center h-meta">Cargando datos reales…</div>
      ) : data ? (
        <>
          <div className="dashboard-metric-grid grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Metric label="Ventas de hoy" value={money(data.totalToday)} detail={`${data.salesCount} ventas completadas`} icon={<TrendingUp size={16} />} />
            <Metric label="Ventas del mes" value={money(data.totalMonth)} detail={`${data.salesMonthCount} ventas completadas`} icon={<ShoppingCart size={16} />} />
            <Metric label="Caja esperada" value={data.expectedCash === null ? "—" : money(data.expectedCash)} detail={data.cashOpen ? "Sesión de caja abierta" : "No hay caja abierta"} icon={<Wallet size={16} />} />
            <Metric label="Productos en inventario" value={String(data.stockCount)} detail={`${data.lowStock} con bajo stock · ${data.outOfStock} agotados`} icon={<Package size={16} />} />
            <Metric label="Producción de hoy" value={String(data.productionToday)} detail="Unidades registradas hoy" icon={<Factory size={16} />} />
          </div>

          <div className="grid min-w-0 grid-cols-1 gap-3.5 xl:grid-cols-3">
            <section className="glass dashboard-panel flex min-w-0 flex-col gap-3.5 g-panel-20 xl:col-span-1">
              <div>
                <h2 className="g-title-16">Ventas por día</h2>
                <p className="h-meta">Desde el inicio del mes · {branchName}</p>
              </div>
              {data.dailySales.length ? (
                <div className="flex flex-col gap-3">
                  {data.dailySales.map((row) => (
                    <BarRow key={row.day} label={row.day} sub="Total vendido" pct={(row.amount / data.peakDay) * 100} value={money(row.amount)} />
                  ))}
                </div>
              ) : <p className="h-meta py-6 text-center">No hay ventas registradas este mes.</p>}
              <div className="g-hairline" />
              <div className="flex justify-between items-center"><span className="font-semibold text-ink-900">Total del mes</span><span className="g-num-18">{money(data.totalMonth)}</span></div>
            </section>

            <section className="glass dashboard-panel flex min-w-0 flex-col gap-3.5 g-panel-20">
              <div className="flex justify-between items-center gap-2">
                <div><h2 className="g-title-16">Productos más vendidos</h2><p className="h-meta">Según ventas de este mes</p></div>
                <Link to="/products" className="g-link">Productos <ArrowUpRight size={12} /></Link>
              </div>
              {data.topProducts.length ? data.topProducts.map((p) => (
                <BarRow key={p.name} label={p.name} sub={`${money(p.revenue)} vendidos`} pct={(p.quantity / Math.max(1, data.topProducts[0].quantity)) * 100} value={p.quantity.toLocaleString("es")} />
              )) : <p className="h-meta py-6 text-center">Todavía no hay productos vendidos este mes.</p>}
            </section>

            <section className="glass flex flex-col gap-3.5 g-panel-20">
              <div><h2 className="g-title-16">Canales de venta</h2><p className="h-meta">Distribución real de ventas del mes</p></div>
              {data.channels.length ? data.channels.map(([channel, amount]) => (
                <div key={channel} className="flex items-center justify-between gap-3 border-b border-border/50 pb-2">
                  <span className="text-[13px] font-semibold text-ink-900">{channel}</span>
                  <span className="g-num-14">{money(amount)}</span>
                </div>
              )) : <p className="h-meta py-6 text-center">No hay ventas por canal este mes.</p>}
              <Link to="/reports" className="g-link justify-between">Ver reportes <ArrowUpRight size={12} /></Link>
            </section>
          </div>

          <div className="grid min-w-0 grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            <section className="glass dashboard-panel flex min-w-0 flex-col gap-3 g-panel">
              <div className="flex justify-between items-center"><h2 className="g-title-15">Pagos recibidos</h2><Link to="/sales" className="g-link">Ventas</Link></div>
              {data.payments.length ? data.payments.map(([method, amount]) => (
                <div key={method} className="flex justify-between items-center gap-2"><span className="text-[13px] font-semibold text-ink-900">{method}</span><span className="g-num-13">{money(amount)}</span></div>
              )) : <p className="h-meta text-center py-4">No hay pagos registrados este mes.</p>}
            </section>

            <section className="glass flex flex-col gap-3 g-panel">
              <div className="flex justify-between items-center"><h2 className="g-title-15">Ventas recientes</h2><span className="h-meta">Últimas 5</span></div>
              {data.recentSales.length ? data.recentSales.slice(0, 5).map((sale) => (
                <div key={sale.id} className="flex justify-between items-center gap-2">
                  <div className="min-w-0"><div className="text-[13px] font-semibold text-ink-900">#{sale.ticket_number ?? sale.id.slice(0, 6)}</div><div className="h-meta">{new Date(sale.created_at).toLocaleString("es", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</div></div>
                  <span className="g-num-13 shrink-0">{money(Number(sale.total))}</span>
                </div>
              )) : <p className="h-meta text-center py-4">Todavía no hay ventas completadas.</p>}
            </section>

            <section className="glass flex flex-col gap-3 g-panel">
              <div className="flex justify-between items-center"><h2 className="g-title-15">Sucursales</h2><Link to="/branches" className="g-link">Ver todas</Link></div>
              {branchesLoading ? (
                <p className="h-meta text-center py-4">Cargando sucursales…</p>
              ) : branchesError ? (
                <div className="space-y-2 py-2">
                  <p className="text-xs text-destructive">No se pudieron cargar las sucursales: {branchesLoadError instanceof Error ? branchesLoadError.message : "Error de consulta"}.</p>
                  <button type="button" className="g-link" onClick={() => void refetchBranches()}>Reintentar</button>
                </div>
              ) : dashboardBranches.length ? dashboardBranches.map((branch) => (
                <div key={branch.id} className={cn("flex justify-between items-center gap-2", branch.id === branchId && "font-bold")}>
                  <span className="text-[13px] text-ink-900 truncate">{branch.name}</span>
                  <span className="h-meta">{branch.id === branchId ? "Seleccionada" : branch.status === "inactive" ? "Inactiva" : "Activa"}</span>
                </div>
              )) : <p className="h-meta text-center py-4">No hay sucursales registradas.</p>}
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
