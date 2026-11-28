export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(request)
      });
    }

    if (request.method === "GET" && url.pathname === "/") {
      return jsonResponse(
        {
          ok: true,
          service: "Asmar 1972 Pi Ecosystem Worker",
          endpoints: ["/api/pi/approve", "/api/pi/complete"]
        },
        200,
        request
      );
    }

    if (request.method !== "POST") {
      return jsonResponse({ error: "Method not allowed" }, 405, request);
    }

    try {
      const body = await request.json();

      if (url.pathname === "/api/pi/approve") {
        return await handleApprove(body, env, request);
      }

      if (url.pathname === "/api/pi/complete") {
        return await handleComplete(body, env, request);
      }

      return jsonResponse({ error: "Not found" }, 404, request);
    } catch (err) {
      return jsonResponse(
        { error: "Invalid JSON body", details: err.message },
        400,
        request
      );
    }
  }
};

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "*";
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Vary": "Origin"
  };
}

function jsonResponse(data, status, request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(request)
    }
  });
}

function piBaseUrl(env) {
  return env.PI_API_BASE_URL || "https://api.minepi.com";
}

async function getPiPayment(paymentId, env) {
  const res = await fetch(`${piBaseUrl(env)}/v2/payments/${encodeURIComponent(paymentId)}`, {
    method: "GET",
    headers: {
      "Authorization": `Key ${env.PI_API_KEY}`,
      "Content-Type": "application/json"
    }
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Pi GET failed (${res.status}): ${text}`);
  }

  return await res.json();
}

async function saveOrderRecord(env, key, value) {
  if (env.ORDERS_KV && typeof env.ORDERS_KV.put === "function") {
    await env.ORDERS_KV.put(key, JSON.stringify(value));
  }
}

async function handleApprove(body, env, request) {
  const { paymentId, bookId } = body || {};
  if (!paymentId) {
    return jsonResponse({ error: "paymentId is required" }, 400, request);
  }
  if (!env.PI_API_KEY) {
    return jsonResponse({ error: "PI_API_KEY is missing" }, 500, request);
  }

  const paymentData = await getPiPayment(paymentId, env);
  if (paymentData.cancelled) {
    return jsonResponse({ error: "Payment cancelled" }, 400, request);
  }

  const approveRes = await fetch(
    `${piBaseUrl(env)}/v2/payments/${encodeURIComponent(paymentId)}/approve`,
    {
      method: "POST",
      headers: {
        "Authorization": `Key ${env.PI_API_KEY}`,
        "Content-Type": "application/json"
      }
    }
  );

  const approveJson = await approveRes.json().catch(() => ({}));
  if (!approveRes.ok) {
    return jsonResponse(
      { error: "Pi approve rejected", details: approveJson },
      approveRes.status,
      request
    );
  }

  await saveOrderRecord(env, `order:${paymentId}`, {
    paymentId,
    bookId: bookId || null,
    status: "approved",
    updatedAt: new Date().toISOString()
  });

  return jsonResponse({ approved: true, paymentId, bookId: bookId || null }, 200, request);
}

async function handleComplete(body, env, request) {
  const { paymentId, txid, bookId } = body || {};
  if (!paymentId) {
    return jsonResponse({ error: "paymentId is required" }, 400, request);
  }
  if (!env.PI_API_KEY) {
    return jsonResponse({ error: "PI_API_KEY is missing" }, 500, request);
  }

  const paymentData = await getPiPayment(paymentId, env);
  const finalTxid = txid || (paymentData.transaction && paymentData.transaction.txid);

  if (!finalTxid) {
    return jsonResponse({ error: "Missing txid" }, 400, request);
  }

  const completeRes = await fetch(
    `${piBaseUrl(env)}/v2/payments/${encodeURIComponent(paymentId)}/complete`,
    {
      method: "POST",
      headers: {
        "Authorization": `Key ${env.PI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ txid: finalTxid })
    }
  );

  const completeJson = await completeRes.json().catch(() => ({}));
  if (!completeRes.ok) {
    return jsonResponse(
      { error: "Pi complete rejected", details: completeJson },
      completeRes.status,
      request
    );
  }

  await saveOrderRecord(env, `order:${paymentId}`, {
    paymentId,
    txid: finalTxid,
    bookId: bookId || null,
    status: "completed",
    completedAt: new Date().toISOString()
  });

  return jsonResponse(
    { completed: true, paymentId, txid: finalTxid, bookId: bookId || null },
    200,
    request
  );
}