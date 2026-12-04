import { api } from "./http";

export function normalizeZone(row) {
  return {
    id: row.uuid || row.id,
    name: row.zone_name || "",
    status: String(row.status || "").toUpperCase() === "ACTIVE" ? "Active" : "Inactive",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listStoreZones(merchantId, storeId, { signal } = {}) {
  if (!merchantId || !storeId) throw new Error("Merchant and store information is required to load zones.");
  const query = new URLSearchParams({ merchant_id: merchantId, store_id: storeId });
  const response = await api.get(`/zones?${query}`, { signal });
  const rows = response?.zones ?? response?.data?.zones;
  if (response?.success === false || !Array.isArray(rows)) throw new Error(response?.message || "Unable to load zones.");
  return rows.filter(row => !row.is_deleted).map(normalizeZone);
}
