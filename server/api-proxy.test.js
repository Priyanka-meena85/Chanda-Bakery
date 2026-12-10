import test from "node:test";
import assert from "node:assert/strict";
import proxy from "../api/proxy.js";

test("Vercel API proxy forwards API requests and same-origin auth headers", async () => {
  const previousBackend = process.env.BAKERY_API_URL;
  const previousToken = process.env.BAKERY_PROXY_TOKEN;
  const previousFetch = globalThis.fetch;
  let upstream;
  process.env.BAKERY_API_URL = "https://chanda-api.onrender.com";
  process.env.BAKERY_PROXY_TOKEN = "private-proxy-secret";
  globalThis.fetch = async (url, options) => {
    upstream = { url: String(url), options };
    return new Response(JSON.stringify({ ok: true }), {
      status: 201,
      headers: { "Content-Type": "application/json", "Set-Cookie": "chanda_session=test; HttpOnly; Secure; SameSite=Strict" }
    });
  };

  try {
    const request = new Request("https://chanda-bakery.vercel.app/api/admin/analytics?days=30", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: "chanda_csrf=token",
        Origin: "https://chanda-bakery.vercel.app",
        "X-CSRF-Token": "token",
        "X-Forwarded-For": "203.0.113.10"
      },
      body: JSON.stringify({ action: "test" })
    });
    const response = await proxy.fetch(request);

    assert.equal(upstream.url, "https://chanda-api.onrender.com/api/admin/analytics?days=30");
    assert.equal(upstream.options.headers.get("cookie"), "chanda_csrf=token");
    assert.equal(upstream.options.headers.get("origin"), null);
    assert.equal(upstream.options.headers.get("x-chanda-proxy-host"), "chanda-bakery.vercel.app");
    assert.equal(upstream.options.headers.get("x-csrf-token"), "token");
    assert.equal(upstream.options.headers.get("x-chanda-proxy-token"), "private-proxy-secret");
    assert.equal(upstream.options.headers.get("x-forwarded-for"), "203.0.113.10");
    assert.deepEqual(JSON.parse(new TextDecoder().decode(upstream.options.body)), { action: "test" });
    assert.equal(response.status, 201);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(response.headers.get("set-cookie"), /chanda_session=test/);
    assert.deepEqual(await response.json(), { ok: true });
  } finally {
    globalThis.fetch = previousFetch;
    if (previousBackend === undefined) delete process.env.BAKERY_API_URL;
    else process.env.BAKERY_API_URL = previousBackend;
    if (previousToken === undefined) delete process.env.BAKERY_PROXY_TOKEN;
    else process.env.BAKERY_PROXY_TOKEN = previousToken;
  }
});

test("Vercel API proxy trims env vars and handles 204 responses without body", async () => {
  const previousBackend = process.env.BAKERY_API_URL;
  const previousToken = process.env.BAKERY_PROXY_TOKEN;
  const previousFetch = globalThis.fetch;
  let upstream;
  process.env.BAKERY_API_URL = "  https://chanda-api.onrender.com/  ";
  process.env.BAKERY_PROXY_TOKEN = "  private-proxy-secret\n";
  globalThis.fetch = async (url, options) => {
    upstream = { url: String(url), options };
    return new Response(null, { status: 204 });
  };

  try {
    const request = new Request("https://chanda-bakery.vercel.app/api/auth/logout", {
      method: "POST",
      headers: { Origin: "https://chanda-bakery.vercel.app" }
    });
    const response = await proxy.fetch(request);

    assert.equal(upstream.url, "https://chanda-api.onrender.com/api/auth/logout");
    assert.equal(upstream.options.headers.get("x-chanda-proxy-token"), "private-proxy-secret");
    assert.equal(upstream.options.body, undefined);
    assert.equal(response.status, 204);
    assert.equal(response.body, null);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousBackend === undefined) delete process.env.BAKERY_API_URL;
    else process.env.BAKERY_API_URL = previousBackend;
    if (previousToken === undefined) delete process.env.BAKERY_PROXY_TOKEN;
    else process.env.BAKERY_PROXY_TOKEN = previousToken;
  }
});

test("Vercel API proxy fails closed when backend configuration is missing", async () => {
  const previousBackend = process.env.BAKERY_API_URL;
  const previousToken = process.env.BAKERY_PROXY_TOKEN;
  delete process.env.BAKERY_API_URL;
  delete process.env.BAKERY_PROXY_TOKEN;

  try {
    const response = await proxy.fetch(new Request("https://chanda-bakery.vercel.app/api/products"));
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "The bakery API proxy is not configured." });
  } finally {
    if (previousBackend === undefined) delete process.env.BAKERY_API_URL;
    else process.env.BAKERY_API_URL = previousBackend;
    if (previousToken === undefined) delete process.env.BAKERY_PROXY_TOKEN;
    else process.env.BAKERY_PROXY_TOKEN = previousToken;
  }
});

