import { pendingStoreRead } from "../api/http";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import Pagination from "../components/Pagination";
import BentoDetailModal from "../components/BentoDetailModal";
import FiltersBar from "../components/FiltersBar";
import ListActions from "../components/ListActions";
import CustomDateRange from "../components/CustomDateRange";
import { listMerchants } from "../api/merchants";
import { listMerchantStores, listStores } from "../api/stores";
import { getScopedOrderStatusCounts, listScopedOrders, normalizeOrder, orderStatusFilterValue } from "../api/orders";
import { loadStorePosConfiguration } from "./pos/storePosConfiguration";
import { formatCurrency, getCurrencySymbol } from "../utils/currency";
import OrderDetail from "./OrderDetail";
import "../styles/orders.css";

function isRestaurantStore(store = {}) {
  const candidates = [store.storeTypeName, store.store_type_name, store.storeTypeCode, store.store_type_code,
    store.type?.name, store.type?.code, store.type?.title, store.type?.label,
    store.storeType?.name, store.storeType?.code, store.storeType?.title, store.storeType?.label,
    store.store_type?.name, store.store_type?.code, store.store_type?.title, store.store_type?.label,
    typeof store.storeType === "string" ? store.storeType : "",
    typeof store.store_type === "string" ? store.store_type : "", typeof store.type === "string" ? store.type : ""];
  return candidates.some((value) => /\brestaurants?\b/i.test(String(value || "").replace(/[_-]+/g, " ")));
}

function restaurantOrderSamples(store) {
  const sampleKots = [
    [
      { kotNumber: "KOT-1001-1", status: "Preparing", station: "Kitchen", createdAt: new Date(Date.now() - 65 * 60 * 1000).toISOString(), items: [{ name: "Paneer Tikka", quantity: 2, unitPrice: 12.5, lineTotal: 25 }, { name: "Garlic Naan", quantity: 3, unitPrice: 3.5, lineTotal: 10.5 }] },
      { kotNumber: "KOT-1001-2", status: "Ready", station: "Beverages", createdAt: new Date(Date.now() - 62 * 60 * 1000).toISOString(), items: [{ name: "Mango Lassi", quantity: 2, unitPrice: 4.5, lineTotal: 9 }] },
    ],
    [{ kotNumber: "KOT-1002-1", status: "Preparing", station: "Kitchen", createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(), items: [{ name: "Masala Dosa", quantity: 2, unitPrice: 8, lineTotal: 16 }, { name: "Filter Coffee", quantity: 2, unitPrice: 2.5, lineTotal: 5 }] }],
    [
      { kotNumber: "KOT-1003-1", status: "Ready", station: "Kitchen", createdAt: new Date(Date.now() - 27 * 60 * 60 * 1000).toISOString(), items: [{ name: "Veg Biryani", quantity: 1, unitPrice: 11, lineTotal: 11 }] },
      { kotNumber: "KOT-1003-2", status: "Completed", station: "Beverages", createdAt: new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString(), items: [{ name: "Fresh Lime Soda", quantity: 1, unitPrice: 3, lineTotal: 3 }] },
      { kotNumber: "KOT-1003-3", status: "Completed", station: "Desserts", createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(), items: [{ name: "Gulab Jamun", quantity: 2, unitPrice: 4, lineTotal: 8 }] },
    ],
    [],
  ];
  return [
    { id: "demo-order-1001", number: "1001", status: "completed", total: "845.00", currency: store?.currency || "INR", customer_name: "Aarav Mehta", zone_name: "Indoor Dining", table_number: "T-04", payment_method: "card", created_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(), client_order_id: "POS-1001" },
    { id: "demo-order-1002", number: "1002", status: "pending", total: 1260, currency: store?.currency || "INR", customer_name: "Walk-in Customer", zone_name: "Patio", table_number: "T-08", payment_method: "cash", created_at: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(), client_order_id: "POS-1002" },
    { id: "demo-order-1003", number: "1003", status: "refunded", total: "560.00", currency: store?.currency || "INR", customer_name: "Diya Sharma", zone_name: "Indoor Dining", table_number: "T-02", payment_method: "upi", created_at: new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString(), client_order_id: "POS-1003" },
    { id: "demo-order-1004", number: "1004", status: "processing", total: 2140, currency: store?.currency || "INR", customer_name: "Kabir Rao", zone_name: "Takeaway", table_number: "—", payment_method: "card", created_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(), client_order_id: "POS-1004" },
  ].map((order, index) => ({ ...normalizeOrder(order), kots: sampleKots[index], kotCount: sampleKots[index].length, currencySymbol: store?.currencySymbol || getCurrencySymbol(store?.currency || "INR") }));
}

