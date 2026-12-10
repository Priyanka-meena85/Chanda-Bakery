const maxRequestBodyBytes = 1024 * 1024;
const upstreamTimeoutMs = 9000;
const allowedMethods = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);

function createUpstreamSignal(requestSignal) {
  const timeoutSignal = AbortSignal.timeout(upstreamTimeoutMs);
  if (requestSignal && typeof AbortSignal.any === "function") {
    return AbortSignal.any([requestSignal, timeoutSignal]);
  }
  return timeoutSignal;
}

function proxyError(status, error) {
  return Response.json({ error }, {
    status,
    headers: { "Cache-Control": "no-store" }
  });
}

export default {
  async fetch(request) {
    const backendUrl = process.env.BAKERY_API_URL?.trim();
    const proxyToken = process.env.BAKERY_PROXY_TOKEN?.trim();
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
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const effectiveHost = forwardedHost || incomingUrl.host;
    const allowedRequestOrigins = new Set([incomingUrl.origin]);
    if (forwardedHost) {
      allowedRequestOrigins.add(`${forwardedProto === "http" ? "http" : "https"}://${forwardedHost}`);
    }
    const requestOrigin = request.headers.get("origin");
    if (requestOrigin && !allowedRequestOrigins.has(requestOrigin)) {
      return proxyError(403, "This request origin is not allowed.");
    }
    const rewrittenPath = incomingUrl.searchParams.get("__bakery_path");
    if (rewrittenPath !== null) {
      incomingUrl.searchParams.delete("__bakery_path");
    }
    const targetPath = rewrittenPath !== null
      ? `/api/${rewrittenPath.replace(/^\/+/, "")}`
      : incomingUrl.pathname;

    if (!targetPath.startsWith("/api/") || targetPath === "/api/" || targetPath === "/api/proxy") {
      return proxyError(404, "API route not found.");
    }
    if (!allowedMethods.has(request.method)) {
      return proxyError(405, "This API method is not supported.");
    }

    const upstreamUrl = new URL(targetPath + incomingUrl.search, backendOrigin.origin);
    const headers = new Headers();
    for (const name of ["accept", "content-type", "cookie", "x-csrf-token"]) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    headers.set("x-chanda-proxy-host", effectiveHost);
    const clientIp = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip");
    if (clientIp) headers.set("x-forwarded-for", clientIp);
    headers.set("x-chanda-proxy-token", proxyToken);

    let body;
    if (!["GET", "HEAD"].includes(request.method)) {
      const buffer = await request.arrayBuffer();
      if (buffer.byteLength > maxRequestBodyBytes) {
        return proxyError(413, "Request body is too large.");
      }
      if (buffer.byteLength > 0) body = buffer;
    }

    try {
      const upstreamResponse = await fetch(upstreamUrl, {
        method: request.method,
        headers,
        body,
        redirect: "manual",
        signal: createUpstreamSignal(request.signal)
      });
      const responseHeaders = new Headers(upstreamResponse.headers);
      responseHeaders.delete("content-encoding");
      responseHeaders.delete("content-length");
      responseHeaders.delete("transfer-encoding");
      const isPublicCatalogRead = request.method === "GET" && (targetPath === "/api/products" || targetPath === "/api/operations");
      if (isPublicCatalogRead && upstreamResponse.ok) {
        responseHeaders.delete("set-cookie");
        responseHeaders.set("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
      } else {
        responseHeaders.set("Cache-Control", "no-store");
      }
      const responseBody = [204, 205, 304].includes(upstreamResponse.status) ? null : upstreamResponse.body;
      return new Response(responseBody, {
        status: upstreamResponse.status,
        headers: responseHeaders
      });
    } catch (error) {
      console.error("Bakery API upstream request failed:", error?.code || error?.name || "UnknownError");
      if (error?.name === "TimeoutError" || error?.name === "AbortError") {
        return proxyError(504, "The bakery server is taking too long to respond. Please try again in a moment.");
      }
      return proxyError(502, "The bakery service is temporarily unavailable.");
    }
  }
};
