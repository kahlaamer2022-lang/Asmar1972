const BOOK_PRICES_PI = {
  "book-1": 1,
  "book-2": 1,
  "book-3": 1.5,
  "book-4": 1.5,
  "book-5": 1,
  "book-6": 1.5,
  "book-7": 2,
  "book-8": 2,
  "book-9": 3
};

const CSP_HEADER = [
  "frame-ancestors 'self' https://*.pinet.com https://*.minepi.com",
  "connect-src 'self' https://socialchain.app https://api.minepi.com https://asmar1972.kahlaamer2022.workers.dev"
].join("; ");

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/validation-key.txt") {
      const validationKey = typeof env.PI_VALIDATION_KEY === "string" ? env.PI_VALIDATION_KEY.trim() : "";
      if (!validationKey) {
        return new Response("Validation key not configured", {
          status: 404,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store"
          }
        });
      }
      return new Response(validationKey, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store"
        }
      });
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(request)
      });
    }

    if (url.pathname === "/api/admin/payments") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "Method not allowed" }, 405, request);
      }
      const adminKey = typeof env.ADMIN_KEY === "string" ? env.ADMIN_KEY.trim() : "";
      const rawKey = url.searchParams.get("key");
      const providedKey = rawKey ? rawKey.trim() : "";
      if (!adminKey) {
        return jsonResponse({ error: "Unauthorized" }, 401, request);
      }
      if (providedKey !== adminKey) {
        return jsonResponse({ error: "Unauthorized" }, 401, request);
      }
      if (!env.ORDERS_KV) {
        return jsonResponse({ error: "ORDERS_KV is not bound" }, 500, request);
      }
      if (typeof env.ORDERS_KV.list !== "function") {
        return jsonResponse({ error: "ORDERS_KV is not bound" }, 500, request);
      }

      const list = await env.ORDERS_KV.list({ prefix: "order:" });
      const items = [];
      for (const k of list.keys) {
        const val = await env.ORDERS_KV.get(k.name, "json");
        if (val) items.push(val);
      }
      items.sort((a, b) => {
        const da = a.updatedAt ? a.updatedAt : (a.completedAt ? a.completedAt : "");
        const db = b.updatedAt ? b.updatedAt : (b.completedAt ? b.completedAt : "");
        return db.localeCompare(da);
      });

      return new Response(JSON.stringify({ count: items.length, payments: items }, null, 2), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          ...corsHeaders(request)
        }
      });
    }

    if (url.pathname === "/api/user/purchases") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "Method not allowed" }, 405, request);
      }
      const rawUid = url.searchParams.get("uid");
      const uid = rawUid ? String(rawUid).trim() : "";
      if (!uid) {
        return jsonResponse({ error: "uid is required" }, 400, request);
      }
      if (!env.ORDERS_KV) {
        return jsonResponse({ error: "ORDERS_KV is not bound" }, 500, request);
      }
      if (typeof env.ORDERS_KV.get !== "function") {
        return jsonResponse({ error: "ORDERS_KV is not bound" }, 500, request);
      }
      const key = "user:" + uid + ":books";
      const raw = await env.ORDERS_KV.get(key, "json");
      const books = Array.isArray(raw) ? raw : [];
      return jsonResponse({ uid, books }, 200, request);
    }

    const isApprove = url.pathname === "/api/pi/approve";
    const isComplete = url.pathname === "/api/pi/complete";
if (isApprove ? true : isComplete) {
      if (request.method !== "POST") {
        return jsonResponse({ error: "Method not allowed" }, 405, request);
      }
      let body;
      try {
        body = await request.json();
      } catch (err) {
        return jsonResponse(
          { error: "Invalid JSON body", details: err && err.message ? err.message : "" },
          400,
          request
        );
      }
      try {
        if (isApprove) {
          return await handleApprove(body, env, request);
        }
        return await handleComplete(body, env, request);
      } catch (err) {
        return jsonResponse(
          { error: err && err.message ? err.message : "Pi API request failed" },
          502,
          request
        );
      }
    }

    const isGetOrHead = request.method === "GET" ? true : (request.method === "HEAD");
    if (isGetOrHead) {
      if (url.pathname === "/" && !env.ASSETS) {
        return jsonResponse(
          {
            ok: true,
            service: "Asmar 1972 Pi Ecosystem Worker",
            endpoints: ["/api/pi/approve", "/api/pi/complete", "/api/admin/payments", "/api/user/purchases"]
          },
          200,
          request
        );
      }
      if (env.ASSETS) {
        const assetRequest = new Request(url.toString(), {
          method: request.method,
          headers: request.headers
        });
        const assetResponse = await env.ASSETS.fetch(assetRequest);
        if (url.pathname === "/favicon.ico" && assetResponse.status === 404) {
          return new Response(null, { status: 204 });
        }
        return withEmbedHeaders(assetResponse);
      }
      return jsonResponse({ error: "Not found" }, 404, request);
    }

    return jsonResponse({ error: "Method not allowed" }, 405, request);
  }
};

