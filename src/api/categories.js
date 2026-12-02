import { api } from "./http";

const storePath = (storeId) => `/stores/${encodeURIComponent(storeId)}`;

export function readCategoryPayload(item) {
  let payload = item?.payload ?? item?.data ?? {};
  if (typeof payload === "string") {
    try { payload = JSON.parse(payload); } catch { payload = {}; }
  }
  if (typeof payload?.payload === "string") {
    try { payload = { ...payload, ...JSON.parse(payload.payload) }; } catch { /* Keep the decoded outer payload. */ }
  } else if (payload?.payload && typeof payload.payload === "object") {
    payload = { ...payload, ...payload.payload };
  }
  return payload && typeof payload === "object" ? payload : {};
}

function rowsFor(response) {
  const candidates = [response, response?.data, response?.result, response?.data?.data];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate;
    if (!candidate || typeof candidate !== "object") continue;
    for (const key of ["categories", "productCategories", "product_categories", "items", "rows", "results", "records"]) {
      if (Array.isArray(candidate[key])) return candidate[key];
    }
  }
  return [];
}

export async function getStoreCategories(storeId, { signal } = {}) {
  if (!storeId) return [];
  const response = await api.get(`${storePath(storeId)}/product-categories?page=1&limit=100`, { signal });
  return rowsFor(response);
}

function categoryRequestBody(category) {
  const values = category instanceof FormData ? Object.fromEntries(category.entries()) : (category || {});
  const taxClass = values.taxClass ?? values.tax_class ?? null;
  const image = values.categoryImage ?? values.category_image ?? null;
  if (values.image && typeof values.image === "object" && values.image.name) {
    throw new Error("The PCH category API needs an uploaded category_image reference; it does not accept a local image file directly.");
  }
  return {
    category_name: values.name ?? values.category_name ?? "",
    slug: values.slug ?? "",
    parent_category_id: values.parentId ?? values.parent_category_id ?? null,
    description: values.description ?? "",
    ...(taxClass ? { tax_class: taxClass } : {}),
    ...(image && typeof image === "object" ? { category_image: image } : {}),
  };
}

export function createStoreCategory(storeId, category) {
  if (!storeId) throw new Error("Store ID is required.");
  return api.post(`${storePath(storeId)}/product-categories`, categoryRequestBody(category));
}

export function updateStoreCategory(storeId, categoryId, category) {
  if (!storeId || !categoryId) throw new Error("Store and category are required.");
  return api.put(`${storePath(storeId)}/product-categories/${encodeURIComponent(categoryId)}`, categoryRequestBody(category));
}

export function deleteStoreCategory(storeId, categoryId) {
  if (!storeId || !categoryId) throw new Error("Store and category are required.");
  return api.delete(`/api/v1/stores/${encodeURIComponent(storeId)}/product-categories/${encodeURIComponent(categoryId)}`);
}
