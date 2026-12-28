import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const safe = (p: any) => ({
  transaction_uuid: p?.transaction_uuid ?? p?.transactionUUID ?? null,
  status: p?.status ?? null,
  status_code: p?.status_code ?? p?.statusCode ?? p?.code ?? null,
  status_denom: p?.status_denom ?? p?.statusDenom ?? null,
  amount_total: p?.amount?.total ?? p?.amount_total ?? p?.price_total ?? null,
  updated_at: p?.updated_at ?? p?.transaction_updated_at ?? null,
});
const labelOf = (p: any) => String(p?.status_denom ?? p?.statusDenom ?? p?.status ?? "").toLowerCase();
const codeOf = (p: any) => Number(p?.status_code ?? p?.statusCode ?? p?.code);
const isConfirmed = (p: any) => codeOf(p) === 1116 || labelOf(p).includes("confirmad") || labelOf(p) === "confirmed";
const isCompleted = (p: any) => /complet|procesad|pagad/.test(labelOf(p));
const isFailed = (p: any) => codeOf(p) === 1112 || /rechaz|fall|error|deneg/.test(labelOf(p));
const isCancelled = (p: any) => codeOf(p) === 1117 || /cancel/.test(labelOf(p));
const readJson = async (r: Response) => await r.json().catch(() => ({}));

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "Worker configuration unavailable" }, 500);
  const token = req.headers.get("x-enzona-reconcile-token") ?? "";
  if (!token) return json({ error: "Unauthorized" }, 401);

  const admin = createClient(url, serviceKey);
  const { data: authorized, error: authError } = await admin.rpc("verify_enzona_reconcile_token", { _token: token });
  if (authError || authorized !== true) return json({ error: "Unauthorized" }, 401);

  const { data: intents, error: intentError } = await admin.from("enzona_payment_intents")
    .select("*")
    .in("status", ["creating", "pending", "confirmed", "provider_completed", "reconciliation_required"])
    .order("updated_at", { ascending: true })
    .limit(50);
  if (intentError) return json({ error: "Could not load pending payments" }, 503);

  const tokenCache = new Map<string, { value: string; expiresAt: number }>();
  const stats = { checked: 0, completed: 0, failed: 0, cancelled: 0, reconciliation_required: 0, deferred: 0 };

  for (const intent of intents ?? []) {
    stats.checked++;
    try {
      const { data: creds, error: credsError } = await admin.rpc("get_enzona_credentials", { _tenant_id: intent.tenant_id });
      if (credsError || !creds?.length) { stats.deferred++; continue; }
      const config = creds[0];
      const root = config.environment === "production" ? "https://api.enzona.net" : "https://apisandbox.enzona.net";
      const cacheKey = String(intent.tenant_id) + ":" + String(config.environment);
      let accessToken = tokenCache.get(cacheKey)?.value;
      if (!accessToken || (tokenCache.get(cacheKey)?.expiresAt ?? 0) <= Date.now() + 60000) {
        const auth = await fetch(root + "/token", {
          method: "POST",
          headers: {
            Authorization: "Basic " + btoa(String(config.consumer_key) + ":" + String(config.consumer_secret)),
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({ grant_type: "client_credentials", scope: String(config.api_scope) }),
          signal: AbortSignal.timeout(15000),
        });
        const body = await readJson(auth);
        if (!auth.ok || !body.access_token) { stats.deferred++; continue; }
        accessToken = String(body.access_token);
        tokenCache.set(cacheKey, { value: accessToken, expiresAt: Date.now() + Math.max(5, Number(body.expires_in ?? 1800) - 60) * 1000 });
      }
      const request = async (path: string, method = "GET", payload?: unknown) => {
        const response = await fetch(root + "/payment/v1.0.0" + path, {
          method,
          headers: {
            Authorization: "Bearer " + accessToken,
            Accept: "application/json",
            ...(payload ? { "Content-Type": "application/json" } : {}),
          },
          ...(payload ? { body: JSON.stringify(payload) } : {}),
          signal: AbortSignal.timeout(18000),
        });
        return { response, data: await readJson(response) };
      };

      if (!intent.transaction_uuid) {
        const params = new URLSearchParams({
          merchant_uuid: String(config.merchant_uuid),
          merchant_op: String(intent.merchant_op_id),
          merchant_op_id: String(intent.merchant_op_id),
        });
        const { response, data } = await request("/payments?" + params.toString());
        const rows = Array.isArray(data) ? data : (data?.operations ?? data?.payments ?? data?.items ?? []);
        const found = Array.isArray(rows) ? rows.find((p: any) =>
          String(p?.merchant_op_id ?? p?.merchantOpId ?? p?.merchant_op ?? "") === String(intent.merchant_op_id) &&
          (!p?.merchant_uuid || String(p.merchant_uuid) === String(config.merchant_uuid))
        ) : null;
        const uuid = found?.transaction_uuid ?? found?.transactionUUID;
        if (!response.ok || !uuid) { stats.deferred++; continue; }
        intent.transaction_uuid = String(uuid);
        await admin.from("enzona_payment_intents").update({
          transaction_uuid: intent.transaction_uuid,
          confirmation_url: found?.confirmation_url ?? found?.confirmationUrl ?? intent.confirmation_url,
          status: "pending",
          provider_response: safe(found),
          updated_at: new Date().toISOString(),
        }).eq("id", intent.id);
      }

      const { response: statusResponse, data: provider } = await request("/payments/" + encodeURIComponent(intent.transaction_uuid));
      if (!statusResponse.ok) { stats.deferred++; continue; }

      const amount = Number(provider?.amount?.total ?? provider?.amount_total ?? provider?.price_total);
      const currency = String(provider?.currency ?? intent.currency ?? "").toUpperCase();
      const providerUuid = provider?.transaction_uuid ?? provider?.transactionUUID;
      const providerMerchant = provider?.merchant_uuid ?? provider?.merchantUUID;
      if (!Number.isFinite(amount) || Math.abs(amount - Number(intent.amount)) > 0.01 ||
          currency !== "CUP" ||
          (providerUuid && String(providerUuid) !== String(intent.transaction_uuid)) ||
          (providerMerchant && String(providerMerchant) !== String(config.merchant_uuid))) {
        await admin.from("enzona_payment_intents").update({
          status: "reconciliation_required", provider_response: safe(provider), updated_at: new Date().toISOString(),
        }).eq("id", intent.id);
        stats.reconciliation_required++;
        continue;
      }

      if (isFailed(provider) || isCancelled(provider)) {
        const status = isCancelled(provider) ? "cancelled" : "failed";
        await admin.from("enzona_payment_intents").update({
          status, provider_response: safe(provider), updated_at: new Date().toISOString(),
        }).eq("id", intent.id);
        if (status === "cancelled") stats.cancelled++; else stats.failed++;
        continue;
      }

      let completed = isCompleted(provider);
      if (!completed && isConfirmed(provider)) {
        await admin.from("enzona_payment_intents").update({
          status: "confirmed", provider_response: safe(provider), updated_at: new Date().toISOString(),
        }).eq("id", intent.id);
        const { response: completeResponse, data: completeData } = await request(
          "/payments/" + encodeURIComponent(intent.transaction_uuid) + "/complete", "POST", {}
        );
        if (!completeResponse.ok) { stats.deferred++; continue; }
        const completeUuid = completeData?.transaction_uuid ?? completeData?.transactionUUID;
        const completeAmount = Number(completeData?.amount?.total ?? completeData?.amount_total ?? completeData?.price_total);
        const completeCurrency = String(completeData?.currency ?? "").toUpperCase();
        if (isFailed(completeData) || (completeUuid && String(completeUuid) !== String(intent.transaction_uuid)) ||
            (Number.isFinite(completeAmount) && Math.abs(completeAmount - Number(intent.amount)) > 0.01) ||
            (completeCurrency && completeCurrency !== "CUP") || !isConfirmed(completeData)) {
          await admin.from("enzona_payment_intents").update({
            status: "reconciliation_required", provider_response: safe(completeData), updated_at: new Date().toISOString(),
          }).eq("id", intent.id);
          stats.reconciliation_required++;
          continue;
        }
        completed = true;
        await admin.from("enzona_payment_intents").update({
          status: "provider_completed", provider_response: safe(completeData), updated_at: new Date().toISOString(),
        }).eq("id", intent.id);
      }

      if (!completed) {
        if (new Date(intent.expires_at).getTime() < Date.now()) {
          const { response: cancelResponse } = await request(
            "/payments/" + encodeURIComponent(intent.transaction_uuid) + "/cancel", "POST", {}
          );
          if (cancelResponse.ok) {
            await admin.from("enzona_payment_intents").update({
              status: "cancelled", updated_at: new Date().toISOString(),
            }).eq("id", intent.id);
            stats.cancelled++;
          } else stats.deferred++;
        } else stats.deferred++;
        continue;
      }

      await admin.from("enzona_payment_intents").update({
        status: "provider_completed", provider_response: safe(provider), updated_at: new Date().toISOString(),
      }).eq("id", intent.id);
      const { data: saleId, error: finalizeError } = await admin.rpc("finalize_enzona_payment_sale", { _intent_id: intent.id });
      if (finalizeError || !saleId) {
        await admin.from("enzona_payment_intents").update({
          status: "reconciliation_required", updated_at: new Date().toISOString(),
        }).eq("id", intent.id);
        stats.reconciliation_required++;
      } else stats.completed++;
    } catch {
      stats.deferred++;
    }
  }
  return json({ ok: true, ...stats });
});
