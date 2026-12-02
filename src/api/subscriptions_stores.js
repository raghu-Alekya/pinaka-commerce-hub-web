import { api } from "./http";
import { endpoints } from "./endpoints";

/**
 * Fetch active subscriptions through the merchant-scoped subscriptions API.
 */
export async function getActiveSubscriptions(merchantId) {
  if (!merchantId) return null;
  return api.get(endpoints.merchantActiveSubscriptions(merchantId));
}

/**
 * Helper to unwrap the active subscription object from the API response
 */
export function extractActiveSubscription(response, preferredStoreType = {}) {
  if (!response) return null;
  const list =
    response?.subscriptions ??
    response?.data?.subscriptions ??
    response?.data?.data?.subscriptions ??
    response?.data ??
    response;

  if (Array.isArray(list)) {
    const active = list.filter((s) => String(s.status || "").toUpperCase() === "ACTIVE");
    const candidates = active.length ? active : list;
    const preferred = [preferredStoreType.id, preferredStoreType.name]
      .filter(Boolean).map((value) => String(value).trim().toLowerCase());
    if (preferred.length) {
      const matching = candidates.find((subscription) => {
        const plan = subscription?.plan && typeof subscription.plan === "object" ? subscription.plan : {};
        const type = subscription?.storeType ?? subscription?.store_type ??
          plan.storeType ?? plan.store_type ?? plan.applicableStoreType ?? plan.applicable_store_type;
        const values = [
          subscription?.storeTypeId, subscription?.store_type_id,
          subscription?.storeTypeName, subscription?.store_type_name,
          plan.storeTypeId, plan.store_type_id,
          plan.storeTypeName, plan.store_type_name,
          plan.applicableStoreTypeName, plan.applicable_store_type_name,
          typeof type === "object" ? type.id ?? type.storeTypeId ?? type.store_type_id ?? type.code ?? type.name : type,
          typeof type === "object" ? type.name ?? type.storeTypeName ?? type.store_type_name : "",
        ].filter(Boolean).map((value) => String(value).trim().toLowerCase());
        return preferred.some((value) => values.includes(value));
      });
      if (matching) return matching;
    }
    return candidates[0] || null;
  }

  return (
    response?.subscription ??
    response?.data?.subscription ??
    response?.data?.data?.subscription ??
    (response?.id ? response : null)
  );
}
