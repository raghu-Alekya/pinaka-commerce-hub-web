import { api } from "../../api/http";
import { endpoints } from "../../api/endpoints";
import { uploadStoreMedia } from "../../api/media";
import { getAccessToken, getStoredUser } from "../../auth/tokenStore";
import { API_BASE_URL } from "../../config/env";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function currentUserId() {
  const user = getStoredUser();
  const id = user?.id || user?.userId || user?.sub || "";
  return UUID.test(id) ? id : undefined;
}

function parseConfigurationValue(value) {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function asRecord(response, storeId, configurationName) {
  let row = response;
  for (let depth = 0; depth < 5 && row && typeof row === "object" && !Array.isArray(row); depth += 1) {
    const nested = row.storePosConfiguration || row.store_pos_configuration || row.configuration || row.data || row.result;
    if (nested && typeof nested === "object") row = nested;
    else break;
  }

  const value = parseConfigurationValue(row?.configurationValue ?? row?.configuration_value);
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return {
      ...value,
      id: value.id || row.id || row.configurationId || row.configuration_id || `${storeId}:${configurationName}`,
    };
  }

  if (row && typeof row === "object" && !Array.isArray(row)) {
    const {
      success, message, error, data, result, configuration,
      storePosConfiguration, store_pos_configuration,
      configurationValue, configuration_value,
      ...record
    } = row;
    if (Object.keys(record).length) {
      return {
        ...record,
        id: record.id || record.configurationId || record.configuration_id || `${storeId}:${configurationName}`,
      };
    }
  }
  return value ?? row;
}

export function loadStorePosConfiguration(storeId, configurationName) {
  return api
    .get(endpoints.storePosConfigurationItem(storeId, configurationName))
    .then((response) => asRecord(response, storeId, configurationName));
}

