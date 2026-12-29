import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useCart } from "@/stores/cart";
import { formatCurrency } from "@/lib/format";
import { Trash2, ShoppingBag, X, Send } from "lucide-react";
import { QuantityStepper } from "@/components/shared/QuantityStepper";

interface TicketPanelProps {
  canCharge: boolean;
  onCharge: () => void;
  onSendToTable?: () => void;
  reasonDisabled?: string;
  stockMap?: Record<string, number>;
}

export function TicketPanel({ canCharge, onCharge, onSendToTable, reasonDisabled, stockMap = {} }: TicketPanelProps) {
  const { lines, remove, setQty, clear, subtotal, total } = useCart();
  const subtotalNum = subtotal();
  const totalNum = total();

  const isTableOrder = !!onSendToTable;

  return (
    <aside className="flex min-h-0 flex-col glass-strong g-ticket-panel h-full max-lg:max-h-none max-lg:border-t max-lg:border-l-0">
      <header className="shrink-0 px-4 py-3 max-lg:px-3 max-lg:py-1.5 border-b flex items-center justify-between bg-muted/30">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-primary" />
          <span className="font-semibold text-sm max-lg:text-[13px]">Ticket actual</span>
          {lines.length > 0 && (
            <span className="text-xs text-muted-foreground tabular-nums">· {lines.reduce((s, l) => s + l.quantity, 0)} items</span>
          )}
        </div>
        {lines.length > 0 && (
          <Button variant="ghost" size="sm" onClick={clear} className="h-8">
            <X className="h-4 w-4 mr-1" />Vaciar
          </Button>
        )}
      </header>

      <ScrollArea className="min-h-0 flex-1">
        {lines.length === 0 ? (
          <div className="p-12 max-lg:p-4 text-center text-muted-foreground text-sm">
            <ShoppingBag className="h-10 w-10 mx-auto mb-3 opacity-30" />
            Toca un producto para agregarlo al ticket
          </div>
        ) : (
          <ul className="divide-y">
            {lines.map((l) => (
              <li key={l.id} className="p-3 max-lg:p-2 hover:bg-muted/30">
                <div className="flex items-start justify-between gap-2">
                  <div className="h-11 w-11 max-lg:h-9 max-lg:w-9 shrink-0 rounded-md bg-muted overflow-hidden flex items-center justify-center text-xs font-bold text-muted-foreground">
                    {l.product.image_url ? (
                      <img src={l.product.image_url} alt={l.product.name} loading="lazy" className="h-full w-full object-contain bg-white" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                    ) : l.product.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm leading-tight truncate">{l.product.name}</div>
                    {(l.product._modifiers ?? []).length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {l.product._modifiers?.map((modifier) => (
                          <span key={modifier.option_id} className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                            {modifier.name}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="text-xs text-muted-foreground tabular-nums mt-0.5">{formatCurrency(Number(l.product.price), "CUP")} c/u
                      {(l.product as any)._priceCurrency && (l.product as any)._priceCurrency !== "CUP" && (
                        <span className="block text-[10px] text-muted-foreground">
                          {formatCurrency(Number((l.product as any)._originalPrice), (l.product as any)._priceCurrency)} · elTOQUE
                        </span>
                      )}</div>
                  </div>
                  <button
                    onClick={() => remove(l.id)}
                    className="text-muted-foreground hover:text-destructive p-1 -m-1"
                    aria-label="Eliminar"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex items-center justify-between mt-2.5 max-lg:mt-1.5 gap-2">
                  <QuantityStepper
                    value={l.quantity}
                    min={0.01}
                    max={stockMap[l.product.id]}
                    step={["unit", "box", "pack"].includes(l.product.unit_code ?? "") ? 1 : 0.1}
                    onChange={(quantity) => setQty(l.id, quantity)}
                    label={`Cantidad de ${l.product.name}`}
                  />
                  <div className="text-right">
                    <div className="font-bold tabular-nums">{formatCurrency(Number(l.product.price) * l.quantity, "CUP")}</div>
                    {(l.product as any)._priceCurrency && (l.product as any)._priceCurrency !== "CUP" && (
                      <div className="text-[10px] text-muted-foreground">
                        {formatCurrency(Number((l.product as any)._originalPrice) * l.quantity, (l.product as any)._priceCurrency)}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </ScrollArea>

      <footer className="shrink-0 border-t bg-muted/30 p-4 max-lg:p-2 space-y-1.5">
        <div className="max-lg:hidden">
          <Row label="Subtotal" value={formatCurrency(subtotalNum)} />
          <div className="flex items-baseline justify-between pt-2 border-t mt-2">
            <span className="font-semibold">Total</span>
            <span className="text-3xl font-bold text-primary tabular-nums">{formatCurrency(totalNum)}</span>
          </div>
          {reasonDisabled && <div className="text-xs text-destructive font-medium pt-1">{reasonDisabled}</div>}
          {isTableOrder ? (
            <Button size="lg" className="w-full h-16 text-lg font-black mt-3 shadow-lg bg-orange-500 hover:bg-orange-600 border-0" disabled={lines.length === 0} onClick={onSendToTable}>
              <Send className="h-5 w-5 mr-2" /> ENVIAR A MESA
            </Button>
          ) : (
            <Button size="lg" className="w-full h-16 text-lg font-black mt-3 shadow-lg" disabled={lines.length === 0 || !canCharge} onClick={onCharge}>
              COBRAR {formatCurrency(totalNum)}
            </Button>
          )}
        </div>

        <div className="hidden max-lg:block space-y-1">
          <div className="flex items-center justify-between gap-3 text-[11px] leading-tight">
            <span className="text-muted-foreground">Subtotal <b className="text-foreground tabular-nums">{formatCurrency(subtotalNum)}</b></span>
          </div>
          {reasonDisabled && <div className="text-[11px] text-destructive font-medium">{reasonDisabled}</div>}
          <div className="flex items-center justify-between gap-3 border-t pt-1.5">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Total</div>
              <div className="text-xl font-bold text-primary tabular-nums leading-tight">{formatCurrency(totalNum)}</div>
            </div>
            {isTableOrder ? (
              <Button size="lg" className="h-10 flex-1 max-w-[62%] text-xs font-black shadow-lg bg-orange-500 hover:bg-orange-600 border-0" disabled={lines.length === 0} onClick={onSendToTable}>
                <Send className="h-4 w-4 mr-1.5" /> ENVIAR A MESA
              </Button>
            ) : (
              <Button size="lg" className="h-10 flex-1 max-w-[62%] text-sm font-black shadow-lg" disabled={lines.length === 0 || !canCharge} onClick={onCharge}>
                COBRAR
              </Button>
            )}
          </div>
        </div>
      </footer>
    </aside>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