function withEmbedHeaders(response) {
  const headers = new Headers(response.headers);
  headers.delete("X-Frame-Options");
  const rawType = headers.get("Content-Type");
  const contentType = (rawType ? rawType : "").toLowerCase();
  if (contentType.includes("text/html")) {
    headers.set("Content-Security-Policy", CSP_HEADER);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function corsHeaders(request) {
  const rawOrigin = request.headers.get("Origin");
  const origin = rawOrigin ? rawOrigin : "*";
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
  return env.PI_API_BASE_URL ? env.PI_API_BASE_URL : "https://api.minepi.com";
}

function getPiApiKey(env) {
  return (env.PI_NETWORK_API_KEY ? env.PI_NETWORK_API_KEY : (env.PI_API_KEY ? env.PI_API_KEY : "")).trim();
}

function detectMode(body, paymentData) {
  const rawMode = (body && body.mode) ? body.mode : ((paymentData && paymentData.network) ? paymentData.network : "");
  const s = String(rawMode).toLowerCase();
  if (s.includes("test")) return "test";
  if (s.includes("live")) return "live";
  if (s.includes("main")) return "live";
  return "test";
}

function validateBookAndAmount(bookId, paymentData) {
  const metaBookId = paymentData && paymentData.metadata && paymentData.metadata.bookId ? String(paymentData.metadata.bookId) : null;
  const requestedBookId = bookId ? String(bookId) : null;
  if (requestedBookId && metaBookId && requestedBookId !== metaBookId) {
    return { ok: false, error: "Book metadata mismatch" };
}
  const resolvedBookId = requestedBookId ? requestedBookId : metaBookId;
  if (!resolvedBookId) {
    return { ok: false, error: "Unknown or missing bookId" };
  }
  if (!Object.prototype.hasOwnProperty.call(BOOK_PRICES_PI, resolvedBookId)) {
    return { ok: false, error: "Unknown or missing bookId" };
  }
  const expectedAmount = BOOK_PRICES_PI[resolvedBookId];
  const actualAmount = Number(paymentData && paymentData.amount);
  if (!Number.isFinite(actualAmount)) {
    return { ok: false, error: "Payment amount mismatch" };
  }
  if (Math.abs(actualAmount - expectedAmount) >= 1e-9) {
    return { ok: false, error: "Payment amount mismatch" };
  }
  return { ok: true, bookId: resolvedBookId, amount: actualAmount };
}

async function getPiPayment(paymentId, env) {
  const apiKey = getPiApiKey(env);
  const res = await fetch(piBaseUrl(env) + "/v2/payments/" + encodeURIComponent(paymentId), {
    method: "GET",
    headers: {
      "Authorization": "Key " + apiKey,
      "Content-Type": "application/json"
    }
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error("Pi GET failed (" + res.status + "): " + text);
  }
  return await res.json();
}

async function recordUserPurchase(env, uid, bookId) {
  const cleanUid = uid ? String(uid).trim() : "";
  const cleanBook = bookId ? String(bookId).trim() : "";
  if (!cleanUid) return;
  if (!cleanBook) return;
  if (!env.ORDERS_KV) return;
  if (typeof env.ORDERS_KV.get !== "function") return;
  if (typeof env.ORDERS_KV.put !== "function") return;

  const key = "user:" + cleanUid + ":books";
  const current = await env.ORDERS_KV.get(key, "json");
  const map = {};
  if (Array.isArray(current)) {
    for (let i = 0; i < current.length; i += 1) {
      map[String(current[i])] = true;
    }
  }
  map[cleanBook] = true;
  await env.ORDERS_KV.put(key, JSON.stringify(Object.keys(map)));
}

async function saveOrderRecord(env, key, value) {
  if (env.ORDERS_KV && typeof env.ORDERS_KV.put === "function") {
    const existing = await env.ORDERS_KV.get(key, "json");
    const prev = existing ? existing : {};
    await env.ORDERS_KV.put(
      key,
      JSON.stringify({
        ...prev,
        ...value,
        updatedAt: new Date().toISOString()
      })
    );
  }
}

async function handleApprove(body, env, request) {
  const safeBody = body ? body : {};
  const paymentId = safeBody.paymentId;
  const bookId = safeBody.bookId;
  if (!paymentId) {
    return jsonResponse({ error: "paymentId is required" }, 400, request);
  }
  const apiKey = getPiApiKey(env);
  if (!apiKey) {
    return jsonResponse({ error: "PI_NETWORK_API_KEY is missing" }, 500, request);
  }
  const paymentData = await getPiPayment(paymentId, env);
  const isCancelled = paymentData.cancelled ? true : (paymentData.status && paymentData.status.cancelled ? true : false);
  if (isCancelled) {
    return jsonResponse({ error: "Payment cancelled" }, 400, request);
  }
  const check = validateBookAndAmount(bookId, paymentData);
  if (!check.ok) {
    return jsonResponse({ error: check.error }, 400, request);
  }
  const approveRes = await fetch(piBaseUrl(env) + "/v2/payments/" + encodeURIComponent(paymentId) + "/approve", {
    method: "POST",
    headers: {
      "Authorization": "Key " + apiKey,
      "Content-Type": "application/json"
    }
  });
  const approveJson = await approveRes.json().catch(() => ({}));
  if (!approveRes.ok) {
    return jsonResponse(
      { error: "Pi approve rejected", details: approveJson },
      approveRes.status,
      request
    );
  }
  await saveOrderRecord(env, "order:" + paymentId, {
    paymentId,
    bookId: check.bookId,
    amount: check.amount,
    mode: detectMode(safeBody, paymentData),
    uid: paymentData.user_uid ? paymentData.user_uid : null,
    status: "approved"
  });
  return jsonResponse({ approved: true, paymentId, bookId: check.bookId }, 200, request);
}
async function handleComplete(body, env, request) {
  const safeBody = body ? body : {};
  const paymentId = safeBody.paymentId;
  const txid = safeBody.txid;
  const bookId = safeBody.bookId;
  if (!paymentId) {
    return jsonResponse({ error: "paymentId is required" }, 400, request);
  }
  const apiKey = getPiApiKey(env);
  if (!apiKey) {
    return jsonResponse({ error: "PI_NETWORK_API_KEY is missing" }, 500, request);
  }
  const paymentData = await getPiPayment(paymentId, env);
  const isCancelled = paymentData.cancelled ? true : (paymentData.status && paymentData.status.cancelled ? true : false);
  if (isCancelled) {
    return jsonResponse({ error: "Payment cancelled" }, 400, request);
  }
  const check = validateBookAndAmount(bookId, paymentData);
  if (!check.ok) {
    return jsonResponse({ error: check.error }, 400, request);
  }
  const finalTxid = txid ? txid : (paymentData.transaction && paymentData.transaction.txid ? paymentData.transaction.txid : "");
  if (!finalTxid) {
    return jsonResponse({ error: "Missing txid" }, 400, request);
  }
  const completeRes = await fetch(piBaseUrl(env) + "/v2/payments/" + encodeURIComponent(paymentId) + "/complete", {
    method: "POST",
    headers: {
      "Authorization": "Key " + apiKey,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ txid: finalTxid })
  });
  const completeJson = await completeRes.json().catch(() => ({}));
  if (!completeRes.ok) {
    return jsonResponse(
      { error: "Pi complete rejected", details: completeJson },
      completeRes.status,
      request
    );
  }
  await saveOrderRecord(env, "order:" + paymentId, {
    paymentId,
    txid: finalTxid,
    bookId: check.bookId,
    amount: check.amount,
    mode: detectMode(safeBody, paymentData),
    uid: paymentData.user_uid ? paymentData.user_uid : null,
    status: "completed",
    completedAt: new Date().toISOString()
  });
  if (paymentData.user_uid) {
    await recordUserPurchase(env, paymentData.user_uid, check.bookId);
  }
  return jsonResponse(
    { completed: true, paymentId, txid: finalTxid, bookId: check.bookId },
    200,
    request
  );
}