function statusClass(status) {
  const value = String(status || "").toLowerCase();
  if (value.includes("create")) return "created";
  if (value.includes("complete")) return "completed";
  if (value.includes("pending")) return "pending";
  if (value.includes("cancel")) return "cancelled";
  if (value.includes("partial")) return "partial";
  if (value.includes("refund")) return "refunded";
  if (value.includes("inactive")) return "inactive";
  if (value.includes("active")) return "active";
  return "processing";
}

async function applyStorePosCurrencies(orders) {
  return orders;
}

export default function Orders({
  embedded = false,
  merchantId,
  storeId,
  store,
}) {
  const { user } = useAuth();
  const scopedToMerchant = user?.accountType === 'merchant' || user?.accountType === 'employee';
  const ownMerchantId = scopedToMerchant ? String(user?.merchantId || '') : '';
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [merchants, setMerchants] = useState([]);
  const [stores, setStores] = useState([]);
  const [selectedMerchant, setSelectedMerchant] = useState(
    ownMerchantId || merchantId || (!embedded && searchParams.get("merchant")) || "",
  );
  const [selectedStore, setSelectedStore] = useState(
    storeId || (!embedded && searchParams.get("store")) || "",
  );
  const [orders, setOrders] = useState([]);
  const [pendingStatusValues, setPendingStatusValues] = useState([]);
  const [cancelledStatusValues, setCancelledStatusValues] = useState([]);
  const [orderTotal, setOrderTotal] = useState(0);
  const [summaryTotal, setSummaryTotal] = useState(0);
  const [statusCounts, setStatusCounts] = useState({ completed: 0, cancelled: 0, refunded: 0 });
  const [viewedOrder, setViewedOrder] = useState(null);
  const [selectedKOTOrder, setSelectedKOTOrder] = useState(null);
  const [samplePreview, setSamplePreview] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [draftDateFrom, setDraftDateFrom] = useState("");
  const [draftDateTo, setDraftDateTo] = useState("");
  const [customDateRangeOpen, setCustomDateRangeOpen] = useState(false);
  const [authorFilter, setAuthorFilter] = useState("");
  const [zoneFilter, setZoneFilter] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const selectedStoreDetails = stores.find((item) => String(item.value) === String(selectedStore));
  const restaurantStore = isRestaurantStore(store || selectedStoreDetails || {});
  const createdAfter = dateFilter === "custom"
    ? dateFrom ? new Date(`${dateFrom}T00:00:00`).toISOString() : ""
    : dateFilter
    ? (() => {
      const date = new Date();
      date.setDate(date.getDate() - (dateFilter === "today" ? 0 : dateFilter === "7days" ? 7 : 30));
      date.setHours(0, 0, 0, 0);
      return date.toISOString();
    })()
    : "";
  const createdBefore = dateFilter === "custom" && dateTo
    ? (() => {
      const date = new Date(`${dateTo}T00:00:00`);
      date.setDate(date.getDate() + 1);
      return date.toISOString();
    })()
    : "";

  useEffect(() => {
    let active = true;
    getScopedOrderStatusCounts({
      merchantId: selectedMerchant,
      storeId: selectedStore,
      search: search.trim(),
      author: authorFilter,
      zone: zoneFilter,
      createdAfter,
      createdBefore,
    }, cancelledStatusValues).then(({ counts, total }) => {
      if (!active) return;
      setSummaryTotal(total);
      setStatusCounts({
        completed: counts.Completed || 0,
        cancelled: counts.Cancelled || 0,
        refunded: counts.Refunded || 0,
      });
    }).catch(() => {
      // Keep the last known full-result totals if an aggregate request fails.
    });
    return () => { active = false; };
  }, [selectedMerchant, selectedStore, search, authorFilter, zoneFilter, createdAfter, createdBefore, pendingStatusValues, cancelledStatusValues]);

  useEffect(() => {
    if (scopedToMerchant) {
      setSelectedMerchant(ownMerchantId);
      setCurrentPage(1);
      return;
    }
    if (merchantId) {
      setSelectedMerchant(merchantId);
      setCurrentPage(1);
    }
  }, [merchantId, scopedToMerchant, ownMerchantId]);

  useEffect(() => {
    if (storeId) {
      setSelectedStore(storeId);
      setCurrentPage(1);
    }
  }, [storeId]);

  useEffect(() => {
    if (embedded || scopedToMerchant) return undefined;
    let active = true;
    listMerchants()
      .then((rows) => {
        if (active) setMerchants(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (active) setMerchants([]);
      });
    return () => {
      active = false;
    };
  }, [embedded, scopedToMerchant]);

  useEffect(() => {
    if (embedded) return undefined;
    let active = true;
    const storesRequest = selectedMerchant
      ? listMerchantStores(selectedMerchant)
      : listStores().then(({ stores: rows = [] }) => rows.map((store) => ({
        value: String(store.id || store.storeId || store.storeCode || ""),
        label: store.storeName || store.name || store.storeCode || store.id || "",
      })).filter((store) => store.value && store.label));
    storesRequest
      .then((rows) => {
        if (!active) return;
        setStores(rows);
        if (scopedToMerchant) {
          setSelectedStore((current) => current && !rows.some((row) => row.value === current) ? "" : current);
        }
      })
      .catch(() => {
        if (active) setStores([]);
      });
    return () => {
      active = false;
    };
  }, [selectedMerchant, embedded, scopedToMerchant]);

  useEffect(() => {
    if (embedded || selectedStore) return undefined;
    let active = true;
    setLoading(true);
    setError("");
    setOrders([]);
    const loadOrders = pendingStoreRead(
      `all-orders:${selectedMerchant || "all"}:${currentPage}:${pageSize}:${search}:${statusFilter}:${authorFilter}:${zoneFilter}:${createdAfter}:${createdBefore}`,
      () => listScopedOrders({
        merchantId: selectedMerchant,
        page: currentPage,
        perPage: pageSize,
        search: search.trim(),
        status: orderStatusFilterValue(statusFilter, pendingStatusValues),
        author: authorFilter,
        zone: zoneFilter,
        createdAfter,
        createdBefore,
      }),
    );
    loadOrders
      .then(async ({ orders: rows, total }) => {
        let ordersWithCurrencies = rows;
        try {
          ordersWithCurrencies = await applyStorePosCurrencies(rows);
        } catch {
          // Store lookup failures should not prevent the all-orders list from loading.
        }
        if (!active) return;
        setOrders(ordersWithCurrencies);
        setPendingStatusValues([...new Set(ordersWithCurrencies.filter((order) => order.status === "Pending Payment").map((order) => order.sourceStatus).filter(Boolean))]);
        setCancelledStatusValues([...new Set(ordersWithCurrencies.filter((order) => /cancel/i.test(order.status)).map((order) => order.sourceStatus).filter(Boolean))]);
        setOrderTotal(Number.isFinite(total) ? total : ordersWithCurrencies.length);
      })
      .catch((loadError) => {
        if (!active) return;
        setOrders([]);
        setError(loadError?.message || "Failed to load orders.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [embedded, selectedMerchant, selectedStore, currentPage, pageSize, search, statusFilter, authorFilter, zoneFilter, createdAfter, createdBefore]);

  useEffect(() => {
    if (!selectedStore) return undefined;
    let active = true;
    setLoading(true);
    setError("");
    setSamplePreview(false);
    pendingStoreRead(
      `scoped-orders:${selectedMerchant || "all"}:${selectedStore || "all"}:${currentPage}:${pageSize}:${search}:${statusFilter}:${authorFilter}:${zoneFilter}:${createdAfter}:${createdBefore}`,
      () => listScopedOrders({ merchantId: selectedMerchant, storeId: selectedStore, page: currentPage, perPage: pageSize, search: search.trim(), status: orderStatusFilterValue(statusFilter, pendingStatusValues), author: authorFilter, zone: zoneFilter, createdAfter, createdBefore }),
    )
      .then(async ({ orders: rows, total }) => {
        let ordersWithCurrencies = rows;
        try {
          ordersWithCurrencies = await applyStorePosCurrencies(rows);
        } catch {
          // Keep the order currency when store settings are unavailable.
        }
        if (!active) return;
        setOrders(ordersWithCurrencies);
        setPendingStatusValues([...new Set(ordersWithCurrencies.filter((order) => order.status === "Pending Payment").map((order) => order.sourceStatus).filter(Boolean))]);
        setCancelledStatusValues([...new Set(ordersWithCurrencies.filter((order) => /cancel/i.test(order.status)).map((order) => order.sourceStatus).filter(Boolean))]);
        setOrderTotal(Number.isFinite(total) ? total : ordersWithCurrencies.length);
      })
      .catch((loadError) => {
        if (!active) return;
        setOrders([]);
        setError(loadError?.message || "Failed to load orders.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedStore, selectedMerchant, embedded, currentPage, pageSize, search, statusFilter, authorFilter, zoneFilter, createdAfter, createdBefore]);

  const authors = useMemo(
    () => [...new Set(orders.map((order) => order.author).filter(Boolean))],
    [orders],
  );

  // Filtering and pagination are performed by the API; never filter just the
  // current page again in the browser.
  const totalItems = orderTotal;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const paginatedOrders = orders;
  const retainStoreOrdersWhileLoading = Boolean(selectedStore && loading && orders.length);

  const completedCount = statusCounts.completed;
  const cancelledCount = statusCounts.cancelled;
  const refundedCount = statusCounts.refunded;
  const totalOrderCount = orderTotal;
  const completedPercentage = summaryTotal ? ((completedCount / summaryTotal) * 100).toFixed(1) : "0.0";
  function rememberFilters(nextMerchant, nextStore) {
    if (embedded || scopedToMerchant) return;
    const next = new URLSearchParams(searchParams);
    if (nextMerchant) next.set("merchant", nextMerchant);
    else next.delete("merchant");
    if (nextStore) next.set("store", nextStore);
    else next.delete("store");
    setSearchParams(next, { replace: true });
  }

  function clearFilters() {
    setSearch("");
    setStatusFilter("");
    setDateFilter("");
    setDateFrom("");
    setDateTo("");
    setDraftDateFrom("");
    setDraftDateTo("");
    setCustomDateRangeOpen(false);
    setAuthorFilter("");
    setZoneFilter("");
    if (!embedded) {
      setSelectedMerchant(ownMerchantId);
      setSelectedStore("");
      if (!scopedToMerchant) setStores([]);
      setOrders([]);
      rememberFilters("", "");
    }
    setCurrentPage(1);
  }

  function changeDateFilter(value) {
    setDateFilter(value);
    setCurrentPage(1);
    if (value === "custom") {
      setDraftDateFrom(dateFrom);
      setDraftDateTo(dateTo);
      setCustomDateRangeOpen(true);
    } else {
      setDateFrom("");
      setDateTo("");
      setCustomDateRangeOpen(false);
    }
  }

  const ordersToolbar = (
    <FiltersBar
      searchValue={search}
      onSearchChange={(value) => {
        setSearch(value);
        setCurrentPage(1);
      }}
      searchPlaceholder="Search order ID, client order ID, customer..."
      filters={[
        ...(!embedded && !scopedToMerchant ? [
          {
            key: "merchant",
            label: "Merchant",
            value: selectedMerchant,
            options: [
              { label: "All Merchants", value: "" },
              ...merchants.map((merchant) => ({
                label: merchant.name || merchant.merchantId,
                value: merchant.id,
              })),
            ],
            onChange: (value) => {
              setSelectedMerchant(value);
              setCurrentPage(1);
              setSelectedStore("");
              setOrders([]);
              rememberFilters(value, "");
            },
          },
          {
            key: "store",
            label: "Store",
            value: selectedStore,
            options: [
              { label: "All Stores", value: "" },
              ...stores.map((item) => ({ label: item.label, value: item.value })),
            ],
            onChange: (value) => {
              setSelectedStore(value);
              setCurrentPage(1);
              rememberFilters(selectedMerchant, value);
            },
          },
        ] : []),
        ...(!embedded && scopedToMerchant ? [{
          key: "store",
          label: "Store",
          value: selectedStore,
          options: [
            { label: "All Stores", value: "" },
            ...stores.map((item) => ({ label: item.label, value: item.value })),
          ],
          onChange: (value) => { setSelectedStore(value); setCurrentPage(1); },
        }] : []),
        {
          key: "date",
          label: "Date",
          value: dateFilter,
          options: [
            { label: "All Dates", value: "" },
            { label: "Today", value: "today" },
            { label: "Last 7 Days", value: "7days" },
            { label: "Last 30 Days", value: "30days" },
            { label: "Custom Range", value: "custom" },
          ],
          onChange: changeDateFilter,
        },
        restaurantStore ? {
          key: "zone",
          label: "Zone",
          value: zoneFilter,
          options: [
            { label: "All Zones", value: "" },
            ...[...new Set([zoneFilter, ...orders.map((order) => order.zone)].filter(Boolean))].map((zone) => ({ label: zone, value: zone })),
          ],
          onChange: (value) => { setZoneFilter(value); setCurrentPage(1); },
        } : {
          key: "author",
          label: "Customer",
          value: authorFilter,
          options: [
            { label: "All Customers", value: "" },
            ...[...new Set([authorFilter, ...authors].filter(Boolean))].map((author) => ({ label: author, value: author })),
          ],
          onChange: (value) => { setAuthorFilter(value); setCurrentPage(1); },
        },
        {
          key: "status",
          label: "Status",
          value: statusFilter,
          options: [
            { label: "All Status", value: "" },
            ...["Pending Payment", "Completed", "Processing", "Refunded", "Cancelled", "Partially Refunded"].map((status) => ({
              label: status,
              value: status,
            })),
          ],
          onChange: (value) => { setStatusFilter(value); setCurrentPage(1); },
        },
      ]}
      onClear={clearFilters}
    />
  );

  const handleViewOrder = (order) => {
    if (samplePreview && !embedded) return;
    if (embedded) {
      setViewedOrder(order);
      return;
    }

    navigate(`/orders/${encodeURIComponent(order.id)}?${new URLSearchParams({
      ...((selectedMerchant || order.merchantId) ? { merchant: selectedMerchant || order.merchantId } : {}),
      ...((selectedStore || order.storeId) ? { store: selectedStore || order.storeId } : {}),
      ...((order.currency || store?.currency) ? { currency: order.currency || store.currency } : {}),
      ...((order.currencySymbol || store?.currencySymbol) ? { currencySymbol: order.currencySymbol || store.currencySymbol } : {}),
      ...(restaurantStore ? { restaurant: "1" } : {}),
      number: order.wooOrderId,
    }).toString()}`, { state: { from: `${location.pathname}${location.search}` } });
  };

  if (embedded && viewedOrder) {
    return <OrderDetail
      embedded
      orderId={viewedOrder.id}
      orderNumber={viewedOrder.wooOrderId}
      storeId={selectedStore}
      merchantId={selectedMerchant}
      currency={viewedOrder.currency || store?.currency}
      currencySymbol={viewedOrder.currencySymbol || store?.currencySymbol}
      restaurantOrder={restaurantStore}
      orderSummary={viewedOrder}
      previewOrder={samplePreview}
      onBack={() => setViewedOrder(null)}
    />;
  }

  return (
    <div className={`page-content orders-page ${!embedded ? "orders-standalone-page" : "orders-embedded-page"}`}>
      {!embedded && (
        <div className="orders-header">
          <div className="orders-title-area">
            <div>
              <h1>Orders</h1>
              <p>View orders and transaction information.</p>
            </div>
          </div>
        </div>
      )}

      <div className="orders-summary">
        <SummaryCard icon="bi-bag-fill" tone="purple" label="Total Orders" value={totalOrderCount} meta="Live Records" metaTone="positive" />
        <SummaryCard icon="bi-check-circle-fill" tone="green" label="Completed Orders" value={completedCount} meta={`${completedPercentage}% of filtered orders`} metaTone="success" />
        <SummaryCard icon="bi-arrow-counterclockwise" tone="red" label="Refunded Orders" value={refundedCount} meta="Live Records" metaTone="info" />
        <SummaryCard icon="bi-x-circle-fill" tone="orange" label="Cancelled Orders" value={cancelledCount} meta="Live Records" metaTone="warning" />
      </div>

      <div className={`orders-card ${!embedded ? "orders-standalone-card" : ""} w-full max-w-full min-w-0 overflow-hidden`} aria-busy={loading}>
        {embedded && <div className="orders-list-heading"><div><h2>Orders</h2><p>{restaurantStore ? "Review restaurant orders, dining tables, and kitchen tickets." : "View orders and transaction information."}</p></div></div>}
        <div className="pch-date-range-anchor">
          {ordersToolbar}
          {customDateRangeOpen && <CustomDateRange
            startDate={draftDateFrom}
            endDate={draftDateTo}
            onStartDateChange={setDraftDateFrom}
            onEndDateChange={setDraftDateTo}
            onApply={(from, to) => { setDateFrom(from); setDateTo(to); setCustomDateRangeOpen(false); setCurrentPage(1); }}
            onClear={() => { setDateFilter(""); setDateFrom(""); setDateTo(""); setCustomDateRangeOpen(false); setCurrentPage(1); }}
          />}
        </div>


        {error && <div className="orders-banner error">{error}</div>}
        {loading && !retainStoreOrdersWhileLoading && <div className="orders-banner" role="status">Loading orders...</div>}

        {(!loading || retainStoreOrdersWhileLoading) && (
          <>
            

            <div className={`orders-table-wrapper ${!embedded ? "orders-standalone-table-wrapper" : ""} w-full overflow-x-auto`}>
              {retainStoreOrdersWhileLoading && <div className="orders-loading-overlay" role="status">Loading orders...</div>}
              <table className={`orders-table w-full ${restaurantStore ? "orders-restaurant-table min-w-[1020px]" : "min-w-[880px]"} text-left`} style={{ minWidth: !embedded ? restaurantStore ? 1120 : 980 : restaurantStore ? 1020 : 880 }}>
                <thead>
                  <tr>
                    <th>Order ID</th>
                    <th>Client Order ID</th>
                    {!embedded && <th>Store Name</th>}
                    {restaurantStore ? <><th>Zone</th><th>Table No.</th></> : <th>Customer</th>}
                    <th>Total</th>
                    <th>Date</th>
                    <th>Status</th>
                    {restaurantStore && <th>KOTs</th>}
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedOrders.length ? paginatedOrders.map((order) => (
                    <tr
                      key={order.id}
                      style={{ cursor: "pointer" }}
                      onClick={(event) => {
                        if (event.target.closest('button, a, input, select, textarea, label, [role="button"], [contenteditable="true"]')) {
                          return;
                        }
                        handleViewOrder(order);
                      }}
                    >
                      <td title={`Order ${order.wooOrderId}`}>
                        <div className="order-id-cell">
                          <div>
                            <strong>{order.wooOrderId}</strong>
                            <small>{order.paymentMethod || "POS"}</small>
                          </div>
                        </div>
                      </td>
                      <td title={order.offlineOrderId || "No client order ID"}><span className="offline-order-id">{order.offlineOrderId || "—"}</span></td>
                      {!embedded && <td>{order.storeName || stores.find((item) => String(item.value) === String(order.storeId))?.label || (String(selectedStore) === String(order.storeId) ? selectedStoreDetails?.label : "") || order.storeId || "—"}</td>}
                      {restaurantStore ? <>
                      <td><span className="order-dining-location">{order.zone || "—"}</span></td>
                      <td><span className="order-table-number">{order.tableNumber || "—"}</span></td>
                      </> : <td>
                        <div className="order-author">
                          <span title={embedded ? String(order.author || "").replace(/^\s*\.\s*/, "").trim() || "Walk-in Customer" : order.author}>{embedded ? String(order.author || "").replace(/^\s*\.\s*/, "").trim() || "Walk-in Customer" : order.author}</span>
                        </div>
                      </td>}
                      <td title={formatCurrency(order.totalValue, order.currency || store?.currency, order.currencySymbol || store?.currencySymbol)}><strong className="order-total">{formatCurrency(order.totalValue, order.currency || store?.currency, order.currencySymbol || store?.currencySymbol)}</strong></td>
                      <td>
                        <div className="order-date">
                          <strong title={`${order.date}${order.time ? ` ${order.time}` : ""}`}>{order.date}</strong>
                          {order.time && <small>{order.time}</small>}
                        </div>
                      </td>
                      <td>
                        <span title={order.status} className={`order-status ${statusClass(order.status)}`}>
                          <i className="bi bi-circle-fill" />
                          {order.status}
                        </span>
                      </td>
                      {restaurantStore && (
                        <td>
                          <button
                            type="button"
                            className="orders-kot-count"
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelectedKOTOrder(order);
                            }}
                            aria-label={`View ${order.kotCount ?? order.kots?.length ?? 0} KOTs for order ${order.wooOrderId}`}
                          >
                            <i className="bi bi-receipt" aria-hidden="true" />
                            {order.kotCount ?? order.kots?.length ?? 0}
                          </button>
                        </td>
                      )}
                      <td className="orders-actions-cell">
                        <ListActions
                          module="orders"
                          onView={() => handleViewOrder(order)}
                          viewDisabled={samplePreview && !embedded}
                          viewLabel={`View order ${order.wooOrderId}`}
                        />
                      </td>
                    </tr>
                  )) : (
                    <tr>
                      <td className="orders-table-empty" colSpan={(restaurantStore ? 9 : 7) + (!embedded ? 1 : 0)}>
                        <div className="products-table-empty-state">
                          <span>
                            {!selectedStore && embedded
                              ? "Choose a merchant and store to load that store's orders."
                              : error
                                ? error
                                : "No orders found"}
                          </span>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {(!loading || retainStoreOrdersWhileLoading) && (
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalItems}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setCurrentPage(1);
            }}
            itemLabel="orders"
            showWhenEmpty={true}
          />
        )}
      </div>
      <BentoDetailModal
        open={Boolean(selectedKOTOrder)}
        onClose={() => setSelectedKOTOrder(null)}
        title={`Kitchen Order Tickets — Order ${selectedKOTOrder?.wooOrderId || ""}`}
        headerIcon="bi-receipt-cutoff"
        maxWidth="max-w-4xl"
      >
        {selectedKOTOrder && (() => {
          const kots = Array.isArray(selectedKOTOrder.kots) ? selectedKOTOrder.kots : [];
          const getKotItems = (kot) => kot.items || kot.lineItems || kot.line_items || kot.orderItems || kot.order_items || [];
          const getKotId = (kot, index) => kot.kotNumber || kot.kot_number || kot.ticketNumber || kot.ticket_number || kot.number || kot.id || `KOT ${index + 1}`;
          return (
            <div className="orders-kot-list" aria-label="Kitchen order tickets">
              {!kots.length ? (
                <div className="orders-kot-empty">
                  {selectedKOTOrder.kotCount
                    ? `${selectedKOTOrder.kotCount} KOT${selectedKOTOrder.kotCount === 1 ? "" : "s"} recorded; ticket details are not included in this order response.`
                    : "No KOTs have been created for this order."}
                </div>
              ) : kots.map((kot, index) => {
                const items = getKotItems(kot);
                const createdAt = kot.createdAt || kot.created_at || kot.date || kot.createdOn || kot.created_on;
                const ticketDate = createdAt && !Number.isNaN(new Date(createdAt).getTime())
                  ? new Date(createdAt).toLocaleString()
                  : createdAt || "—";
                return (
                  <article className="orders-kot-card" key={kot.id || kot.kotNumber || kot.kot_number || index}>
                    <div className="orders-kot-card-header">
                      <div>
                        <strong>{getKotId(kot, index)}</strong>
                        <span>{kot.station || kot.kitchenStation || kot.kitchen_station || "Kitchen"} · {ticketDate}</span>
                      </div>
                      <span className={`order-status ${kotStatusClass(kot.status || kot.kotStatus || kot.kot_status || "Preparing")}`}>
                        <i className="bi bi-circle-fill" />
                        {kotStatusLabel(kot.status || kot.kotStatus || kot.kot_status)}
                      </span>
                    </div>
                    {items.length ? (
                      <ul className="orders-kot-items">
                        {items.map((item, itemIndex) => (
                          <li key={item.id || item.productId || item.product_id || itemIndex}>
                            <span>{item.name || item.productName || item.product_name || item.title || "Item"}</span>
                            <strong>× {item.quantity ?? item.qty ?? item.count ?? 1}</strong>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="orders-kot-no-items">No item details available.</p>}
                  </article>
                );
              })}
            </div>
          );
        })()}
      </BentoDetailModal>
    </div>
  );
}

function SummaryCard({ icon, tone, label, value, meta, metaTone }) {
  return (
    <div className="order-summary-card">
      <div className={`order-summary-icon ${tone}`}>
        <i className={`bi ${icon}`} aria-hidden="true" />
      </div>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
        <small className={`order-summary-meta ${metaTone}`}>
          <i className="bi bi-circle-fill" aria-hidden="true" /> {meta}
        </small>
      </div>
    </div>
  );
}
