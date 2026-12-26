import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, ArrowRightLeft, PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export function TransferDialog({ tenantId, products, allowedBranchIds, onClose }: any) {
  const [productId, setProductId] = useState<string>("");
  const [fromCenterId, setFromCenterId] = useState<string>("");
  const [toCenterId, setToCenterId] = useState<string>("");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const { data: centers = [], isLoading: loadingCenters } = useQuery({
    queryKey: ["transfer-centers", tenantId, allowedBranchIds.join(",")],
    enabled: !!tenantId && allowedBranchIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("inventory_centers" as any)
        .select("id, name, branch_id, branches(name)")
        .eq("tenant_id", tenantId)
        .eq("status", "active")
        .in("branch_id", allowedBranchIds);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const fromCenter = centers.find((center: any) => center.id === fromCenterId);
  const toCenter = centers.find((center: any) => center.id === toCenterId);

  const { data: availableStock, isFetching: loadingStock, error: stockError } = useQuery({
    queryKey: ["transfer-available-stock", tenantId, fromCenterId, productId],
    enabled: !!tenantId && !!fromCenterId && !!productId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_transferable_inventory_stock" as any, {
        _tenant_id: tenantId,
        _center_id: fromCenterId,
        _product_id: productId,
      } as any);
      if (error) throw error;
      return Number(data ?? 0);
    },
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const quantity = Number(qty);
    if (!fromCenter || !toCenter || !productId || !Number.isFinite(quantity) || quantity <= 0) {
      toast.error("Completa todos los datos de la transferencia");
      return;
    }
    if (fromCenterId === toCenterId) {
      toast.error("El almacén de origen y destino deben ser diferentes");
      return;
    }
    if (availableStock === undefined || loadingStock || quantity > availableStock) {
      toast.error(availableStock === undefined
        ? "No se pudo verificar el inventario disponible"
        : `Solo hay ${availableStock} unidades disponibles en el almacén de origen`);
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.rpc("transfer_inventory_between_branches" as any, {
        _tenant_id: tenantId,
        _from_branch_id: fromCenter.branch_id,
        _to_branch_id: toCenter.branch_id,
        _product_id: productId,
        _from_center_id: fromCenterId,
        _to_center_id: toCenterId,
        _quantity: quantity,
        _reason: reason.trim() || `Transferencia ${fromCenter.name} (${fromCenter.branches?.name ?? "Sucursal"}) → ${toCenter.name} (${toCenter.branches?.name ?? "Sucursal"})`,
      } as any);
      if (error) throw error;

      toast.success(`${quantity} unidades transferidas correctamente`);
      onClose();
    } catch (err: any) {
      toast.error(err.message || "No se pudo completar la transferencia");
    } finally {
      setSaving(false);
    }
  };

  const productName = products.find((product: any) => product.id === productId)?.name;

  return (
    <DialogContent className="w-[calc(100vw-1rem)] max-w-lg max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto overscroll-contain p-4 sm:w-[calc(100vw-2rem)] sm:p-6">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 min-w-0 pr-6 text-left leading-snug">
          <ArrowRightLeft className="h-5 w-5 text-primary" />
          Transferir inventario entre sucursales
        </DialogTitle>
      </DialogHeader>
      <form onSubmit={submit} className="w-full min-w-0 space-y-4 py-2">
        <div className="space-y-1.5">
          <Label>Producto</Label>
          <Select value={productId} onValueChange={(value) => { setProductId(value); setQty(""); }}>
            <SelectTrigger className="min-h-11 w-full min-w-0"><SelectValue placeholder="Selecciona un producto..." /></SelectTrigger>
            <SelectContent>
              {products.map((product: any) => (
                <SelectItem key={product.id} value={product.id}>{product.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Almacén de origen</Label>
          <Select value={fromCenterId} onValueChange={(value) => { setFromCenterId(value); setQty(""); }}>
            <SelectTrigger className="min-h-11 w-full min-w-0"><SelectValue placeholder={loadingCenters ? "Cargando almacenes..." : "Desde qué sucursal y almacén"} /></SelectTrigger>
            <SelectContent>
              {centers.map((center: any) => (
                <SelectItem key={center.id} value={center.id}>
                  {center.branches?.name ?? "Sucursal"} · {center.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {fromCenterId && productId && (
          <div className="rounded-lg border bg-muted/40 px-3 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <PackageCheck className="h-4 w-4 text-muted-foreground shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Disponible para transferir</p>
                <p className="text-sm font-medium truncate">{productName} · {fromCenter?.name}</p>
              </div>
            </div>
            <span className="text-lg font-semibold tabular-nums shrink-0">
              {loadingStock ? "…" : stockError ? "—" : (availableStock ?? 0).toLocaleString("es-ES", { maximumFractionDigits: 3 })}
            </span>
          </div>
        )}

        <div className="space-y-1.5">
          <Label>Almacén de destino</Label>
          <Select value={toCenterId} onValueChange={setToCenterId}>
            <SelectTrigger className="min-h-11 w-full min-w-0"><SelectValue placeholder="Hacia qué sucursal y almacén" /></SelectTrigger>
            <SelectContent>
              {centers.map((center: any) => (
                <SelectItem key={center.id} value={center.id} disabled={center.id === fromCenterId}>
                  {center.branches?.name ?? "Sucursal"} · {center.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Cantidad a transferir</Label>
          <Input
            type="number"
            min="0.001"
            max={availableStock ?? undefined}
            step="0.001"
            required
            value={qty}
            onChange={(event) => setQty(event.target.value)}
            placeholder="0.000"
            className="h-12 w-full min-w-0 text-lg"
          />
          {availableStock !== undefined && (
            <p className="text-xs text-muted-foreground">
              Máximo disponible: {availableStock.toLocaleString("es-ES", { maximumFractionDigits: 3 })}.
              Las unidades reservadas por pedidos no se pueden transferir.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label>Motivo (opcional)</Label>
          <Input className="w-full min-w-0" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ej. Reposición de cerveza para el hotel" maxLength={240} />
        </div>

        {fromCenter && toCenter && (
          <div className="rounded-lg border px-3 py-3 text-sm flex items-center justify-between gap-2">
            <span className="min-w-0 truncate">{fromCenter.branches?.name} · {fromCenter.name}</span>
            <ArrowRightLeft className="h-4 w-4 text-muted-foreground shrink-0" />
            <span className="min-w-0 truncate text-right">{toCenter.branches?.name} · {toCenter.name}</span>
          </div>
        )}

        <Button
          type="submit"
          className="w-full min-w-0 h-12 whitespace-normal"
          disabled={saving || loadingStock || !productId || !qty || !fromCenterId || !toCenterId || fromCenterId === toCenterId || availableStock === undefined || Number(qty) > availableStock}
        >
          {saving
            ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Procesando...</>
            : "Confirmar transferencia"}
        </Button>
      </form>
    </DialogContent>
  );
}
