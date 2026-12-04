import { api } from "./http";
import { listStoreZones } from "./zones";

const label = value => String(value || "").toLowerCase().replace(/_/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
export function normalizeTable(row, zoneNames = new Map()) {
  return {
    id: row.uuid || row.id,
    name: row.table_name || "—",
    zoneId: row.zone_id || "",
    zoneName: zoneNames.get(row.zone_id) || row.zone_name || "—",
    capacity: row.capacity ?? "—",
    shape: label(row.shape),
    status: label(row.status),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listStoreTables(merchantId, storeId, { signal } = {}) {
  if (!storeId) throw new Error("Store is required to load tables.");
  const response = await api.get(`/tables/store/${encodeURIComponent(storeId)}`, { signal });
  const rows = response?.tables ?? response?.data?.tables;
  if (response?.success === false || !Array.isArray(rows)) throw new Error(response?.message || "Unable to load tables.");
  const ownerId = merchantId || rows.find(row => row.merchant_id)?.merchant_id;
  const zones = ownerId ? await listStoreZones(ownerId, storeId, { signal }) : [];
  const names = new Map(zones.map(zone => [zone.id, zone.name]));
  return { tables: rows.filter(row => !row.is_deleted).map(row => normalizeTable(row, names)), zones };
}
