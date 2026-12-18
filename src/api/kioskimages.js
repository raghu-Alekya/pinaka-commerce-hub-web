import { api } from "./http";

const SETTINGS_ENDPOINT = "/api/v1/settings/kiosk-promotional-images";
const PROMOTION_ENDPOINTS = {
  portrait: "/api/v1/settings/get-portrait-promotion-images",
  fullScreen: "/api/v1/settings/get-full-screen-promotion-images",
  banner: "/api/v1/settings/get-banner-promotion-images",
};

function scopeHeaders(merchantId, storeId) {
  return {
    ...(merchantId ? { "x-merchant-id": merchantId } : {}),
    ...(storeId ? { "x-store-id": storeId } : {}),
  };
}

function settingsData(response) {
  let record = response;
  for (let depth = 0; depth < 5 && record && typeof record === "object" && !Array.isArray(record); depth += 1) {
    const nested = record.data || record.result || record.settings || record.configuration;
    if (nested && typeof nested === "object") record = nested;
    else break;
  }
  return record;
}

export function getKioskPromotionalImages(merchantId, storeId) {
  return api.get(SETTINGS_ENDPOINT, { headers: scopeHeaders(merchantId, storeId) }).then(settingsData);
}

export function saveKioskPromotionalImages(merchantId, storeId, configuration) {
  return api.put(SETTINGS_ENDPOINT, configuration, { headers: scopeHeaders(merchantId, storeId) }).then(settingsData);
}

export function getKioskPromotionImageUrls(merchantId, storeId, group) {
  const endpoint = PROMOTION_ENDPOINTS[group];
  if (!endpoint) return Promise.reject(new Error("Unknown kiosk promotion image group."));
  return api.get(endpoint, { headers: scopeHeaders(merchantId, storeId) }).then((response) => {
    const data = response?.data?.data ?? response?.data ?? [];
    return Array.isArray(data) ? data : [];
  });
}
