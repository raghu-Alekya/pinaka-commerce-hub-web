import { api } from "./http";

function attributePath(merchantId, storeId, attributeId = "") {
  if (!merchantId || !storeId) throw new Error("Merchant and store are required.");
  const apiPrefix = import.meta.env.DEV ? "/merchant-api" : "";
  const root = `${apiPrefix}/api/v1/merchants/${encodeURIComponent(merchantId)}/stores/${encodeURIComponent(storeId)}/product-attributes`;
  return attributeId ? `${root}/${encodeURIComponent(attributeId)}` : root;
}

export function listProductAttributes(merchantId, storeId, { page = 1, limit = 10, search = "", status = "all", sort = "name", order = "asc", signal } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
    search,
    status,
    sort,
    order,
  });
  return api.get(`${attributePath(merchantId, storeId)}?${params}`, { signal });
}

export function getProductAttribute(merchantId, storeId, attributeId, { signal } = {}) {
  return api.get(attributePath(merchantId, storeId, attributeId), { signal });
}

export function createProductAttribute(merchantId, storeId, body) {
  return api.post(attributePath(merchantId, storeId), body);
}

export function updateProductAttribute(merchantId, storeId, attributeId, body) {
  return api.patch(attributePath(merchantId, storeId, attributeId), body);
}

export function deleteProductAttribute(merchantId, storeId, attributeId) {
  return api.delete(attributePath(merchantId, storeId, attributeId));
}

function termsPath(merchantId, storeId, attributeId) {
  return `${attributePath(merchantId, storeId, attributeId)}/terms`;
}

export function listProductAttributeTerms(merchantId, storeId, attributeId, { page = 1, limit = 100, order = "asc", signal } = {}) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit), order });
  return api.get(`${termsPath(merchantId, storeId, attributeId)}?${params}`, { signal });
}

export function createProductAttributeTerm(merchantId, storeId, attributeId, body) {
  return api.post(termsPath(merchantId, storeId, attributeId), body);
}

export function updateProductAttributeTerm(merchantId, storeId, attributeId, termId, body) {
  return api.patch(`${termsPath(merchantId, storeId, attributeId)}/${encodeURIComponent(termId)}`, body);
}

export function deleteProductAttributeTerm(merchantId, storeId, attributeId, termId) {
  return api.delete(`${termsPath(merchantId, storeId, attributeId)}/${encodeURIComponent(termId)}`);
}
