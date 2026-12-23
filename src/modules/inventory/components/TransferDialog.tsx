import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, ArrowRightLeft } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export function TransferDialog({ tenantId, products, allowedBranchIds, onClose }: any) {
  const [productId, setProductId] = useState<string>("");
  const [fromCenterId, setFromCenterId] = useState<string>("");
  const [toCenterId, setToCenterId] = useState<string>("");
  const [qty, setQty] = useState("");
  const [saving, setSaving] = useState(false);

  const { data: centers = [] } = useQuery({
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

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fromCenterId === toCenterId) {
      toast.error("El centro de origen y destino deben ser diferentes");
      return;
    }

    setSaving(true);
    try {
      const fromCenter = centers.find((center: any) => center.id === fromCenterId);
      const toCenter = centers.find((center: any) => center.id === toCenterId);
      if (!fromCenter || !toCenter) throw new Error("Selecciona centros válidos");
      const { error } = await supabase.rpc("transfer_inventory_between_branches" as any, {
        _tenant_id: tenantId,
        _from_branch_id: fromCenter.branch_id,
        _to_branch_id: toCenter.branch_id,
        _product_id: productId,
        _from_center_id: fromCenterId,
        _to_center_id: toCenterId,
        _quantity: Number(qty),
        _reason: `Transferencia ${fromCenter.name} (${fromCenter.branches?.name ?? "Sucursal"}) → ${toCenter.name} (${toCenter.branches?.name ?? "Sucursal"})`,
      } as any);
      if (error) throw error;

      toast.success("Transferencia completada");
      onClose();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <ArrowRightLeft className="h-5 w-5 text-primary" />
          Transferir Stock
        </DialogTitle>
      </DialogHeader>
      <form onSubmit={submit} className="space-y-4 py-2">
        <div className="space-y-1.5">
          <Label>Producto</Label>
          <Select value={productId} onValueChange={setProductId}>
            <SelectTrigger><SelectValue placeholder="Selecciona..." /></SelectTrigger>
            <SelectContent>
              {products.map((p: any) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Origen</Label>
            <Select value={fromCenterId} onValueChange={setFromCenterId}>
              <SelectTrigger><SelectValue placeholder="Desde..." /></SelectTrigger>
              <SelectContent>
                {centers.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.branches?.name ?? "Sucursal"} · {c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Destino</Label>
            <Select value={toCenterId} onValueChange={setToCenterId}>
              <SelectTrigger><SelectValue placeholder="Hacia..." /></SelectTrigger>
              <SelectContent>
                {centers.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.branches?.name ?? "Sucursal"} · {c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Cantidad</Label>
          <Input type="number" step="0.01" required value={qty} onChange={(e) => setQty(e.target.value)} placeholder="0.00" className="h-12 text-lg" />
        </div>

        <Button type="submit" className="w-full h-12" disabled={saving || !productId || !qty || !fromCenterId || !toCenterId}>
          {saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Procesando...</> : "Transferir"}
        </Button>
      </form>
    </DialogContent>
  );
}
