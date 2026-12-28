import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const safeProviderData = (value: any) => ({
  transaction_uuid: value?.transaction_uuid ?? value?.transactionUUID ?? null,
  status: value?.status ?? null,
  status_code: value?.status_code ?? value?.statusCode ?? null,
  status_denom: value?.status_denom ?? value?.statusDenom ?? null,
  amount_total: value?.amount?.total ?? value?.amount_total ?? value?.price_total ?? null,
  updated_at: value?.updated_at ?? value?.transaction_updated_at ?? null,
});

function intentSnapshot(intent: any, status = intent.status, saleId = intent.sale_id) {
  return {
    id: intent.id,
    transaction_uuid: intent.transaction_uuid ?? "",
    amount: Number(intent.amount),
    status,
    confirmation_url: intent.confirmation_url ?? null,
    expires_at: intent.expires_at,
    sale_id: saleId ?? null,
  };
}

async function readJson(response: Response) {
  return await response.json().catch(() => ({}));
}

function isConfirmed(payment: any) {
  const code = Number(payment?.status_code ?? payment?.statusCode ?? payment?.code);
  const label = String(payment?.status_denom ?? payment?.statusDenom ?? payment?.status ?? "").toLowerCase();
  return code === 1116 || label.includes("confirmad") || label === "confirmed";
}
function isFailed(payment: any) {
  const code = Number(payment?.status_code ?? payment?.statusCode ?? payment?.code);
  const label = String(payment?.status_denom ?? payment?.statusDenom ?? payment?.status ?? "").toLowerCase();
  return code === 1112 || /rechaz|fall|cancel|error|deneg/.test(label);
}
function isProviderCompleted(payment: any) {
  const label = String(payment?.status_denom ?? payment?.statusDenom ?? payment?.status ?? "").toLowerCase();
  return /complet|procesad|pagad/.test(label);
}

const tokenCache = new Map<string, { accessToken: string; expiresAt: number }>();

