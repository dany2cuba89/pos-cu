import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowDownRight, ArrowUpRight, BarChart3, Eye, Package, ShoppingBag, TrendingUp, Wallet, AlertTriangle, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useTenantContext } from "@/hooks/useTenantContext";
import { formatCurrency, addCalendarDays, cubaLocalDateTimeToISO } from "@/lib/format";

type Sale = { id: string; total: number | string; created_at: string; status: string };
type Item = { sale_id: string; product_id: string | null; product_name: string; quantity: number | string; line_total: number | string };
type Product = { id: string; name: string; cost: number | string | null; min_stock: number | string | null; status: string };
type Stock = { product_id: string; quantity: number | string; products: { name: string; cost: number | string | null; min_stock: number | string | null; status: string } | null };
type Branch = { id: string; name: string };

const money = (value: number) => formatCurrency(value);
const n = (value: unknown) => Number(value ?? 0) || 0;
const periodOptions = [{ value: "7", label: "7 días" }, { value: "14", label: "14 días" }, { value: "30", label: "30 días" }, { value: "90", label: "90 días" }];

function Metric({ title, value, hint, icon: Icon }: { title: string; value: string; hint: string; icon: typeof TrendingUp }) {
  return <section className="glass min-w-0 rounded-2xl p-4">
    <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground"><span>{title}</span><Icon size={18} /></div>
    <div className="mt-2 break-words text-2xl font-bold tabular-nums">{value}</div>
    <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
  </section>;
}

function Change({ current, previous }: { current: number; previous: number }) {
  if (previous <= 0) return <span className="text-xs text-muted-foreground">Sin período anterior comparable</span>;
  const pct = ((current - previous) / previous) * 100;
  const positive = pct >= 0;
  return <span className={`inline-flex items-center gap-1 text-xs font-medium ${positive ? "text-emerald-600" : "text-rose-600"}`}>
    {positive ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}{Math.abs(pct).toFixed(1)}% vs. período anterior
  </span>;
}

type CommercialDashboardProps = {
  embedded?: boolean;
  reportDateFrom?: string;
  reportDateTo?: string;
  reportBranchIds?: string[];
};

