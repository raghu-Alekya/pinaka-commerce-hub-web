import { loadStorePosConfiguration, saveStorePosConfiguration } from "../storePosConfiguration";
import { ApiError, pendingStoreRead } from "../../../api/http";

const NAME = "currency_taxes";

export function getPosCurrencyTax(storeId) {
  if (!storeId) return Promise.resolve(null);
  return pendingStoreRead(`store-pos-configuration:${storeId}:${NAME}`, () => loadStorePosConfiguration(storeId, NAME));
}

export function createPosCurrencyTax(storeId, payload) {
  return saveStorePosConfiguration(storeId, NAME, payload);
}

export function updatePosCurrencyTax(storeId, payload) {
  return saveStorePosConfiguration(storeId, NAME, payload);
}

export function updateStoreTaxSettings(storeId, taxEnabled) {
  return loadStorePosConfiguration(storeId, NAME)
    .catch((error) => {
      if (error instanceof ApiError && error.status === 404) return {};
      throw error;
    })
    .then((current) => {
      const configuration =
        current && typeof current === "object" && !Array.isArray(current) ? { ...current } : {};
      delete configuration.id;
      return saveStorePosConfiguration(storeId, NAME, { ...configuration, taxEnabled });
    });
}