function normalizedCompositeLines(items: any[], products: Map<string, any>) {
  return items.filter((item: any) => products.get(String(item.product_id))?.product_type === "composite")
    .map((item: any) => ({ product_id: String(item.product_id), quantity: Number(item.quantity) }));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authorization = req.headers.get("Authorization");
  const clientInfo = req.headers.get("x-client-info") ?? "";
  if (!authorization) return json({ error: "No autorizado" }, 401);

  const admin = createClient(url, serviceKey);
  const sessionToken = clientInfo.match(/pos-session=([A-Za-z0-9_-]{40,})/)?.[1];
  let userId: string | null = null;

  if (sessionToken) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sessionToken));
    const tokenHash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
    const { data: session } = await admin.from("app_sessions")
      .select("app_user_id").eq("token_hash", tokenHash)
      .gt("expires_at", new Date().toISOString()).maybeSingle();
    if (session?.app_user_id) {
      const { data: employee } = await admin.from("app_users")
        .select("id").eq("id", session.app_user_id).eq("status", "active").maybeSingle();
      userId = employee?.id ?? null;
    }
  } else {
    const userClient = createClient(url, anon, { global: { headers: { Authorization: authorization } } });
    const { data } = await userClient.auth.getUser();
    userId = data.user?.id ?? null;
  }
  if (!userId) return json({ error: "Sesión inválida o vencida" }, 401);

  // Forward the opaque BARYKA employee session to PostgREST. current_app_user_id()
  // validates its hash and expiry; the service key alone is never treated as the actor.
  const actorDb = createClient(url, serviceKey);

  try {
    const body = await req.json();
    const action = String(body.action ?? "");
    const tenantId = String(body.tenant_id ?? "");
    const branchId = String(body.branch_id ?? "");
    if (!tenantId) return json({ error: "Falta tenant_id" }, 400);

    const [{ data: tenantRoles }, { data: globalRole }] = await Promise.all([
      admin.from("user_roles").select("role, branch_id")
        .eq("tenant_id", tenantId).eq("user_id", userId),
      admin.from("user_roles").select("id")
        .eq("user_id", userId).eq("role", "super_admin").limit(1).maybeSingle(),
    ]);
    const roles = tenantRoles ?? [];
    const isSuperAdmin = !!globalRole;
    const allowedRoles = ["owner", "admin", "manager", "cashier", "waiter"];
    const branchAllowed = isSuperAdmin || roles.some((r: any) =>
      allowedRoles.includes(r.role) && (!r.branch_id || r.branch_id === branchId)
    );

    if (action === "availability") {
      if (!branchId || !branchAllowed) return json({ enabled: false }, 200);
      const { data: config, error } = await admin.from("enzona_configurations")
        .select("enabled").eq("tenant_id", tenantId).maybeSingle();
      if (error) return json({ enabled: false, unavailable: true }, 200);
      return json({ configured: !!config, enabled: config?.enabled === true });
    }

    if (!branchId || !branchAllowed) return json({ error: "No tienes acceso a esta sucursal" }, 403);

    const { data: branch } = await admin.from("branches")
      .select("id, tenant_id").eq("id", branchId).eq("tenant_id", tenantId).maybeSingle();
    if (!branch) return json({ error: "Sucursal no válida para esta empresa" }, 403);

    const { data: credentials, error: credentialError } = await admin.rpc("get_enzona_credentials", { _tenant_id: tenantId });
    if (credentialError || !credentials?.length) return json({ error: "EnZona no está configurado para esta empresa" }, 409);
    const config = credentials[0];
    // Disabling EnZona blocks new charges, but must not strand an existing
    // transaction: status checks and cancellation remain available.
    if (config.enabled !== true && action === "create") {
      return json({ error: "EnZona está desactivado para esta empresa" }, 409);
    }

    const apiRoot = config.environment === "production"
      ? "https://api.enzona.net"
      : "https://apisandbox.enzona.net";
    const apiBase = `${apiRoot}/payment/v1.0.0`;

    const tokenCacheKey = `${tenantId}:${config.environment}`;
    let token = tokenCache.get(tokenCacheKey)?.accessToken;
    if (!token || (tokenCache.get(tokenCacheKey)?.expiresAt ?? 0) <= Date.now() + 60000) {
      const tokenResponse = await fetch(`${apiRoot}/token`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${btoa(`${config.consumer_key}:${config.consumer_secret}`)}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ grant_type: "client_credentials", scope: config.api_scope }),
        signal: AbortSignal.timeout(20000),
      });
      const tokenData = await readJson(tokenResponse);
      if (!tokenResponse.ok || !tokenData.access_token) {
        tokenCache.delete(tokenCacheKey);
        return json({ error: "No se pudo autenticar con EnZona. Revisa las credenciales y el scope.", provider_status: tokenResponse.status }, 502);
      }
      token = String(tokenData.access_token);
      const lifetime = Math.max(5, Number(tokenData.expires_in ?? 1800) - 60);
      tokenCache.set(tokenCacheKey, { accessToken: token, expiresAt: Date.now() + lifetime * 1000 });
    }
    const providerRequest = async (path: string, method = "GET", payload?: unknown) => {
      const response = await fetch(`${apiBase}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          ...(payload ? { "Content-Type": "application/json" } : {}),
        },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
        signal: AbortSignal.timeout(25000),
      });
      const data = await readJson(response);
      return { response, data };
    };

    if (action === "create") {
      const checkout = body.checkout ?? {};
      const items = Array.isArray(checkout.items) ? checkout.items : [];
      if (items.length === 0 || items.length > 100 || items.some((item: any) => !/^[0-9a-f-]{36}$/i.test(String(item.product_id ?? "")))) {
        return json({ error: "El ticket no contiene artículos válidos" }, 400);
      }
      const channel = String(checkout.channel ?? "pos");
      if (!["pos", "tables"].includes(channel)) return json({ error: "Este método de pago solo está disponible para ventas presenciales" }, 400);

      const { data: tenant } = await admin.from("tenants")
        .select("domain, dev_mode, allow_negative_stock").eq("id", tenantId).maybeSingle();
      const { data: openCash, error: cashError } = await admin.from("cash_sessions")
        .select("id").eq("tenant_id", tenantId).eq("branch_id", branchId)
        .eq("status", "open").order("opened_at", { ascending: false }).limit(1).maybeSingle();
      if (cashError) return json({ error: "No se pudo validar la caja de esta sucursal." }, 503);
      if (["pos", "tables"].includes(channel) && !openCash && !tenant?.dev_mode) {
        return json({ error: "Debes abrir la caja de esta sucursal antes de cobrar" }, 409);
      }
      const cashSessionId = openCash?.id ?? null;

      const productIds = [...new Set(items.map((item: any) => String(item.product_id ?? "")))].filter(Boolean);
      const { data: products, error: productError } = await admin.from("products")
        .select("id, name, product_type, tax_rate, status, price")
        .eq("tenant_id", tenantId).in("id", productIds);
      if (productError || products?.length !== productIds.length) {
        return json({ error: "Uno o más productos ya no pertenecen a esta empresa" }, 409);
      }
      const productMap = new Map((products ?? []).map((p: any) => [p.id, p]));
      if ((products ?? []).some((p: any) => p.status !== "active")) {
        return json({ error: "El ticket contiene productos que ya no están activos" }, 409);
      }

      // Recompute the POS price on the server using the same precedence as
      // src/lib/channels.ts: branch+channel, global channel, branch local, base.
      const [{ data: branchPriceRows, error: branchPriceError }, { data: channelPriceRows, error: channelPriceError }] = await Promise.all([
        admin.from("branch_products").select("product_id, is_available, local_price")
          .eq("branch_id", branchId).in("product_id", productIds),
        admin.from("product_channel_prices").select("product_id, branch_id, channel, price")
          .eq("tenant_id", tenantId).in("product_id", productIds)
          .or(`branch_id.eq.${branchId},branch_id.is.null`),
      ]);
      if (branchPriceError || channelPriceError) {
        return json({ error: "No se pudieron verificar los precios de la sucursal. No se inició el cobro." }, 503);
      }
      for (const item of items) {
        const product: any = productMap.get(String(item.product_id));
        const branchProduct = (branchPriceRows ?? []).find((row: any) => row.product_id === product.id);
        if (branchProduct?.is_available === false) {
          return json({ error: `${product.name} no está disponible en esta sucursal.` }, 409);
        }
        const branchChannelPrice = (channelPriceRows ?? []).find((row: any) =>
          row.product_id === product.id && row.branch_id === branchId && row.channel === channel
        );
        const globalChannelPrice = (channelPriceRows ?? []).find((row: any) =>
          row.product_id === product.id && row.branch_id === null && row.channel === channel
        );
        const resolvedPrice = branchChannelPrice
          ? Number(branchChannelPrice.price)
          : globalChannelPrice
            ? Number(globalChannelPrice.price)
            : branchProduct?.local_price != null
              ? Number(branchProduct.local_price)
              : Number(product.price);
        const submittedPrice = Number(item.unit_price);
        if (!Number.isFinite(submittedPrice) || Math.abs(submittedPrice - resolvedPrice) > 0.01) {
          return json({ error: `El precio de ${product.name} cambió. Actualiza el ticket antes de cobrar.` }, 409);
        }
      }

      // Check current available stock before asking the customer to pay. This is
      // a preflight only (not a hold); checkout_sale performs the authoritative
      // inventory movement after EnZona confirms payment.
      if (!tenant?.allow_negative_stock) {
        const requiredStock = new Map<string, number>();
        const compositeLines = normalizedCompositeLines(items, productMap);
        for (const item of items) {
          const product: any = productMap.get(String(item.product_id));
          if (["simple", "production", "combo"].includes(product.product_type)) {
            const id = String(product.id);
            requiredStock.set(id, (requiredStock.get(id) ?? 0) + Number(item.quantity));
          }
        }
        const compositeIds = [...new Set(compositeLines.map((line: any) => String(line.product_id)))];
        if (compositeIds.length) {
          const { data: components, error: componentsError } = await admin.from("product_components")
            .select("parent_product_id, component_product_id, quantity, waste_pct")
            .in("parent_product_id", compositeIds);
          if (componentsError) return json({ error: "No se pudo verificar la receta de los productos compuestos." }, 503);
          for (const line of compositeLines) {
            for (const component of (components ?? []).filter((c: any) => c.parent_product_id === line.product_id)) {
              const id = String(component.component_product_id);
              const needed = Number(component.quantity) * Number(line.quantity) * (1 + Number(component.waste_pct ?? 0) / 100);
              requiredStock.set(id, (requiredStock.get(id) ?? 0) + needed);
            }
          }
        }
        const stockIds = [...requiredStock.keys()];
        if (stockIds.length) {
          const [
            { data: stockRows, error: stockError },
            { data: reservedRows, error: reservationError },
          ] = await Promise.all([
            admin.from("inventory_stocks").select("product_id, quantity").eq("branch_id", branchId).in("product_id", stockIds),
            admin.from("qr_inventory_reservations").select("product_id, quantity").eq("branch_id", branchId).is("released_at", null).in("product_id", stockIds),
          ]);
          if (stockError || reservationError) {
            return json({ error: "No se pudo verificar la existencia disponible. No se inició el cobro." }, 503);
          }
          const stockTotals = new Map<string, number>();
          const reservedTotals = new Map<string, number>();
          for (const row of stockRows ?? []) stockTotals.set(row.product_id, (stockTotals.get(row.product_id) ?? 0) + Number(row.quantity ?? 0));
          for (const row of reservedRows ?? []) reservedTotals.set(row.product_id, (reservedTotals.get(row.product_id) ?? 0) + Number(row.quantity ?? 0));
          for (const [productId, required] of requiredStock) {
            const available = (stockTotals.get(productId) ?? 0) - (reservedTotals.get(productId) ?? 0);
            if (available + 0.0001 < required) {
              const product = productMap.get(productId) as any;
              return json({ error: `Existencia insuficiente para ${product?.name ?? "un producto"}. Actualiza el ticket antes de cobrar.` }, 409);
            }
          }
        }
      }

      let subtotal = 0;
      let taxTotal = 0;
      let lineDiscountTotal = 0;
      const providerItems: any[] = [];
      const normalizedItems = items.map((item: any) => {
        const product = productMap.get(String(item.product_id));
        const quantity = Number(item.quantity);
        const unitPrice = Number(item.unit_price);
        const lineDiscount = Number(item.discount ?? 0);
        const taxRate = Number(item.tax_rate ?? product.tax_rate ?? 0);
        if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0 ||
            !Number.isFinite(lineDiscount) || lineDiscount < 0 || !Number.isFinite(taxRate) || taxRate < 0) {
          throw new Error("El ticket contiene cantidades o importes inválidos");
        }
        const lineSubtotal = Math.max(0, quantity * unitPrice - lineDiscount);
        const lineTax = lineSubtotal * taxRate / 100;
        subtotal += lineSubtotal;
        taxTotal += lineTax;
        lineDiscountTotal += Math.min(lineDiscount, quantity * unitPrice);
        providerItems.push({
          name: product.name,
          description: product.name,
          quantity,
          price: unitPrice,
          tax: lineTax / quantity,
        });
        return {
          product_id: product.id,
          quantity,
          unit_price: unitPrice,
          tax_rate: taxRate,
          discount: lineDiscount,
          modifiers: Array.isArray(item.modifiers) ? item.modifiers : [],
        };
      });

      const customerId = checkout.customer_id ? String(checkout.customer_id) : null;
      if (customerId) {
        const { data: customer } = await admin.from("customers")
          .select("id").eq("id", customerId).eq("tenant_id", tenantId).maybeSingle();
        if (!customer) return json({ error: "El cliente seleccionado ya no pertenece a esta empresa." }, 409);
      }

      const couponCode = String(checkout.coupon_code ?? "").trim().toUpperCase() || null;
      let discountTotal = Math.max(0, Number(checkout.discount_total ?? 0));
      if (!Number.isFinite(discountTotal)) return json({ error: "Descuento inválido" }, 400);
      if (couponCode) {
        const { data: coupon } = await admin.from("discount_codes")
          .select("id, discount_type, discount_value, starts_at, expires_at, max_uses, current_uses, is_active")
          .eq("tenant_id", tenantId).ilike("code", couponCode).eq("is_active", true).maybeSingle();
        const now = Date.now();
        if (!coupon || new Date(coupon.starts_at).getTime() > now ||
            (coupon.expires_at && new Date(coupon.expires_at).getTime() < now) ||
            (coupon.max_uses != null && Number(coupon.current_uses) >= Number(coupon.max_uses))) {
          return json({ error: "El cupón ya no es válido. Actualiza el ticket antes de cobrar." }, 409);
        }
        discountTotal = coupon.discount_type === "percentage"
          ? Math.round((subtotal + taxTotal) * Number(coupon.discount_value) / 100 * 100) / 100
          : Number(coupon.discount_value);
      }
      discountTotal = Math.min(Math.max(discountTotal, 0), subtotal + taxTotal);
      const tip = Math.max(0, Number(checkout.tip_amount ?? 0));
      const amount = Math.round((subtotal + taxTotal - discountTotal + tip) * 100) / 100;
      if (!Number.isFinite(amount) || amount <= 0) return json({ error: "El importe EnZona debe ser mayor que cero" }, 400);

      const idempotencyKey = String(body.idempotency_key ?? "");
      if (!/^[A-Za-z0-9_-]{12,80}$/.test(idempotencyKey)) {
        return json({ error: "Clave idempotente inválida" }, 400);
      }
      const { data: existing } = await admin.from("enzona_payment_intents")
        .select("id, transaction_uuid, amount, status, confirmation_url, expires_at, sale_id")
        .eq("tenant_id", tenantId).eq("idempotency_key", idempotencyKey).maybeSingle();
      if (existing) return json({ intent: { ...existing, transaction_uuid: existing.transaction_uuid ?? "", amount: Number(existing.amount) }, reused: true });

      const intentId = crypto.randomUUID();
      const merchantOpId = String(Math.floor(100000000000 + Math.random() * 900000000000));
      const host = tenant?.domain
        ? (String(tenant.domain).startsWith("http") ? String(tenant.domain) : `https://${tenant.domain}`)
        : "https://greys.onrender.com";
      const returnUrl = `${host}/pos?enzona=return&intent=${intentId}`;
      const cancelUrl = `${host}/pos?enzona=cancel&intent=${intentId}`;
      const checkoutPayload = {
        items: normalizedItems,
        discount_total: discountTotal,
        notes: null,
        customer_id: customerId,
        channel,
        tip_amount: tip,
        coupon_code: couponCode,
      };
      const { error: insertError } = await admin.from("enzona_payment_intents").insert({
        id: intentId,
        tenant_id: tenantId,
        branch_id: branchId,
        cash_session_id: cashSessionId,
        initiated_by: userId,
        merchant_op_id: merchantOpId,
        idempotency_key: idempotencyKey,
        amount,
        currency: "CUP",
        status: "creating",
        return_url: returnUrl,
        cancel_url: cancelUrl,
        expires_at: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
        checkout_payload: checkoutPayload,
        checkout_client_mutation_id: intentId,
        request_payload: { channel, item_count: normalizedItems.length },
      });
      if (insertError) {
        if (insertError.code === "23505") {
          const { data: duplicate } = await admin.from("enzona_payment_intents")
            .select("id, transaction_uuid, amount, status, confirmation_url, expires_at, sale_id")
            .eq("tenant_id", tenantId).eq("idempotency_key", idempotencyKey).maybeSingle();
          if (duplicate) return json({ intent: { ...duplicate, transaction_uuid: duplicate.transaction_uuid ?? "", amount: Number(duplicate.amount) }, reused: true });
        }
        return json({ error: "No se pudo reservar el intento de pago" }, 500);
      }

      // Reserve the exact stock allocation atomically before creating the
      // provider charge. Other sales/transfers/count adjustments now see this
      // hold through the inventory_stocks guard trigger.
      const { error: reservationError } = await admin.rpc("reserve_enzona_inventory", {
        _intent_id: intentId,
      });
      if (reservationError) {
        await admin.from("enzona_payment_intents").update({
          status: "failed",
          provider_response: { local_error: "inventory_reservation_failed" },
          updated_at: new Date().toISOString(),
        }).eq("id", intentId);
        return json({
          error: reservationError.message?.includes("Existencia insuficiente")
            ? reservationError.message
            : "No se pudo reservar la existencia para este cobro. No se envió ninguna solicitud a EnZona.",
        }, 409);
      }

      const paymentPayload = {
        merchant_uuid: config.merchant_uuid,
        merchant_op_id: Number(merchantOpId),
        currency: "CUP",
        amount: {
          total: amount,
          details: { shipping: 0, tax: 0, discount: discountTotal + lineDiscountTotal, tip },
        },
        items: providerItems,
        description: `Venta BARYKA · ${branchId.slice(0, 8)}`,
        return_url: returnUrl,
        cancel_url: cancelUrl,
      };
      const { response: createResponse, data: created } = await providerRequest("/payments", "POST", paymentPayload);
      const transactionUuid = created?.transaction_uuid ?? created?.transactionUUID ?? created?.transaction?.transaction_uuid;
      const links = Array.isArray(created?.links) ? created.links : [];
      const confirmationUrl = created?.confirmation_url ?? created?.confirmationUrl ?? created?.link_confirm ??
        links.find((link: any) => String(link.rel ?? "").toLowerCase() === "confirm")?.href;
      if (!createResponse.ok || !transactionUuid || !confirmationUrl) {
        const failed = createResponse.status >= 400 && createResponse.status < 500;
        const localStatus = failed ? "failed" : "reconciliation_required";
        await admin.from("enzona_payment_intents").update({
          status: localStatus,
          provider_response: { http_status: createResponse.status, response: safeProviderData(created) },
          updated_at: new Date().toISOString(),
        }).eq("id", intentId);
        return json({
          intent: { id: intentId, transaction_uuid: "", amount, status: localStatus, confirmation_url: null },
          message: failed
            ? "EnZona rechazó la solicitud. No se ha registrado ninguna venta."
            : "No se pudo confirmar la respuesta de EnZona. BARYKA consultará la operación antes de permitir otro cobro.",
        });
      }

      const { error: updateError } = await admin.from("enzona_payment_intents").update({
        transaction_uuid: String(transactionUuid),
        confirmation_url: String(confirmationUrl),
        status: "pending",
        provider_response: safeProviderData(created),
        updated_at: new Date().toISOString(),
      }).eq("id", intentId);
      if (updateError) {
        return json({
          intent: {
            id: intentId,
            transaction_uuid: String(transactionUuid),
            amount,
            status: "pending",
            confirmation_url: String(confirmationUrl),
          },
          message: "EnZona creó el pago. BARYKA está recuperando la referencia en segundo plano; no inicies otro cobro.",
        });
      }
      return json({
        intent: {
          id: intentId,
          transaction_uuid: String(transactionUuid),
          amount,
          status: "pending",
          confirmation_url: String(confirmationUrl),
          expires_at: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
        },
      });
    }

    const intentId = String(body.intent_id ?? "");
    if (!intentId) return json({ error: "Falta intent_id" }, 400);
    const { data: intent, error: intentError } = await admin.from("enzona_payment_intents")
      .select("*").eq("id", intentId).eq("tenant_id", tenantId).eq("branch_id", branchId).maybeSingle();
    if (intentError || !intent) return json({ error: "Intento de pago no encontrado" }, 404);
    if (intent.initiated_by !== userId && !isSuperAdmin && !roles.some((r: any) => r.role === "owner" && (!r.branch_id || r.branch_id === branchId))) {
      return json({ error: "No tienes permiso para consultar este cobro" }, 403);
    }

    if (action === "cancel") {
      if (intent.status === "cancelled") return json({ status: "cancelled", intent_id: intentId, intent: intentSnapshot(intent, "cancelled") });
      if (intent.status !== "pending" || !intent.transaction_uuid) {
        return json({ error: "Solo se pueden cancelar pagos pendientes" }, 409);
      }
      const { response, data } = await providerRequest(`/payments/${encodeURIComponent(intent.transaction_uuid)}/cancel`, "POST", {});
      if (!response.ok) return json({ error: "EnZona no confirmó la cancelación. Consulta el estado antes de volver a cobrar." }, 409);
      await admin.from("enzona_payment_intents").update({
        status: "cancelled", provider_response: safeProviderData(data), updated_at: new Date().toISOString(),
      }).eq("id", intentId);
      return json({ status: "cancelled", intent_id: intentId, intent: intentSnapshot(intent, "cancelled") });
    }

    if (action !== "status") return json({ error: "Acción no soportada" }, 400);
    if (intent.status === "completed") return json({ status: "completed", sale_id: intent.sale_id, intent_id: intentId, intent: intentSnapshot(intent, "completed") });
    if (["cancelled", "failed", "expired"].includes(intent.status)) return json({ status: intent.status, intent_id: intentId, intent: intentSnapshot(intent) });

    if (!intent.transaction_uuid) {
      // Recover a create-payment response lost between EnZona and our database
      // by looking up the unique merchant operation identifier.
      const query = new URLSearchParams({
        merchant_uuid: config.merchant_uuid,
        merchant_op: String(intent.merchant_op_id),
        merchant_op_id: String(intent.merchant_op_id),
      });
      const { response: listResponse, data: listData } = await providerRequest(`/payments?${query.toString()}`);
      const rawOperations = Array.isArray(listData) ? listData
        : (listData?.operations ?? listData?.payments ?? listData?.items ?? []);
      const operations = Array.isArray(rawOperations) ? rawOperations : [];
      const recovered = operations.find((operation: any) =>
        String(operation?.merchant_op_id ?? operation?.merchantOpId ?? operation?.merchant_op ?? "") === String(intent.merchant_op_id)
        && (!operation?.merchant_uuid || String(operation.merchant_uuid) === String(config.merchant_uuid))
      ) ?? null;
      const recoveredUuid = recovered?.transaction_uuid ?? recovered?.transactionUUID;
      const recoveredLinks = Array.isArray(recovered?.links) ? recovered.links : [];
      const recoveredUrl = recovered?.confirmation_url ?? recovered?.confirmationUrl ??
        recovered?.link_confirm ?? recoveredLinks.find((link: any) => String(link.rel ?? "").toLowerCase() === "confirm")?.href;
      if (listResponse.ok && recoveredUuid) {
        intent.transaction_uuid = String(recoveredUuid);
        await admin.from("enzona_payment_intents").update({
          transaction_uuid: intent.transaction_uuid,
          confirmation_url: recoveredUrl ? String(recoveredUrl) : intent.confirmation_url,
          status: "pending",
          provider_response: safeProviderData(recovered),
          updated_at: new Date().toISOString(),
        }).eq("id", intentId);
        intent.status = "pending";
      } else if (intent.status === "reconciliation_required") {
        return json({
          status: "reconciliation_required",
          intent_id: intentId,
          intent: intentSnapshot(intent, "reconciliation_required"),
          message: "No se pudo recuperar automáticamente la referencia de EnZona. No vuelvas a cobrar; requiere conciliación administrativa.",
        });
      } else {
        return json({ status: "processing", intent_id: intentId, intent: intentSnapshot(intent, "processing"), retry_after_ms: 3000 });
      }
    }

    const { response: statusResponse, data: providerStatus } =
      await providerRequest(`/payments/${encodeURIComponent(intent.transaction_uuid)}`);
    if (!statusResponse.ok) {
      return json({ status: intent.status, intent_id: intentId, intent: intentSnapshot(intent), message: "No se pudo consultar EnZona; se reintentará sin crear otro cobro." }, 200);
    }

    const providerAmount = Number(providerStatus?.amount?.total ?? providerStatus?.amount_total ?? providerStatus?.price_total);
    const providerCurrency = String(providerStatus?.currency ?? intent.currency ?? "").toUpperCase();
    const providerUuid = providerStatus?.transaction_uuid ?? providerStatus?.transactionUUID;
    const providerMerchant = providerStatus?.merchant_uuid ?? providerStatus?.merchantUUID;
    if (!Number.isFinite(providerAmount) || Math.abs(providerAmount - Number(intent.amount)) > 0.01 ||
        providerCurrency !== "CUP" ||
        (providerUuid && String(providerUuid) !== String(intent.transaction_uuid)) ||
        (providerMerchant && String(providerMerchant) !== String(config.merchant_uuid))) {
      await admin.from("enzona_payment_intents").update({
        status: "reconciliation_required",
        provider_response: safeProviderData(providerStatus),
        updated_at: new Date().toISOString(),
      }).eq("id", intentId);
      return json({ status: "reconciliation_required", intent_id: intentId, intent: intentSnapshot(intent, "reconciliation_required"), message: "El importe consultado en EnZona no coincide con el importe de BARYKA. No se registrará la venta automáticamente." }, 200);
    }

    if (isFailed(providerStatus)) {
      const failedStatus = /cancel/.test(String(providerStatus?.status_denom ?? providerStatus?.status ?? "").toLowerCase()) ? "cancelled" : "failed";
      await admin.from("enzona_payment_intents").update({
        status: failedStatus, provider_response: safeProviderData(providerStatus), updated_at: new Date().toISOString(),
      }).eq("id", intentId);
      return json({ status: failedStatus, intent_id: intentId, intent: intentSnapshot(intent, failedStatus) });
    }

    let providerCompleted = isProviderCompleted(providerStatus);
    if (!providerCompleted && isConfirmed(providerStatus)) {
      await admin.from("enzona_payment_intents").update({
        status: "confirmed", provider_response: safeProviderData(providerStatus), updated_at: new Date().toISOString(),
      }).eq("id", intentId);
      const { response: completeResponse, data: completeData } =
        await providerRequest(`/payments/${encodeURIComponent(intent.transaction_uuid)}/complete`, "POST", {});
      if (!completeResponse.ok) {
        return json({ status: "confirmed", intent_id: intentId, intent: intentSnapshot(intent, "confirmed"), message: "EnZona confirmó la autorización; se reintentará completar el pago." }, 200);
      }
      if (isFailed(completeData)) {
        await admin.from("enzona_payment_intents").update({
          status: "failed", provider_response: safeProviderData(completeData), updated_at: new Date().toISOString(),
        }).eq("id", intentId);
        return json({ status: "failed", intent_id: intentId, intent: intentSnapshot(intent, "failed") });
      }
      const returnedUuid = completeData?.transaction_uuid ?? completeData?.transactionUUID;
      const completedAmount = Number(completeData?.amount?.total ?? completeData?.amount_total ?? completeData?.price_total);
      const completedCurrency = String(completeData?.currency ?? "").toUpperCase();
      const completedStatusCode = Number(completeData?.status_code ?? completeData?.statusCode);
      const completedStatusLabel = String(completeData?.status_denom ?? completeData?.statusDenom ?? completeData?.status ?? "").toLowerCase();
      const completionConfirmed = completedStatusCode === 1116 || completedStatusLabel.includes("confirmad");
      if ((returnedUuid && String(returnedUuid) !== String(intent.transaction_uuid)) ||
          (Number.isFinite(completedAmount) && Math.abs(completedAmount - Number(intent.amount)) > 0.01) ||
          (completedCurrency && completedCurrency !== "CUP") ||
          !completionConfirmed) {
        await admin.from("enzona_payment_intents").update({
          status: "reconciliation_required",
          provider_response: safeProviderData(completeData),
          updated_at: new Date().toISOString(),
        }).eq("id", intentId);
        return json({ status: "reconciliation_required", intent_id: intentId, intent: intentSnapshot(intent, "reconciliation_required"), message: "EnZona respondió al completar, pero no se pudo verificar el estado final, el importe o la moneda. No se registrará la venta automáticamente." }, 200);
      }
      providerCompleted = true;
      await admin.from("enzona_payment_intents").update({
        status: "provider_completed", provider_response: safeProviderData(completeData), updated_at: new Date().toISOString(),
      }).eq("id", intentId);
    }

    if (!providerCompleted) {
      await admin.from("enzona_payment_intents").update({
        provider_response: safeProviderData(providerStatus), updated_at: new Date().toISOString(),
      }).eq("id", intentId);
      if (new Date(intent.expires_at).getTime() < Date.now()) {
        const { response: cancelResponse } = await providerRequest(
          `/payments/${encodeURIComponent(intent.transaction_uuid)}/cancel`, "POST", {}
        );
        if (cancelResponse.ok) {
          await admin.from("enzona_payment_intents").update({
            status: "cancelled", updated_at: new Date().toISOString(),
          }).eq("id", intentId);
          return json({ status: "cancelled", intent_id: intentId, intent: intentSnapshot(intent, "cancelled"), message: "El intento venció y EnZona confirmó su cancelación." });
        }
        return json({ status: "pending", intent_id: intentId, intent: intentSnapshot(intent, "pending"), message: "El intento superó el tiempo previsto, pero EnZona aún no confirmó la cancelación. No vuelvas a cobrar." });
      }
      return json({ status: "pending", intent_id: intentId, intent: intentSnapshot(intent, "pending") });
    }

    const { data: saleId, error: finalizeError } = await actorDb.rpc("finalize_enzona_payment_sale", { _intent_id: intentId });
    if (finalizeError || !saleId) {
      await admin.from("enzona_payment_intents").update({
        status: "reconciliation_required",
        updated_at: new Date().toISOString(),
      }).eq("id", intentId);
      return json({
        status: "reconciliation_required",
        intent_id: intentId,
        intent: intentSnapshot(intent, "reconciliation_required"),
        message: "EnZona completó el pago. BARYKA está intentando recuperar el registro de la venta; no vuelvas a cobrar al cliente.",
      }, 200);
    }
    return json({ status: "completed", intent_id: intentId, sale_id: saleId, intent: intentSnapshot(intent, "completed", saleId) });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Error interno procesando EnZona" }, 500);
  }
});
