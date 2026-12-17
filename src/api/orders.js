import { api } from "./http";
import { endpoints } from "./endpoints";
import { formatCurrency, getCurrencySymbol } from "../utils/currency";

function metaValue(entries, key) {
  const match = (Array.isArray(entries) ? entries : []).find((entry) => entry?.key === key);
  return match?.value;
}

function titleCase(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function normalizeOrderStatus(value) {
  const status = titleCase(value || "Created");
  return status.toLowerCase() === "created" ? "Processing" : status;
}

export function currencySymbol(currency = "USD") {
  return getCurrencySymbol(currency);
}

export function formatMoney(value, currency = "USD", savedSymbol) {
  return formatCurrency(value, currency, savedSymbol);
}

export function normalizeOrder(order = {}) {
  const createdAt = order.createdAt || order.created_at || order.date_created || order.date || "";
  const created = createdAt ? new Date(createdAt) : null;
  const validDate = created && !Number.isNaN(created.getTime());
  const currency = order.currency || "USD";
  const savedCurrencySymbol = order.currencySymbol || order.currency_symbol || getCurrencySymbol(currency);
  const totalValue = Number(order.totalAmount ?? order.total_amount ?? order.total ?? 0);
  const metadata = order.metadata || order.meta_data || [];
  const clientOrderId = order.clientOrderId || order.client_order_id || metaValue(metadata, "_pos_client_order_id") || "";
  const kotRows = order.kots ?? order.KOTs ?? order.kotDetails ?? order.kot_details ?? order.kitchenOrders ?? order.kitchen_orders;
  const kots = Array.isArray(kotRows) ? kotRows : [];
  const zone = order.zoneName || order.zone_name || order.diningZone?.name || order.dining_zone?.name || order.zone?.name || order.zone || "";
  const tableNumber = order.tableNumber || order.table_number || order.tableNo || order.table_no || order.diningTable?.number || order.dining_table?.number || order.table?.number || order.table?.name || order.table?.tableNumber || "";
  const rawKotCount = order.kotCount ?? order.kot_count ?? order.kotTotal ?? order.kot_total ?? kots.length;
  const sourceStatus = order.orderStatus || order.order_status || order.status || "Created";
  return {
    id: order.id || order.orderUuid || order.order_uuid || order.orderId || order.order_id,
    wooOrderId: String(order.orderNumber || order.order_number || order.wooOrderId || order.woo_order_id || order.number || order.orderId || order.order_id || order.id || "").replace(/^#/, ""),
    offlineOrderId: clientOrderId,
    createdAt,
    date: validDate
      ? created.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" })
      : "—",
    time: validDate
      ? created.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })
      : "",
    status: normalizeOrderStatus(sourceStatus),
    sourceStatus: String(sourceStatus),
    author: order.customerName || order.customer_name || order.customer || metaValue(metadata, "pos_placed_by") || "Walk-in Customer",
    employeeName: order.employeeName || order.employee_name || order.cashierName || order.cashier_name
      || order.createdByName || order.created_by_name || metaValue(metadata, "_pos_employee_name")
      || metaValue(metadata, "pos_placed_by") || "",
    paymentMethod: titleCase(order.paymentMethod || order.payment_method || ""),
    totalValue: Number.isFinite(totalValue) ? totalValue : 0,
    total: formatMoney(totalValue, currency, savedCurrencySymbol),
    currency,
    currencySymbol: savedCurrencySymbol,
    merchantId: order.merchantId || order.merchant_id || order.merchant?.id || order.merchant?.merchantId || "",
    merchantName: order.merchantName || order.merchant_name || order.merchant?.name || order.merchant?.merchantName || "",
    storeId: order.storeId || order.store_id || order.storeUuid || order.storeUUID || order.store_uuid || order.store?.id || order.store?.storeId || order.storeCode || order.store_code || "",
    storeName: order.storeName || order.store_name || order.store?.name || order.store?.storeName || "",
    kots,
    kotCount: Number.isFinite(Number(rawKotCount)) ? Math.max(0, Number(rawKotCount)) : kots.length,
    zone: typeof zone === "object" ? zone.name || "" : String(zone || ""),
    tableNumber: typeof tableNumber === "object" ? tableNumber.number || tableNumber.name || "" : String(tableNumber || ""),
  };
}

export async function listOrders(storeId) {
  const result = await listScopedOrders({ storeId });
  return result.orders;
}

export async function listScopedOrders({ merchantId, storeId, page = 1, perPage = 5, search, status, author, zone, createdAfter, createdBefore } = {}) {
  const headers = {
    ...(merchantId ? { "x-merchant-id": String(merchantId) } : {}),
    ...(storeId ? { "x-store-id": String(storeId) } : {}),
  };
  const query = new URLSearchParams({ page: String(page), per_page: String(perPage) });
  if (storeId) query.set("storeId", String(storeId));
  if (search) query.set("search", search);
  if (status) query.set("status", status);
  if (author) query.set("author", author);
  if (zone) query.set("zone", zone);
  if (createdAfter) query.set("created_after", createdAfter);
  if (createdBefore) query.set("created_before", createdBefore);
  const response = await api.get(`${endpoints.allMerchantOrders}?${query}`, { headers });
  const payload = response?.data?.data && typeof response.data.data === "object"
    ? response.data.data
    : response?.data && typeof response.data === "object" ? response.data : response;
  if (payload?.success === false) throw new Error(payload.message || "Unable to load orders.");
  const orders = (Array.isArray(payload?.orders) ? payload.orders : []).map(normalizeOrder);
  const pagination = payload?.pagination || {};
  const totalValue = pagination.total
    ?? pagination.total_records
    ?? pagination.totalRecords
    ?? payload?.total
    ?? payload?.total_records
    ?? payload?.totalRecords
    ?? payload?.count
    ?? payload?.cards?.total_orders;
  const parsedTotal = Number(totalValue);
  const total = Number.isFinite(parsedTotal) && parsedTotal >= 0
    ? parsedTotal
    : orders.length;
  return { orders, total };
}

// Read status totals from the server's pagination metadata, so dashboard cards
// describe the complete filtered result set rather than only the visible page.
export async function getScopedOrderStatusCounts(filters = {}, cancelledStatusValues = []) {
  const statuses = [
    { label: "Completed", values: ["completed"] },
    { label: "Cancelled", values: cancelledStatusValues.length ? cancelledStatusValues : ["cancelled"] },
    { label: "Refunded", values: ["refunded"] },
  ];
  const allOrders = await listScopedOrders({ ...filters, page: 1, perPage: 1, status: "" });
  const countEntries = await Promise.all(statuses.map(async ({ label, values }) => {
    const results = await Promise.all(values.map((status) =>
      listScopedOrders({ ...filters, page: 1, perPage: 1, status }),
    ));
    return [label, results.reduce((total, result) => total + result.total, 0)];
  }));
  return { total: allOrders.total, counts: Object.fromEntries(countEntries) };
}

export function orderStatusFilterValue(status, pendingStatusValues = []) {
  if (!status) return "";
  if (String(status).toLowerCase() === "pending payment") return pendingStatusValues[0] || "pending_payment";
  return String(status).trim().toLowerCase().replace(/\s+/g, "_");
}

export async function getOrder(orderId, storeId) {
  return api.get(endpoints.order(orderId), {
    headers: storeId ? { "x-store-id": storeId } : undefined,
  });
}
