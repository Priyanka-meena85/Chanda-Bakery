const maxRequestBodyBytes = 1024 * 1024;
const allowedMethods = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);

function proxyError(status, error) {
  return Response.json({ error }, {
    status,
    headers: { "Cache-Control": "no-store" }
  });
}

export default {
  async fetch(request) {
    const backendUrl = process.env.BAKERY_API_URL;
    const proxyToken = process.env.BAKERY_PROXY_TOKEN;
    if (!backendUrl || !proxyToken) {
      return proxyError(503, "The bakery API proxy is not configured.");
    }

    let backendOrigin;
    try {
      backendOrigin = new URL(backendUrl);
    } catch {
      return proxyError(503, "The bakery API proxy has an invalid backend URL.");
    }
    if (backendOrigin.protocol !== "https:" || backendOrigin.pathname !== "/" || backendOrigin.search || backendOrigin.hash) {
      return proxyError(503, "The bakery API backend URL must be an HTTPS origin.");
    }

    const incomingUrl = new URL(request.url);
    if (!incomingUrl.pathname.startsWith("/api/")) {
      return proxyError(404, "API route not found.");
    }
    if (!allowedMethods.has(request.method)) {
      return proxyError(405, "This API method is not supported.");
    }

    const upstreamUrl = new URL(incomingUrl.pathname + incomingUrl.search, backendOrigin.origin);
    const headers = new Headers();
    for (const name of ["accept", "content-type", "cookie", "origin", "x-csrf-token"]) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    const clientIp = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip");
    if (clientIp) headers.set("x-forwarded-for", clientIp);
    headers.set("x-chanda-proxy-token", proxyToken);

    let body;
    if (!["GET", "HEAD"].includes(request.method)) {
      body = await request.arrayBuffer();
      if (body.byteLength > maxRequestBodyBytes) {
        return proxyError(413, "Request body is too large.");
      }
    }

    try {
      const upstreamResponse = await fetch(upstreamUrl, {
        method: request.method,
        headers,
        body,
        redirect: "manual",
        signal: request.signal
      });
      const responseHeaders = new Headers(upstreamResponse.headers);
      responseHeaders.delete("content-encoding");
      responseHeaders.delete("content-length");
      responseHeaders.delete("transfer-encoding");
      responseHeaders.set("Cache-Control", "no-store");
      return new Response(upstreamResponse.body, {
        status: upstreamResponse.status,
        headers: responseHeaders
      });
    } catch (error) {
      console.error("Bakery API upstream request failed:", error.name);
      return proxyError(502, "The bakery service is temporarily unavailable.");
    }
  }
};
