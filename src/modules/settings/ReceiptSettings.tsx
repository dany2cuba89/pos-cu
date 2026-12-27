import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenantContext } from "@/hooks/useTenantContext";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/format";
import { Image, Layout, Save, Eye } from "lucide-react";

export default function ReceiptSettings() {
  const { tenantId, branchId, branches } = useTenantContext();
  const activeBranch = branches.find((branch) => branch.id === branchId);
  const qc = useQueryClient();
  const [config, setConfig] = useState({
    header_text: "",
    footer_text: "",
    show_logo: true,
    show_tax_details: true,
    show_customer_info: true,
    font_size: "small",
    logo_url: "",
  });

  const { data: tenant } = useQuery({
    queryKey: ["tenant-receipt-config", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data } = await supabase.from("tenants").select("*").eq("id", tenantId!).single();
      return data;
    },
  });

  useEffect(() => {
    if (tenant?.receipt_config) {
      setConfig({ header_text: "", footer_text: "", show_logo: true, show_tax_details: true, show_customer_info: true, font_size: "small", logo_url: "", ...(tenant.receipt_config as any) });
    }
  }, [tenant]);

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("tenants")
        .update({ receipt_config: config })
        .eq("id", tenantId!);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Configuración de recibo guardada");
      qc.invalidateQueries({ queryKey: ["tenant-receipt-config"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_350px] gap-6">
      <div className="space-y-6">
        <div className="glass p-6 rounded-2xl space-y-6">
          <div className="flex items-center gap-2 font-bold text-ink-900">
            <Layout className="h-5 w-5 text-brand-600" /> Estructura del Recibo
          </div>

          <div className="space-y-5">
            <div className="space-y-2">
              <Label>URL del logo</Label>
              <Input
                type="url"
                placeholder="https://.../logo.png"
                value={config.logo_url ?? ""}
                onChange={(e) => setConfig({ ...config, logo_url: e.target.value })}
              />
              <p className="h-meta">Imagen opcional que se incluirá en el comprobante web y en el PDF descargado si está activada la opción Mostrar Logo.</p>
            </div>

            <div className="space-y-2">
              <Label>Texto de Encabezado (Debajo del nombre)</Label>
              <Input
                placeholder="Dirección | Teléfono | Datos comerciales"
                value={config.header_text}
                onChange={(e) => setConfig({ ...config, header_text: e.target.value })}
              />
              <p className="h-meta">Añade los datos de contacto y la información comercial que quieras mostrar.</p>
            </div>

            <div className="space-y-2">
              <Label>Texto de Pie de Página</Label>
              <Textarea
                placeholder="¡Gracias por su compra! Vuelva pronto."
                value={config.footer_text}
                onChange={(e) => setConfig({ ...config, footer_text: e.target.value })}
                className="min-h-[100px]"
              />
            </div>

            <div className="space-y-2">
              <Label>Tamaño de letra del ticket</Label>
              <select value={config.font_size} onChange={(e) => setConfig({ ...config, font_size: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="small">Pequeño · más información por ticket</option>
                <option value="medium">Mediano</option>
                <option value="large">Grande · mayor legibilidad</option>
              </select>
              <p className="h-meta">Se aplica al comprobante térmico de 80 mm. La factura de empresa conserva su jerarquía tipográfica A4.</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <Label>Mostrar Logo</Label>
                  <p className="h-meta">Incluir logo del negocio en el ticket</p>
                </div>
                <Switch
                  checked={config.show_logo}
                  onCheckedChange={(v) => setConfig({ ...config, show_logo: v })}
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div>
                  <Label>Desglose de impuestos</Label>
                  <p className="h-meta">Mostrar los impuestos configurados en los productos</p>
                </div>
                <Switch
                  checked={config.show_tax_details}
                  onCheckedChange={(v) => setConfig({ ...config, show_tax_details: v })}
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div>
                  <Label>Datos del Cliente</Label>
                  <p className="h-meta">Mostrar nombre y documento del cliente</p>
                </div>
                <Switch
                  checked={config.show_customer_info}
                  onCheckedChange={(v) => setConfig({ ...config, show_customer_info: v })}
                />
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-black/5 flex justify-end">
            <button type="button" className="g-btn g-btn-primary" onClick={() => save.mutate()} disabled={save.isPending}>
              <Save className="h-4 w-4" /> Guardar cambios
            </button>
          </div>
        </div>
      </div>

      {/* Preview */}
      <div className="space-y-4">
        <div className="h-label uppercase tracking-widest flex items-center gap-2">
          <Eye className="h-3 w-3" /> Vista Previa (80mm)
        </div>
        <div className="bg-white text-black p-6 font-mono shadow-lg border-2 border-dashed rounded-xl" style={{ fontSize: config.font_size === "large" ? "12px" : config.font_size === "medium" ? "11px" : "10px" }}>
          <div className="text-center space-y-1 mb-4">
            {config.show_logo && config.logo_url && (
              <img src={config.logo_url} alt="Logo del negocio" className="max-h-14 max-w-24 object-contain mx-auto mb-2" />
            )}
            <div className="font-bold text-sm uppercase">{tenant?.name || "MI NEGOCIO"}</div>
            <div className="whitespace-pre-line text-slate-600">
              {config.header_text || "Dirección del negocio\nTeléfono de contacto"}
            </div>
          </div>

          <div className="border-t border-b border-dashed py-2 mb-2 space-y-1">
            <div className="flex justify-between">
              <span>VENTA #1234</span>
              <span>23/12/2026 10:00</span>
            </div>
            {config.show_customer_info && (
              <div className="text-[9px]">CLIENTE: CONSUMIDOR FINAL</div>
            )}
          </div>

          <div className="space-y-1 mb-4">
            <div className="flex justify-between">
              <span>2 x PRODUCTO A</span>
              <span>{formatCurrency(2000)}</span>
            </div>
            <div className="flex justify-between">
              <span>1 x PRODUCTO B</span>
              <span>{formatCurrency(1000)}</span>
            </div>
          </div>

          <div className="border-t border-dashed pt-2 space-y-1">
            <div className="flex justify-between font-bold text-xs">
              <span>TOTAL</span>
              <span>{formatCurrency(3000)}</span>
            </div>
            {config.show_tax_details && (
              <div className="text-[8px] opacity-60">
                <div className="flex justify-between">
                  <span>Impuestos configurados:</span>
                  <span>{formatCurrency(0)}</span>
                </div>
              </div>
            )}
          </div>

          <div className="mt-6 text-center whitespace-pre-line italic opacity-70">
            {config.footer_text || "¡Gracias por su compra!\nVuelva pronto."}
          </div>
        </div>
      </div>
    </div>
  );
}
