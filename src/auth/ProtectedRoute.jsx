import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { isUnrestricted, moduleForRoute } from "./permissions";

function merchantIds(user) {
  return [
    user?.merchantId, user?.merchant_id, user?.merchantUUID, user?.merchantUuid,
    user?.merchant_uuid, user?.merchantID, user?.merchant?.uuid, user?.merchant?.id,
    user?.merchant?.merchantId, user?.merchant?.merchant_id,
  ].filter(Boolean).map(String);
}

export default function ProtectedRoute({ children }) {
  const { isReady, isAuthenticated, user, can } = useAuth();
  const location = useLocation();

  if (!isReady) {
    return <div className="auth-loading">Loading session...</div>;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  const scopedToMerchant = ["merchant", "employee"].includes(String(user?.accountType || "").toLowerCase());
  const merchantHome = scopedToMerchant
    ? "/merchant-dashboard"
    : "/dashboard";

  if (location.pathname === "/" || (location.pathname === "/dashboard" && scopedToMerchant)) {
    return <Navigate to={merchantHome} replace />;
  }

  if (location.pathname === "/pch-users" && !isUnrestricted(user)) {
    return <Navigate to={merchantHome} replace />;
  }

  if (scopedToMerchant) {
    const viewedMerchantId = new URLSearchParams(location.search).get("view");
    const isOwnMerchantOverview = location.pathname === "/merchants" && viewedMerchantId && merchantIds(user).includes(viewedMerchantId);
    if (isOwnMerchantOverview) return children;

    if (/^\/merchants(?:\/new|\/[^/]+\/edit)?\/?$/.test(location.pathname)) {
      return <Navigate to={merchantHome} replace />;
    }
    const moduleName = moduleForRoute(location.pathname);
    if (moduleName && !can(moduleName, "view")) return <Navigate to={merchantHome} replace />;
  }

  return children;
}
