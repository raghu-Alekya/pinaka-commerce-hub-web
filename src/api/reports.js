import { api } from "./http";

export async function getSalesReport({ type, merchantId, storeId, signal }) {
  const query = new URLSearchParams({ type });
  const response = await api.get(`/reports-new/sales?${query}`, {
    signal,
    headers: {
      ...(merchantId ? { "X-Merchant-Id": merchantId } : {}),
      ...(storeId ? { "X-Store-Id": storeId } : {}),
    },
  });
  const data = response?.data || response;
  if (response?.success === false || !Array.isArray(data?.chart)) throw new Error(response?.message || "Unable to load sales report.");
  return {
    totalSales: Number(data.total_sales) || 0,
    totalOrders: Number(data.total_orders) || 0,
    chart: data.chart.map(row => ({ label: String(row.label || ""), sales: Number(row.sales) || 0, orders: Number(row.orders) || 0 })),
    currency: data.currency,
  };
}

export async function getShiftSalesReport({ date, merchantId, storeId, signal }) {
  const response = await api.get(`/reports-new/shift-sales?${new URLSearchParams({ date })}`, {
    signal,
    headers: {
      ...(merchantId ? { "X-Merchant-Id": merchantId } : {}),
      ...(storeId ? { "X-Store-Id": storeId } : {}),
    },
  });
  const data = response?.data || response;
  if (response?.success === false || !Array.isArray(data?.shifts)) throw new Error(response?.message || "Unable to load employee sales report.");
  return {
    totalSales: Number(data.total_sales) || 0,
    totalOrders: Number(data.total_orders) || 0,
    currency: data.currency,
    shifts: data.shifts.map((row, index) => ({ id: `${row.shift_id || index}`, name: row.shift_name || "Unassigned", sales: Number(row.sales) || 0, orders: Number(row.orders) || 0 })),
  };
}
