import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenantContext } from "@/hooks/useTenantContext";
import { useAuth } from "@/hooks/useAuth";
import { useOpenSession } from "@/hooks/useOpenSession";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MetricCard } from "@/components/shared/MetricCard";
import { formatCurrency, formatDateTime, formatDateOnly, formatTime } from "@/lib/format";
import { toast } from "sonner";
import {
  LockOpen, LockKeyhole, ArrowDownToLine, ArrowUpFromLine,
  Banknote, CreditCard, Smartphone, QrCode, TrendingUp, Wallet,
} from "lucide-react";
import { PendingTableOrders } from "./PendingTableOrders";
import { cn } from "@/lib/utils";

export default function Cash() {
  const { tenantId, branchId, branches, hasRole } = useTenantContext();
  const isRetailBranch = branches.find((b) => b.id === branchId)?.branch_type === "retail";
  const { user } = useAuth();
  const qc = useQueryClient();
  const [openAmount, setOpenAmount] = useState("0");
  const [closeOpen, setCloseOpen] = useState(false);
  const [moveDialog, setMoveDialog] = useState<null | "in" | "out">(null);
  const [counts, setCounts] = useState({ cash: "", card: "", transfer: "", qr: "", enzona: "" });

  const { data: session } = useOpenSession(branchId);
  const canViewDifferences = hasRole("owner", "admin");

  const { data: history } = useQuery({
    queryKey: ["cash-history", branchId],
    enabled: !!branchId,
    queryFn: async () =>
      (await supabase.from("cash_sessions").select("*")
        .eq("branch_id", branchId!).order("opened_at", { ascending: false }).limit(20)).data ?? [],
  });

  const { data: movements } = useQuery({
    queryKey: ["cash-movements", session?.id],
    enabled: !!session?.id,
    queryFn: async () =>
      (await supabase.from("cash_movements").select("*")
        .eq("session_id", session!.id).order("created_at", { ascending: false })).data ?? [],
  });

  const expectedCash = session
    ? Number(session.opening_amount) + Number(session.total_cash) + Number(session.total_in) - Number(session.total_out)
    : 0;

  const expectedTotal = session
    ? expectedCash + Number(session.total_card) + Number(session.total_transfer) + Number(session.total_qr) + Number((session as any).total_enzona ?? 0)
    : 0;

  const expectedByMethod = {
    cash: expectedCash,
    card: Number(session?.total_card ?? 0),
    transfer: Number(session?.total_transfer ?? 0),
    qr: Number(session?.total_qr ?? 0),
    enzona: Number((session as any)?.total_enzona ?? 0),
  };
  const countedByMethod = {
    cash: Number(counts.cash || 0),
    card: Number(counts.card || 0),
    transfer: Number(counts.transfer || 0),
    qr: Number(counts.qr || 0),
    enzona: Number(counts.enzona || 0),
  };
  const methodLabels: Record<keyof typeof expectedByMethod, string> = {
    cash: "Efectivo", card: "Tarjeta", transfer: "Transferencia", qr: "QR", enzona: "EnZona",
  };
  const discrepancies = (Object.keys(expectedByMethod) as Array<keyof typeof expectedByMethod>)
    .map((method) => ({
      method,
      label: methodLabels[method],
      expected: expectedByMethod[method],
      counted: countedByMethod[method],
      difference: Math.round((countedByMethod[method] - expectedByMethod[method]) * 100) / 100,
    }))
    .filter((item) => item.difference !== 0);
  const canCloseWithoutDifference = !!session && discrepancies.length === 0;

  const openSession = async () => {
    if (!tenantId || !branchId || !user) return;
    let registerId: string | undefined;
    if (isRetailBranch) {
      const { data: register, error: registerError } = await supabase
        .from("cash_registers")
        .select("id")
        .eq("tenant_id", tenantId)
        .eq("branch_id", branchId)
        .eq("status", "active")
        .limit(1)
        .maybeSingle();
      if (registerError) { toast.error(registerError.message); return; }
      if (!register) { toast.error("No hay una caja registradora activa en esta sucursal"); return; }
      registerId = register.id;
    }
    const { error } = await supabase.rpc("open_cash_session" as any, {
      _tenant_id: tenantId,
      _branch_id: branchId,
      _opening_amount: Number(openAmount),
      ...(registerId ? { _register_id: registerId } : {}),
    });
    if (error) toast.error(error.message);
    else { toast.success("Caja abierta"); qc.invalidateQueries(); }
  };

  const closeSession = async () => {
    if (!session) return;
    if (discrepancies.length > 0) {
      toast.error("No se puede cerrar la caja: debes cuadrar cada medio de pago");
      return;
    }
    const { error } = await supabase.rpc("close_cash_session_v2" as any, {
      _session_id: session.id,
      _counted_amount: Number(counts.cash || 0),
      _notes: null,
      _counted_card: Number(counts.card || 0),
      _counted_transfer: Number(counts.transfer || 0),
      _counted_qr: Number(counts.qr || 0),
      _counted_enzona: Number(counts.enzona || 0),
    } as any);
    if (error) toast.error(error.message);
    else {
      toast.success("Caja cerrada exitosamente");
      setCloseOpen(false);
      setCounts({ cash: "", card: "", transfer: "", qr: "", enzona: "" });
      qc.invalidateQueries();
    }
  };

  return (
    <div className="p-6 space-y-6">
      {/* Page header */}
      <div className="flex items-start justify-between gap-4">
        <div className="g-page-hd">
          <div className="g-page-hd-eyebrow">OPERACIÓN · CAJA</div>
          <div className="h-display g-page-title">Caja</div>
          <div className="g-page-hd-meta">Apertura, cierre, arqueo y movimientos de efectivo</div>
        </div>
        {session && (
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" className="g-btn g-btn-ghost" onClick={() => setMoveDialog("in")}>
              <ArrowDownToLine size={16} className="mr-1" />Ingreso
            </button>
            <button type="button" className="g-btn g-btn-ghost" onClick={() => setMoveDialog("out")}>
              <ArrowUpFromLine size={16} className="mr-1" />Egreso
            </button>
            <button
              type="button"
              className="g-btn g-btn-primary"
              onClick={() => { setCounts({ cash: "", card: "", transfer: "", qr: "", enzona: "" }); setCloseOpen(true); }}
            >
              <LockKeyhole size={16} className="mr-1" />Cerrar caja
            </button>
          </div>
        )}
      </div>

      <Tabs defaultValue="current">
        <TabsList>
          <TabsTrigger value="current">Caja actual</TabsTrigger>
          <TabsTrigger value="history">Historial de cierres</TabsTrigger>
        </TabsList>

        {/* ── Current session tab ── */}
        <TabsContent value="current" className="mt-4 space-y-4">
          {!session ? (
            <div className="glass rounded-2xl p-8 max-w-md">
              <div className="flex items-center gap-4 mb-6">
                <div className="orb orb-lg">
                  <LockKeyhole size={26} />
                </div>
                <div>
                  <div className="h-display-sm">Caja cerrada</div>
                  <div className="g-page-hd-meta">Abre caja para empezar a vender</div>
                </div>
              </div>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label className="h-label">Monto inicial en efectivo</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      value={openAmount}
                      onChange={(e) => setOpenAmount(e.target.value)}
                      className="h-14 min-w-0 flex-1 text-2xl font-black tabular-nums border-2 focus:border-primary"
                    />
                    <span className="shrink-0 text-xs font-bold g-prefix-muted">CUP</span>
                  </div>
                </div>
                <button type="button" className="g-btn g-btn-primary g-btn-touch w-full" onClick={openSession}>
                  <LockOpen size={20} className="mr-2" />Abrir caja ahora
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* KPI metrics */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                <MetricCard icon={Wallet} label="Apertura" value={formatCurrency(Number(session.opening_amount))} />
                <MetricCard icon={Banknote} label="Efectivo" value={formatCurrency(Number(session.total_cash))} />
                <MetricCard icon={CreditCard} label="Tarjeta" value={formatCurrency(Number(session.total_card))} />
                <MetricCard icon={Smartphone} label="Transfer." value={formatCurrency(Number(session.total_transfer))} />
                <MetricCard icon={Wallet} label="EnZona · API" value={formatCurrency(Number((session as any).total_enzona ?? 0))} />
                {Number(session.total_qr) > 0 && <MetricCard icon={QrCode} label="QR histórico" value={formatCurrency(Number(session.total_qr))} />}
                <MetricCard
                  icon={TrendingUp}
                  label={canViewDifferences ? "Total esperado" : "Arqueo"}
                  value={canViewDifferences ? formatCurrency(expectedTotal) : "Ciego"}
                  accent
                />
              </div>

              {tenantId && branchId && !isRetailBranch && (
                <PendingTableOrders tenantId={tenantId} branchId={branchId} />
              )}

              {/* Movements + summary */}
              <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] gap-6">
                {/* Movements table */}
                <div className="glass rounded-2xl overflow-hidden">
                  <div className="g-cash-sect-hd">
                    <ArrowDownToLine size={16} className="g-icon-brand" />
                    <div>
                      <div className="g-cash-sect-eyebrow">CAJA ACTIVA</div>
                      <div className="g-cash-sect-title">Movimientos manuales</div>
                    </div>
                  </div>

                  <div className="g-cash-mov-head">
                    <span>Hora</span>
                    <span>Tipo</span>
                    <span className="text-right">Monto</span>
                    <span>Motivo</span>
                  </div>

                  {(movements ?? []).length === 0 ? (
                    <div className="py-12 text-center g-page-hd-meta">
                      Sin ingresos o egresos manuales en esta sesión
                    </div>
                  ) : (
                    (movements ?? []).map((m: any) => (
                      <div key={m.id} className="g-cash-mov-row">
                        <span className="g-cash-mov-time">
                          {formatTime(m.created_at)}
                        </span>
                        <span>
                          <span className={m.type === "in" ? "g-pill g-pill-ok" : "g-pill g-pill-bad"}>
                            {m.type === "in" ? "Ingreso" : "Egreso"}
                          </span>
                        </span>
                        <span className="g-cash-mov-amount">{formatCurrency(Number(m.amount))}</span>
                        <span className="g-cash-mov-reason">{m.reason ?? "—"}</span>
                      </div>
                    ))
                  )}
                </div>

                {/* Summary card */}
                <div className="glass rounded-2xl p-5">
                  <div className="h-label-caps mb-4">
                    Resumen de ventas
                  </div>
                  <div className="g-cash-summary">
                    <div className="g-cash-summary-row">
                      <span>Ventas presenciales</span>
                      <span className="g-cash-summary-val">
                        {formatCurrency(Number(session.total_cash) + Number(session.total_card) + Number(session.total_transfer) + Number(session.total_qr) + Number((session as any).total_enzona ?? 0))}
                      </span>
                    </div>
                    <div className="g-cash-summary-row">
                      <span>Ingresos caja</span>
                      <span className="g-cash-summary-val g-cash-summary-ok">
                        +{formatCurrency(Number(session.total_in))}
                      </span>
                    </div>
                    <div className="g-cash-summary-row">
                      <span>Egresos caja</span>
                      <span className="g-cash-summary-val g-cash-summary-bad">
                        -{formatCurrency(Number(session.total_out))}
                      </span>
                    </div>
                    <div className="g-cash-summary-total">
                      <span>{canViewDifferences ? "Saldo Final" : "Saldo"}</span>
                      <span className="g-cash-summary-total-val">
                        {canViewDifferences ? formatCurrency(expectedTotal) : "Ciego"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </TabsContent>

        {/* ── History tab ── */}
        <TabsContent value="history" className="mt-4">
          <div className="glass rounded-2xl overflow-hidden">
            <div className="g-cash-hist-head">
              <span>Apertura / Cierre</span>
              <span>Responsable</span>
              <span className="text-right">Esperado</span>
              <span className="text-right">Contado</span>
              <span className="text-right">Diferencia</span>
            </div>

            {(history ?? []).map((s: any) => {
              const diff = Number(s.difference);
              const diffClass = diff < 0
                ? "g-cash-hist-diff-bad"
                : diff > 0
                  ? "g-cash-hist-diff-ok"
                  : "g-cash-hist-diff-neu";

              return (
                <div key={s.id} className="g-cash-hist-row">
                  <div>
                    <div className="g-cash-hist-date-main">{formatDateOnly(s.opened_at)}</div>
                    <div className="g-cash-hist-date-time">
                      {formatTime(s.opened_at)} — {s.closed_at ? formatTime(s.closed_at) : "Abierta"}
                    </div>
                  </div>
                  <span className="g-cash-hist-dim">—</span>
                  <span className="g-cash-hist-num">
                    {canViewDifferences && s.expected_amount ? formatCurrency(Number(s.expected_amount)) : "Restringido"}
                  </span>
                  <span className="g-cash-hist-num">
                    {s.closing_amount ? formatCurrency(Number(s.closing_amount)) : "—"}
                  </span>
                  <span className={cn(diffClass)}>
                    {canViewDifferences && s.difference
                      ? (diff > 0 ? "+" : "") + formatCurrency(diff)
                      : "Restringido"}
                  </span>
                </div>
              );
            })}
          </div>
        </TabsContent>
      </Tabs>

      {/* Close session dialog */}
      <Dialog open={closeOpen} onOpenChange={setCloseOpen}>
        <DialogContent className="max-w-md p-0 gap-0 overflow-hidden">
          <DialogHeader className="px-6 py-4 border-b bg-muted/20">
            <DialogTitle className="flex items-center gap-2">
              <LockKeyhole className="h-5 w-5 text-primary" /> Auditoría de Cierre de Caja
            </DialogTitle>
          </DialogHeader>
          <div className="p-6 space-y-6">
            <div className="space-y-1.5">
              <Label className="text-[10px] font-black uppercase tracking-widest">Efectivo Contado</Label>
              <Input
                type="number"
                value={counts.cash}
                onChange={(e) => setCounts({ ...counts, cash: e.target.value })}
                className="font-bold tabular-nums"
              />
            </div>
            <div className="space-y-3 border-t pt-4">
              <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Otros medios de pago</Label>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="text-[10px] flex items-center gap-1"><CreditCard className="h-3 w-3" /> Tarjeta</div>
                  <Input type="number" value={counts.card} onChange={(e) => setCounts({ ...counts, card: e.target.value })} className="h-8 text-sm" />
                </div>
                <div className="space-y-1">
                  <div className="text-[10px] flex items-center gap-1"><Smartphone className="h-3 w-3" /> Transferencia</div>
                  <Input type="number" value={counts.transfer} onChange={(e) => setCounts({ ...counts, transfer: e.target.value })} className="h-8 text-sm" />
                </div>
                <div className="space-y-1">
                  <div className="text-[10px] flex items-center gap-1"><Wallet className="h-3 w-3" /> EnZona · API</div>
                  <Input type="number" value={counts.enzona} onChange={(e) => setCounts({ ...counts, enzona: e.target.value })} className="h-8 text-sm" />
                </div>
                {Number(session?.total_qr ?? 0) > 0 && <div className="space-y-1">
                  <div className="text-[10px] flex items-center gap-1"><QrCode className="h-3 w-3" /> QR histórico (solo este turno)</div>
                  <Input type="number" value={counts.qr} onChange={(e) => setCounts({ ...counts, qr: e.target.value })} className="h-8 text-sm" />
                </div>}
              </div>
            </div>
            <div className={cn("p-4 rounded-xl border text-sm", discrepancies.length ? "border-destructive/40 bg-destructive/5" : "border-emerald-500/30 bg-emerald-500/5")}>
              <div className="font-semibold mb-2">
                {discrepancies.length ? "La caja todavía no cuadra" : "Caja cuadrada"}
              </div>
              {discrepancies.length ? (
                <div className="space-y-1">
                  {discrepancies.map((item) => (
                    <div key={item.method} className="flex justify-between gap-3">
                      <span>{item.label}: contado {formatCurrency(item.counted)} / esperado {formatCurrency(item.expected)}</span>
                      <strong className="shrink-0">{item.difference > 0 ? "+" : ""}{formatCurrency(item.difference)}</strong>
                    </div>
                  ))}
                  <p className="text-xs text-muted-foreground pt-2">Corrige los importes de cada medio de pago para habilitar el cierre. Los sobrantes no compensan faltantes de otro medio.</p>
                </div>
              ) : (
                <p className="text-muted-foreground">Todos los medios de pago coinciden con los importes registrados.</p>
              )}
            </div>
            <button type="button" className="g-btn g-btn-primary g-btn-touch w-full disabled:opacity-50 disabled:cursor-not-allowed" onClick={closeSession} disabled={!canCloseWithoutDifference}>
              Finalizar Cierre de Turno
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Cash movement dialog */}
      <CashMovementDialog
        open={moveDialog !== null}
        type={moveDialog ?? "in"}
        sessionId={session?.id ?? null}
        onClose={() => { setMoveDialog(null); qc.invalidateQueries(); }}
      />
    </div>
  );
}

function CashMovementDialog({
  open, type, sessionId, onClose,
}: {
  open: boolean;
  type: "in" | "out";
  sessionId: string | null;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!sessionId) return;
    setSaving(true);
    const { error } = await supabase.rpc("add_cash_movement", {
      _session_id: sessionId, _type: type, _amount: Number(amount), _reason: reason || null,
    });
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(type === "in" ? "Ingreso registrado" : "Egreso registrado");
    setAmount(""); setReason("");
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {type === "in" ? "Registrar ingreso de efectivo" : "Registrar egreso de efectivo"}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Monto</Label>
            <Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-12 text-lg" />
          </div>
          <div className="space-y-1.5">
            <Label>Motivo</Label>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={type === "in" ? "Ej. Fondo extra" : "Ej. Pago a proveedor"}
            />
          </div>
          <button
            type="button"
            className="g-btn g-btn-primary g-btn-touch w-full"
            disabled={saving || !amount}
            onClick={submit}
          >
            Registrar
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
