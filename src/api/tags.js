import { api, pendingStoreRead } from "./http";

const storeReadPath = (storeId) => `/api/v1/stores/${encodeURIComponent(storeId)}`;
const storeWritePath = (storeId) => `/connector/api/v1/stores/${encodeURIComponent(storeId)}`;

export function readTagPayload(item) {
  let payload = item?.payload ?? item?.data ?? {};
  if (typeof payload === "string") {
    try { payload = JSON.parse(payload); } catch { payload = {}; }
  }
  if (payload?.payload && typeof payload.payload === "object") payload = { ...payload, ...payload.payload };
  return payload && typeof payload === "object" ? payload : {};
}

async function fetchStoreTags(storeId, signal) {
  if (!storeId) return [];
  const limit = 100;
  const rowsFor = (response) => {
    const candidates = [response, response?.data, response?.result, response?.data?.data];
    for (const candidate of candidates) {
      if (Array.isArray(candidate)) return candidate;
      if (!candidate || typeof candidate !== "object") continue;
      for (const key of ["tags", "productTags", "product_tags", "items", "rows", "results", "records"]) if (Array.isArray(candidate[key])) return candidate[key];
    }
    return [];
  };
  const readPage = (page) => api.get(`${storeReadPath(storeId)}/product-tags?page=${page}&limit=${limit}`, { signal });
  const firstPage = await readPage(1);
  const firstRows = rowsFor(firstPage);
  const pagination = firstPage?.pagination ?? firstPage?.data?.pagination ?? firstPage?.result?.pagination ?? firstPage?.data?.data?.pagination ?? {};
  const declaredPages = Number(pagination.total_pages ?? pagination.totalPages ?? pagination.pages ?? 0);
  const pages = Number.isFinite(declaredPages) && declaredPages > 1
    ? await Promise.all(Array.from({ length: Math.min(declaredPages - 1, 99) }, (_, index) => readPage(index + 2)))
    : [];
  if (!pages.length && firstRows.length >= limit) {
    for (let page = 2; page <= 100; page += 1) {
      const nextPage = await readPage(page);
      const nextRows = rowsFor(nextPage);
      if (!nextRows.length) break;
      pages.push(nextPage);
      if (nextRows.length < limit) break;
    }
  }
  return [firstPage, ...pages].flatMap(rowsFor);
}

export function getStoreTags(storeId, { signal } = {}) {
  if (!storeId) return Promise.resolve([]);
  if (signal) return fetchStoreTags(storeId, signal);
  return pendingStoreRead(`store-tags:${storeId}`, () => fetchStoreTags(storeId));
}

export function createStoreTag(storeId, tag) {
  if (!storeId) throw new Error("Store ID is required.");
  return api.post(`${storeWritePath(storeId)}/product-tags`, tagRequestBody(tag));
}

export function updateStoreTag(storeId, tagId, tag) {
  if (!storeId || !tagId) throw new Error("Store and tag are required.");
  return api.put(`${storeWritePath(storeId)}/product-tags/${encodeURIComponent(tagId)}`, tagRequestBody(tag));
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
