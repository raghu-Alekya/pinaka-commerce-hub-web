import { loadStorePosConfiguration, saveStorePosConfiguration } from "../storePosConfiguration";
import { pendingStoreRead } from "../../../../api/http";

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