export function isStoredPosImage(value) {
  return typeof value === "string" && (value.startsWith("/uploads/") || /^https?:\/\//i.test(value));
}

// Store configuration APIs persist paths relative to the uploads root. Older
// records may contain an absolute URL, which the UI can render but the API's
// store-image validator does not accept when the configuration is saved.
export function storedPosImagePath(value) {
  if (typeof value !== "string") return value;
  if (value.startsWith("/uploads/")) return value;
  if (value.startsWith("uploads/")) return `/${value}`;
  if (!/^https?:\/\//i.test(value)) {
    return !value.includes("/") && /\.(png|jpe?g|webp)$/i.test(value) ? `/uploads/${value}` : value;
  }
  try {
    const pathname = new URL(value).pathname;
    return pathname.startsWith("/uploads/") ? pathname : value;
  } catch {
    return value;
  }
}

export function posImageUrl(value, { sameOrigin = false } = {}) {
  if (typeof value !== "string" || !value) return "";
  if (value.startsWith("data:") || value.startsWith("blob:")) return value;
  let origin = "";
  let pathname = value;
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      origin = url.origin;
      pathname = url.pathname;
    } catch {
      return value;
    }
  }
  // Some general-settings responses return only the stored filename. Treat
  // those as files in the same uploads directory used by the upload API.
  if (pathname.startsWith("uploads/")) pathname = `/${pathname}`;
  else if (!pathname.startsWith("/") && !pathname.includes("/") && /\.(png|jpe?g|webp)$/i.test(pathname)) {
    pathname = `/uploads/${pathname}`;
  }
  if (!pathname.startsWith("/uploads/")) return value;
  const encoded = pathname.split("/").map((part) => {
    if (!part) return part;
    let decoded = part;
    try { decoded = decodeURIComponent(part); } catch { decoded = part; }
    return encodeURIComponent(decoded).replace(/[!'()*]/g, (char) =>
      `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  }).join("/");
  if (sameOrigin && typeof window !== "undefined") origin = window.location.origin;
  if (!origin) {
    const apiOrigin = import.meta.env.VITE_API_ORIGIN || "";
    if (/^https?:\/\//i.test(apiOrigin)) origin = apiOrigin.replace(/\/+$/, "");
  }
  if (!origin && typeof window !== "undefined") origin = window.location.origin;
  return `${origin}${encoded}`;
}

export function normalizeStorePosImageFile(file) {
  if (!file) throw new Error("Choose an image file.");
  const mimeType = String(file.type || "").toLowerCase();
  const extension = String(file.name || "").split(".").pop().toLowerCase();
  const resolvedType = ["image/png", "image/jpeg", "image/webp"].includes(mimeType)
    ? mimeType
    : ({ png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" })[extension];
  if (!resolvedType) throw new Error("Select a PNG, JPG, or WEBP image.");
  return mimeType === resolvedType ? file : new File([file], file.name || `image.${extension}`, { type: resolvedType });
}

export async function uploadStorePosImage(storeId, file, merchantId) {
  file = normalizeStorePosImageFile(file);
  const media = await uploadStoreMedia(storeId, file, { caption: "POS configuration image" });
  const stored = await uploadStorePosConfigurationImage(storeId, file, merchantId);
  return { ...stored, url: media.url, imageName: media.original_name || media.file_name || stored.imageName || file.name, id: media.id };
}

async function uploadStorePosConfigurationImage(storeId, file, merchantId) {
  const body = new FormData();
  body.append("image", file, file.name);
  const response = await api.post(endpoints.storePosConfigurationImage(storeId), body, {
    headers: {
      ...(merchantId ? { "x-merchant-id": String(merchantId) } : {}),
      ...(storeId ? { "x-store-id": String(storeId) } : {}),
    },
  });
  let payload = response;
  for (let depth = 0; depth < 4 && payload && typeof payload === "object"; depth += 1) {
    const nested = payload.data || payload.result || payload.image || payload.file;
    if (!nested || typeof nested !== "object") break;
    payload = nested;
  }
  const responsePath = payload?.path || payload?.imagePath || payload?.image_path || payload?.filePath || payload?.file_path ||
    payload?.url || payload?.imageUrl || payload?.image_url;
  const path = storedPosImagePath(responsePath);
  if (!path) throw new Error("The icon was not stored in the store images folder.");
  return { path, url: payload?.url || payload?.imageUrl || payload?.image_url || path, imageName: payload?.imageName || payload?.image_name || file.name };
}

export async function copyStoreMediaToPosImages(storeId, media, merchantId) {
  const mediaUrl = posImageUrl(media?.url);
  if (!mediaUrl) throw new Error("The selected Media Library image has no file URL.");
  const target = new URL(mediaUrl, window.location.href);
  const trustedOrigins = new Set([window.location.origin]);
  for (const apiOrigin of [API_BASE_URL, import.meta.env.VITE_API_ORIGIN].filter(Boolean)) {
    try { trustedOrigins.add(new URL(apiOrigin, window.location.href).origin); } catch { /* Ignore an invalid API origin. */ }
  }
  const headers = {};
  const token = getAccessToken();
  if (token && trustedOrigins.has(target.origin)) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(target.href, { credentials: trustedOrigins.has(target.origin) ? "include" : "omit", headers });
  if (!response.ok) throw new Error(`Unable to read the selected Media Library image (${response.status}).`);
  const blob = await response.blob();
  const suggestedName = media.original_name || media.file_name || media.title || "denomination-image";
  let mimeType = String(media.mime_type || blob.type || "").toLowerCase();
  if (!["image/png", "image/jpeg", "image/webp"].includes(mimeType)) {
    const pathName = new URL(mediaUrl, window.location.href).pathname;
    const fileNameWithExtension = [media.original_name, media.file_name, media.title, pathName]
      .find((name) => /\.(png|jpe?g|webp)(?:$|[?#])/i.test(String(name || ""))) || "";
    const extension = fileNameWithExtension.split(".").pop().toLowerCase();
    mimeType = ({ png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" })[extension] || "";
  }
  if (!["image/png", "image/jpeg", "image/webp"].includes(mimeType)) {
    throw new Error("Select a PNG, JPG, or WEBP image from the Media Library.");
  }
  const extension = mimeType === "image/png" ? ".png" : mimeType === "image/webp" ? ".webp" : ".jpg";
  const fileName = /\.(png|jpe?g|webp)$/i.test(suggestedName) ? suggestedName : `${suggestedName}${extension}`;
  const file = normalizeStorePosImageFile(new File([blob], fileName, { type: mimeType }));
  return uploadStorePosConfigurationImage(storeId, file, merchantId);
}

export function saveStorePosConfiguration(storeId, configurationName, configurationValue) {
  const createdBy = currentUserId();
  return api
    .put(endpoints.storePosConfiguration, {
      storeId,
      configurationName,
      configurationValue,
      ...(createdBy ? { createdBy } : {}),
    })
    .then((response) => asRecord(response, storeId, configurationName));
}
