import { api } from "./http";

const base = (storeId, kind) => `/stores/${encodeURIComponent(storeId)}/${kind}`;

export const modifierGroupsApi = {
  list: (storeId) => api.get(base(storeId, "modifier-groups")),
  create: (storeId, jsonData) => api.post(base(storeId, "modifier-groups"), { json_data: jsonData }),
  update: (storeId, id, jsonData) => api.put(`${base(storeId, "modifier-groups")}/${encodeURIComponent(id)}`, { json_data: jsonData }),
  remove: (storeId, id) => api.delete(`${base(storeId, "modifier-groups")}/${encodeURIComponent(id)}`),
  reactivate: (storeId, id) => api.post(`${base(storeId, "modifier-groups")}/${encodeURIComponent(id)}/reactivate`),
};

export const modifiersApi = {
  list: (storeId) => api.get(base(storeId, "modifiers")),
  create: (storeId, jsonData) => api.post(base(storeId, "modifiers"), { json_data: jsonData }),
  update: (storeId, id, jsonData) => api.put(`${base(storeId, "modifiers")}/${encodeURIComponent(id)}`, { json_data: jsonData }),
  remove: (storeId, id) => api.delete(`${base(storeId, "modifiers")}/${encodeURIComponent(id)}`),
  reactivate: (storeId, id) => api.post(`${base(storeId, "modifiers")}/${encodeURIComponent(id)}/reactivate`),
};

export const modifierData = (record) => record?.jsonData ?? record?.json_data ?? {};

export const menusApi = {
  list: (storeId) => api.get(`/stores/${encodeURIComponent(storeId)}/menus?include_all=true`),
  deviceTypes: (storeId) => api.get(`${base(storeId, "menus")}/device-types`),
  save: (storeId, data) => api.post(`/stores/${encodeURIComponent(storeId)}/menus`, data),
  update: (storeId, menuId, data) => api.put(`/stores/${encodeURIComponent(storeId)}/menus/${encodeURIComponent(menuId)}`, data),
  menuCatalog: (storeId) => api.get(`/api/v1/stores/${encodeURIComponent(storeId)}/menu-catalog`),
  menuTemplate: (storeId) => api.get(`${base(storeId, "menus")}/orderout-template`),
  sync: (storeId) => api.post(`/stores/${encodeURIComponent(storeId)}/menus/sync`),
  publish: (storeId, menuId) => api.post(`/stores/${encodeURIComponent(storeId)}/menus/${encodeURIComponent(menuId)}/publish`),
  reactivate: (storeId, menuId) => api.post(`/stores/${encodeURIComponent(storeId)}/menus/${encodeURIComponent(menuId)}/reactivate`),
  remove: (storeId, menuId) => api.delete(`/stores/${encodeURIComponent(storeId)}/menus/${encodeURIComponent(menuId)}`),
};

export function flattenMenuCategories(categories = []) {
  const seen = new Set();
  const rows = [];
  const visit = (category) => {
    const id = String(category?.id ?? category?.wordpressId ?? category?.wordpress_id ?? "");
    if (!id || seen.has(id)) return;
    seen.add(id);
    const name = String(category?.name ?? category?.categoryName ?? category?.title ?? "Unnamed category");
    const parentId = String(category?.parentId ?? category?.parent_id ?? category?.parent ?? "");
    rows.push({ id, name, parentId });
    for (const child of category?.children ?? category?.subcategories ?? category?.sub_categories ?? []) visit({ ...child, parentId: child.parentId ?? child.parent_id ?? child.parent ?? id });
  };
  categories.forEach((category) => visit(category));
  const byId = new Map(rows.map((row) => [row.id, row]));
  const labelFor = (row, visited = new Set()) => {
    if (!row.parentId || !byId.has(row.parentId) || visited.has(row.id)) return row.name;
    visited.add(row.id);
    return `${labelFor(byId.get(row.parentId), visited)} → ${row.name}`;
  };
  return rows.map((row) => ({ ...row, label: labelFor(row) }));
}

export function productCategoryIds(product) {
  return [...new Set([
    product?.categoryId,
    product?.category_id,
    ...(Array.isArray(product?.categories) ? product.categories.map((category) => typeof category === "object" ? category?.id : category) : []),
  ].filter((value) => value !== null && value !== undefined && value !== "").map(String))];
}
