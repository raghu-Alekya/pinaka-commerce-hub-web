const ALB_PREFIXES = new Set([
  "order",
  "connector",
  "merchant",
  "gateway",
  "menu",
  "inventory",
  "analytics",
  "pos",
  "notification",
  "admin",
  "auth",
]);

const MENU_STORE_PATH = /^stores\/[^/]+\/(?:menus|modifier-groups|modifiers)(?:\/|$)/;

function backendPath(pathname) {
  const parts = String(pathname || "")
    .replace(/\/+$/, "")
    .split("/")
    .filter(Boolean);
  if (ALB_PREFIXES.has(parts[0])) parts.shift();
  if (parts[0] === "api" && parts[1] === "v1") parts.splice(0, 2);
  return parts.join("/");
}

function prefixFor(backend) {
  if (backend === "orderout" || backend.startsWith("orderout/")) return "connector";
  if (backend === "connectors" || backend.startsWith("connectors/")) return "connector";
  if (backend === "woocommerce" || backend.startsWith("woocommerce/")) return "connector";
  if (backend === "orders/refund-valid-user" || backend.startsWith("orders/refund-valid-user/")) {
    return "merchant";
  }
  if (backend === "orders" || backend.startsWith("orders/")) return "order";
  if (backend === "loyalty" || backend.startsWith("loyalty/")) return "order";
  if (backend === "payments" || backend.startsWith("payments/")) return "order";
  // Store menu routes must win over the generic /stores → merchant rule.
  if (MENU_STORE_PATH.test(backend)) return "menu";
  if (/^stores\/[^/]+\/pay-later(\/|$)/.test(backend)) return "order";
  if (/^stores\/[^/]+\/pos\/payment-records(\/|$)/.test(backend)) return "order";
  if (/^stores\/[^/]+\/media(\/|$)/.test(backend)) return "merchant";
  if (backend === "pos/auth" || backend.startsWith("pos/auth/")) return "merchant";
  // /store-vendor-payments/by-store is implemented by pos-integration-service.
  if (backend === "store-vendor-payments" || backend.startsWith("store-vendor-payments/")) {
    return "pos";
  }
  if (backend === "pos" || backend.startsWith("pos/")) return "pos";
  if (backend === "auth" || backend.startsWith("auth/")) return "auth";
  if (backend === "users" || backend.startsWith("users/")) return "auth";
  if (backend === "pch-users" || backend.startsWith("pch-users/")) return "auth";
  if (backend === "api/pos/account" || backend.startsWith("api/pos/account/")) return "auth";
  if (backend === "accept-invitation" || backend.startsWith("accept-invitation/")) return "auth";
  if (backend === "reset-password" || backend.startsWith("reset-password/")) return "auth";
  if (backend === "reports-new" || backend.startsWith("reports-new/")) return "analytics";
  if (backend === "analytics" || backend.startsWith("analytics/")) return "analytics";
  if (backend === "menus" || backend.startsWith("menus/")) return "menu";
  if (backend === "inventory" || backend.startsWith("inventory/")) return "inventory";
  if (backend === "notifications" || backend.startsWith("notifications/")) return "notification";
  if (backend === "gateway" || backend.startsWith("gateway/")) return "gateway";
  if (backend === "admin" || backend.startsWith("admin/")) return "admin";
  if (backend === "zones" || backend.startsWith("zones/")) return "merchant";
  if (backend === "tables" || backend.startsWith("tables/")) return "merchant";
  if (backend === "role-templates" || backend.startsWith("role-templates/")) return "merchant";
  if (backend === "fastkeys" || backend.startsWith("fastkeys/")) return "merchant";
  if (backend === "merchant-dashboard" || backend.startsWith("merchant-dashboard/")) return "merchant";
  // Remaining API paths, including /stores/* and /menu-catalog, belong to merchant-service.
  return backend ? "merchant" : null;
}

function rewritePrefixedPath(origin, pathname, query, fromPrefix, toPrefix) {
  if (pathname === fromPrefix || pathname.startsWith(`${fromPrefix}/`)) {
    return `${origin}${toPrefix}${pathname.slice(fromPrefix.length)}${query}`;
  }
  return null;
}

// Returns a root-relative ALB path, or the same path with its origin kept.
// Returns null when this path is not in the service map.
export function resolveServicePath(raw) {
  if (!raw || typeof raw !== "string") return null;
  const value = raw.trim();
  let origin = "";
  let pathname = value;
  let query = "";

  if (/^https?:\/\//i.test(value)) {
    let url;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    origin = url.origin;
    pathname = url.pathname;
    query = url.search;
  } else {
    const queryAt = pathname.indexOf("?");
    if (queryAt >= 0) {
      query = pathname.slice(queryAt);
      pathname = pathname.slice(0, queryAt);
    }
  }

  const adminApi = rewritePrefixedPath(origin, pathname, query, "/admin-api", "/admin");
  if (adminApi) return adminApi;
  const merchantApi = rewritePrefixedPath(origin, pathname, query, "/merchant-api", "/merchant");
  if (merchantApi) return merchantApi;

  const backend = backendPath(pathname);
  const prefix = prefixFor(backend);
  if (!prefix || !backend) return null;
  if (backend === "accept-invitation" || backend.startsWith("accept-invitation/")) {
    return `${origin}/${prefix}/${backend}${query}`;
  }
  if (backend === "reset-password" || backend.startsWith("reset-password/")) {
    return `${origin}/${prefix}/${backend}${query}`;
  }
  const servicePath = backend.startsWith("api/") ? backend : `api/v1/${backend}`;
  return `${origin}/${prefix}/${servicePath}${query}`;
}
