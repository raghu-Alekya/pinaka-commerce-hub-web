import { api, pendingStoreRead } from "./http";

const formatPaymentDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime())
    ? date.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true })
    : "—";
};

export function normalizeVendorPayment(row) {
  const amount = row.amount == null || row.amount === "" ? NaN : Number(row.amount);
  return {
    id: row.id,
    title: row.payment_name || row.code || "—",
    vendor: row.vendor_name || "—",
    createdBy: row.created_by_name || row.createdByName || "—",
    updatedBy: row.updated_by_name || row.updatedByName || "—",
    purpose: row.description || "—",
    method: String(row.payment_mode || "").toLowerCase().replace(/_/g, " ").replace(/\b\w/g, letter => letter.toUpperCase()),
    amount: Number.isFinite(amount) ? amount.toFixed(2) : "—",
    createdAtValue: row.created_at,
    updatedAtValue: row.updated_at,
    createdAt: formatPaymentDate(row.created_at),
    updatedAt: formatPaymentDate(row.updated_at),
  };
}

export async function listStoreVendorPayments(merchantId, storeId, { signal } = {}) {
  if (!merchantId || !storeId) throw new Error("Merchant and store information is required to load vendor payments.");
  const base = (import.meta.env.VITE_VENDOR_PAYMENTS_API_BASE_URL || "/connector/api/v1").replace(/\/+$/, "");
  const url = new URL(`${base}/store-vendor-payments/by-store`, window.location.origin);
  url.searchParams.set("merchant_id", merchantId);
  url.searchParams.set("store_id", storeId);
  const response = await pendingStoreRead(`store-vendor-payments:${merchantId}:${storeId}`, () => api.get(url.toString()));
  const payments = response?.payments ?? response?.data?.payments;
  if (response?.success === false || !Array.isArray(payments)) throw new Error(response?.message || "Unable to load vendor payments.");
  const activePayments = payments.filter(row => !row.is_deleted);
  return activePayments.map(normalizeVendorPayment);
}
