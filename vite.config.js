import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
 
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const proxyTarget = env.VITE_API_PROXY_TARGET?.replace(
    "http://localhost:",
    "http://127.0.0.1:",
  );
  const authProxyTarget =
    env.VITE_AUTH_PROXY_TARGET?.replace(
      "http://localhost:",
      "http://127.0.0.1:",
    ) || proxyTarget;
  const localServices = env.VITE_LOCAL_SERVICES === "true";
  const orderProxyTarget =
    env.VITE_ORDER_API_PROXY_TARGET?.replace(
      "http://localhost:",
      "http://127.0.0.1:",
    ) || "http://127.0.0.1:3002";
  const posProxyTarget =
    env.VITE_POS_API_PROXY_TARGET?.replace(
      "http://localhost:",
      "http://127.0.0.1:",
    ) || "http://127.0.0.1:3007";

  const proxy = {
    "^/connector/api/v1/stores/[^/]+/(customers|pay-later)(?:/|$)": { target: orderProxyTarget, changeOrigin: true, secure: false },
    "^/api/v1/stores/[^/]+/(customers|pay-later)(?:/|$)": { target: orderProxyTarget, changeOrigin: true, secure: false },
  };

  if (localServices) {
    const service = (port, rewrite = true) => ({
      target: `http://127.0.0.1:${port}`,
      changeOrigin: true,
      ...(rewrite ? { rewrite: (path) => path.replace(/^\/connector(?=\/)/, "") } : {}),
    });
    // Match service-owned paths before the merchant-service catch-all.
    for (const [path, port] of [
      ["/connector/api/v1/gateway", 3000],
      ["/connector/api/v1/connectors", 3001],
      ["/connector/api/v1/woocommerce", 3001],
      ["/connector/api/v1/orders/refund-valid-user", 3003],
      ["/connector/api/v1/orders", 3002],
      ["/connector/api/v1/loyalty", 3002],
      ["/connector/api/v1/payments", 3002],
      ["/connector/api/v1/menus", 3004],
      ["/connector/api/v1/stores", 3003],
      ["/api/v1/stores", 3003],
      ["/connector/api/v1/inventory", 3005],
      ["/connector/api/v1/analytics", 3006],
      ["/connector/api/v1/reports-new", 3006],
      ["/connector/api/v1/coupons", 3003],
      ["/connector/api/v1/vendors", 3003],
      ["/connector/api/v1/merchants", 3003],
      ["/connector/api/v1/store-vendor-mappings", 3003],
      ["/connector/api/v1/pos/auth", 3003],
      ["/connector/api/v1/pos", 3007],
      ["/connector/api/v1/store-vendor-payments", 3003],
      ["/connector/api/v1/notifications", 3008],
      ["/connector/api/v1/admin", 3009],
      ["/connector/api/v1/auth", 3010],
      ["/connector/api/v1/users", 3010],
      ["/connector/api/v1/dev", 3010],
    ]) {
      proxy[path] = service(port);
      proxy[path.replace(/^\/connector/, "")] = service(port, false);
    }
    for (const path of ["/connector/api/pos/account", "/connector/accept-invitation", "/connector/reset-password"]) {
      proxy[path] = service(3010);
    }
    proxy["/merchant-api"] = {
      ...service(3003, false),
      rewrite: (path) => path.replace(/^\/merchant-api(?=\/)/, ""),
    };
    proxy["/admin-api"] = {
      ...service(3009),
      rewrite: (path) => path.replace(/^\/admin-api(?=\/)/, ""),
    };
    proxy["/api/v1/auth"] = service(3010, false);
    proxy["/api/v1/users"] = service(3010, false);
  }
 
  if (authProxyTarget && !localServices) {
    proxy["/api/v1/auth"] = {
      target: authProxyTarget,
      changeOrigin: true,
      secure: false,
    };
    proxy["/api/v1/users"] = {
      target: authProxyTarget,
      changeOrigin: true,
      secure: false,
    };
  }
 
  if (proxyTarget) {
    proxy["/uploads/employees"] = { target: proxyTarget, changeOrigin: true, secure: false };
    // POS and store configuration images are served from the API's uploads
    // directory. Proxy relative /uploads URLs so they do not resolve against
    // the Vite frontend origin in local development.
    proxy["/uploads"] = { target: proxyTarget, changeOrigin: true, secure: false };
    proxy["/admin-api"] = {
      target: proxyTarget,
      changeOrigin: true,
      secure: false,
      rewrite: (path) => path.replace(/^\/admin-api(?=\/)/, ""),
    };
    proxy["/api"] = {
      target: proxyTarget,
      changeOrigin: true,
      secure: false,
    };
    proxy["/connector/api/v1/orderout"] = {
      target: "http://127.0.0.1:3001",
      changeOrigin: true,
      rewrite: (path) => path.replace(/^\/connector(?=\/)/, ""),
    };
    proxy["/connector"] = {
      target: proxyTarget,
      changeOrigin: true,
      secure: false,
      ...(localServices ? { rewrite: (path) => path.replace(/^\/connector(?=\/)/, "") } : {}),
    };
  }
 
  return {
    plugins: [react()],
    build: {
      chunkSizeWarningLimit: 2000,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("node_modules")) {
              if (id.includes("react") || id.includes("react-dom") || id.includes("react-router")) {
                return "vendor-react";
              }
              return "vendor";
            }
          },
        },
      },
    },
    server: {
      watch: {
        ignored: ["**/dist/**"],
      },
      ...(Object.keys(proxy).length ? { proxy } : {}),
    },
  };
});
