function cookieValue(name) {
  const cookie = document.cookie.split("; ").find((item) => item.startsWith(`${name}=`));
  return cookie ? decodeURIComponent(cookie.slice(name.length + 1)) : "";
}

const defaultTimeoutMs = 12000;
let csrfPromise = null;

async function ensureCsrfToken(signal) {
  let token = cookieValue("chanda_csrf");
  if (token) return token;
  if (!csrfPromise) {
    csrfPromise = fetch("/api/auth/status", {
      credentials: "include",
      cache: "no-store",
      signal
    }).catch(() => null).finally(() => {
      csrfPromise = null;
    });
  }
  await csrfPromise;
  return cookieValue("chanda_csrf");
}

async function fetchWithTimeout(url, fetchOptions, timeoutMs, callerSignal) {
  const controller = new AbortController();
  const abortFromCaller = () => controller.abort(callerSignal?.reason);
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort(callerSignal.reason);
    else callerSignal.addEventListener("abort", abortFromCaller, { once: true });
  }
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...fetchOptions,
      credentials: "include",
      signal: controller.signal
    });
  } catch (error) {
    if (controller.signal.aborted && !callerSignal?.aborted) {
      throw new Error("The bakery server is taking too long to respond. Please try again in a moment.");
    }
    throw error;
  } finally {
    globalThis.clearTimeout(timer);
    callerSignal?.removeEventListener("abort", abortFromCaller);
  }
}

export async function api(url, options = {}) {
  const { timeoutMs = defaultTimeoutMs, signal: callerSignal, ...fetchOptions } = options;
  const method = (fetchOptions.method || "GET").toUpperCase();
  const isMutation = ["POST", "PUT", "PATCH", "DELETE"].includes(method);
  const headers = {
    ...(fetchOptions.body ? { "Content-Type": "application/json" } : {}),
    ...fetchOptions.headers
  };
  if (isMutation) {
    const csrfToken = await ensureCsrfToken(callerSignal);
    if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
  }

  let response;
  try {
    response = await fetchWithTimeout(url, { ...fetchOptions, headers }, timeoutMs, callerSignal);
    if (!isMutation && [502, 503, 504].includes(response.status) && !callerSignal?.aborted) {
      response = await fetchWithTimeout(url, { ...fetchOptions, headers }, timeoutMs, callerSignal);
    }
  } catch (error) {
    if (!isMutation && !callerSignal?.aborted && error?.message?.includes("taking too long")) {
      response = await fetchWithTimeout(url, { ...fetchOptions, headers }, timeoutMs, callerSignal);
    } else {
      throw error;
    }
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "Something went wrong. Please try again.");
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function fetchSessionUser() {
  try {
    const data = await api("/api/auth/session");
    return data.user || null;
  } catch (error) {
    if (error.status !== 404) throw error;
    try {
      const fallback = await api("/api/auth/me");
      return fallback.user || null;
    } catch (meError) {
      if (meError.status === 401) return null;
      throw meError;
    }
  }
}
