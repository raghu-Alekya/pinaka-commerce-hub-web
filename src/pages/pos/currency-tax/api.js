import { loadStorePosConfiguration, saveStorePosConfiguration } from "../storePosConfiguration";
import { api } from "../../../api/http";
import { endpoints } from "../../../api/endpoints";

const NAME = "currency_taxes";

export function getPosCurrencyTax(storeId) {
  return loadStorePosConfiguration(storeId, NAME);
}

export function createPosCurrencyTax(storeId, payload) {
  return saveStorePosConfiguration(storeId, NAME, payload);
}

export function updatePosCurrencyTax(storeId, payload) {
  return saveStorePosConfiguration(storeId, NAME, payload);
}

export function updateStoreTaxSettings(storeId, taxEnabled) {
  return api.patch(endpoints.storeCurrencyTax(storeId), { taxEnabled });
}