test("Vercel API proxy returns 504 JSON when upstream times out", async () => {
  const previousBackend = process.env.BAKERY_API_URL;
  const previousToken = process.env.BAKERY_PROXY_TOKEN;
  const previousFetch = globalThis.fetch;
  process.env.BAKERY_API_URL = "https://chanda-api.onrender.com";
  process.env.BAKERY_PROXY_TOKEN = "private-proxy-secret";
  globalThis.fetch = async () => {
    const error = new Error("The operation timed out");
    error.name = "TimeoutError";
    throw error;
  };

  try {
    const response = await proxy.fetch(new Request("https://chanda-bakery.vercel.app/api/products"));
    assert.equal(response.status, 504);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), {
      error: "The bakery server is taking too long to respond. Please try again in a moment."
    });
  } finally {
    globalThis.fetch = previousFetch;
    if (previousBackend === undefined) delete process.env.BAKERY_API_URL;
    else process.env.BAKERY_API_URL = previousBackend;
    if (previousToken === undefined) delete process.env.BAKERY_PROXY_TOKEN;
    else process.env.BAKERY_PROXY_TOKEN = previousToken;
  }
});

test("Vercel API proxy resolves multi-segment rewritten paths and blocks direct /api/proxy hits", async () => {
  const previousBackend = process.env.BAKERY_API_URL;
  const previousToken = process.env.BAKERY_PROXY_TOKEN;
  const previousFetch = globalThis.fetch;
  let upstreamUrl;
  process.env.BAKERY_API_URL = "https://chanda-api.onrender.com";
  process.env.BAKERY_PROXY_TOKEN = "private-proxy-secret";
  globalThis.fetch = async (url) => {
    upstreamUrl = String(url);
    return new Response(JSON.stringify({ setupRequired: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };

  try {
    const rewritten = await proxy.fetch(
      new Request("https://chanda-bakery.vercel.app/api/proxy?__bakery_path=admin/analytics&days=30")
    );
    assert.equal(rewritten.status, 200);
    assert.equal(upstreamUrl, "https://chanda-api.onrender.com/api/admin/analytics?days=30");
    assert.deepEqual(await rewritten.json(), { setupRequired: true });

    const direct = await proxy.fetch(new Request("https://chanda-bakery.vercel.app/api/proxy"));
    assert.equal(direct.status, 404);
    assert.deepEqual(await direct.json(), { error: "API route not found." });
  } finally {
    globalThis.fetch = previousFetch;
    if (previousBackend === undefined) delete process.env.BAKERY_API_URL;
    else process.env.BAKERY_API_URL = previousBackend;
    if (previousToken === undefined) delete process.env.BAKERY_PROXY_TOKEN;
    else process.env.BAKERY_PROXY_TOKEN = previousToken;
  }
});

test("Vercel API proxy blocks mismatched origins and edge-caches public catalog GETs", async () => {
  const previousBackend = process.env.BAKERY_API_URL;
  const previousToken = process.env.BAKERY_PROXY_TOKEN;
  const previousFetch = globalThis.fetch;
  let capturedHeaders;
  process.env.BAKERY_API_URL = "https://chanda-api.onrender.com";
  process.env.BAKERY_PROXY_TOKEN = "private-proxy-secret";
  globalThis.fetch = async (_url, options) => {
    capturedHeaders = options.headers;
    return new Response(JSON.stringify([{ id: "cake-1" }]), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Set-Cookie": "chanda_csrf=secret; Path=/"
      }
    });
  };

  try {
    const evil = await proxy.fetch(new Request("https://chanda-bakery-preview.vercel.app/api/auth/register", {
      method: "POST",
      headers: { Origin: "https://evil.example" }
    }));
    assert.equal(evil.status, 403);

    const forwarded = await proxy.fetch(new Request("https://internal-vercel-fn.local/api/auth/register", {
      method: "POST",
      headers: {
        Origin: "https://chanda-bakery.vercel.app",
        "X-Forwarded-Host": "chanda-bakery.vercel.app",
        "X-Forwarded-Proto": "https"
      }
    }));
    assert.equal(forwarded.status, 200);
    assert.equal(capturedHeaders.get("x-chanda-proxy-host"), "chanda-bakery.vercel.app");
    assert.equal(capturedHeaders.get("origin"), null);

    const catalog = await proxy.fetch(new Request("https://chanda-bakery-preview.vercel.app/api/products"));
    assert.equal(catalog.status, 200);
    assert.equal(capturedHeaders.get("x-chanda-proxy-host"), "chanda-bakery-preview.vercel.app");
    assert.equal(catalog.headers.get("cache-control"), "public, s-maxage=60, stale-while-revalidate=300");
    assert.equal(catalog.headers.getSetCookie().length, 0);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousBackend === undefined) delete process.env.BAKERY_API_URL;
    else process.env.BAKERY_API_URL = previousBackend;
    if (previousToken === undefined) delete process.env.BAKERY_PROXY_TOKEN;
    else process.env.BAKERY_PROXY_TOKEN = previousToken;
  }
});
