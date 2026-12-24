import { API_BASE_URL, API_ROUTING_MODE } from "../config/env";
import { getAccessToken, getRefreshToken, setAccessToken, setRefreshToken, setStoredUser } from "../auth/tokenStore";
import { endpoints } from "./endpoints";
import { resolveServicePath } from "./servicePrefix";

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

function apiOrigin() {
  if (/^https?:\/\//i.test(API_BASE_URL || "")) {
    try {
      return new URL(API_BASE_URL).origin;
    } catch {
      return "";
    }
  }
  return "";
}

// Fixed buildUrl with safety checks
function buildUrl(path) {
  if (!path || typeof path !== "string") {
    return API_BASE_URL || "/";
  }
  const normalizedPath = path.startsWith("/") || /^https?:\/\//i.test(path) ? path : `/${path}`;
  if (API_ROUTING_MODE === "alb-prefix") {
    const routed = resolveServicePath(normalizedPath);
    if (routed) {
      if (/^https?:\/\//i.test(routed)) return routed;
      return `${apiOrigin()}${routed}`;
    }
  }
  if (/^https?:\/\//i.test(path)) return path;

  // Dashboard admin API is proxied separately to admin-api on port 3009.
  if (normalizedPath.startsWith("/admin-api/")) return normalizedPath;

  // Local Store Attributes calls use the merchant-service Vite proxy.
  if (normalizedPath.startsWith("/merchant-api/")) return normalizedPath;

  // Routes under /api are handled by the Vite/reverse proxy and must not be
  // prefixed with the connector API base path.
  if (normalizedPath.startsWith("/api/")) return normalizedPath;
 
  if (/^https?:\/\//i.test(API_BASE_URL || "")) {
    try {
      const urlObj = new URL(API_BASE_URL);
      const basePath = urlObj.pathname.replace(/\/+$/, "");
      if (basePath && (normalizedPath.startsWith(basePath) || normalizedPath.startsWith("/connector/"))) {
        return `${urlObj.origin}${normalizedPath}`;
      }
      return `${API_BASE_URL}${normalizedPath}`;
    } catch {
      return `${API_BASE_URL}${normalizedPath}`;
    }
  }
 
  if (normalizedPath.startsWith("/connector/") || normalizedPath.startsWith("/connectors/")) {
    return normalizedPath;
  }
   if (API_BASE_URL && normalizedPath.startsWith(API_BASE_URL)) {
    return normalizedPath;
  }
  return `${API_BASE_URL || ""}${normalizedPath}`;
}
 
 
async function parseBody(response) {
  const text = await response.text();
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function isScopeAuthorizationError(data) {
  const message = Array.isArray(data?.message) ? data.message.join(', ') : data?.message || data?.error || '';
  return /\b(claims?|scope|not authorized for the requested|store-scoped)\b/i.test(String(message));
}
let refreshPromise = null;

function tokenExpiresSoon(token, leewaySeconds = 30) {
  if (typeof token !== "string") return false;
  const payloadSegment = token.split(".")[1];
  if (!payloadSegment) return false;

  try {
    const normalized = payloadSegment.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")));
    return Number.isFinite(Number(payload.exp)) && Number(payload.exp) * 1000 - Date.now() <= leewaySeconds * 1000;
  } catch {
    return false;
  }
}
 
async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const refreshToken = getRefreshToken();
      if (!refreshToken) throw new Error("No refresh token");
      const res = await apiRequest(endpoints.refresh, {
        method: "POST",
        body: { refreshToken },
        skipAuthRefresh: true,
      });
      const payload = res?.data && typeof res.data === "object" ? res.data : res;
      const accessToken = payload?.accessToken || payload?.access_token || payload?.token || null;
      const newRefreshToken = payload?.refreshToken || payload?.refresh_token || null;
      const user = payload?.user || null;
      if (accessToken) setAccessToken(accessToken);
      if (newRefreshToken) setRefreshToken(newRefreshToken);
      if (user) setStoredUser(user);
      return { ...payload, accessToken, refreshToken: newRefreshToken, user };
    })().finally(() => {
      refreshPromise = null;
    });
  }
 
  return refreshPromise;
}