export default function CommercialDashboard({
  embedded = false,
  reportDateFrom,
  reportDateTo,
  reportBranchIds,
}: CommercialDashboardProps = {}) {
  const { tenantId, branches, roles } = useTenantContext();
  const [days, setDays] = useState("14");
  const [branchId, setBranchId] = useState("all");
  const isOwner = roles.includes("owner") || roles.includes("super_admin");
  const branchOptions = branches as Branch[];
  const selectedBranchIds = reportBranchIds ?? (branchId === "all"
    ? branchOptions.map((branch) => branch.id)
    : branchOptions.filter((branch) => branch.id === branchId).map((branch) => branch.id));
  const hasReportRange = embedded && !!reportDateFrom && !!reportDateTo;

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["commercial-performance", tenantId, selectedBranchIds.join(","), hasReportRange ? reportDateFrom : days, hasReportRange ? reportDateTo : "live"],
    enabled: !!tenantId && isOwner && selectedBranchIds.length > 0,
    refetchInterval: 60_000,
    queryFn: async () => {
      const end = new Date();
      const periodMs = Number(days) * 24 * 60 * 60 * 1000;
      const currentStart = new Date(end.getTime() - periodMs);
      const reportDays = hasReportRange
        ? Math.round((Date.parse(reportDateTo! + "T00:00:00Z") - Date.parse(reportDateFrom! + "T00:00:00Z")) / 86_400_000) + 1
        : Number(days);
      const isoCurrent = hasReportRange ? cubaLocalDateTimeToISO(reportDateFrom!) : currentStart.toISOString();
      const isoEnd = hasReportRange ? cubaLocalDateTimeToISO(addCalendarDays(reportDateTo!, 1)) : end.toISOString();
      const isoPrevious = hasReportRange
        ? cubaLocalDateTimeToISO(addCalendarDays(reportDateFrom!, -reportDays))
        : new Date(currentStart.getTime() - periodMs).toISOString();

      let salesQuery = supabase.from("sales").select("id,total,created_at,status")
        .eq("tenant_id", tenantId!).eq("status", "completed")
        .gte("created_at", isoPrevious).lt("created_at", isoEnd);
      if (selectedBranchIds.length) salesQuery = salesQuery.in("branch_id", selectedBranchIds);

      let stockQuery = supabase.from("inventory_stocks")
        .select("product_id,quantity,products!inner(name,cost,min_stock,status)")
        .eq("tenant_id", tenantId!);
      if (selectedBranchIds.length) stockQuery = stockQuery.in("branch_id", selectedBranchIds);

      let digitalQuery = supabase.from("digital_orders").select("id,gross_total,status,created_at")
        .eq("tenant_id", tenantId!).gte("created_at", isoCurrent).lt("created_at", isoEnd);
      if (selectedBranchIds.length) digitalQuery = digitalQuery.in("branch_id", selectedBranchIds);

      const visitBranches = branchOptions.filter((branch) => selectedBranchIds.includes(branch.id));

      const [salesResult, stockResult, digitalResult] = await Promise.all([
        salesQuery.order("created_at", { ascending: true }),
        stockQuery,
        digitalQuery,
      ]);
      for (const result of [salesResult, stockResult, digitalResult]) {
        if (result.error) throw result.error;
      }

      const visitStats = await Promise.all(visitBranches.map(async (branch) => {
        const result = await supabase.rpc("get_public_offer_visit_stats_for_period", {
          _branch_id: branch.id,
          _from: isoCurrent,
          _to: isoEnd,
        });
        if (result.error) throw result.error;
        return result.data as { total_visits?: number } | null;
      }));
      const publicOfferVisits = visitStats.reduce((total, stats) => total + n(stats?.total_visits), 0);

      const sales = (salesResult.data ?? []) as Sale[];
      const currentSales = sales.filter((s) => s.created_at >= isoCurrent);
      const previousSales = sales.filter((s) => s.created_at < isoCurrent);
      const currentRevenue = currentSales.reduce((sum, s) => sum + n(s.total), 0);
      const previousRevenue = previousSales.reduce((sum, s) => sum + n(s.total), 0);
      const currentAverage = currentSales.length ? currentRevenue / currentSales.length : 0;
      const previousAverage = previousSales.length ? previousRevenue / previousSales.length : 0;

      const currentIds = currentSales.map((s) => s.id);
      let items: Item[] = [];
      let products: Product[] = [];
      if (currentIds.length) {
        const { data: itemRows, error: itemError } = await supabase.from("sale_items")
          .select("sale_id,product_id,product_name,quantity,line_total")
          .eq("tenant_id", tenantId!).in("sale_id", currentIds);
        if (itemError) throw itemError;
        items = (itemRows ?? []) as Item[];
        const productIds = [...new Set(items.map((i) => i.product_id).filter(Boolean))] as string[];
        if (productIds.length) {
          const { data: productRows, error: productError } = await supabase.from("products")
            .select("id,name,cost,min_stock,status").eq("tenant_id", tenantId!).in("id", productIds);
          if (productError) throw productError;
          products = (productRows ?? []) as Product[];
        }
      }

      const productMap = new Map(products.map((p) => [p.id, p]));
      const productStats = new Map<string, { name: string; qty: number; revenue: number; cost: number; costKnown: boolean; costKnownRevenue: number }>();
      for (const item of items) {
        const p = item.product_id ? productMap.get(item.product_id) : undefined;
        const key = item.product_id ?? item.product_name;
        const row = productStats.get(key) ?? { name: item.product_name, qty: 0, revenue: 0, cost: 0, costKnown: true, costKnownRevenue: 0 };
        const qty = n(item.quantity);
        row.qty += qty;
        row.revenue += n(item.line_total);
        if (p?.cost == null) row.costKnown = false;
        else { row.cost += n(p.cost) * qty; row.costKnownRevenue += n(item.line_total); }
        productStats.set(key, row);
      }
      const productsSold = [...productStats.values()];
      const costCovered = productsSold.filter((p) => p.costKnown);
      const totalRevenueItems = costCovered.reduce((sum, p) => sum + p.costKnownRevenue, 0);
      const estimatedCost = costCovered.reduce((sum, p) => sum + p.cost, 0);
      const estimatedGrossProfit = totalRevenueItems - estimatedCost;
      const grossMarginPct = totalRevenueItems > 0 ? estimatedGrossProfit / totalRevenueItems * 100 : 0;
      const bestSellers = [...productsSold].sort((a, b) => b.qty - a.qty).slice(0, 7);
      const bestProfit = productsSold.filter((p) => p.costKnown).sort((a, b) => (b.revenue - b.cost) - (a.revenue - a.cost)).slice(0, 7);

      const stockMap = new Map<string, { id: string; name: string; qty: number; cost: number; min: number }>();
      for (const row of (stockResult.data ?? []) as unknown as Stock[]) {
        const p = row.products;
        if (!p || p.status !== "active") continue;
        const current = stockMap.get(row.product_id) ?? { id: row.product_id, name: p.name, qty: 0, cost: n(p.cost), min: n(p.min_stock) };
        current.qty += n(row.quantity);
        stockMap.set(row.product_id, current);
      }
      const stockRows = [...stockMap.values()].filter((p) => p.qty > 0);
      const inventoryValue = stockRows.reduce((sum, p) => sum + p.qty * p.cost, 0);
      const soldKeys = new Set(items.map((item) => item.product_id).filter(Boolean));
      const noSalesStock = stockRows.filter((p) => !soldKeys.has(p.id))
        .sort((a, b) => b.qty * b.cost - a.qty * a.cost).slice(0, 8);
      const reorder = stockRows.filter((p) => p.min > 0 && p.qty <= p.min).sort((a, b) => a.qty - a.min - (b.qty - b.min));
      const noMin = stockRows.filter((p) => p.min <= 0).length;

      const byDay = new Map<string, number>();
      for (const sale of currentSales) {
        const key = new Intl.DateTimeFormat("es-CU", { day: "2-digit", month: "short", timeZone: "America/Havana" }).format(new Date(sale.created_at));
        byDay.set(key, (byDay.get(key) ?? 0) + n(sale.total));
      }
      const daily = [...byDay.entries()];
      const maxDaily = Math.max(1, ...daily.map(([, amount]) => amount));
      const digital = digitalResult.data ?? [];
      const digitalRevenue = digital.reduce((sum, order) => sum + n(order.gross_total), 0);
      const digitalCompleted = digital.filter((order) => ["completed", "delivered", "paid"].includes(String(order.status).toLowerCase())).length;

      return {
        currentRevenue, previousRevenue, currentCount: currentSales.length, previousCount: previousSales.length,
        currentAverage, previousAverage, estimatedCost, estimatedGrossProfit, grossMarginPct, costCoverage: totalRevenueItems,
        bestSellers, bestProfit, daily, maxDaily, inventoryValue, stockCount: stockRows.length,
        noSalesStock, reorder, noMin, visits: publicOfferVisits,
        digitalCount: digital.length, digitalCompleted, digitalRevenue,
      };
    },
  });

  const periodLabel = hasReportRange ? `${reportDateFrom} – ${reportDateTo}` : `Últimos ${days} días`;
  const numberFmt = useMemo(() => new Intl.NumberFormat("es-CU", { maximumFractionDigits: 1 }), []);
  if (!isOwner) return <div className="glass rounded-xl p-6">No tienes permisos para consultar el rendimiento comercial.</div>;

  return <div className={embedded ? "flex w-full flex-col gap-5" : "mx-auto flex w-full max-w-7xl flex-col gap-5"}>
    {embedded ? (
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-lg font-semibold">Rendimiento comercial</h2><p className="text-sm text-muted-foreground">Indicadores integrados con el mismo período y sucursales del informe.</p></div>
        <button className="inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm" onClick={() => void refetch()} disabled={isFetching}><RefreshCw size={14} className={isFetching ? "animate-spin" : ""} />Actualizar indicadores</button>
      </header>
    ) : (
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold">Rendimiento comercial</h1><p className="text-sm text-muted-foreground">Ventas, margen estimado, rotación de inventario y respuesta de la oferta pública.</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="h-10 rounded-lg border bg-background px-3 text-sm" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Período">
            {periodOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <select className="h-10 max-w-52 rounded-lg border bg-background px-3 text-sm" value={branchId} onChange={(e) => setBranchId(e.target.value)} aria-label="Sucursal">
            <option value="all">Todas las sucursales</option>
            {branchOptions.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <button className="inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm" onClick={() => void refetch()} disabled={isFetching}><RefreshCw size={15} className={isFetching ? "animate-spin" : ""} />Actualizar</button>
        </div>
      </header>
    )}

    {isError && <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">No se pudo cargar el análisis: {(error as Error)?.message ?? "Error desconocido"}.</div>}
    {isLoading && <div className="glass rounded-xl p-8 text-center text-sm text-muted-foreground">Calculando indicadores del negocio…</div>}
    {data && <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric title="Ventas completadas" value={money(data.currentRevenue)} hint={`${data.currentCount} operaciones · ${periodLabel}`} icon={Wallet} />
        <Metric title="Ticket promedio" value={money(data.currentAverage)} hint={`Anterior: ${money(data.previousAverage)}`} icon={ShoppingBag} />
        <Metric title="Margen bruto estimado" value={money(data.estimatedGrossProfit)} hint={`${numberFmt.format(data.grossMarginPct)}% sobre ${money(data.costCoverage)} con costo conocido`} icon={TrendingUp} />
        <Metric title="Valor del inventario" value={money(data.inventoryValue)} hint={`${data.stockCount} productos con existencia`} icon={Package} />
      </div>

      <section className="glass rounded-2xl p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Comparación con el período anterior</h2><p className="text-xs text-muted-foreground">{periodLabel} frente a los {days} días previos</p></div></div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div><p className="mb-1 text-xs text-muted-foreground">Ingresos</p><p className="font-semibold tabular-nums">{money(data.currentRevenue)}</p><Change current={data.currentRevenue} previous={data.previousRevenue} /></div>
          <div><p className="mb-1 text-xs text-muted-foreground">Cantidad de ventas</p><p className="font-semibold tabular-nums">{data.currentCount}</p><Change current={data.currentCount} previous={data.previousCount} /></div>
          <div><p className="mb-1 text-xs text-muted-foreground">Ticket promedio</p><p className="font-semibold tabular-nums">{money(data.currentAverage)}</p><Change current={data.currentAverage} previous={data.previousAverage} /></div>
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="glass min-w-0 rounded-2xl p-4 sm:p-5">
          <h2 className="mb-1 font-semibold">Ventas por día</h2><p className="mb-4 text-xs text-muted-foreground">Importe de operaciones completadas</p>
          {data.daily.length ? <div className="space-y-3">{data.daily.map(([day, amount]) => <div key={day}><div className="mb-1 flex justify-between gap-2 text-xs"><span>{day}</span><strong className="tabular-nums">{money(amount)}</strong></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${amount / data.maxDaily * 100}%` }} /></div></div>)}</div> : <p className="py-6 text-center text-sm text-muted-foreground">Sin ventas en este período.</p>}
        </section>
        <section className="glass min-w-0 rounded-2xl p-4 sm:p-5">
          <h2 className="mb-1 font-semibold">Productos más vendidos</h2><p className="mb-4 text-xs text-muted-foreground">Ordenados por unidades despachadas</p>
          {data.bestSellers.length ? <div className="space-y-3">{data.bestSellers.map((p) => <div key={p.name} className="flex items-center justify-between gap-3 border-b pb-2 last:border-0"><div className="min-w-0"><p className="truncate text-sm font-medium">{p.name}</p><p className="text-xs text-muted-foreground">{money(p.revenue)} en ventas</p></div><strong className="shrink-0 tabular-nums">{numberFmt.format(p.qty)} ud.</strong></div>)}</div> : <p className="py-6 text-center text-sm text-muted-foreground">Sin productos vendidos en este período.</p>}
        </section>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="glass min-w-0 rounded-2xl p-4 sm:p-5">
          <h2 className="mb-1 font-semibold">Mayor contribución bruta estimada</h2><p className="mb-4 text-xs text-muted-foreground">Ingresos menos costo actual, solo en productos con costo registrado; no es utilidad neta.</p>
          {data.bestProfit.length ? <div className="space-y-3">{data.bestProfit.map((p) => <div key={p.name} className="flex items-center justify-between gap-3 border-b pb-2 last:border-0"><div className="min-w-0"><p className="truncate text-sm font-medium">{p.name}</p><p className="text-xs text-muted-foreground">Venta: {money(p.revenue)} · Costo estimado: {money(p.cost)}</p></div><strong className="shrink-0 text-sm tabular-nums">{money(p.revenue - p.cost)}</strong></div>)}</div> : <p className="py-6 text-center text-sm text-muted-foreground">Sin datos de costo para calcular.</p>}
          <div className="mt-4 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">Costo calculado con el costo maestro actual, no con el costo histórico de cada compra. Las líneas sin costo configurado se excluyen de este margen. No incluye salarios, impuestos, alquiler ni otros gastos.</div>
        </section>
        <section className="glass min-w-0 rounded-2xl p-4 sm:p-5">
          <h2 className="mb-1 font-semibold">Reposición y productos sin venta</h2><p className="mb-4 text-xs text-muted-foreground">Inventario positivo que no aparece en ventas del período.</p>
          {data.reorder.length > 0 && <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3"><p className="mb-2 flex items-center gap-2 text-sm font-semibold"><AlertTriangle size={15} />Por debajo del mínimo configurado</p>{data.reorder.map((p) => <p key={p.name} className="text-xs">{p.name}: {numberFmt.format(p.qty)} disponibles · mínimo {numberFmt.format(p.min)}</p>)}</div>}
          {data.noSalesStock.length ? <div className="space-y-2">{data.noSalesStock.map((p) => <div key={p.name} className="flex justify-between gap-3 text-sm"><span className="min-w-0 truncate">{p.name}</span><span className="shrink-0 tabular-nums">{numberFmt.format(p.qty)} ud. · {money(p.qty * p.cost)}</span></div>)}</div> : <p className="text-sm text-muted-foreground">Todos los productos con existencia tuvieron ventas.</p>}
          <p className="mt-4 text-xs text-muted-foreground">{data.noMin} productos con existencia no tienen mínimo de stock configurado. La ausencia de ventas solo se refiere al período seleccionado.</p>
        </section>
      </div>

      <section className="glass rounded-2xl p-4 sm:p-5">
        <h2 className="mb-1 font-semibold">Oferta pública y pedidos digitales</h2><p className="mb-4 text-xs text-muted-foreground">Actividad registrada en el período seleccionado.</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Metric title="Visitas a oferta pública" value={String(data.visits)} hint="Visitas registradas" icon={Eye} />
          <Metric title="Pedidos digitales" value={String(data.digitalCount)} hint={`${data.digitalCompleted} completados según estado`} icon={ShoppingBag} />
          <Metric title="Importe pedidos digitales" value={money(data.digitalRevenue)} hint="Total bruto registrado" icon={BarChart3} />
          <Metric title="Margen estimado" value={money(data.estimatedGrossProfit)} hint="Solo ventas POS completadas" icon={TrendingUp} />
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Las visitas y los pedidos se muestran como indicadores separados: todavía no se atribuye una venta a una visita concreta ni se calcula una tasa de conversión fiable.</p>
      </section>
    </>}

    {!embedded && <footer className="flex flex-wrap gap-3 border-t pt-3 text-xs text-muted-foreground">
      <Link to="/reports" className="inline-flex items-center gap-1 hover:text-foreground">Reportes detallados <ArrowUpRight size={13} /></Link>
      <Link to="/inventory" className="inline-flex items-center gap-1 hover:text-foreground">Gestionar inventario <ArrowUpRight size={13} /></Link>
    </footer>}
  </div>;
}
