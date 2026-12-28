import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/format";
import { Banknote, CreditCard, Smartphone, QrCode, Loader2, Heart, Tag, ChevronDown, Wallet } from "lucide-react";
import { NumPad } from "./NumPad";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export type PayMethod = "cash" | "card" | "transfer" | "qr" | "enzona";
export interface PaymentLine { method: PayMethod; amount: number; reference: string | null }

interface PaymentDialogProps {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  total: number;
  tenantId?: string | null;
  submitting: boolean;
  branchId?: string | null;
  onEnZonaStart: (args: { idempotencyKey: string; tip: number; couponCode?: string; discount: number }) => Promise<{ id: string; transaction_uuid: string; confirmation_url: string | null; status: string; amount: number; message?: string; sale_id?: string }>;
  onEnZonaStatus: (intentId: string) => Promise<{ status: string; sale_id?: string; message?: string; intent?: { id: string; transaction_uuid: string; confirmation_url: string | null; status: string; amount: number; sale_id?: string | null; expires_at?: string } }>;
  onEnZonaCancel: (intentId: string) => Promise<void>;
  onConfirm: (payments: PaymentLine[], cashReceived: number, tip: number, couponCode?: string, discount?: number, precreatedSaleId?: string) => Promise<void> | void;
}

const METHODS = [
  { id: "cash" as const, label: "Efectivo", icon: Banknote },
  { id: "card" as const, label: "Tarjeta", icon: CreditCard },
  { id: "transfer" as const, label: "Transferencia", icon: Smartphone },
  { id: "qr" as const, label: "EnZona QR (manual)", icon: QrCode },
  { id: "enzona" as const, label: "EnZona integrado", icon: Wallet },
];

const TIP_SUGGESTIONS = [
  { label: "0%", value: 0 },
  { label: "5%", percent: 0.05 },
  { label: "10%", percent: 0.1 },
  { label: "15%", percent: 0.15 },
];
const SHORTCUTS = [5000, 10000, 20000, 50000];

