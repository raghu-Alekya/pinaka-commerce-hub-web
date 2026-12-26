import { api, pendingStoreRead } from "./http";

const storeReadPath = (storeId) => `/api/v1/stores/${encodeURIComponent(storeId)}`;
const storeWritePath = (storeId) => `/connector/api/v1/stores/${encodeURIComponent(storeId)}`;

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

export function categoryTaxClassValueOf(value) {
  if (value && typeof value === "object") {
    return String(value.name ?? value.class_name ?? value.tax_class_name ?? value.taxClassName ?? value.tax_class ?? value.taxClass
      ?? value.slug ?? value.tax_class_id ?? value.taxClassId ?? value.class_id ?? value.id ?? value.value ?? "");
  }
  return String(value ?? "");
}

export function categoryTaxClassOf(category, payload = readCategoryPayload(category)) {
  const seen = new Set();
  const find = (value, depth = 0) => {
    if (!value || typeof value !== "object" || depth > 8 || seen.has(value)) return null;
    seen.add(value);
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && /tax.?class/i.test(String(item.key ?? item.name ?? "")) && item.value != null) return item.value;
        const found = find(item, depth + 1);
        if (found != null) return found;
      }
      return null;
    }
    for (const [key, child] of Object.entries(value)) {
      if (/tax.?class/i.test(key) && child != null && child !== "") return child;
    }
    for (const child of Object.values(value)) {
      const found = find(child, depth + 1);
      if (found != null) return found;
    }
    return null;
  };
  return find(category) ?? find(payload);
}

const categoryImageKeys = [
  "category_image", "categoryImage", "category_image_url", "categoryImageUrl",
  "image", "images", "thumbnail", "thumbnail_url", "thumbnailUrl",
  "image_url", "imageUrl", "payload", "data", "result", "category", "media", "file",
];

function normalizeCategoryImageUrl(value) {
  if (typeof value !== "string") return "";
  const path = value.trim().replaceAll("\\", "/");
  if (!path) return "";
  if (/^(?:https?:)?\/\//i.test(path) || /^(?:data|blob):/i.test(path)) return path;
  if (/^\/?uploads\//i.test(path)) return `/${path.replace(/^\/+/, "")}`;
  if (path.startsWith("/")) return path;
  if (path.includes("/")) return `/${path}`;
  if (/\.(?:png|jpe?g|webp|gif|svg)(?:[?#].*)?$/i.test(path)) {
    return `/uploads/${path}`;
  }
  return "";
}

export function getCategoryImageUrl(category) {
  const seen = new Set();
  const findImage = (value, depth = 0) => {
    if (depth > 8 || value == null) return "";
    if (typeof value === "string") {
      const direct = normalizeCategoryImageUrl(value);
      if (direct) return direct;
      if (/^[\[{]/.test(value.trim())) {
        try { return findImage(JSON.parse(value), depth + 1); } catch { return ""; }
      }
      return "";
    }
    if (typeof value !== "object" || seen.has(value)) return "";
    seen.add(value);
    if (Array.isArray(value)) {
      for (const item of value) {
        const result = findImage(item, depth + 1);
        if (result) return result;
      }
      return "";
    }
    for (const key of ["src", "url", "sourceUrl", "source_url", "image_url", "imageUrl", "file_url", "fileUrl", "path", "file_path", "filePath"]) {
      const result = normalizeCategoryImageUrl(value[key]);
      if (result) return result;
    }
    for (const key of categoryImageKeys) {
      const result = findImage(value[key], depth + 1);
      if (result) return result;
    }
    for (const [key, child] of Object.entries(value)) {
      if (/image|thumbnail|payload|^data$|^result$|^category$|^media$|^file$/i.test(key)) {
        const result = findImage(child, depth + 1);
        if (result) return result;
      }
    }
    return "";
  };
  return findImage(category) || findImage(readCategoryPayload(category));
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

async function fetchStoreCategories(storeId, signal) {
  if (!storeId) return [];
  const limit = 100;
  const readPage = (page) => api.get(`${storeReadPath(storeId)}/product-categories?page=${page}&limit=${limit}`, { signal });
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

export function getStoreCategories(storeId, { signal } = {}) {
  if (!storeId) return Promise.resolve([]);
  if (signal) return fetchStoreCategories(storeId, signal);
  return pendingStoreRead(`store-categories:${storeId}`, () => fetchStoreCategories(storeId));
}

function categoryRequestBody(category) {
  const values = category instanceof FormData ? Object.fromEntries(category.entries()) : (category || {});
  const rawImage = values.category_image ?? values.categoryImage ?? null;
  // The upload endpoint returns a media record. Keep the category-specific URL
  // and also provide the standard WooCommerce image shape used by connectors.
  const image = rawImage && typeof rawImage === "object"
    ? rawImage.url ?? rawImage.src ?? rawImage.image_url ?? rawImage.imageUrl ?? rawImage.path ?? rawImage.id ?? rawImage.image_id ?? rawImage.imageId ?? null
    : rawImage;
  const imageObject = image
    ? rawImage && typeof rawImage === "object"
      ? { ...rawImage, src: rawImage.src ?? rawImage.url ?? rawImage.image_url ?? rawImage.imageUrl ?? rawImage.path ?? image }
      : { src: image }
    : null;
  if (values.image && typeof values.image === "object" && values.image.name) {
    throw new Error("The PCH category API needs an uploaded category_image reference; it does not accept a local image file directly.");
  }
  return {
    category_name: values.category_name ?? values.categoryName ?? values.name ?? null,
    slug: values.slug ?? null,
    parent_category_id: values.parent_category_id ?? values.parentCategoryId ?? values.parentId ?? null,
    description: values.description ?? null,
    ...(values.tax_class !== undefined || values.taxClass !== undefined ? { tax_class: values.tax_class ?? values.taxClass ?? null } : {}),
    ...(values.tax_percent !== undefined || values.taxPercent !== undefined ? { tax_percent: values.tax_percent ?? values.taxPercent ?? null } : {}),
    ...(values.pos_tax_class !== undefined ? { pos_tax_class: values.pos_tax_class } : {}),
    ...(values.pos_tax_percent !== undefined ? { pos_tax_percent: values.pos_tax_percent } : {}),
    payload: values.payload && typeof values.payload === "object" ? values.payload : {},
    category_image: imageObject,
    image: imageObject,
  };
}
export function createStoreCategory(storeId, category) {
  if (!storeId) throw new Error("Store ID is required.");
  return api.post(`${storeWritePath(storeId)}/product-categories`, categoryRequestBody(category));
}

export function updateStoreCategory(storeId, categoryId, category) {
  if (!storeId || !categoryId) throw new Error("Store and category are required.");
  return api.put(`${storeWritePath(storeId)}/product-categories/${encodeURIComponent(categoryId)}`, categoryRequestBody(category));
}

export function deleteStoreCategory(storeId, categoryId) {
  if (!storeId || !categoryId) throw new Error("Store and category are required.");
  return api.delete(`/api/v1/stores/${encodeURIComponent(storeId)}/product-categories/${encodeURIComponent(categoryId)}`);
}
