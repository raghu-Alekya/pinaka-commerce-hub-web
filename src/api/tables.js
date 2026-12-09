import { api } from "./http";
import { listStoreZones } from "./zones";

const label = value => String(value || "").toLowerCase().replace(/_/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
export function normalizeTable(row, zoneNames = new Map(), tableNames = new Map()) {
  return {
    id: row.uuid || row.id,
    name: row.table_name || "—",
    isMerged: [true, "true", 1, "1"].includes(row.is_merge ?? row.isMerge ?? row.is_merged ?? row.isMerged) || ["parent", "child"].includes(String(row.merge_role || "").trim().toLowerCase()),
    zoneId: row.zone_id || "",
    zoneName: zoneNames.get(row.zone_id) || row.zone_name || "—",
    capacity: row.capacity ?? "—",
    shape: label(row.shape),
    status: label(row.status),
    mergeRole: row.merge_role || "—",
    hasParentTable: Boolean(row.parent_table_id),
    parentTableName: tableNames.get(String(row.parent_table_id)) || "—",
    childTableNames: (Array.isArray(row.child_table_ids) ? row.child_table_ids.filter(Boolean) : row.child_table_ids ? [row.child_table_ids] : []).map(id => tableNames.get(String(id)) || "—"),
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
  const tableNames = new Map(rows.map(row => [String(row.uuid || row.id), row.table_name || "—"]));
  return { tables: rows.filter(row => !row.is_deleted).map(row => normalizeTable(row, names, tableNames)), zones };
}
