import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "No autorizado" }, 401);
  const admin = createClient(url, serviceKey);
  let appUserId: string | null = null;
  const clientInfo = req.headers.get("x-client-info") ?? "";
  const sessionToken = clientInfo.match(/pos-session=([A-Za-z0-9_-]{40,})/)?.[1];
  if (sessionToken) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sessionToken));
    const tokenHash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
    const { data: session } = await admin.from("app_sessions").select("app_user_id").eq("token_hash", tokenHash).gt("expires_at", new Date().toISOString()).maybeSingle();
    if (session?.app_user_id) {
      const { data: appUser } = await admin.from("app_users").select("id").eq("id", session.app_user_id).eq("status", "active").maybeSingle();
      appUserId = appUser?.id ?? null;
    }
  } else {
    const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: userData } = await userClient.auth.getUser();
    appUserId = userData.user?.id ?? null;
  }
  if (!appUserId) return json({ error: "Sesión inválida" }, 401);
  try {
    const body = await req.json();
    const tenantId = String(body.tenant_id ?? "");
    const action = String(body.action ?? "");
    if (!tenantId) return json({ error: "Falta tenant_id" }, 400);
    const [{ data: ownerRole }, { data: superRole }] = await Promise.all([
      admin.from("user_roles").select("id").eq("tenant_id", tenantId).eq("user_id", appUserId).eq("role", "owner").limit(1).maybeSingle(),
      admin.from("user_roles").select("id").eq("user_id", appUserId).eq("role", "super_admin").limit(1).maybeSingle(),
    ]);
    if (!ownerRole && !superRole) return json({ error: "Solo el dueño de la empresa o un superadministrador puede gestionar las credenciales y la activación de EnZona." }, 403);

    if (action === "configure") {
      const merchant = String(body.merchant_uuid ?? "").trim();
      const key = String(body.consumer_key ?? "").trim();
      const secret = String(body.consumer_secret ?? "").trim();
      const environment = body.environment === "production" ? "production" : "sandbox";
      const scope = String(body.api_scope ?? "").trim();
      if (!merchant || !key || !secret || !scope) return json({ error: "Completa merchant_uuid, Consumer Key, Consumer Secret y scope API indicado por EnZona." }, 400);
      const keyId = await admin.rpc("vault_create_secret_proxy", { _secret: key, _name: `enzona_${tenantId}_consumer_key` });
      if (keyId.error) return json({ error: "No se pudo guardar la Consumer Key de forma segura." }, 500);
      const secretId = await admin.rpc("vault_create_secret_proxy", { _secret: secret, _name: `enzona_${tenantId}_consumer_secret` });
      if (secretId.error) return json({ error: "No se pudo guardar el Consumer Secret de forma segura." }, 500);
      const { error } = await admin.rpc("set_enzona_configuration", { _tenant_id: tenantId, _merchant_uuid: merchant, _environment: environment, _api_scope: scope, _consumer_key_secret_id: keyId.data, _consumer_secret_secret_id: secretId.data, _configured_by: appUserId });
      if (error) return json({ error: "No se pudo guardar la configuración EnZona." }, 500);
      return json({ ok: true, enabled: false, message: "Credenciales guardadas. Falta validar la conexión antes de activar cobros." });
    }

    const { data: cfg, error: cfgError } = await admin.rpc("get_enzona_credentials", { _tenant_id: tenantId });
    if (cfgError || !cfg?.length) return json({ error: "EnZona todavía no está configurado." }, 404);
    const c = cfg[0];
    const apiBase = c.environment === "production" ? "https://api.enzona.net" : "https://apisandbox.enzona.net";
    const tokenResponse = await fetch(`${apiBase}/token`, {
      method: "POST",
      headers: { "Authorization": `Basic ${btoa(`${c.consumer_key}:${c.consumer_secret}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", scope: c.api_scope }),
    });
    const tokenBody = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || !tokenBody.access_token) return json({ error: "EnZona rechazó la autenticación. Comprueba credenciales y scope con EnZona.", provider_status: tokenResponse.status }, 400);
    if (action === "test" || action === "enable") {
      const paymentApi = await fetch(
        `${apiBase}/payment/v1.0.0/payments?${new URLSearchParams({ merchant_uuid: c.merchant_uuid, limit: "1", offset: "0" })}`,
        { headers: { Authorization: `Bearer ${tokenBody.access_token}`, Accept: "application/json" } },
      );
      if (!paymentApi.ok) {
        return json({
          error: "La autenticación OAuth funciona, pero EnZona no autorizó el acceso a Payment API. Revisa el scope y los permisos de la aplicación.",
          provider_status: paymentApi.status,
        }, 400);
      }
      if (action === "test") return json({ ok: true, authenticated: true, payment_api: true, environment: c.environment, merchant_uuid: c.merchant_uuid });
    }
    if (action === "enable") {
      const { error } = await admin.rpc("set_enzona_enabled", { _tenant_id: tenantId, _enabled: true });
      if (error) return json({ error: "No se pudo activar EnZona." }, 500);
      return json({ ok: true, enabled: true });
    }
    if (action === "disable") {
      const { error } = await admin.rpc("set_enzona_enabled", { _tenant_id: tenantId, _enabled: false });
      if (error) return json({ error: "No se pudo desactivar EnZona." }, 500);
      return json({ ok: true, enabled: false });
    }
    return json({ error: "Acción no soportada en esta fase." }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Error interno" }, 500);
  }
});
