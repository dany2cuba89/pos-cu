import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenantContext } from "@/hooks/useTenantContext";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shared/PageHeader";
import { formatCurrency, todayISO, addCalendarDays, cubaLocalDateTimeToISO, formatDateOnly } from "@/lib/format";
import { TrendingUp, TrendingDown, Receipt, ShoppingBag, Package, Download, Calendar } from "lucide-react";
import { toast } from "sonner";

export default function Reports() {
  const { tenantId, branches, memberships } = useTenantContext();
  const [reportBranchId, setReportBranchId] = useState("all");
  const [dateFrom, setDateFrom] = useState(addCalendarDays(todayISO(), -7));
  const [dateTo, setDateTo] = useState(todayISO());

  const accessibleBranches = branches.filter((branch) =>
    memberships.some((membership: any) =>
      membership.tenant_id === tenantId &&
      (membership.branch_id === null || membership.branch_id === branch.id)
    )
  );
  const queryBranchIds = reportBranchId === "all"
    ? accessibleBranches.map((branch) => branch.id)
    : accessibleBranches.some((branch) => branch.id === reportBranchId) ? [reportBranchId] : [];

  const { data, isLoading } = useQuery({
    queryKey: ["reports-advanced", tenantId, queryBranchIds.join(","), dateFrom, dateTo],
    enabled: !!tenantId && queryBranchIds.length > 0,
    queryFn: async () => {
      const from = cubaLocalDateTimeToISO(dateFrom);
      const toExclusive = cubaLocalDateTimeToISO(addCalendarDays(dateTo, 1));

      const [salesRes, itemsRes, paymentsRes, cashRes, stocksRes, inventoryLossesRes] = await Promise.all([
        supabase.from("sales").select("id, branch_id, total, tax_total, created_at, channel, branches(name)").in("branch_id", queryBranchIds)
          .eq("status", "completed").gte("created_at", from).lt("created_at", toExclusive),
        supabase.from("sale_items").select("product_name, quantity, line_total, sales!inner(branch_id, created_at, status)")
          .in("sales.branch_id", queryBranchIds).eq("sales.status", "completed").gte("sales.created_at", from).lt("sales.created_at", toExclusive),
        supabase.from("payments").select("method, amount, sales!inner(branch_id, created_at, status)")
          .in("sales.branch_id", queryBranchIds).eq("sales.status", "completed").gte("sales.created_at", from).lt("sales.created_at", toExclusive),
        supabase.from("cash_sessions").select("branch_id, status, opened_at, total_cash, total_card, total_transfer, total_qr, total_in, total_out, difference")
          .in("branch_id", queryBranchIds).gte("opened_at", from).lt("opened_at", toExclusive),
        supabase.from("inventory_stocks").select("branch_id, quantity, products(min_stock, status)")
          .in("branch_id", queryBranchIds),
        supabase.from("inventory_movements").select("branch_id, adjustment_category, business_impact_amount, reason, created_at, products(name)")
          .in("branch_id", queryBranchIds).eq("affects_business_results", true)
          .gte("created_at", from).lt("created_at", toExclusive),
      ]);

      const queryError = salesRes.error ?? itemsRes.error ?? paymentsRes.error ?? cashRes.error ?? stocksRes.error ?? inventoryLossesRes.error;
      if (queryError) throw queryError;

      const sales = salesRes.data ?? [];
      const items = itemsRes.data ?? [];
      const payments = paymentsRes.data ?? [];
      const cashSessions = cashRes.data ?? [];
      const stockRows = stocksRes.data ?? [];
      const inventoryLosses = inventoryLossesRes.data ?? [];
      const inventoryLossTotal = inventoryLosses.reduce((sum: number, movement: any) => sum + Number(movement.business_impact_amount ?? 0), 0);

      const byDay: Record<string, { date: string; total: number; tickets: number }> = {};
      sales.forEach((s) => {
        const d = todayISO(new Date(s.created_at));
        if (!byDay[d]) byDay[d] = { date: d, total: 0, tickets: 0 };
        byDay[d].total += Number(s.total);
        byDay[d].tickets += 1;
      });
      const days = Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date));

      const byProduct: Record<string, { name: string; qty: number; total: number }> = {};
      items.forEach((it: any) => {
        if (!byProduct[it.product_name]) byProduct[it.product_name] = { name: it.product_name, qty: 0, total: 0 };
        byProduct[it.product_name].qty += Number(it.quantity);
        byProduct[it.product_name].total += Number(it.line_total);
      });
      const top = Object.values(byProduct).sort((a, b) => b.total - a.total).slice(0, 20);

      const byMethod: Record<string, number> = {};
      payments.forEach((p: any) => { byMethod[p.method] = (byMethod[p.method] ?? 0) + Number(p.amount); });

      const byBranch: Record<string, { id: string; name: string; total: number; tickets: number }> = {};
      sales.forEach((sale: any) => {
        const id = sale.branch_id;
        if (!byBranch[id]) byBranch[id] = {
          id,
          name: sale.branches?.name ?? accessibleBranches.find((b) => b.id === id)?.name ?? "Sucursal",
          total: 0,
          tickets: 0,
        };
        byBranch[id].total += Number(sale.total);
        byBranch[id].tickets += 1;
      });

      const cashByBranch: Record<string, {
        id: string; name: string; sessions: number; open: number;
        cash: number; card: number; transfer: number; qr: number; cashIn: number; cashOut: number; difference: number;
      }> = {};
      // Keep every selected branch visible, including branches with no cash activity.
      queryBranchIds.forEach((id) => {
        cashByBranch[id] = {
          id,
          name: accessibleBranches.find((branch) => branch.id === id)?.name ?? "Sucursal",
          sessions: 0, open: 0, cash: 0, card: 0, transfer: 0, qr: 0, cashIn: 0, cashOut: 0, difference: 0,
        };
      });
      cashSessions.forEach((session: any) => {
        const id = session.branch_id;
        if (!cashByBranch[id]) cashByBranch[id] = {
          id,
          name: accessibleBranches.find((branch) => branch.id === id)?.name ?? "Sucursal",
          sessions: 0, open: 0, cash: 0, card: 0, transfer: 0, qr: 0, cashIn: 0, cashOut: 0, difference: 0,
        };
        const row = cashByBranch[id];
        row.sessions += 1;
        if (session.status === "open") row.open += 1;
        row.cash += Number(session.total_cash ?? 0);
        row.card += Number(session.total_card ?? 0);
        row.transfer += Number(session.total_transfer ?? 0);
        row.qr += Number(session.total_qr ?? 0);
        row.cashIn += Number(session.total_in ?? 0);
        row.cashOut += Number(session.total_out ?? 0);
        if (session.status === "closed") row.difference += Number(session.difference ?? 0);
      });

      const stockByBranch: Record<string, { id: string; name: string; skus: number; low: number; out: number }> = {};
      stockRows.forEach((stock: any) => {
        const product = stock.products;
        if (!product || product.status !== "active") return;
        const id = stock.branch_id;
        if (!stockByBranch[id]) stockByBranch[id] = {
          id,
          name: accessibleBranches.find((branch) => branch.id === id)?.name ?? "Sucursal",
          skus: 0, low: 0, out: 0,
        };
        const row = stockByBranch[id];
        const quantity = Number(stock.quantity ?? 0);
        const minimum = Number(product.min_stock ?? 0);
        row.skus += 1;
        if (quantity <= 0) row.out += 1;
        else if (quantity <= minimum) row.low += 1;
      });

      const totals = sales.reduce((sum, sale) => sum + Number(sale.total), 0);
      const taxTotal = sales.reduce((sum, sale) => sum + Number(sale.tax_total || 0), 0);

      return {
        days, top, byMethod, byBranch: Object.values(byBranch).sort((a, b) => a.name.localeCompare(b.name)),
        cashByBranch: Object.values(cashByBranch).sort((a, b) => a.name.localeCompare(b.name)),
        stockByBranch: Object.values(stockByBranch).sort((a, b) => a.name.localeCompare(b.name)),
        totals, taxTotal, count: sales.length, avg: sales.length ? totals / sales.length : 0,
        inventoryLossTotal, inventoryLossCount: inventoryLosses.length,
      };
    },
  });

  const exportCSV = (type: 'days' | 'products') => {
    if (!data) return;
    let csv = "";
    let filename = "";

    if (type === 'days') {
      csv = "Fecha,Tickets,Total\n" + data.days.map(d => `${d.date},${d.tickets},${d.total}`).join("\n");
      filename = `reporte_ventas_${dateFrom}_a_${dateTo}.csv`;
    } else {
      csv = "Producto,Cantidad,Total\n" + data.top.map(p => `${p.name},${p.qty},${p.total}`).join("\n");
      filename = `reporte_productos_${dateFrom}_a_${dateTo}.csv`;
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("Archivo exportado correctamente");
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        eyebrow="SISTEMA · ANALYTICS"
        title="Reportes Avanzados"
        description="Analiza el rendimiento de tu negocio con filtros personalizados"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {accessibleBranches.length > 1 && (
              <select
                aria-label="Sucursal del informe"
                value={reportBranchId}
                onChange={(e) => setReportBranchId(e.target.value)}
                className="h-9 rounded-xl border border-[var(--hairline)] bg-background px-3 text-sm"
              >
                <option value="all">Todas las sucursales</option>
                {accessibleBranches.map((branch) => (
                  <option key={branch.id} value={branch.id}>{branch.name}</option>
                ))}
              </select>
            )}
            <div className="flex items-center gap-2 glass rounded-xl px-3 py-1.5">
            <Calendar className="h-4 w-4 text-ink-500" />
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-8 w-36 border-0 bg-transparent focus-visible:ring-0 text-sm"
            />
            <span className="h-meta">→</span>
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-8 w-36 border-0 bg-transparent focus-visible:ring-0 text-sm"
            />
            </div>
          </div>
        }
      />

      {data?.byBranch && data.byBranch.length > 1 && (
        <div className="glass rounded-2xl p-5">
          <div className="h-meta uppercase tracking-wider mb-3">COMPARATIVA POR SUCURSAL</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {data.byBranch.map((branch) => (
              <div key={branch.id} className="glass-thin rounded-xl p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold text-sm truncate">{branch.name}</div>
                  <div className="h-meta">{branch.tickets} tickets</div>
                </div>
                <div className="font-bold tabular-nums text-brand-600">{formatCurrency(branch.total)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {data?.cashByBranch && data.cashByBranch.length > 0 && (
        <div className="glass rounded-2xl p-5">
          <div className="h-meta uppercase tracking-wider mb-3">CAJA · RESUMEN POR SUCURSAL</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.cashByBranch.map((branch) => (
              <div key={branch.id} className="glass-thin rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold text-sm">{branch.name}</div>
                  <div className="h-meta">{branch.sessions} turnos · {branch.open} abiertos</div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div><div className="h-meta">Efectivo ventas</div><div className="font-semibold">{formatCurrency(branch.cash)}</div></div>
                  <div><div className="h-meta">Otros pagos</div><div className="font-semibold">{formatCurrency(branch.card + branch.transfer + branch.qr)}</div></div>
                  <div><div className="h-meta">Entradas de caja</div><div className="font-semibold">{formatCurrency(branch.cashIn)}</div></div>
                  <div><div className="h-meta">Salidas de caja</div><div className="font-semibold">{formatCurrency(branch.cashOut)}</div></div>
                  <div className="col-span-2 border-t border-[var(--hairline)] pt-2 flex justify-between gap-2">
                    <span className="h-meta">Diferencia de arqueos cerrados</span>
                    <span className="font-semibold tabular-nums">{formatCurrency(branch.difference)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {data?.stockByBranch && data.stockByBranch.length > 0 && (
        <div className="glass rounded-2xl p-5">
          <div className="h-meta uppercase tracking-wider mb-3">INVENTARIO · ESTADO POR SUCURSAL</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.stockByBranch.map((branch) => (
              <div key={branch.id} className="glass-thin rounded-xl p-3">
                <div className="font-semibold text-sm mb-2">{branch.name}</div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div><div className="h-meta">SKU activos</div><div className="font-semibold">{branch.skus}</div></div>
                  <div><div className="h-meta">Bajo mínimo</div><div className="font-semibold">{branch.low}</div></div>
                  <div><div className="h-meta">Agotados</div><div className="font-semibold">{branch.out}</div></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* KPI row */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
        {[
          { icon: <TrendingUp size={16} />, label: "Ventas Totales", value: formatCurrency(data?.totals ?? 0), accent: true },
          { icon: <Receipt size={16} />,    label: "Total Tickets",   value: String(data?.count ?? 0) },
          { icon: <ShoppingBag size={16} />,label: "Ticket Promedio", value: formatCurrency(data?.avg ?? 0) },
          { icon: <Package size={16} />,    label: "Impuestos registrados", value: formatCurrency(data?.taxTotal ?? 0) },
          { icon: <TrendingDown size={16} />, label: "Pérdidas inventario · no caja", value: formatCurrency(data?.inventoryLossTotal ?? 0) },
        ].map(({ icon, label, value, accent }) => (
          <div key={label} className={`glass flex flex-col g-kpi${accent ? " border-l-2 border-brand-600" : ""}`}>
            <div className="flex items-center justify-between gap-2.5">
              <div className="h-label">{label}</div>
              <div className="orb g-orb-36">{icon}</div>
            </div>
            <div className="h-num g-val-24 mt-2">{value}</div>

          </div>
        ))}
      </div>

      {/* Tables row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Ventas por día */}
        <div className="glass rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--hairline)]">
            <div className="flex items-center gap-2.5">
              <div className="orb g-orb-32"><TrendingUp size={14} /></div>
              <div>
                <div className="h-meta uppercase tracking-wider">PERÍODO SELECCIONADO</div>
                <div className="h-label font-semibold text-ink-900 text-sm">Ventas por día</div>
              </div>
            </div>
            <button
              type="button"
              className="g-btn g-btn-ghost g-btn-sm"
              onClick={() => exportCSV('days')}
              disabled={!data?.days.length}
            >
              <Download size={13} className="mr-1" /> Exportar
            </button>
          </div>
          {/* Header */}
          <div className="grid grid-cols-[1fr_80px_110px] px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-500 border-b border-[var(--hairline)]">
            <div>Fecha</div>
            <div className="text-right">Tickets</div>
            <div className="text-right">Total</div>
          </div>
          <div className="divide-y divide-[var(--hairline)]">
            {(data?.days ?? []).map((d) => (
              <div key={d.date} className="grid grid-cols-[1fr_80px_110px] items-center px-5 py-3 text-sm hover:bg-white/5 transition-colors">
                <div className="font-medium text-ink-900">
                  {formatDateOnly(cubaLocalDateTimeToISO(d.date), { weekday: "short", day: "numeric", month: "short" })}
                </div>
                <div className="text-right tabular-nums text-ink-500">{d.tickets}</div>
                <div className="text-right tabular-nums font-bold text-ink-900">{formatCurrency(d.total)}</div>
              </div>
            ))}
            {(!data?.days || data.days.length === 0) && (
              <div className="px-5 py-10 text-center h-meta italic">
                {isLoading ? "Cargando…" : "Sin movimientos en este periodo"}
              </div>
            )}
          </div>
        </div>

        {/* Productos más vendidos */}
        <div className="glass rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--hairline)]">
            <div className="flex items-center gap-2.5">
              <div className="orb g-orb-32"><Package size={14} /></div>
              <div>
                <div className="h-meta uppercase tracking-wider">RANKING</div>
                <div className="h-label font-semibold text-ink-900 text-sm">Productos más vendidos</div>
              </div>
            </div>
            <button
              type="button"
              className="g-btn g-btn-ghost g-btn-sm"
              onClick={() => exportCSV('products')}
              disabled={!data?.top.length}
            >
              <Download size={13} className="mr-1" /> Exportar
            </button>
          </div>
          <div className="grid grid-cols-[1fr_80px_110px] px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-500 border-b border-[var(--hairline)]">
            <div>Producto</div>
            <div className="text-right">Unidades</div>
            <div className="text-right">Total</div>
          </div>
          <div className="divide-y divide-[var(--hairline)]">
            {(data?.top ?? []).map((p) => (
              <div key={p.name} className="grid grid-cols-[1fr_80px_110px] items-center px-5 py-3 text-sm hover:bg-white/5 transition-colors">
                <div className="font-medium text-ink-900 truncate">{p.name}</div>
                <div className="text-right tabular-nums text-ink-500 font-bold">{p.qty.toFixed(0)}</div>
                <div className="text-right tabular-nums font-bold text-brand-600">{formatCurrency(p.total)}</div>
              </div>
            ))}
            {(!data?.top || data.top.length === 0) && (
              <div className="px-5 py-10 text-center h-meta italic">
                {isLoading ? "Cargando…" : "Sin productos vendidos"}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Medios de pago */}
        <div className="glass rounded-2xl p-5">
          <div className="h-meta uppercase tracking-wider mb-4">MIX · MEDIOS DE PAGO</div>
          <div className="grid grid-cols-2 gap-3">
            {Object.entries(data?.byMethod ?? {}).map(([m, total]) => (
              <div key={m} className="glass-thin rounded-xl p-3">
                <div className="h-meta uppercase tracking-wider mb-1">{m === "enzona" ? "EnZona integrado" : m === "qr" ? "EnZona QR manual" : m === "cash" ? "Efectivo" : m === "card" ? "Tarjeta" : m === "transfer" ? "Transferencia" : m}</div>
                <div className="h-num g-val-18">{formatCurrency(total)}</div>
              </div>
            ))}
            {Object.keys(data?.byMethod ?? {}).length === 0 && (
              <div className="col-span-full text-center h-meta py-6">Sin pagos registrados</div>
            )}
          </div>
        </div>

        {/* Resumen impositivo */}
        <div className="glass rounded-2xl p-5 relative overflow-hidden">
          <div className="h-meta uppercase tracking-wider mb-4">RESUMEN IMPOSITIVO</div>
          <div className="space-y-4">
            {[
              { label: "Subtotal neto", value: formatCurrency((data?.totals ?? 0) - (data?.taxTotal ?? 0)) },
              { label: "Impuestos registrados (histórico)", value: formatCurrency(data?.taxTotal ?? 0) },
            ].map(({ label, value }) => (
              <div key={label} className="flex justify-between items-baseline">
                <span className="h-label">{label}</span>
                <span className="h-num g-val-22 tabular-nums">{value}</span>
              </div>
            ))}
            <div className="flex justify-between items-baseline pt-2 border-t border-[var(--hairline)]">
              <span className="h-label font-semibold">Total Bruto</span>
              <span className="h-num g-val-28 tabular-nums">{formatCurrency(data?.totals ?? 0)}</span>
            </div>
          </div>
          <div className="absolute bottom-4 right-4 opacity-5 pointer-events-none">
            <TrendingUp className="h-28 w-28" />
          </div>
        </div>
      </div>
    </div>
  );
}
