import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenantContext } from "@/hooks/useTenantContext";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shared/PageHeader";
import { formatCurrency, todayISO, addCalendarDays, cubaLocalDateTimeToISO, formatDateTime } from "@/lib/format";
import { Download, Calendar, TrendingUp, Receipt, ShoppingBag, Wallet, Boxes, Users, ClipboardList, FileSpreadsheet, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Row = Record<string, any>;
type ReportData = {
  sales: Row[]; previousSales: Row[]; items: Row[]; payments: Row[]; returns: Row[]; sessions: Row[]; publicOfferVisits: number; digitalOrders: Row[];
  cashMovements: Row[]; stocks: Row[]; movements: Row[]; transfers: Row[];
  expenses: Row[]; employees: Row[]; appUserNames: Row[]; audit: Row[]; branches: Row[];
};
const HEADER_LABELS: Record<string, string> = {
  id: "Identificador", date: "Fecha", created_at: "Fecha de registro", opened: "Apertura", closed: "Cierre",
  ticket: "Ticket", tickets: "Tickets", branch: "Sucursal", employee: "Empleado", cashier: "Cajero", status: "Estado", channel: "Canal",
  subtotal: "Subtotal", tax: "Impuestos", discount: "Descuento", tip: "Propina", total: "Total",
  name: "Producto", sku: "SKU", category: "Categoría", units: "Unidades", gross: "Importe antes de descuentos",
  revenue: "Importe vendido", method: "Medio de pago", operations: "Operaciones", amount: "Importe",
  reference: "Referencia", references: "Operaciones con referencia", opening: "Fondo inicial", expected: "Importe esperado",
  countedCash: "Efectivo contado", countedCard: "Tarjeta contada", countedTransfer: "Transferencia contada",
  enzona: "EnZona · API", countedEnzona: "EnZona conciliado", difference: "Diferencia",
  cashIn: "Entradas de caja", cashOut: "Salidas de caja", center: "Centro de inventario", product: "Producto",
  quantity: "Cantidad", unit: "Unidad", cost: "Costo unitario", stockValue: "Valor al costo", price: "Precio actual",
  minStock: "Existencia mínima", type: "Tipo de movimiento", reason: "Motivo", affectsResults: "Afecta resultados",
  businessImpact: "Impacto económico", from: "Sucursal origen", to: "Sucursal destino", userId: "Usuario",
  supervisor: "Supervisor", saleId: "Venta original", refundMethod: "Medio de devolución", description: "Descripción",
  action: "Acción", entity: "Entidad", entityId: "ID de entidad", details: "Detalles",
  sales: "Ventas", discounts: "Descuentos", refunds: "Devoluciones",
  inventoryLoss: "Pérdidas de inventario", inventoryLossCount: "Movimientos con impacto",
  desde: "Desde", hasta: "Hasta", sucursal: "Sucursal", ventasNetasAntesDeDevoluciones: "Ventas netas antes de devoluciones",
  ventasNetas: "Ventas netas", ticketPromedio: "Ticket promedio", impuestos: "Impuestos", propinas: "Propinas",
  variacionVsPeriodoAnteriorPct: "Variación vs período anterior (%)", ventasBrutasAntesDeDescuentos: "Ventas brutas antes de descuentos",
};
const PAGE_SIZE = 1000;
async function fetchAll(build: (from: number, to: number) => any): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await build(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return rows;
}
const n = (v: any) => Number(v ?? 0) || 0;
const sum = (rows: Row[], field: string) => rows.reduce((a, r) => a + n(r[field]), 0);
const csvCell = (value: any) => {
  let raw = value == null ? "" : value instanceof Date ? value.toISOString() : String(value);
  if (typeof value === "string" && /^[=+@\- \t\r]/.test(raw)) raw = "'" + raw;
  return /[",\r\n;]/.test(raw) ? '"' + raw.replace(/"/g, '""') + '"' : raw;
};
function downloadCSV(name: string, rows: Row[]) {
  if (!rows.length) return toast.info("No hay datos para exportar");
  const headers = Object.keys(rows[0]);
  const csv = "\uFEFF" + headers.map(key => csvCell(HEADER_LABELS[key] ?? key)).join(";") + "\r\n" +
    rows.map(row => headers.map(key => csvCell(row[key])).join(";")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name.endsWith(".csv") ? name : name + ".csv";
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}
function downloadXlsx(name: string, sheets: { name: string; rows: Row[] }[]) {
  const encoder = new TextEncoder();
  const xml = (value: any) => String(value ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
  const columnName = (index: number) => {
    let value = index + 1, result = "";
    while (value > 0) { const rem = (value - 1) % 26; result = String.fromCharCode(65 + rem) + result; value = Math.floor((value - 1) / 26); }
    return result;
  };
  const crc32 = (bytes: Uint8Array) => {
    let crc = -1;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (-(crc & 1) & 0xedb88320);
    }
    return (crc ^ -1) >>> 0;
  };
  const zipStored = (files: { path: string; body: string }[]) => {
    const local: Uint8Array[] = [], central: Uint8Array[] = [];
    let offset = 0;
    for (const file of files) {
      const nameBytes = encoder.encode(file.path), body = encoder.encode(file.body), crc = crc32(body);
      const localHeader = new Uint8Array(30 + nameBytes.length), lv = new DataView(localHeader.buffer);
      lv.setUint32(0,0x04034b50,true); lv.setUint16(4,20,true); lv.setUint16(6,0x0800,true);
      lv.setUint16(8,0,true); lv.setUint16(10,0,true); lv.setUint16(12,33,true);
      lv.setUint32(14,crc,true); lv.setUint32(18,body.length,true); lv.setUint32(22,body.length,true);
      lv.setUint16(26,nameBytes.length,true); lv.setUint16(28,0,true); localHeader.set(nameBytes,30);
      local.push(localHeader,body);
      const centralHeader = new Uint8Array(46 + nameBytes.length), cv = new DataView(centralHeader.buffer);
      cv.setUint32(0,0x02014b50,true); cv.setUint16(4,20,true); cv.setUint16(6,20,true);
      cv.setUint16(8,0x0800,true); cv.setUint16(10,0,true); cv.setUint16(12,0,true); cv.setUint16(14,33,true);
      cv.setUint32(16,crc,true); cv.setUint32(20,body.length,true); cv.setUint32(24,body.length,true);
      cv.setUint16(28,nameBytes.length,true); cv.setUint16(30,0,true); cv.setUint16(32,0,true);
      cv.setUint16(34,0,true); cv.setUint16(36,0,true); cv.setUint32(38,0,true); cv.setUint32(42,offset,true);
      centralHeader.set(nameBytes,46); central.push(centralHeader);
      offset += localHeader.length + body.length;
    }
    const centralSize = central.reduce((a,b)=>a+b.length,0);
    const end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0,0x06054b50,true); ev.setUint16(4,0,true); ev.setUint16(6,0,true);
    ev.setUint16(8,files.length,true); ev.setUint16(10,files.length,true);
    ev.setUint32(12,centralSize,true); ev.setUint32(16,offset,true); ev.setUint16(20,0,true);
    return new Blob([...local,...central,end],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  };
  const validSheets = sheets.filter(s => s.rows.length).map(s => ({ name: s.name.slice(0,31), rows: s.rows }));
  if (!validSheets.length) return toast.info("No hay datos para exportar");
  const sheetFiles = validSheets.map((sheet, index) => {
    const keys = Object.keys(sheet.rows[0]);
    const rowsXml = [keys.map(key => HEADER_LABELS[key] ?? key), ...sheet.rows.map(row => keys.map(key => row[key]))].map((values, rowIndex) => {
      const cells = values.map((value, colIndex) => {
        const ref = columnName(colIndex) + (rowIndex + 1);
        const key = keys[colIndex] ?? "";
        if (rowIndex === 0) return '<c r="' + ref + '" s="1" t="inlineStr"><is><t>' + xml(value) + '</t></is></c>';
        if (typeof value === "number" && Number.isFinite(value)) {
          const money = /(amount|total|sales|ventas|netas|promedio|descuentos|impuestos|propinas|devoluciones|revenue|discount|tax|tip|gross|cost|price|difference|expected|counted|cash|card|transfer|enzona|stockValue|inventoryValue|average|refund|expense|opening)/i.test(key);
          return '<c r="' + ref + '" s="' + (money ? "3" : "2") + '"><v>' + value + '</v></c>';
        }
        return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + xml(value) + '</t></is></c>';
      }).join("");
      return '<row r="' + (rowIndex + 1) + '">' + cells + '</row>';
    }).join("");
    const lastCell = columnName(Math.max(0,keys.length-1)) + (sheet.rows.length+1);
    const body = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><sheetData>' + rowsXml + '</sheetData><autoFilter ref="A1:' + lastCell + '"/></worksheet>';
    return { path: "xl/worksheets/sheet" + (index+1) + ".xml", body };
  });
  const sheetNames = validSheets.map((s,i) => '<sheet name="' + xml(s.name) + '" sheetId="' + (i+1) + '" r:id="rId' + (i+1) + '"/>').join("");
  const workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheetNames + '</sheets></workbook>';
  const workbookRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    validSheets.map((s,i) => '<Relationship Id="rId' + (i+1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i+1) + '.xml"/>').join("") +
    '<Relationship Id="rId' + (validSheets.length+1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    validSheets.map((s,i) => '<Override PartName="/xl/worksheets/sheet' + (i+1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("") + '</Types>';
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00 &quot;CUP&quot;"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Aptos"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Aptos"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF17365D"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border/><border><bottom style="thin"><color rgb="FFCBD5E1"/></bottom></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" xfId="0"/><xf numFmtId="4" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" xfId="0"/></cellXfs></styleSheet>';
  const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const files = [
    {path:"[Content_Types].xml",body:contentTypes},
    {path:"_rels/.rels",body:rootRels},
    {path:"xl/workbook.xml",body:workbook},
    {path:"xl/_rels/workbook.xml.rels",body:workbookRels},
    {path:"xl/styles.xml",body:styles},
    ...sheetFiles,
  ];
  const blob = zipStored(files), url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = name + ".xlsx"; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

function Table({ rows, columns, empty = "No hay datos para este período" }: { rows: Row[]; columns: { key: string; label: string; money?: boolean; date?: boolean }[]; empty?: string }) {
  return <div className="overflow-x-auto rounded-xl border border-[var(--hairline)]">
    <table className="w-full text-sm">
      <thead className="bg-[var(--surface-secondary)]"><tr>{columns.map(c => <th key={c.key} className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide whitespace-nowrap">{c.label}</th>)}</tr></thead>
      <tbody className="divide-y divide-[var(--hairline)]">
        {rows.map((row, i) => <tr key={row.id ?? row.key ?? i} className="hover:bg-[var(--surface-secondary)]/50">
          {columns.map(c => <td key={c.key} className="px-3 py-2.5 whitespace-nowrap tabular-nums">{c.money ? (row[c.key] == null ? "—" : formatCurrency(n(row[c.key]))) : c.date && row[c.key] ? formatDateTime(row[c.key]) : row[c.key] ?? "—"}</td>)}
        </tr>)}
        {!rows.length && <tr><td colSpan={columns.length} className="px-4 py-10 text-center text-muted-foreground">{empty}</td></tr>}
      </tbody>
    </table>
  </div>;
}
function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return <div className="glass rounded-2xl p-4 min-w-0"><div className="text-xs text-muted-foreground">{label}</div><div className="mt-2 text-xl sm:text-2xl font-bold tabular-nums truncate">{value}</div>{hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}</div>;
}
const METHOD_LABEL: Record<string, string> = { cash: "Efectivo", card: "Tarjeta", transfer: "Transferencia", enzona: "EnZona", qr: "QR (registro histórico)" };
const CHANNEL_LABEL: Record<string, string> = { pos: "Punto de venta", tables: "Mesas", delivery: "Domicilio", qr: "QR", whatsapp: "WhatsApp", rappi: "Rappi", didi: "DiDi", uber: "Uber" };
const MOVEMENT_LABEL: Record<string, string> = { purchase: "Compra / entrada", sale: "Venta", production: "Producción", waste: "Merma", adjustment: "Ajuste", transfer: "Transferencia", return: "Devolución", consumption: "Consumo" };
const ADJUSTMENT_LABEL: Record<string, string> = { data_entry_error: "Error de digitación", opening_balance: "Inventario inicial", count_surplus: "Sobrante de conteo", waste: "Merma", expired: "Vencimiento", damage: "Rotura o deterioro", theft: "Robo o extravío", internal_consumption: "Consumo interno" };
const SALE_STATUS_LABEL: Record<string, string> = { completed: "Completada", cancelled: "Anulada", refunded: "Devuelta", partially_refunded: "Parcialmente devuelta" };

const AUDIT_ACTION_LABEL: Record<string, string> = {
  "cash_session.closed": "Cierre de turno de caja",
  "cash_session.reconciled": "Rectificación del arqueo de caja",
  "sale.returned": "Devolución de venta",
};
const AUDIT_ENTITY_LABEL: Record<string, string> = {
  cash_sessions: "Turno de caja",
  sale_returns: "Devolución",
  sales: "Venta",
  expenses: "Gasto",
  inventory_movements: "Movimiento de inventario",
  inventory_transfers: "Transferencia de inventario",
  products: "Producto",
  employees: "Empleado",
  app_users: "Cuenta de usuario",
};
const AUDIT_DETAIL_LABEL: Record<string, string> = {
  amount: "Importe",
  counted_total: "Total contado",
  expected_total: "Total esperado",
  counted_enzona: "EnZona contado",
  balanced_by_payment_method: "Cuadre por medio de pago",
  reason: "Motivo",
  previous_counted_qr: "QR contado anteriormente",
  corrected_counted_qr: "QR corregido",
  previous_difference: "Diferencia anterior",
  corrected_difference: "Diferencia corregida",
  previous_counted_cash: "Efectivo contado anteriormente",
  corrected_counted_cash: "Efectivo corregido",
  previous_closing_amount: "Cierre anterior",
  corrected_closing_amount: "Cierre corregido",
};
const humanizeAuditCode = (value: string) => value
  .replace(/[._-]+/g, " ")
  .replace(/\s+/g, " ")
  .trim()
  .replace(/\b\p{L}/gu, letter => letter.toLocaleUpperCase("es"));
function formatAuditDetails(action: string, metadata: Row) {
  const hiddenKeys = new Set(["sale_id", "supervisor_user_id", "evidence_url", "user_id", "entity_id", "session_id"]);
  const entries = Object.entries(metadata ?? {}).filter(([key, value]) =>
    !hiddenKeys.has(key) && value !== null && value !== undefined && value !== ""
  );
  if (!entries.length) {
    if (action === "sale.returned") return "Se registró una devolución.";
    return "Sin detalles adicionales.";
  }
  return entries.map(([key, value]) => {
    const label = AUDIT_DETAIL_LABEL[key] ?? humanizeAuditCode(key);
    let rendered = String(value);
    if (typeof value === "number") rendered = formatCurrency(value);
    else if (typeof value === "boolean") rendered = value ? "Sí" : "No";
    return label + ": " + rendered;
  }).join(" · ");
}


export default function Reports() {
  const { tenantId, branches, memberships, roles } = useTenantContext();
  const canViewCommercial = roles.includes("owner") || roles.includes("super_admin");
  const [reportBranchId, setReportBranchId] = useState("all");
  const [dateFrom, setDateFrom] = useState(addCalendarDays(todayISO(), -7));
  const [dateTo, setDateTo] = useState(todayISO());
  const [tab, setTab] = useState("overview");
  const accessibleBranches = branches.filter(branch => memberships.some((m: any) =>
    m.tenant_id === tenantId && (m.branch_id === null || m.branch_id === branch.id)
  ));
  const branchIds = reportBranchId === "all" ? accessibleBranches.map(b => b.id) :
    accessibleBranches.some(b => b.id === reportBranchId) ? [reportBranchId] : [];
  const invalidRange = dateFrom > dateTo;
  const { data, isLoading, error, refetch, isFetching } = useQuery<ReportData>({
    queryKey: ["reports-enterprise-v2", tenantId, branchIds.join(","), dateFrom, dateTo],
    enabled: !!tenantId && branchIds.length > 0 && !invalidRange,
    queryFn: async () => {
      const from = cubaLocalDateTimeToISO(dateFrom);
      const to = cubaLocalDateTimeToISO(addCalendarDays(dateTo, 1));
      const inBranches = (table: string, select: string, dateColumn: string) =>
        fetchAll((a, b) => (supabase.from(table as any) as any).select(select).in("branch_id", branchIds)
          .gte(dateColumn, from).lt(dateColumn, to).order(dateColumn).order("id").range(a, b));
      const canViewTenantAudit = memberships.some((membership: any) => membership.tenant_id === tenantId && membership.branch_id === null);
      const [sales, items, payments, returns, sessions, stocks, movements, expenses, employees, audit] = await Promise.all([
        inBranches("sales", "id,tenant_id,branch_id,session_id,user_id,ticket_number,subtotal,tax_total,discount_total,total,tip_amount,status,channel,created_at,branches(name)", "created_at"),
        fetchAll((a,b) => (supabase.from("sale_items") as any).select("id,sale_id,product_id,product_name,quantity,unit_price,discount,line_total,tax_rate,products(name,sku,categories(name)),sales!inner(branch_id,created_at,status)").in("sales.branch_id", branchIds).gte("sales.created_at", from).lt("sales.created_at", to).order("created_at").order("id").range(a,b)),
        fetchAll((a,b) => (supabase.from("payments") as any).select("id,sale_id,method,amount,reference,created_at,sales!inner(branch_id,created_at,status,ticket_number)").in("sales.branch_id", branchIds).gte("sales.created_at", from).lt("sales.created_at", to).order("created_at").order("id").range(a,b)),
        inBranches("sale_returns", "id,branch_id,original_sale_id,reason,amount,refund_method,status,user_id,supervisor_user_id,created_at", "created_at"),
        fetchAll((a,b) => (supabase.from("cash_sessions") as any).select("id,branch_id,register_id,user_id,status,opening_amount,closing_amount,expected_amount,counted_cash,counted_card,counted_transfer,counted_qr,difference,total_cash,total_card,total_transfer,total_qr,total_enzona,counted_enzona,total_in,total_out,opened_at,closed_at,notes").in("branch_id", branchIds).lt("opened_at", to).or("closed_at.is.null,closed_at.gte." + from).order("opened_at").order("id").range(a,b)),
        fetchAll((a,b) => (supabase.from("inventory_stocks") as any).select("id,branch_id,product_id,quantity,inventory_center_id,products(name,sku,cost,price,min_stock,status,unit_code),inventory_centers(name)").in("branch_id", branchIds).order("branch_id").order("inventory_center_id").order("product_id").range(a,b)),
        inBranches("inventory_movements", "id,branch_id,product_id,movement_type,quantity,reason,reference_type,reference_id,user_id,created_at,adjustment_category,affects_business_results,business_impact_amount,products(name,sku)", "created_at"),
        fetchAll((a,b) => (supabase.from("expenses") as any).select("id,branch_id,category_id,amount,payment_method,description,expense_date,session_id,user_id,created_at,expense_categories(name)").in("branch_id", branchIds).gte("expense_date", dateFrom).lte("expense_date", dateTo).order("expense_date").order("id").range(a,b)),
        fetchAll((a,b) => (supabase.from("employees") as any).select("id,user_id,branch_id,full_name,role,status").in("branch_id", branchIds).order("full_name").order("id").range(a,b)),
        canViewTenantAudit ? fetchAll((a,b) => (supabase.from("audit_logs") as any).select("id,user_id,action,entity,entity_id,metadata,created_at").eq("tenant_id", tenantId).gte("created_at", from).lt("created_at", to).order("created_at", { ascending: false }).order("id").range(a,b)) : Promise.resolve([]),
      ]);
      let publicOfferVisits = 0;
      let digitalOrders: Row[] = [];
      if (canViewCommercial) {
        const [digitalResult, visitStats] = await Promise.all([
          (supabase.from("digital_orders") as any).select("id,gross_total,status,created_at")
            .eq("tenant_id", tenantId).in("branch_id", branchIds)
            .gte("created_at", from).lt("created_at", to),
          Promise.all(branchIds.map(async (branchId) => {
            const result = await supabase.rpc("get_public_offer_visit_stats_for_period", {
              _branch_id: branchId, _from: from, _to: to,
            });
            if (result.error) throw result.error;
            return result.data as { total_visits?: number } | null;
          })),
        ]);
        if (digitalResult.error) throw digitalResult.error;
        digitalOrders = digitalResult.data ?? [];
        publicOfferVisits = visitStats.reduce((total, stats) => total + n(stats?.total_visits), 0);
      }
      const auditUserIds = [...new Set(audit.map((event: Row) => event.user_id).filter(Boolean))] as string[];
      const auditEmployees = auditUserIds.length ? await fetchAll((a,b) =>
        (supabase.from("employees") as any).select("id,user_id,branch_id,full_name,role,status")
          .eq("tenant_id", tenantId).in("user_id", auditUserIds).order("full_name").range(a,b)
      ) : [];
      const periodDays = Math.max(1, Math.round((Date.parse(dateTo + "T00:00:00Z") - Date.parse(dateFrom + "T00:00:00Z")) / 86400000) + 1);
      const salesUserIds = [...new Set(sales.map((sale: Row) => sale.user_id).filter(Boolean))] as string[];
      const { data: appUserNames, error: appUserNamesError } = await supabase.rpc("get_sales_user_names", {
        _tenant_id: tenantId!,
        _branch_ids: branchIds,
        _user_ids: salesUserIds,
      });
      if (appUserNamesError) throw appUserNamesError;
      const previousStart = cubaLocalDateTimeToISO(addCalendarDays(dateFrom, -periodDays));
      const previousSales = await fetchAll((a,b) => (supabase.from("sales") as any).select("id,branch_id,total,tip_amount,status,created_at").in("branch_id", branchIds).gte("created_at", previousStart).lt("created_at", from).order("created_at").range(a,b));
      const [outTransfers, inTransfers] = await Promise.all([
        fetchAll((a,b) => (supabase.from("inventory_transfers") as any).select("id,from_branch_id,to_branch_id,product_id,quantity,reason,user_id,created_at,products(name,sku)").in("from_branch_id", branchIds).gte("created_at", from).lt("created_at", to).order("created_at").order("id").range(a,b)),
        fetchAll((a,b) => (supabase.from("inventory_transfers") as any).select("id,from_branch_id,to_branch_id,product_id,quantity,reason,user_id,created_at,products(name,sku)").in("to_branch_id", branchIds).gte("created_at", from).lt("created_at", to).range(a,b)),
      ]);
      const cashIds = sessions.map((s: Row) => s.id);
      const cashMovements = cashIds.length ? await fetchAll((a,b) => (supabase.from("cash_movements") as any).select("id,session_id,user_id,type,amount,reason,created_at").in("session_id", cashIds).gte("created_at", from).lt("created_at", to).order("created_at").order("id").range(a,b)) : [];
      const transferMap = new Map([...outTransfers, ...inTransfers].map((t: Row) => [t.id, t]));
      return { sales, previousSales, items, payments, returns, sessions, cashMovements, stocks, movements, transfers: [...transferMap.values()], expenses, employees: [...employees, ...auditEmployees], appUserNames: appUserNames ?? [], audit, branches: accessibleBranches, publicOfferVisits, digitalOrders };
    },
  });

  const report = useMemo(() => {
    if (!data) return null;
    const digitalOrders = Array.isArray(data.digitalOrders) ? data.digitalOrders : [];
    const validSales = (data.sales ?? []).filter(s => ["completed","partially_refunded","refunded"].includes(s.status));
    const saleItems = data.items.filter(it => ["completed","partially_refunded","refunded"].includes(it.sales?.status));
        const cancelledSales = data.sales.filter(s => s.status === "cancelled");
    const previousValidSales = data.previousSales.filter(s => ["completed","partially_refunded","refunded"].includes(s.status));
    const previousSalesTotal = sum(previousValidSales,"total") - sum(previousValidSales,"tip_amount");
    const salesChange = previousSalesTotal ? ((sum(validSales,"total") - sum(validSales,"tip_amount") - previousSalesTotal) / previousSalesTotal) * 100 : null;
    const refunds = data.returns.filter(r => r.status === "completed");
    const gross = saleItems.reduce((total, item) => total + n(item.quantity) * n(item.unit_price) * (1 + n(item.tax_rate) / 100), 0) + sum(validSales, "discount_total");
    const itemDiscount = sum(saleItems, "discount");
    const couponDiscount = sum(validSales, "discount_total");
    const discountTotal = itemDiscount + couponDiscount;
    const refundTotal = sum(refunds, "amount");
    const tips = sum(validSales, "tip_amount");
    const salesBeforeReturns = sum(validSales, "total") - tips;
    const netSales = salesBeforeReturns - refundTotal;
    const tickets = validSales.length;
    const payments = data.payments.filter(p => ["completed","partially_refunded","refunded"].includes(p.sales?.status));
    const byMethod: Record<string, { method: string; amount: number; operations: number; references: number }> = {};
    payments.forEach(p => {
      const key = p.method;
      if (!byMethod[key]) byMethod[key] = { method: METHOD_LABEL[key] ?? key, amount: 0, operations: 0, references: 0 };
      byMethod[key].amount += n(p.amount); byMethod[key].operations += 1;
      if (p.reference) byMethod[key].references += 1;
    });
    const branchMap: Record<string, Row> = {};
    data.branches.forEach(b => branchMap[b.id] = { id: b.id, name: b.name, sales: 0, tickets: 0, discounts: 0, refunds: 0 });
    validSales.forEach(s => {
      const b = branchMap[s.branch_id]; if (!b) return;
      b.sales += n(s.total) - n(s.tip_amount); b.tickets += 1; b.discounts += n(s.discount_total);
    });
    refunds.forEach(r => { if (branchMap[r.branch_id]) branchMap[r.branch_id].refunds += n(r.amount); });
    const byProduct: Record<string, Row> = {};
    const byCategory: Record<string, Row> = {};
    saleItems.forEach(it => {
      const key = it.product_id || it.product_name;
      if (!byProduct[key]) byProduct[key] = { id: key, name: it.product_name, sku: it.products?.sku ?? "", category: it.products?.categories?.name ?? "—", units: 0, gross: 0, discount: 0, revenue: 0 };
      byProduct[key].units += n(it.quantity);
      byProduct[key].gross += n(it.unit_price) * n(it.quantity);
      byProduct[key].discount += n(it.discount);
      byProduct[key].revenue += n(it.line_total);
      const category = it.products?.categories?.name ?? "Sin categoría";
      if (!byCategory[category]) byCategory[category] = { category, units: 0, revenue: 0 };
      byCategory[category].units += n(it.quantity); byCategory[category].revenue += n(it.line_total);
    });
    const productRows = Object.values(byProduct).sort((a,b) => b.revenue-a.revenue);
    const byDay: Record<string, Row> = {};
    validSales.forEach(s => {
      const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Havana", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(s.created_at));
      if (!byDay[day]) byDay[day] = { date: day, tickets: 0, sales: 0, discounts: 0 };
      byDay[day].tickets++; byDay[day].sales += n(s.total)-n(s.tip_amount); byDay[day].discounts += n(s.discount_total);
    });
    const byChannel: Record<string, Row> = {};
    validSales.forEach(s => {
      const key = s.channel || "unknown";
      if (!byChannel[key]) byChannel[key] = { channel: CHANNEL_LABEL[key] ?? key, tickets: 0, sales: 0 };
      byChannel[key].tickets++; byChannel[key].sales += n(s.total)-n(s.tip_amount);
    });
    const employeeMap = new Map([
      ...data.appUserNames.map((user: Row) => [user.user_id, user.full_name] as const),
      ...data.employees.map((employee: Row) => [employee.user_id, employee.full_name] as const),
    ]);
    const byEmployee: Record<string, Row> = {};
    validSales.forEach(s => {
      const key = s.user_id || "unknown";
      if (!byEmployee[key]) byEmployee[key] = { employee: employeeMap.get(key) || "Usuario sin ficha", tickets: 0, sales: 0, discounts: 0 };
      byEmployee[key].tickets++; byEmployee[key].sales += n(s.total)-n(s.tip_amount); byEmployee[key].discounts += n(s.discount_total);
    });
    const cashRows = data.sessions.map(s => ({
      id: s.id, branch: branchMap[s.branch_id]?.name ?? "—", opened: s.opened_at, closed: s.closed_at,
      status: s.status === "open" ? "Abierta" : "Cerrada", opening: n(s.opening_amount), expected: s.status === "open" ? n(s.opening_amount) + n(s.total_cash) + n(s.total_in) - n(s.total_out) + n(s.total_card) + n(s.total_transfer) + n(s.total_qr) + n((s as any).total_enzona) : n(s.expected_amount),
      cashier: employeeMap.get(s.user_id) || "Usuario sin ficha", countedCash: n(s.counted_cash), countedCard: n(s.counted_card), countedTransfer: n(s.counted_transfer),
      difference: s.status === "open" ? null : n(s.difference), cash: n(s.total_cash), card: n(s.total_card),
      transfer: n(s.total_transfer), enzona: n((s as any).total_enzona), countedEnzona: n((s as any).counted_enzona), cashIn: n(s.total_in), cashOut: n(s.total_out),
    }));
    const stockRows = data.stocks.map(s => ({
      branch: branchMap[s.branch_id]?.name ?? "—", center: s.inventory_centers?.name ?? "—",
      product: s.products?.name ?? "Producto", sku: s.products?.sku ?? "", quantity: n(s.quantity),
      unit: s.products?.unit_code ?? "", cost: n(s.products?.cost), stockValue: n(s.quantity)*n(s.products?.cost),
      price: n(s.products?.price), minStock: n(s.products?.min_stock),
      status: n(s.quantity) <= 0 ? "Agotado" : n(s.quantity) <= n(s.products?.min_stock) ? "Bajo mínimo" : "Normal",
    }));
    const movementRows = data.movements.map(m => ({
      date: m.created_at, branch: branchMap[m.branch_id]?.name ?? "—", product: m.products?.name ?? "—",
      sku: m.products?.sku ?? "", type: MOVEMENT_LABEL[m.movement_type] ?? m.movement_type, quantity: n(m.quantity), category: m.adjustment_category ? (ADJUSTMENT_LABEL[m.adjustment_category] ?? m.adjustment_category) : "—",
      reason: m.reason ?? "", affectsResults: m.affects_business_results ? "Sí" : "No",
      businessImpact: n(m.business_impact_amount), userId: m.user_id ?? "",
    }));
    const transferRows = data.transfers.map(t => ({
      date: t.created_at, from: branchMap[t.from_branch_id]?.name ?? "Otra sucursal",
      to: branchMap[t.to_branch_id]?.name ?? "Otra sucursal", product: t.products?.name ?? "—",
      sku: t.products?.sku ?? "", quantity: n(t.quantity), reason: t.reason ?? "", userId: t.user_id ?? "",
    }));
    const expenseRows = data.expenses.map(e => ({
      date: e.expense_date, branch: branchMap[e.branch_id]?.name ?? "—",
      category: e.expense_categories?.name ?? "Sin categoría", description: e.description ?? "",
      method: METHOD_LABEL[e.payment_method] ?? e.payment_method, amount: n(e.amount), userId: e.user_id ?? "",
    }));
    const returnRows = refunds.map(r => ({
      date: r.created_at, branch: branchMap[r.branch_id]?.name ?? "—", amount: n(r.amount),
      reason: r.reason ?? "", refundMethod: r.refund_method ?? "", userId: r.user_id ?? "",
      supervisor: r.supervisor_user_id ?? "", saleId: r.original_sale_id,
    }));
    const saleRows = validSales.map(s => ({
      date: s.created_at, ticket: s.ticket_number ?? s.id, branch: branchMap[s.branch_id]?.name ?? "—",
      employee: employeeMap.get(s.user_id) || "Usuario sin ficha", status: SALE_STATUS_LABEL[s.status] ?? s.status,
      channel: CHANNEL_LABEL[s.channel] ?? s.channel, subtotal: n(s.subtotal), tax: n(s.tax_total),
      discount: n(s.discount_total), tip: n(s.tip_amount), total: n(s.total)-n(s.tip_amount),
    }));
    const cancelledRows = cancelledSales.map(s => ({ date: s.created_at, ticket: s.ticket_number ?? s.id, branch: branchMap[s.branch_id]?.name ?? "—", employee: employeeMap.get(s.user_id) || "Usuario sin ficha", total: n(s.total), notes: s.notes ?? "" }));
    const paymentRows = payments.map(p => ({
      date: p.created_at, ticket: p.sales?.ticket_number ?? p.sale_id, method: METHOD_LABEL[p.method] ?? p.method,
      amount: n(p.amount), reference: p.reference ?? "", branch: branchMap[p.sales?.branch_id]?.name ?? "—",
    }));
    const cashMovementRows = data.cashMovements.map(m => ({ date: m.created_at, type: m.type === "in" ? "Entrada" : m.type === "out" ? "Salida" : m.type, amount: n(m.amount), reason: m.reason ?? "", userId: m.user_id ?? "", sessionId: m.session_id }));
    const auditRows = data.audit.map(a => ({
      date: a.created_at,
      userId: employeeMap.get(a.user_id) || "Usuario no identificado",
      action: AUDIT_ACTION_LABEL[a.action] ?? humanizeAuditCode(a.action),
      entity: AUDIT_ENTITY_LABEL[a.entity] ?? humanizeAuditCode(a.entity),
      details: formatAuditDetails(a.action, a.metadata ?? {}),
    }));
    const daily = Object.values(byDay).sort((a,b) => a.date.localeCompare(b.date));
    const stockLow = stockRows.filter(s => s.status !== "Normal");
    const soldProductIds = new Set(saleItems.map(it => it.product_id).filter(Boolean));
    const noSalesRows = stockRows.filter(s => s.quantity > 0 && !soldProductIds.has(s.product_id));
    const lossRows = movementRows.filter(m => m.affectsResults === "Sí");
    const cashVariance = sum(cashRows.filter(r => r.status === "Cerrada"), "difference");
    return {
      validSales, tickets, gross, itemDiscount, couponDiscount, discountTotal, refundTotal, previousSalesTotal, salesChange, byCategory: Object.values(byCategory).sort((a,b)=>b.revenue-a.revenue), cancelledRows,
      salesBeforeReturns, netSales, tips, taxes: sum(validSales, "tax_total"), average: tickets ? netSales/tickets : 0,
      byMethod: Object.values(byMethod).sort((a,b) => b.amount-a.amount),
      byBranch: Object.values(branchMap), byProduct: productRows, daily, byChannel: Object.values(byChannel), noSalesRows,
      byEmployee: Object.values(byEmployee).sort((a,b) => b.sales-a.sales), cashRows, stockRows, stockLow,
      movementRows, transferRows, expenseRows, returnRows, saleRows, paymentRows, cashMovementRows, auditRows,
      inventoryValue: sum(stockRows,"stockValue"), inventoryLoss: sum(lossRows,"businessImpact"),
      inventoryLossCount: lossRows.length, cashVariance, sessionsOpen: cashRows.filter(r => r.status === "Abierta").length,
      noMovement: noSalesRows.length,
      publicOfferVisits: n(data.publicOfferVisits),
      digitalOrderCount: digitalOrders.length,
      digitalOrdersCompleted: digitalOrders.filter(order => ["completed", "delivered", "paid"].includes(String(order.status).toLowerCase())).length,
      digitalOrdersRevenue: sum(digitalOrders, "gross_total"),
    };
  }, [data]);

  const exportRows: Record<string, Row[]> = {
    ventas: report?.saleRows ?? [], resumen: report ? [{ desde: dateFrom, hasta: dateTo, sucursal: reportBranchId === "all" ? "Todas las sucursales" : accessibleBranches.find(b=>b.id===reportBranchId)?.name ?? "Sucursal", ventasNetasAntesDeDevoluciones: report.salesBeforeReturns, devoluciones: report.refundTotal, ventasNetas: report.netSales, tickets: report.tickets, ticketPromedio: report.average, descuentos: report.discountTotal, impuestos: report.taxes, propinas: report.tips, variacionVsPeriodoAnteriorPct: report.salesChange, ventasBrutasAntesDeDescuentos: report.gross }] : [], ventas_por_dia: report?.daily ?? [], ventas_por_sucursal: report?.byBranch ?? [], ventas_por_canal: report?.byChannel ?? [], ventas_por_empleado: report?.byEmployee ?? [], ventas_por_categoria: report?.byCategory ?? [], anulaciones: report?.cancelledRows ?? [], productos: report?.byProduct ?? [], productos_sin_ventas: report?.noSalesRows ?? [], pagos: report?.paymentRows ?? [],
    caja: report?.cashRows ?? [], movimientos_caja: report?.cashMovementRows ?? [], inventario: report?.stockRows ?? [], movimientos: report?.movementRows ?? [],
    transferencias: report?.transferRows ?? [], devoluciones: report?.returnRows ?? [], gastos: report?.expenseRows ?? [],
    auditoria: report?.auditRows ?? [],
  };
  const exportAll = () => {
    if (!report) return;
    downloadXlsx("BARYKA_Informe_" + dateFrom + "_a_" + dateTo, Object.entries(exportRows).map(([name, rows]) => ({ name, rows })));
  };
  const exportCurrent = () => {
    const key: Record<string,string> = { overview:"resumen", sales:"ventas", products:"productos", cash:"caja", inventory:"inventario", operations:"movimientos", audit:"auditoria" };
    const name = key[tab] ?? "ventas";
    downloadCSV("BARYKA_" + name + "_" + dateFrom + "_a_" + dateTo, exportRows[name] ?? []);
  };

  const methodRows = report?.byMethod.map(r => ({ method: r.method, operations: r.operations, amount: r.amount, references: r.references })) ?? [];
  const salesComparison = report?.daily ?? [];
  const selectedBranches = report?.byBranch ?? [];
  const columns = {
    sales: [{key:"date",label:"Fecha",date:true},{key:"ticket",label:"Ticket"},{key:"branch",label:"Sucursal"},{key:"employee",label:"Empleado"},{key:"status",label:"Estado"},{key:"channel",label:"Canal"},{key:"subtotal",label:"Subtotal",money:true},{key:"tax",label:"Impuestos",money:true},{key:"discount",label:"Descuento",money:true},{key:"tip",label:"Propina",money:true},{key:"total",label:"Venta neta",money:true}],
    products: [{key:"name",label:"Producto"},{key:"sku",label:"SKU"},{key:"category",label:"Categoría"},{key:"units",label:"Unidades"},{key:"gross",label:"Importe antes de descuento",money:true},{key:"discount",label:"Descuentos",money:true},{key:"revenue",label:"Importe vendido",money:true}],
    cashMovements: [{key:"date",label:"Fecha",date:true},{key:"type",label:"Tipo"},{key:"amount",label:"Importe",money:true},{key:"reason",label:"Motivo"},{key:"userId",label:"Usuario"},{key:"sessionId",label:"Turno"}],
    payments: [{key:"date",label:"Fecha",date:true},{key:"ticket",label:"Ticket"},{key:"branch",label:"Sucursal"},{key:"method",label:"Medio de pago"},{key:"amount",label:"Importe",money:true},{key:"reference",label:"Referencia"}],
    cash: [{key:"branch",label:"Sucursal"},{key:"cashier",label:"Cajero"},{key:"opened",label:"Apertura",date:true},{key:"closed",label:"Cierre",date:true},{key:"status",label:"Estado"},{key:"opening",label:"Fondo inicial",money:true},{key:"expected",label:"Efectivo esperado",money:true},{key:"countedCash",label:"Efectivo contado",money:true},{key:"countedCard",label:"Tarjeta contada",money:true},{key:"countedTransfer",label:"Transferencia contada",money:true},{key:"enzona",label:"EnZona cobrado por API",money:true},{key:"countedEnzona",label:"EnZona conciliado",money:true},{key:"difference",label:"Diferencia",money:true}],
    inventory: [{key:"branch",label:"Sucursal"},{key:"center",label:"Centro"},{key:"product",label:"Producto"},{key:"sku",label:"SKU"},{key:"quantity",label:"Existencia"},{key:"unit",label:"Unidad"},{key:"cost",label:"Costo unitario",money:true},{key:"stockValue",label:"Valor al costo",money:true},{key:"minStock",label:"Mínimo"},{key:"status",label:"Estado"}],
    movements: [{key:"date",label:"Fecha",date:true},{key:"branch",label:"Sucursal"},{key:"product",label:"Producto"},{key:"sku",label:"SKU"},{key:"type",label:"Movimiento"},{key:"quantity",label:"Cantidad"},{key:"category",label:"Categoría"},{key:"reason",label:"Motivo"},{key:"affectsResults",label:"Afecta resultados"},{key:"businessImpact",label:"Impacto económico",money:true}],
    returns: [{key:"date",label:"Fecha",date:true},{key:"branch",label:"Sucursal"},{key:"amount",label:"Importe",money:true},{key:"reason",label:"Motivo"},{key:"refundMethod",label:"Método de devolución"},{key:"userId",label:"Empleado"},{key:"supervisor",label:"Supervisor"},{key:"saleId",label:"Venta original"}],
    expenses: [{key:"date",label:"Fecha"},{key:"branch",label:"Sucursal"},{key:"category",label:"Categoría"},{key:"description",label:"Descripción"},{key:"method",label:"Método"},{key:"amount",label:"Importe",money:true},{key:"userId",label:"Usuario"}],
    audit: [{key:"date",label:"Fecha",date:true},{key:"userId",label:"Usuario"},{key:"action",label:"Acción"},{key:"entity",label:"Elemento"},{key:"details",label:"Detalles"}],
  };

  return <div className="flex flex-col gap-5">
    <PageHeader eyebrow="BARYKA · INTELIGENCIA DE NEGOCIO" title="Centro de reportes" description="Análisis de ventas, caja, inventario y operaciones con trazabilidad." actions={
      <div className="flex flex-wrap items-center gap-2">
        {accessibleBranches.length > 1 && <select aria-label="Sucursal del informe" value={reportBranchId} onChange={e=>setReportBranchId(e.target.value)} className="h-9 rounded-xl border border-[var(--hairline)] bg-background px-3 text-sm"><option value="all">Todas las sucursales</option>{accessibleBranches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>}
        <div className="flex items-center gap-2 glass rounded-xl px-3 py-1.5"><Calendar className="h-4 w-4 text-muted-foreground"/><Input type="date" value={dateFrom} max={dateTo} onChange={e=>setDateFrom(e.target.value)} className="h-8 w-32 border-0 bg-transparent focus-visible:ring-0 text-sm"/><span>—</span><Input type="date" value={dateTo} min={dateFrom} onChange={e=>setDateTo(e.target.value)} className="h-8 w-32 border-0 bg-transparent focus-visible:ring-0 text-sm"/></div>
        <button type="button" onClick={()=>void refetch()} className="g-btn g-btn-ghost" disabled={isFetching}><RefreshCw size={14} className={isFetching?"animate-spin":""}/> Actualizar</button>
        <button type="button" onClick={exportAll} disabled={!report} className="g-btn g-btn-primary"><FileSpreadsheet size={14}/> Exportar Excel</button>
      </div>
    }/>
    {invalidRange && <div className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive">El período seleccionado no es válido.</div>}
    {error && <div className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive">No se pudieron cargar los reportes: {(error as Error).message}</div>}
    {!branchIds.length && <div className="glass rounded-xl p-6 text-center text-muted-foreground">No hay sucursales disponibles para este informe.</div>}
    {isLoading && <div className="glass rounded-xl p-10 text-center text-muted-foreground">Cargando información del negocio…</div>}
    {report && <>
      <div className="grid grid-cols-2 xl:grid-cols-5 gap-3">
        <Kpi label="Ventas netas" value={formatCurrency(report.netSales)} hint="Después de devoluciones; sin propinas"/>
        <Kpi label="Tickets" value={String(report.tickets)} hint="Operaciones completadas"/>
        <Kpi label="Ticket promedio" value={formatCurrency(report.average)}/>
        <Kpi label="Variación vs período anterior" value={report.salesChange == null ? "—" : (report.salesChange > 0 ? "+" : "") + report.salesChange.toFixed(1) + "%"} hint="Comparación con período de igual duración"/>
        <Kpi label="Descuentos" value={formatCurrency(report.discountTotal)} hint="Por artículo + cupón"/>
        <Kpi label="Devoluciones" value={formatCurrency(report.refundTotal)}/>
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList className="h-auto flex-wrap justify-start">
            <TabsTrigger value="overview"><TrendingUp size={14} className="mr-1.5"/>Resumen</TabsTrigger>
            <TabsTrigger value="sales"><Receipt size={14} className="mr-1.5"/>Ventas</TabsTrigger>
            <TabsTrigger value="products"><ShoppingBag size={14} className="mr-1.5"/>Productos</TabsTrigger>
            <TabsTrigger value="cash"><Wallet size={14} className="mr-1.5"/>Caja y pagos</TabsTrigger>
            <TabsTrigger value="inventory"><Boxes size={14} className="mr-1.5"/>Inventario</TabsTrigger>
            <TabsTrigger value="operations"><Users size={14} className="mr-1.5"/>Operaciones</TabsTrigger>
            <TabsTrigger value="audit"><ClipboardList size={14} className="mr-1.5"/>Auditoría</TabsTrigger>
          </TabsList>
          <button type="button" onClick={exportCurrent} className="g-btn g-btn-ghost g-btn-sm"><Download size={13}/> Exportar sección CSV</button>
        </div>
        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Kpi label="Ventas antes de devoluciones" value={formatCurrency(report.salesBeforeReturns)}/>
            <Kpi label="Período anterior" value={formatCurrency(report.previousSalesTotal)}/>
            <Kpi label="Impuestos incluidos" value={formatCurrency(report.taxes)}/>
            <Kpi label="Propinas" value={formatCurrency(report.tips)}/>
            <Kpi label="Gastos registrados" value={formatCurrency(sum(report.expenseRows,"amount"))}/>
          </div>
          <div className="glass rounded-2xl p-4 sm:p-5">
            <div className="font-semibold mb-4">Evolución diaria de ventas</div>
            <div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={salesComparison}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="date"/><YAxis/><Tooltip formatter={(v:any)=>formatCurrency(n(v))}/><Legend/><Bar dataKey="sales" name="Ventas" fill="var(--brand-500)" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer></div>
            <Table rows={salesComparison} columns={[{key:"date",label:"Fecha"},{key:"tickets",label:"Tickets"},{key:"sales",label:"Ventas",money:true},{key:"discounts",label:"Descuentos",money:true}]}/>
          </div>
          {canViewCommercial && <section className="glass rounded-2xl p-4">
            <div className="mb-3"><div className="font-semibold">Oferta pública y pedidos digitales</div><p className="text-xs text-muted-foreground">Actividad registrada durante el mismo período y en las sucursales seleccionadas.</p></div>
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              <Kpi label="Visitas a la oferta pública" value={String(report.publicOfferVisits)} hint="Visitas registradas"/>
              <Kpi label="Pedidos digitales" value={String(report.digitalOrderCount)} hint={`${report.digitalOrdersCompleted} completados según estado`}/>
              <Kpi label="Importe de pedidos digitales" value={formatCurrency(report.digitalOrdersRevenue)} hint="Total bruto registrado"/>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Las visitas y los pedidos se muestran por separado: todavía no se atribuye una venta a una visita concreta ni se calcula una tasa de conversión fiable.</p>
          </section>}
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Rendimiento por sucursal</div><Table rows={selectedBranches} columns={[{key:"name",label:"Sucursal"},{key:"tickets",label:"Tickets"},{key:"sales",label:"Ventas",money:true},{key:"refunds",label:"Devoluciones",money:true}]}/></div>
            <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Canales de venta</div><Table rows={report.byChannel} columns={[{key:"channel",label:"Canal"},{key:"tickets",label:"Tickets"},{key:"sales",label:"Ventas",money:true}]}/></div>
          </div>
        </TabsContent>
        <TabsContent value="sales" className="space-y-4">
          <div className="grid md:grid-cols-2 gap-4">
            <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Medios de pago</div><Table rows={methodRows} columns={[{key:"method",label:"Medio"},{key:"operations",label:"Operaciones"},{key:"amount",label:"Importe",money:true},{key:"references",label:"Con referencia"}]}/></div>
            <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Ventas por empleado</div><Table rows={report.byEmployee} columns={[{key:"employee",label:"Empleado"},{key:"tickets",label:"Tickets"},{key:"sales",label:"Ventas",money:true},{key:"discounts",label:"Descuentos",money:true}]}/></div>
          </div>
          <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Detalle de ventas</div><Table rows={report.saleRows} columns={columns.sales}/></div>
          <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Devoluciones completadas</div><Table rows={report.returnRows} columns={columns.returns}/></div>
        </TabsContent>
        <TabsContent value="products" className="space-y-4">
          <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Ventas por categoría</div><Table rows={report.byCategory} columns={[{key:"category",label:"Categoría"},{key:"units",label:"Unidades"},{key:"revenue",label:"Importe",money:true}]}/></div>
          <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Productos vendidos · catálogo completo del período</div><Table rows={report.byProduct} columns={columns.products}/></div>
          <div className="text-xs text-muted-foreground">El margen no se calcula aquí: el costo actual del catálogo no representa necesariamente el costo histórico de cada venta. No se presenta una rentabilidad ficticia.</div>
        </TabsContent>
        <TabsContent value="cash" className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Kpi label="Turnos" value={String(report.cashRows.length)}/><Kpi label="Turnos abiertos" value={String(report.sessionsOpen)}/>
            <Kpi label="Diferencia acumulada" value={formatCurrency(report.cashVariance)}/><Kpi label="Entradas / salidas" value={formatCurrency(sum(report.cashRows,"cashIn")-sum(report.cashRows,"cashOut"))}/>
          </div>
          <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Arqueos y turnos de caja</div><Table rows={report.cashRows} columns={columns.cash}/></div>
          <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Movimientos de caja</div><Table rows={report.cashMovementRows} columns={columns.cashMovements}/></div>
          <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Pagos y referencias</div><Table rows={report.paymentRows} columns={columns.payments}/></div>
          <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Gastos registrados</div><Table rows={report.expenseRows} columns={columns.expenses}/></div>
        </TabsContent>
        <TabsContent value="inventory" className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Kpi label="Valor al costo actual" value={formatCurrency(report.inventoryValue)} hint="Existencia × costo actual"/>
            <Kpi label="Productos bajo mínimo / agotados" value={String(report.stockLow.length)}/>
            <Kpi label="Pérdidas con impacto registrado" value={formatCurrency(report.inventoryLoss)}/>
            <Kpi label="Movimientos con impacto" value={String(report.inventoryLossCount)}/>
          </div>
          <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Existencias por sucursal y centro</div><Table rows={report.stockRows} columns={columns.inventory}/></div>
          <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Productos con existencia y sin ventas en el período</div><Table rows={report.noSalesRows} columns={columns.inventory}/></div>
          <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Kardex · movimientos de inventario</div><Table rows={report.movementRows} columns={columns.movements}/></div>
          <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Transferencias entre sucursales</div><Table rows={report.transferRows} columns={[{key:"date",label:"Fecha",date:true},{key:"from",label:"Origen"},{key:"to",label:"Destino"},{key:"product",label:"Producto"},{key:"sku",label:"SKU"},{key:"quantity",label:"Cantidad"},{key:"reason",label:"Motivo"}]}/></div>
        </TabsContent>
        <TabsContent value="operations" className="space-y-4">
          <div className="grid md:grid-cols-2 gap-4">
            <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Gastos por categoría</div><Table rows={report.expenseRows} columns={columns.expenses}/></div>
            <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Ventas anuladas</div><Table rows={report.cancelledRows} columns={[{key:"date",label:"Fecha",date:true},{key:"ticket",label:"Ticket"},{key:"branch",label:"Sucursal"},{key:"employee",label:"Empleado"},{key:"total",label:"Importe",money:true},{key:"notes",label:"Motivo / notas"}]}/></div>
            <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Descuentos y devoluciones</div><Kpi label="Descuentos concedidos" value={formatCurrency(report.discountTotal)}/><div className="mt-3"><Kpi label="Devoluciones completadas" value={formatCurrency(report.refundTotal)}/></div></div>
          </div>
          <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Actividad operativa · movimientos de inventario</div><Table rows={report.movementRows} columns={columns.movements}/></div>
        </TabsContent>
        <TabsContent value="audit" className="space-y-4">
          <div className="glass rounded-2xl p-4"><div className="font-semibold mb-3">Registro de auditoría del período</div><Table rows={report.auditRows} columns={columns.audit}/><p className="mt-3 text-xs text-muted-foreground">La auditoría muestra los eventos persistidos en audit_logs. No sustituye el historial transaccional de ventas, caja ni inventario, que se consulta en sus secciones respectivas.</p></div>
        </TabsContent>
      </Tabs>
    </>}
  </div>;
}
