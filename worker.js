var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

var TESTNET_VALIDATION_KEY = "701dbef7bde68fb22821c5c55342a979a8ed0054b1a6b3851d00cd5017384795d6ba159926efaaec752ef8298b24fa58294dcc02812a3d0ebaae93d11268196d";

// worker.js
var worker_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/validation-key.txt") {
      if (env.PI_VALIDATION_KEY) {
        return new Response(env.PI_VALIDATION_KEY, {
          status: 200,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      }
      if (env.ASSETS) {
        return await env.ASSETS.fetch(new Request(url.toString(), {
          method: "GET",
          headers: request.headers
        }));
      }
      return new Response(TESTNET_VALIDATION_KEY, {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
    }
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(request)
      });
    }
    if (url.pathname === "/api/pi/approve" || url.pathname === "/api/pi/complete") {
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
      } catch (err) {
        return jsonResponse(
          { error: "Invalid JSON body", details: err.message },
          400,
          request
        );
      }
    }
    if (request.method === "GET" || request.method === "HEAD") {
      if (url.pathname === "/" && !env.ASSETS) {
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
      if (env.ASSETS) {
        const assetRequest = new Request(url.toString(), {
          method: "GET",
          headers: request.headers
        });
        const assetResponse = await env.ASSETS.fetch(assetRequest);
        if (url.pathname === "/favicon.ico" && assetResponse.status === 404) {
          return new Response(null, { status: 204 });
        }
        return assetResponse;
      }
      if (url.pathname === "/") {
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
      return jsonResponse({ error: "Not found" }, 404, request);
    }
    return jsonResponse({ error: "Method not allowed" }, 405, request);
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
__name(corsHeaders, "corsHeaders");
function jsonResponse(data, status, request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(request)
    }
  });
}
__name(jsonResponse, "jsonResponse");
function piBaseUrl(env) {
  return env.PI_API_BASE_URL || "https://api.minepi.com";
}
__name(piBaseUrl, "piBaseUrl");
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
__name(getPiPayment, "getPiPayment");
async function saveOrderRecord(env, key, value) {
  if (env.ORDERS_KV && typeof env.ORDERS_KV.put === "function") {
    await env.ORDERS_KV.put(key, JSON.stringify(value));
  }
}
__name(saveOrderRecord, "saveOrderRecord");
async function handleApprove(body, env, request) {
  const { paymentId, bookId } = body || {};
  if (!paymentId) {
    return jsonResponse({ error: "paymentId is required" }, 400, request);
  }
  if (!env.PI_API_KEY) {
    return jsonResponse({ error: "PI_API_KEY is missing" }, 500, request);
  }
  let paymentData;
  try {
    paymentData = await getPiPayment(paymentId, env);
  } catch (err) {
    return jsonResponse(
      { error: "Failed to verify payment with Pi API", details: err.message },
      502,
      request
    );
  }
  if (paymentData.cancelled || (paymentData.status && paymentData.status.cancelled)) {
    return jsonResponse({ error: "Payment cancelled" }, 400, request);
  }
  if (paymentData.status && paymentData.status.developer_approved) {
    await saveOrderRecord(env, `order:${paymentId}`, {
      paymentId,
      bookId: bookId || null,
      network: env.PI_NETWORK || "testnet",
      status: "approved",
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    return jsonResponse({ approved: true, alreadyApproved: true, paymentId, bookId: bookId || null }, 200, request);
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
    network: env.PI_NETWORK || "testnet",
    status: "approved",
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  return jsonResponse({ approved: true, paymentId, bookId: bookId || null }, 200, request);
}
__name(handleApprove, "handleApprove");
async function handleComplete(body, env, request) {
  const { paymentId, txid, bookId } = body || {};
  if (!paymentId) {
    return jsonResponse({ error: "paymentId is required" }, 400, request);
  }
  if (!env.PI_API_KEY) {
    return jsonResponse({ error: "PI_API_KEY is missing" }, 500, request);
  }
  let paymentData;
  try {
    paymentData = await getPiPayment(paymentId, env);
  } catch (err) {
    return jsonResponse(
      { error: "Failed to verify payment with Pi API", details: err.message },
      502,
      request
    );
  }
  const finalTxid = txid || paymentData.transaction && paymentData.transaction.txid;
  if (paymentData.status && paymentData.status.developer_completed) {
    await saveOrderRecord(env, `order:${paymentId}`, {
      paymentId,
      txid: finalTxid || null,
      bookId: bookId || null,
      network: env.PI_NETWORK || "testnet",
      status: "completed",
      completedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    return jsonResponse(
      { completed: true, alreadyCompleted: true, paymentId, txid: finalTxid || null, bookId: bookId || null },
      200,
      request
    );
  }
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
    network: env.PI_NETWORK || "testnet",
    status: "completed",
    completedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  return jsonResponse(
    { completed: true, paymentId, txid: finalTxid, bookId: bookId || null },
    200,
    request
  );
}
__name(handleComplete, "handleComplete");
export {
  worker_default as default
};
//# sourceMappingURL=worker.js.map
