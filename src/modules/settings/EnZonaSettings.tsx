import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenantContext } from "@/hooks/useTenantContext";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { ShieldCheck, KeyRound, Loader2, FlaskConical, Power, RefreshCw } from "lucide-react";

type Environment = "sandbox" | "production";

export default function EnZonaSettings() {
  const { tenantId, hasRole } = useTenantContext();
  const qc = useQueryClient();
  const canEdit = hasRole("owner");
  const [merchantUuid, setMerchantUuid] = useState("");
  const [consumerKey, setConsumerKey] = useState("");
  const [consumerSecret, setConsumerSecret] = useState("");
  const [apiScope, setApiScope] = useState("");
  const [environment, setEnvironment] = useState<Environment>("sandbox");
  const [busy, setBusy] = useState<"save" | "test" | "enable" | "disable" | null>(null);

  const { data: config, isLoading } = useQuery({
    queryKey: ["enzona-config", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase.from("enzona_configurations" as any)
        .select("merchant_uuid, environment, api_scope, enabled, updated_at")
        .eq("tenant_id", tenantId!).maybeSingle();
      if (error) throw error;
      return data as any;
    },
  });

  useEffect(() => {
    if (!config) return;
    setMerchantUuid(config.merchant_uuid ?? "");
    setEnvironment(config.environment ?? "sandbox");
    setApiScope(config.api_scope ?? "");
  }, [config]);

  const invoke = async (action: string, extra: Record<string, unknown> = {}) => {
    if (!tenantId) throw new Error("No hay empresa activa.");
    const { data, error } = await supabase.functions.invoke("enzona-admin", {
      body: { action, tenant_id: tenantId, ...extra },
    });
    if (error) throw new Error(data?.error ?? error.message);
    if (data?.error) throw new Error(data.error);
    return data;
  };

  const save = async () => {
    if (!merchantUuid.trim() || !consumerKey.trim() || !consumerSecret.trim() || !apiScope.trim()) {
      return toast.error("Completa todos los datos. El scope debe ser el indicado por EnZona.");
    }
    setBusy("save");
    try {
      const result = await invoke("configure", {
        merchant_uuid: merchantUuid.trim(),
        consumer_key: consumerKey.trim(),
        consumer_secret: consumerSecret.trim(),
        api_scope: apiScope.trim(),
        environment,
      });
      setConsumerKey("");
      setConsumerSecret("");
      toast.success(result?.message ?? "Credenciales guardadas de forma segura.");
      await qc.invalidateQueries({ queryKey: ["enzona-config", tenantId] });
    } catch (e: any) { toast.error(e.message ?? "No se pudo guardar EnZona."); }
    finally { setBusy(null); }
  };

  const test = async () => {
    setBusy("test");
    try {
      await invoke("test");
      toast.success("Autenticación con EnZona correcta.");
      await qc.invalidateQueries({ queryKey: ["enzona-config", tenantId] });
    } catch (e: any) { toast.error(e.message ?? "No se pudo autenticar con EnZona."); }
    finally { setBusy(null); }
  };

  const toggle = async (enabled: boolean) => {
    setBusy(enabled ? "enable" : "disable");
    try {
      await invoke(enabled ? "enable" : "disable");
      toast.success(enabled ? "EnZona activado." : "EnZona desactivado.");
      await qc.invalidateQueries({ queryKey: ["enzona-config", tenantId] });
    } catch (e: any) { toast.error(e.message ?? "No se pudo cambiar el estado."); }
    finally { setBusy(null); }
  };

  if (isLoading) return <div className="h-meta">Cargando configuración de EnZona…</div>;

  return (
    <div className="max-w-3xl space-y-5">
      <div className="glass rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="orb orb-sq h-10 w-10"><KeyRound className="h-5 w-5" /></span>
            <div>
              <h2 className="h-display text-lg">EnZona</h2>
              <p className="h-meta">Una única cuenta de cobro para toda la empresa y todas sus sucursales.</p>
            </div>
          </div>
          {config?.enabled
            ? <Badge className="bg-emerald-600">Activo</Badge>
            : <Badge variant="secondary">{config ? "Configurado · inactivo" : "Sin configurar"}</Badge>}
        </div>

        <div className="rounded-xl border border-[var(--g-hairline)] p-3 text-sm">
          <div className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4" /> Protección de credenciales</div>
          <p className="mt-1 text-muted-foreground">Las claves se envían directamente al backend y se guardan en Supabase Vault. Nunca se guardan en el navegador ni se vuelven a mostrar.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Entorno</Label>
            <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={environment} disabled={!canEdit || !!busy} onChange={e => setEnvironment(e.target.value as Environment)}>
              <option value="sandbox">Pruebas (sandbox)</option>
              <option value="production">Producción</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Merchant UUID</Label>
            <Input value={merchantUuid} onChange={e => setMerchantUuid(e.target.value)} disabled={!canEdit || !!busy} placeholder="Identificador del comercio EnZona" autoComplete="off" />
          </div>
          <div className="space-y-1.5">
            <Label>Consumer Key</Label>
            <Input value={consumerKey} onChange={e => setConsumerKey(e.target.value)} disabled={!canEdit || !!busy} placeholder={config ? "Introduce una nueva clave para reemplazarla" : "Clave proporcionada por EnZona"} autoComplete="off" />
          </div>
          <div className="space-y-1.5">
            <Label>Consumer Secret</Label>
            <Input type="password" value={consumerSecret} onChange={e => setConsumerSecret(e.target.value)} disabled={!canEdit || !!busy} placeholder={config ? "Introduce un nuevo secreto para reemplazarlo" : "Secreto proporcionado por EnZona"} autoComplete="new-password" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>OAuth scope de Payment API</Label>
            <Input value={apiScope} onChange={e => setApiScope(e.target.value)} disabled={!canEdit || !!busy} placeholder="Valor exacto indicado por EnZona" autoComplete="off" />
            <p className="h-meta">No se presupone el scope: debe copiarse del alta/documentación entregada por EnZona.</p>
          </div>
        </div>

        {canEdit && <div className="flex flex-wrap gap-2 border-t border-[var(--g-hairline)] pt-4">
          <Button onClick={save} disabled={!!busy}>
            {busy === "save" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}
            Guardar credenciales
          </Button>
          <Button variant="outline" onClick={test} disabled={!!busy || !config}>
            {busy === "test" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FlaskConical className="mr-2 h-4 w-4" />}
            Probar conexión
          </Button>
          {config && <Button variant={config.enabled ? "destructive" : "outline"} onClick={() => toggle(!config.enabled)} disabled={!!busy}>
            {busy === "enable" || busy === "disable" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Power className="mr-2 h-4 w-4" />}
            {config.enabled ? "Desactivar" : "Activar"}
          </Button>}
        </div>}
        {!canEdit && <p className="h-meta">Solo el dueño de la empresa puede gestionar las credenciales y la activación de EnZona.</p>}
      </div>

      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm space-y-1">
        <p className="font-semibold flex items-center gap-2"><FlaskConical className="h-4 w-4" /> Estado de la integración</p>
        <p className="text-muted-foreground">Esta entrega incorpora la configuración segura y la prueba de autenticación. El cobro en el POS y la confirmación de ventas requieren completar y probar el ciclo de pago con credenciales sandbox; no se habilitan cobros hasta superar esa validación.</p>
      </div>
    </div>
  );
}
