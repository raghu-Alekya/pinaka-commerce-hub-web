// Currency and tax settings belong to this app. Keep them in this browser,
// scoped to the selected store, without contacting WordPress or WooCommerce.
const storageKey = (storeId) => `pch:store:${encodeURIComponent(storeId)}:currency-taxes`;

function read(storeId) {
  if (!storeId || typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(storageKey(storeId));
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

function write(storeId, value) {
  if (!storeId || typeof window === "undefined") throw new Error("Select a store before saving currency and tax settings.");
  try {
    window.localStorage.setItem(storageKey(storeId), JSON.stringify(value));
  } catch {
    throw new Error("Could not save currency and tax settings in this browser.");
  }
  return value;
}

export async function getPosCurrencyTax(storeId) {
  return read(storeId);
}

export async function getStoreTaxClasses(storeId) {
  return read(storeId)?.taxClasses || [];
}

export async function createStoreTaxClass(storeId, payload) {
  const record = read(storeId) || { taxClasses: [] };
  const slug = `${String(payload.name).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tax-class"}-${Date.now()}`;
  const taxClass = { id: `local-${Date.now()}`, slug, name: payload.name, rate: Number(payload.rate) };
  record.taxClasses = [...(record.taxClasses || []), taxClass];
  write(storeId, record);
  return { taxClass, taxClasses: record.taxClasses };
}

export async function updateStoreTaxClass(storeId, slug, payload) {
  const record = read(storeId) || { taxClasses: [] };
  record.taxClasses = (record.taxClasses || []).map((item) => item.slug === slug ? { ...item, ...payload } : item);
  write(storeId, record);
  return { taxClasses: record.taxClasses };
}

export async function deleteStoreTaxClass(storeId, slug) {
  const record = read(storeId) || { taxClasses: [] };
  record.taxClasses = (record.taxClasses || []).filter((item) => item.slug !== slug);
  write(storeId, record);
  return { taxClasses: record.taxClasses };
}

export async function updateStoreTaxSettings(storeId, taxEnabled) {
  const record = read(storeId) || { taxClasses: [] };
  record.taxEnabled = taxEnabled;
  write(storeId, record);
  return record;
}

export async function createPosCurrencyTax(storeId, payload) {
  return write(storeId, { ...payload, id: `local:${storeId}:currency-taxes`, taxClasses: payload.taxClasses || [] });
}

export async function updatePosCurrencyTax(storeId, payload) {
  return write(storeId, { ...read(storeId), ...payload, id: `local:${storeId}:currency-taxes` });
}
