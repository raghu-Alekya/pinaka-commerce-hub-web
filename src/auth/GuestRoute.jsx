import { Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";

function homeFor(user) {
  if (!["merchant", "employee"].includes(String(user?.accountType || "").toLowerCase())) return "/dashboard";
  return "/merchant-dashboard";
}

export default function GuestRoute({ children }) {
  const { isReady, isAuthenticated, user } = useAuth();

  if (!isReady) {
    return <div className="auth-loading">Loading session...</div>;
  }

  if (isAuthenticated) {
    return <Navigate to={homeFor(user)} replace />;
  }

  return children;
}
