import { api } from "./http";

const storePath = (storeId) => `/stores/${encodeURIComponent(storeId)}`;

export function readTagPayload(item) {
  let payload = item?.payload ?? item?.data ?? {};
  if (typeof payload === "string") {
    try { payload = JSON.parse(payload); } catch { payload = {}; }
  }
  if (payload?.payload && typeof payload.payload === "object") payload = { ...payload, ...payload.payload };
  return payload && typeof payload === "object" ? payload : {};
}

export async function getStoreTags(storeId, { signal } = {}) {
  if (!storeId) return [];
  const response = await api.get(`/api/v1/stores/${encodeURIComponent(storeId)}/product-tags?page=1&limit=100`, { signal });
  const candidates = [response, response?.data, response?.result, response?.data?.data];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate;
    if (!candidate || typeof candidate !== "object") continue;
    for (const key of ["tags", "productTags", "product_tags", "items", "rows", "results", "records"]) if (Array.isArray(candidate[key])) return candidate[key];
  }
  return [];
}

export function createStoreTag(storeId, tag) {
  if (!storeId) throw new Error("Store ID is required.");
  return api.post(`${storePath(storeId)}/product-tags`, tagRequestBody(tag));
}

export function updateStoreTag(storeId, tagId, tag) {
  if (!storeId || !tagId) throw new Error("Store and tag are required.");
  return api.put(`${storePath(storeId)}/product-tags/${encodeURIComponent(tagId)}`, tagRequestBody(tag));
}

export function deleteStoreTag(storeId, tagId) {
  if (!storeId || !tagId) throw new Error("Store and tag are required.");
  return api.delete(`/api/v1/stores/${encodeURIComponent(storeId)}/product-tags/${encodeURIComponent(tagId)}`);
}

function tagRequestBody(tag) {
  const values = tag || {};
  return {
    tag_name: values.name ?? values.tag_name ?? "",
    slug: values.slug ?? "",
    description: values.description ?? "",
  };
}