export async function apiRequest(
  path,
  {
    method = "GET",
    body,
    headers,
    signal,
    cache,
    token: tokenOverride,
    skipAuthRefresh = false,
  } = {}
) {
  let token = tokenOverride ?? getAccessToken();
  let shouldSkipAuthRefresh = skipAuthRefresh;
  if (!tokenOverride && !shouldSkipAuthRefresh && path !== endpoints.login && path !== endpoints.refresh && tokenExpiresSoon(token)) {
    try {
      await refreshAccessToken();
      token = getAccessToken();
    } catch {
      shouldSkipAuthRefresh = true;
    }
  }
  const requestUrl = buildUrl(path);
  const payload = body !== undefined ? body : undefined;
  const isFormData = payload instanceof FormData;

  console.log("[API REQUEST]", {
    method,
    url: requestUrl,
    path,
    payload,
    authenticated: Boolean(token),
  });

  const response = await fetch(requestUrl, {
    method,
    credentials: "include",
    signal,
    ...(cache ? { cache } : {}),
    headers: {
      Accept: "application/json",
      "X-PCH-Web-Console": "1",
      ...(payload !== undefined && !isFormData ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: payload !== undefined ? (isFormData ? payload : JSON.stringify(payload)) : undefined,
  });

  const data = await parseBody(response);

  const responseLog = {
    method,
    url: requestUrl,
    status: response.status,
    ok: response.ok,
    data,
  };
  if (path.includes("product-attributes")) console.log("[PRODUCT ATTRIBUTES API RESPONSE]", JSON.stringify(responseLog));
  else console.log("[API RESPONSE]", responseLog);

  if (
    response.status === 401 &&
    !isScopeAuthorizationError(data) &&
    !shouldSkipAuthRefresh &&
    path !== endpoints.login &&
    path !== endpoints.refresh
  ) {
    try {
      await refreshAccessToken();
      return apiRequest(path, {
        method,
        body,
        headers,
        signal,
        cache,
        skipAuthRefresh: true,
      });
    } catch {
      setAccessToken(null);
    }
  }

  if (!response.ok) {
    const message =
      (data && (data.message || data.error)) ||
      `Request failed with status ${response.status}`;
    console.error("[API ERROR DETAILS]", {
      method,
      url: requestUrl,
      status: response.status,
      body: data,
    });
    throw new ApiError(
      Array.isArray(message) ? message.join(", ") : message,
      response.status,
      data
    );
  }

  return data;
}

const pendingGetRequests = new Map();

export const api = {
  get: (path, options = {}) => {
    if (options.signal) return apiRequest(path, { ...options, method: "GET" });

    const requestKey = JSON.stringify([
      buildUrl(path),
      options.token ?? getAccessToken(),
      options.headers || {},
      options.cache || "",
    ]);
    const pending = pendingGetRequests.get(requestKey);
    if (pending) return pending;

    const request = apiRequest(path, { ...options, method: "GET" });
    pendingGetRequests.set(requestKey, request);
    request.then(
      () => { if (pendingGetRequests.get(requestKey) === request) pendingGetRequests.delete(requestKey); },
      () => { if (pendingGetRequests.get(requestKey) === request) pendingGetRequests.delete(requestKey); },
    );
    return request;
  },
  post: (path, body, options) =>
    apiRequest(path, { ...options, method: "POST", body }),
  put: (path, body, options) =>
    apiRequest(path, { ...options, method: "PUT", body }),
  patch: (path, body, options) =>
    apiRequest(path, { ...options, method: "PATCH", body }),
  delete: (path, options) => apiRequest(path, { ...options, method: "DELETE" }),
};
 
 

// Share concurrent reads only; settled requests are never cached.
const pendingStoreReads = new Map();
export function pendingStoreRead(key, read) {
  if (!pendingStoreReads.has(key)) {
    pendingStoreReads.set(key, Promise.resolve().then(read).finally(() => pendingStoreReads.delete(key)));
  }
  return pendingStoreReads.get(key);
}