export function PaymentDialog({ open, onOpenChange, total, tenantId, branchId, submitting, onEnZonaStart, onEnZonaStatus, onEnZonaCancel, onConfirm }: PaymentDialogProps) {
  const [method, setMethod] = useState<PayMethod>("cash");
  const [mixed, setMixed] = useState(false);
  const [tendered, setTendered] = useState("");
  const [cashPart, setCashPart] = useState("0");
  const [transferPart, setTransferPart] = useState("0");
  const [transferReference, setTransferReference] = useState("");
  const [cashReceived, setCashReceived] = useState("0");
  const [tip, setTip] = useState(0);
  const [coupon, setCoupon] = useState("");
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [validatingCoupon, setValidatingCoupon] = useState(false);
  const [enzonaIntent, setEnzonaIntent] = useState<{ id: string; transaction_uuid: string; confirmation_url: string | null; status: string; amount: number; message?: string; sale_id?: string | null } | null>(null);
  const [enzonaBusy, setEnzonaBusy] = useState(false);
  const [enzonaIdempotencyKey, setEnzonaIdempotencyKey] = useState(() => String(Date.now() * 1000 + Math.floor(Math.random() * 1000)));
  const callbacksRef = useRef({ onEnZonaStatus, onEnZonaCancel, onConfirm, grandTotal: 0, tip: 0, coupon: "", couponDiscount: 0 });

  useEffect(() => {
    if (!open) return;
    setMethod("cash");
    setMixed(false);
    setTendered(String(Math.round(total)));
    setCashPart("0");
    setTransferPart("0");
    setTransferReference("");
    setCashReceived(String(Math.round(total)));
    setTip(0);
    setCoupon("");
    setCouponDiscount(0);
    setEnzonaIntent(null);
    setEnzonaBusy(false);
    setEnzonaIdempotencyKey(String(Date.now() * 1000 + Math.floor(Math.random() * 1000)));
  }, [open, total]);

  const { data: enzonaEnabled = false } = useQuery({
    queryKey: ["enzona-pos-availability", tenantId, branchId],
    enabled: open && !!tenantId && !!branchId,
    staleTime: 30000,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("enzona-payment", {
        body: { action: "availability", tenant_id: tenantId, branch_id: branchId },
      });
      if (error) return false;
      return data?.enabled === true;
    },
  });

  const tenderedNum = Math.max(0, Number(tendered) || 0);
  const discountedTotal = Math.max(0, total - couponDiscount);
  const grandTotal = discountedTotal + tip;
  const cashPartNum = Math.max(0, Number(cashPart) || 0);
  const transferPartNum = Math.max(0, Number(transferPart) || 0);
  const cashReceivedNum = Math.max(0, Number(cashReceived) || 0);
  const splitTotal = cashPartNum + transferPartNum;
  const splitValid = Math.abs(splitTotal - grandTotal) <= 0.01;
  const transferRequired = mixed ? transferPartNum > 0 : method === "transfer";
  const hasTransferReference = transferReference.trim().length > 0;
  const canConfirm = mixed
    ? splitValid && cashReceivedNum >= cashPartNum && splitTotal > 0 && (!transferRequired || hasTransferReference)
    : grandTotal >= 0 && (method !== "cash" || tenderedNum >= grandTotal) && (!transferRequired || hasTransferReference) && (method !== "enzona" || grandTotal > 0);
  const insufficient = !canConfirm;
  const change = mixed
    ? Math.max(0, cashReceivedNum - cashPartNum)
    : method === "cash" ? Math.max(0, tenderedNum - grandTotal) : 0;

  useEffect(() => {
    if (!mixed && method !== "cash") setTendered(String(Math.round(grandTotal)));
  }, [grandTotal, method, mixed]);

  callbacksRef.current = { onEnZonaStatus, onEnZonaCancel, onConfirm, grandTotal, tip, coupon, couponDiscount };
  const storageKey = tenantId && branchId ? `baryka:enzona:pending:${tenantId}:${branchId}` : null;

  useEffect(() => {
    if (!open || !storageKey || enzonaIntent) return;
    const pendingIntentId = localStorage.getItem(storageKey);
    if (!pendingIntentId) return;
    let active = true;
    const recover = async () => {
      try {
        const result = await callbacksRef.current.onEnZonaStatus(pendingIntentId);
        if (!active) return;
        const recovered = result.intent;
        setEnzonaIntent(recovered ?? {
          id: pendingIntentId, transaction_uuid: "", confirmation_url: null,
          status: result.status || "processing", amount: 0, message: result.message,
        });
        if (result.status === "completed" && result.sale_id && recovered) {
          setEnzonaBusy(true);
          try {
            await callbacksRef.current.onConfirm(
              [{ method: "enzona", amount: recovered.amount, reference: `ENZONA:${recovered.transaction_uuid}` }],
              0,
              callbacksRef.current.tip,
              callbacksRef.current.couponDiscount > 0 ? callbacksRef.current.coupon.trim().toUpperCase() : undefined,
              callbacksRef.current.couponDiscount,
              result.sale_id
            );
            localStorage.removeItem(storageKey);
          } finally {
            setEnzonaBusy(false);
          }
        } else if (["cancelled", "failed", "expired"].includes(result.status)) {
          localStorage.removeItem(storageKey);
        }
      } catch (error: any) {
        if (active) {
          setEnzonaIntent({
            id: pendingIntentId, transaction_uuid: "", confirmation_url: null,
            status: "processing", amount: 0,
            message: "No se pudo consultar el intento guardado; se reintentará automáticamente.",
          });
          toast.warning("Hay un cobro EnZona pendiente. No vuelvas a cobrarlo; se reintentará consultar.");
        }
      }
    };
    void recover();
    return () => { active = false; };
  }, [open, storageKey, enzonaIntent?.id]);

  useEffect(() => {
    if (!open || !enzonaIntent || ["completed", "cancelled", "failed", "expired"].includes(enzonaIntent.status)) return;
    let active = true;
    let checking = false;
    let completedHandled = false;
    const check = async () => {
      if (!active || checking || completedHandled) return;
      checking = true;
      try {
        const result = await callbacksRef.current.onEnZonaStatus(enzonaIntent.id);
        if (!active) return;
        setEnzonaIntent(current => current ? { ...current, ...(result.intent ?? {}), status: result.status, message: result.message } : current);
        if (["cancelled", "failed", "expired"].includes(result.status) && storageKey) {
          localStorage.removeItem(storageKey);
        }
        if (result.status === "completed" && result.sale_id) {
          completedHandled = true;
          setEnzonaBusy(true);
          try {
            await callbacksRef.current.onConfirm(
              [{ method: "enzona", amount: enzonaIntent.amount, reference: `ENZONA:${enzonaIntent.transaction_uuid}` }],
              0,
              callbacksRef.current.tip,
              callbacksRef.current.couponDiscount > 0 ? callbacksRef.current.coupon.trim().toUpperCase() : undefined,
              callbacksRef.current.couponDiscount,
              result.sale_id
            );
            if (storageKey) localStorage.removeItem(storageKey);
          } finally {
            setEnzonaBusy(false);
          }
        }
      } catch (error: any) {
        if (active) setEnzonaIntent(current => current ? { ...current, message: error?.message ?? "No se pudo consultar el estado; se reintentará." } : current);
      } finally {
        checking = false;
      }
    };
    void check();
    const timer = window.setInterval(check, enzonaIntent.status === "reconciliation_required" ? 10000 : 3000);
    return () => { active = false; window.clearInterval(timer); };
  }, [open, storageKey, enzonaIntent?.id, enzonaIntent?.status, enzonaIntent?.transaction_uuid, enzonaIntent?.amount]);

  const handleTipPercent = (p: number) => setTip(Math.round(discountedTotal * p));

  const toggleMixed = (enabled: boolean) => {
    setMixed(enabled);
    if (enabled) {
      const cash = Math.floor(grandTotal / 2);
      setCashPart(String(cash));
      setTransferPart(String(grandTotal - cash));
      setCashReceived(String(cash));
    }
  };

  const applyCoupon = async () => {
    const code = coupon.trim().toUpperCase();
    if (!code) { setCouponDiscount(0); return; }
    if (!tenantId) return toast.error("No hay negocio activo para validar el cupón");
    setValidatingCoupon(true);
    try {
      const { data, error } = await supabase.from("discount_codes" as any)
        .select("code, discount_type, discount_value, starts_at, expires_at, max_uses, current_uses, is_active")
        .eq("tenant_id", tenantId).eq("code", code).eq("is_active", true).maybeSingle();
      if (error) throw error;
      const now = Date.now();
      if (!data || new Date(data.starts_at).getTime() > now || (data.expires_at && new Date(data.expires_at).getTime() < now)) {
        setCouponDiscount(0); return toast.error("Cupón inválido o vencido");
      }
      if (data.max_uses != null && Number(data.current_uses) >= Number(data.max_uses)) {
        setCouponDiscount(0); return toast.error("Cupón sin usos disponibles");
      }
      const rawDiscount = data.discount_type === "percentage"
        ? total * (Number(data.discount_value) / 100) : Number(data.discount_value);
      const discount = Math.min(total, Math.max(0, Math.round(rawDiscount)));
      setCouponDiscount(discount);
      toast.success("Cupón aplicado · -" + formatCurrency(discount));
    } catch (e: any) {
      toast.error(e.message ?? "No se pudo validar el cupón");
    } finally { setValidatingCoupon(false); }
  };

  const confirmPayment = async () => {
    if (method === "enzona") {
      setEnzonaBusy(true);
      try {
        const intent = await onEnZonaStart({
          idempotencyKey: enzonaIdempotencyKey,
          tip,
          couponCode: couponDiscount > 0 ? coupon.trim().toUpperCase() : undefined,
          discount: couponDiscount,
        });
        setEnzonaIntent(intent);
        if (storageKey) localStorage.setItem(storageKey, intent.id);
        if (intent.status === "completed" && intent.sale_id) {
          await onConfirm(
            [{ method: "enzona", amount: intent.amount, reference: `ENZONA:${intent.transaction_uuid}` }],
            0, tip, couponDiscount > 0 ? coupon.trim().toUpperCase() : undefined, couponDiscount, intent.sale_id
          );
          if (storageKey) localStorage.removeItem(storageKey);
        }
      } catch (error: any) {
        toast.error(error?.message ?? "No se pudo iniciar el pago EnZona");
      } finally {
        setEnzonaBusy(false);
      }
      return;
    }
    const payments: PaymentLine[] = mixed
      ? [
          ...(cashPartNum > 0 ? [{ method: "cash" as const, amount: cashPartNum, reference: null }] : []),
          ...(transferPartNum > 0 ? [{ method: "transfer" as const, amount: transferPartNum, reference: transferReference.trim() }] : []),
        ]
      : [{ method, amount: grandTotal, reference: method === "transfer" ? transferReference.trim() : null }];
    void onConfirm(payments, mixed ? cashReceivedNum : tenderedNum, tip,
      couponDiscount > 0 ? coupon.trim().toUpperCase() : undefined, couponDiscount);
  };

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && enzonaIntent && !["cancelled", "failed", "expired"].includes(enzonaIntent.status)) {
      toast.warning("Hay un pago EnZona pendiente. Cancélalo o espera su confirmación antes de cerrar.");
      return;
    }
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="flex w-[calc(100vw-0.5rem)] max-w-3xl h-[min(92dvh,760px)] max-h-[calc(100dvh-0.5rem)] flex-col gap-0 overflow-hidden p-0 sm:rounded-xl">
        <DialogHeader className="shrink-0 border-b border-[var(--g-hairline)] px-4 pb-3 pt-3 text-left sm:px-6 sm:pt-4">
          <DialogTitle className="flex items-center justify-between gap-3 pr-7">
            <span className="h-display text-lg sm:text-xl">Cobrar venta</span>
            <div className="shrink-0 text-right">
              <div className="h-meta">Total a pagar</div>
              <div className="h-num text-2xl text-brand-600 sm:text-3xl">{formatCurrency(enzonaIntent?.amount ?? grandTotal)}</div>
            </div>
          </DialogTitle>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto overscroll-contain md:grid-cols-[minmax(0,1fr)_300px] md:overflow-hidden">
          <div className="order-1 min-w-0 space-y-4 p-3 sm:space-y-5 sm:p-5 md:overflow-y-auto">
            {enzonaIntent && (
              <section className="flex flex-col items-center gap-3 rounded-xl border border-[var(--brand-600)]/30 bg-[var(--brand-600)]/5 p-4 text-center">
                <div className="flex items-center gap-2 font-bold"><Wallet className="h-5 w-5" /> Pago EnZona</div>
                <div className="text-sm text-muted-foreground">
                  {enzonaIntent.status === "completed" ? "Pago confirmado. Registrando la venta…"
                    : enzonaIntent.status === "reconciliation_required" ? "El pago fue completado por EnZona. BARYKA está recuperando el registro de la venta. No vuelvas a cobrar."
                    : enzonaIntent.status === "failed" ? "EnZona rechazó el pago."
                    : enzonaIntent.status === "cancelled" ? "El pago fue cancelado."
                    : "Esperando la confirmación del cliente en EnZona…"}
                </div>
                {enzonaIntent.confirmation_url && <QRCodeSVG value={enzonaIntent.confirmation_url} size={184} level="M" includeMargin />}
                {enzonaIntent.confirmation_url && <button type="button" className="g-btn g-btn-primary" onClick={() => window.open(enzonaIntent.confirmation_url!, "_blank", "noopener,noreferrer")}>Abrir pago en EnZona</button>}
                <div className="text-xs text-muted-foreground">Referencia: {enzonaIntent.transaction_uuid || enzonaIntent.id}</div>
                {enzonaIntent.message && <div className="text-xs text-muted-foreground">{enzonaIntent.message}</div>}
                {["pending", "confirmed", "processing", "reconciliation_required"].includes(enzonaIntent.status) && <div className="flex items-center gap-2 text-xs"><Loader2 className="h-4 w-4 animate-spin" /> Consultando estado automáticamente</div>}
                {enzonaIntent.status === "pending" && <button type="button" className="g-btn g-btn-ghost" disabled={enzonaBusy} onClick={async () => {
                  setEnzonaBusy(true);
                  try { await onEnZonaCancel(enzonaIntent.id); if (storageKey) localStorage.removeItem(storageKey); setEnzonaIntent(current => current ? { ...current, status: "cancelled" } : current); }
                  catch (e: any) { toast.error(e?.message ?? "No se pudo cancelar el pago"); }
                  finally { setEnzonaBusy(false); }
                }}>Cancelar intento</button>}
              </section>
            )}
            <section className={cn("space-y-2.5", enzonaIntent && "hidden")}>
              <div className="h-label uppercase tracking-widest">Método de pago</div>
              <div className={cn("grid grid-cols-2 gap-2", enzonaEnabled ? "sm:grid-cols-5" : "sm:grid-cols-4")}>
                {METHODS.filter(m => m.id !== "enzona" || enzonaEnabled).map(m => {
                  const active = !mixed && method === m.id;
                  return (
                    <button key={m.id} type="button" disabled={mixed || !!enzonaIntent || (m.id === "enzona" && !enzonaEnabled)}
                      onClick={() => {
                        setMethod(m.id);
                        setMixed(false);
                        setTendered(String(Math.ceil(grandTotal)));
                        setCashReceived(String(Math.ceil(grandTotal)));
                      }}
                      className={cn("flex min-h-14 flex-row items-center justify-center gap-2 rounded-xl border-2 px-2 py-2 transition-all active:scale-95 sm:min-h-16 sm:flex-col sm:gap-1.5",
                        active ? "border-[var(--brand-600)] glass-strong text-[var(--ink-900)] shadow-md"
                          : "border-[var(--g-hairline)] glass text-[var(--ink-500)] hover:border-[var(--brand-600)]/40",
                        mixed && "opacity-40")}
                    >
                      <m.icon className="h-5 w-5 shrink-0" />
                      <span className="text-xs font-semibold sm:text-sm">{m.label}</span>
                    </button>
                  );
                })}
              </div>
              <button type="button" disabled={!!enzonaIntent || method === "enzona"} onClick={() => toggleMixed(!mixed)}
                className={cn("min-h-11 w-full rounded-xl border px-3 py-2 text-sm font-semibold transition-colors",
                  mixed ? "border-[var(--brand-600)] bg-[var(--brand-600)]/10 text-[var(--ink-900)]" : "border-[var(--g-hairline)] text-[var(--ink-500)]")}>
                {mixed ? "✓ Pago mixto: efectivo + transferencia" : "Dividir entre efectivo y transferencia"}
              </button>
              {mixed && (
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--g-hairline)] p-3">
                  <label className="space-y-1 text-xs font-semibold">Efectivo aportado
                    <Input type="number" min="0" inputMode="decimal" value={cashPart}
                      onChange={e => { setCashPart(e.target.value); setCashReceived(e.target.value); }} />
                  </label>
                  <label className="space-y-1 text-xs font-semibold">Transferencia
                    <Input type="number" min="0" inputMode="decimal" value={transferPart}
                      onChange={e => setTransferPart(e.target.value)} />
                  </label>
                  {transferPartNum > 0 && <label className="col-span-2 space-y-1 text-xs font-semibold">Número de referencia bancaria *
                    <Input value={transferReference} onChange={e => setTransferReference(e.target.value)} placeholder="Referencia de la operación" maxLength={120} />
                  </label>}
                  <div className="col-span-2 text-xs text-muted-foreground">
                    {splitValid ? "Distribución completa." : splitTotal > grandTotal
                      ? "Sobran " + formatCurrency(splitTotal - grandTotal) + "."
                      : "Faltan " + formatCurrency(grandTotal - splitTotal) + "."}
                  </div>
                </div>
              )}
            </section>

            {!mixed && method === "transfer" && (
              <section className="space-y-2 rounded-xl border border-[var(--g-hairline)] p-3">
                <label className="block space-y-1.5 text-xs font-semibold">Número de referencia bancaria *
                  <Input value={transferReference} onChange={e => setTransferReference(e.target.value)} placeholder="Referencia de la operación" maxLength={120} autoComplete="off" />
                </label>
                <p className="text-xs text-muted-foreground">Introduce el identificador que aparece en el comprobante de la transferencia.</p>
              </section>
            )}
            <p className="text-xs text-muted-foreground">{method === "enzona" ? "El pago se verificará directamente con EnZona antes de registrar la venta." : method === "qr" ? "Registra manualmente un cobro recibido mediante el QR de EnZona; no verifica la operación. Para validación automática, usa EnZona integrado." : "El método registra cómo se recibió el pago; no verifica automáticamente la operación ni procesa pagos con tarjeta."}</p>

            <section className={cn("space-y-2.5 rounded-xl border border-[var(--g-hairline)] p-3 md:hidden", enzonaIntent && "hidden")}>
              <div className="flex items-center justify-between gap-2">
                <span className="h-label uppercase tracking-widest">{mixed || method === "cash" ? "Efectivo recibido" : "Importe a cobrar"}</span>
                <span className="h-num text-lg">{formatCurrency(mixed ? cashReceivedNum : method === "cash" ? tenderedNum : grandTotal)}</span>
              </div>
              {mixed && <Input type="number" min="0" inputMode="decimal" value={cashReceived}
                onChange={e => setCashReceived(e.target.value)} aria-label="Efectivo recibido" />}
              {!mixed && method === "cash" && (
                <NumPad value={tendered} onChange={setTendered} shortcuts={SHORTCUTS}
                  onShortcut={n => setTendered(String(tenderedNum + n))} />
              )}
              {(method === "cash" || mixed) && (
                <div className="flex items-center justify-between border-t border-[var(--g-hairline)] pt-2">
                  <span className="h-label uppercase tracking-wider">Cambio</span>
                  <span className={cn("h-num text-lg", insufficient ? "text-[var(--g-bad)]" : "text-[var(--g-ok)]")}>
                    {insufficient ? (mixed ? "Revisa los importes" : "Faltan " + formatCurrency(Math.max(0, grandTotal - tenderedNum))) : formatCurrency(change)}
                  </span>
                </div>
              )}
            </section>

            <details className={cn("group rounded-xl border border-[var(--g-hairline)]", enzonaIntent && "hidden")}>
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-semibold text-[var(--ink-600)] [&::-webkit-details-marker]:hidden">
                <span>Opciones adicionales · Propina y cupón</span>
                <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
              </summary>
              <div className="space-y-4 border-t border-[var(--g-hairline)] p-3">
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="h-label flex items-center gap-1.5 uppercase tracking-widest"><Heart className="h-3.5 w-3.5 text-[var(--g-bad)]" /> Propina</div>
                    <div className="text-sm font-bold tabular-nums text-g-bad">{tip > 0 ? "+" + formatCurrency(tip) : "Sin propina"}</div>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {TIP_SUGGESTIONS.map(s => {
                      const active = tip === (s.percent ? Math.round(discountedTotal * s.percent) : s.value);
                      return <button key={s.label} type="button" className={cn("g-pill g-pill-h28 transition-all", active ? "g-pill-bad" : "g-pill-ghost")}
                        onClick={() => s.percent !== undefined ? handleTipPercent(s.percent) : setTip(s.value)}>{s.label}</button>;
                    })}
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 h-meta">$</span>
                    <Input type="number" placeholder="Monto personalizado" className="pl-7" value={tip || ""}
                      onChange={e => setTip(Number(e.target.value) || 0)} />
                  </div>
                </section>
                <section className="space-y-2.5">
                  <div className="h-label flex items-center gap-1.5 uppercase tracking-widest"><Tag className="h-3.5 w-3.5" /> Cupón de descuento</div>
                  <div className="flex gap-2">
                    <Input placeholder="Ingresa código..." value={coupon}
                      onChange={e => { setCoupon(e.target.value.toUpperCase()); setCouponDiscount(0); }}
                      className="min-w-0 uppercase font-mono" />
                    <button type="button" className="g-btn g-btn-ghost shrink-0 px-4" onClick={applyCoupon} disabled={validatingCoupon}>
                      {validatingCoupon ? <Loader2 className="h-4 w-4 animate-spin" /> : "Aplicar"}
                    </button>
                  </div>
                  {couponDiscount > 0 && <div className="text-xs font-semibold text-[var(--g-ok)]">Descuento aplicado: -{formatCurrency(couponDiscount)}</div>}
                </section>
              </div>
            </details>
          </div>

          <aside className="order-2 hidden min-w-0 flex-col justify-between gap-4 border-l border-[var(--g-hairline)] p-4 glass-thin md:flex md:overflow-y-auto">
            <div className="space-y-4">
              <div className="glass rounded-xl px-4 py-3">
                <div className="h-label mb-1 uppercase tracking-widest">{mixed ? "Efectivo recibido" : method === "cash" ? "Efectivo recibido" : "Confirmar monto"}</div>
                {mixed
                  ? <Input type="number" min="0" inputMode="decimal" value={cashReceived} onChange={e => setCashReceived(e.target.value)} className="h-12 text-2xl font-bold" />
                  : <div className="h-num text-3xl">{formatCurrency(tenderedNum)}</div>}
              </div>
              {!mixed && method === "cash" && <NumPad value={tendered} onChange={setTendered}
                shortcuts={SHORTCUTS} onShortcut={n => setTendered(String(tenderedNum + n))} />}
              {(method === "cash" || mixed) && (
                <div className="glass flex items-center justify-between rounded-xl px-4 py-3">
                  <span className="h-label uppercase tracking-wider">Cambio</span>
                  <span className={cn("h-num text-xl", insufficient ? "text-[var(--g-bad)]" : "text-[var(--g-ok)]")}>
                    {insufficient ? (mixed ? "Revisa los importes" : "Faltan " + formatCurrency(Math.max(0, grandTotal - tenderedNum))) : formatCurrency(change)}
                  </span>
                </div>
              )}
            </div>
          </aside>
        </div>

        <div className="shrink-0 border-t border-[var(--g-hairline)] bg-background/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur sm:px-5">
          {!enzonaIntent && <button type="button" className="g-btn g-btn-primary g-btn-touch min-h-12 w-full text-base font-black shadow-lg sm:text-lg"
            disabled={submitting || enzonaBusy || !canConfirm} onClick={confirmPayment}>
            {submitting || enzonaBusy ? <Loader2 className="h-5 w-5 animate-spin" /> : <>PAGAR {formatCurrency(grandTotal)}</>}
          </button>}
          {enzonaIntent && ["cancelled", "failed", "expired"].includes(enzonaIntent.status) && <button type="button" className="g-btn g-btn-ghost g-btn-touch min-h-12 w-full" onClick={() => { if (storageKey) localStorage.removeItem(storageKey); setEnzonaIntent(null); setEnzonaIdempotencyKey(String(Date.now() * 1000 + Math.floor(Math.random() * 1000))); }}>Volver a los métodos de pago</button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
