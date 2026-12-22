import { api } from "./http";

function unwrap(payload) {
  return payload?.data?.data || payload?.data || payload?.result || payload;
}

export async function listMerchantDashboardStores() {
  const payload = unwrap(await api.get("/api/v1/merchant-dashboard/stores"));
  const rows = Array.isArray(payload) ? payload : payload?.stores || payload?.items || [];
  return rows.map((store) => ({
    value: String(store.id || store.store_id || store.storeId || store.uuid || ""),
    label: store.name || store.store_name || store.storeName || store.label || "",
    currency: store.currency || store.currencyCode || store.currency_code || "",
    aliases: [store.id, store.store_id, store.storeId, store.uuid, store.store_uuid, store.storeCode, store.store_code]
      .filter(Boolean).map(String),
  })).filter((store) => store.value && store.label);
}

export async function getMerchantDashboardOverview({ storeId, period = "today", startDate, endDate } = {}) {
  const query = new URLSearchParams({ period });
  if (storeId && storeId !== "all") query.set("storeId", storeId);
  if (startDate) query.set("start_date", startDate);
  if (endDate) query.set("end_date", endDate);
  const payload = unwrap(await api.get(`/api/v1/merchant-dashboard/overview?${query}`));
  if (payload?.success === false) throw new Error(payload.message || "Unable to load dashboard overview.");
  return payload || {};
}
