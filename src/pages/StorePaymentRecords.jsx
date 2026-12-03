import FilterDropdown from "../components/FilterDropdown";
import Pagination from "../components/Pagination";
import { useEffect, useMemo, useState } from "react";
import BentoDetailModal from "../components/BentoDetailModal";
import { listStorePosPayments } from "../api/storePosPayments";
import { listStoreEmployees } from "../api/employees";
import { isUuid } from "../api/storeDetails";
import { formatCurrency } from "../utils/currency";
import "../styles/store-payment-records.css";

function isRestaurantStore(store = {}) {
  const candidates = [store.storeTypeName, store.store_type_name, store.storeTypeCode, store.store_type_code,
    store.type?.name, store.type?.code, store.type?.title, store.type?.label,
    store.storeType?.name, store.storeType?.code, store.storeType?.title, store.storeType?.label,
    store.store_type?.name, store.store_type?.code, store.store_type?.title, store.store_type?.label,
    typeof store.storeType === "string" ? store.storeType : "",
    typeof store.store_type === "string" ? store.store_type : "", typeof store.type === "string" ? store.type : ""];
  return candidates.some((value) => /\brestaurants?\b/i.test(String(value || "").replace(/[_-]+/g, " ")));
}

function restaurantPaymentSamples() {
  return [
    { id: "demo-payment-2001", order_number: "1001", client_order_id: "POS-1001", order_total: 845, amount: 845, remaining: 0, change_amount: 0, payment_method_title: "Card", payment_type: "Sale", status: "completed", payment_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(), accepted_by_name: "Aarav Mehta", transaction_id: "TXN-DEMO-2001", shift_id: "SHIFT-01" },
    { id: "demo-payment-2002", order_number: "1002", client_order_id: "POS-1002", order_total: 1260, amount: 1300, remaining: 0, change_amount: 40, payment_method_title: "Cash", payment_type: "Sale", status: "completed", payment_at: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(), accepted_by_name: "Diya Sharma", transaction_id: "TXN-DEMO-2002", shift_id: "SHIFT-01" },
    { id: "demo-payment-2003", order_number: "1004", client_order_id: "POS-1004", order_total: 2140, amount: 1000, remaining: 1140, change_amount: 0, payment_method_title: "UPI", payment_type: "Partial", status: "pending", payment_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(), accepted_by_name: "Kabir Rao", transaction_id: "TXN-DEMO-2003", shift_id: "SHIFT-02" },
  ];
}
 
export default function StorePaymentRecords({ store, storeId: storeIdProp, merchantId }) {
  const money = (value) => formatCurrency(value, store?.currency, store?.currencySymbol);
  const storeId = [
    store?.uuid,
    store?.storeUUID,
    store?.storeUuid,
    store?.store_uuid,
    store?.id,
    storeIdProp,
    store?.storeId,
    store?.storeID,
  ].find(isUuid);
  const [payments, setPayments] = useState([]);
  const [samplePreview, setSamplePreview] = useState(false);
  const [employeeNames, setEmployeeNames] = useState({});
  const [loading, setLoading] = useState(Boolean(storeId));
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [rowsPerPage, setRowsPerPage] = useState(5);
  const [currentPage, setCurrentPage] = useState(1);
  const restaurantStore = isRestaurantStore(store);
 
  useEffect(() => {
    let cancelled = false;
    if (!merchantId || !storeId) {
      setEmployeeNames({});
      return undefined;
    }
 
    listStoreEmployees(merchantId, storeId)
      .then((response) => {
        if (cancelled) return;
        const names = {};
        const employees = findEmployeeRows(response);
        for (const employee of Array.isArray(employees) ? employees : []) {
          const person = employee.employee || employee.user || employee;
          const name = person.name || person.fullName || person.full_name || person.displayName || person.display_name ||
            [person.firstName ?? person.first_name, person.lastName ?? person.last_name].filter(Boolean).join(" ");
          if (!name) continue;
          for (const id of [person.id, person.employeeId, person.employeeCode, person.userId, person.user_id, person.uuid,
            employee.id, employee.employeeId, employee.employeeCode, employee.userId, employee.user_id, employee.uuid]) {
            for (const key of employeeIdKeys(id)) names[key] = name;
          }
        }
        setEmployeeNames(names);
      })
      .catch(() => {
        if (!cancelled) setEmployeeNames({});
      });
 
    return () => { cancelled = true; };
  }, [merchantId, storeId]);
 
  useEffect(() => {
    if (!storeId) {
      setPayments([]);
      setSamplePreview(restaurantStore);
      setLoading(false);
      setError("This store’s database ID is unavailable, so payment records cannot be loaded.");
      if (restaurantStore) setPayments(restaurantPaymentSamples().map((row) => mapPaymentRecord(row, {})));
      return undefined;
    }
 
    const controller = new AbortController();
    setLoading(true);
    setError("");
    listStorePosPayments(storeId, { signal: controller.signal })
      .then((response) => {
        const rows = Array.isArray(response?.payments) ? response.payments : [];
        const usePreview = restaurantStore && rows.length === 0;
        setPayments((usePreview ? restaurantPaymentSamples() : rows).map((row) => mapPaymentRecord(row, employeeNames)));
        setSamplePreview(usePreview);
      })
      .catch((requestError) => {
        if (requestError?.name !== "AbortError") {
          setError(requestError?.message || "Could not load payment records.");
          setPayments(restaurantStore ? restaurantPaymentSamples().map((row) => mapPaymentRecord(row, employeeNames)) : []);
          setSamplePreview(restaurantStore);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
 
    return () => controller.abort();
  }, [storeId, employeeNames, restaurantStore]);
 
  const filteredPayments = useMemo(() => {
    const query = search.trim().toLowerCase();
 
    return payments.filter((payment) => {
      const searchableValues = [
        payment.title,
        payment.orderId,
        payment.clientOrderId,
        payment.transactionId,
        payment.paymentAcceptedBy,
        payment.paymentMethod,
        payment.paymentType,
        payment.status,
        payment.date,
        payment.dateTime,
        payment.shiftId,
        payment.orderTotal,
        payment.tenderAmount,
        payment.balanceAmount,
        payment.changeAmount,
      ];
      const matchesSearch = !query || searchableValues
        .filter((value) => value != null)
        .map((value) => String(value).toLowerCase())
        .join(" ")
        .includes(query);
 
      const matchesDate =
        !dateFilter ||
        payment.date.startsWith(
          dateFilter.replaceAll("-", "/")
        );
 
      const matchesStatus = !statusFilter || String(payment.status).toLowerCase() === statusFilter.toLowerCase();
      const matchesType = !typeFilter || String(payment.paymentMethod).toLowerCase() === typeFilter.toLowerCase();

      return matchesSearch && matchesDate && matchesStatus && matchesType;
    });
  }, [payments, search, dateFilter, statusFilter, typeFilter]);
  const availableDates = useMemo(
    () => Array.from(new Set(payments.map((payment) => payment.date.slice(0, 10).replaceAll("/", "-"))))
      .filter((date) => date.length === 10),
    [payments],
  );
  const availableStatuses = useMemo(() => uniquePaymentValues(payments, "status"), [payments]);
  const availableTypes = useMemo(() => uniquePaymentValues(payments, "paymentMethod"), [payments]);
  const pageCount = Math.max(1, Math.ceil(filteredPayments.length / rowsPerPage));
  const pageStart = (currentPage - 1) * rowsPerPage;
  const paginatedPayments = filteredPayments.slice(pageStart, pageStart + rowsPerPage);

  useEffect(() => setCurrentPage(1), [search, dateFilter, statusFilter, typeFilter, rowsPerPage]);
 
  const clearFilters = () => {
    setSearch("");
    setDateFilter("");
    setStatusFilter("");
    setTypeFilter("");
  };
 
  return (
    <div className="store-payment-records-page">
      <div className="store-payment-records-header">
        <div className="store-payment-records-title-area">
          <div className="store-payment-records-title-icon">
           
          </div>
 
          <div>
            <h1>Payment Records</h1>
            <p>View payment transactions associated with this store.</p>
          </div>
        </div>
 
      </div>
 
      <div className="store-payment-records-card">
        <div className="store-payment-records-toolbar">
          <label className="store-payment-records-search">
            <i className="bi bi-search" aria-hidden="true" />
            <input
              type="text"
              value={search}
              placeholder="Search order ID, client ID, accepted by..."
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <FilterDropdown
            aria-label="Filter payments by date"
            value={dateFilter}
            onChange={(event) => setDateFilter(event.target.value)}
          >
            <option value="">All dates</option>
            {availableDates.map((date) => (
              <option key={date} value={date}>
                {new Intl.DateTimeFormat("en-US", {
                  dateStyle: "long",
                  timeZone: "UTC",
                }).format(new Date(`${date}T00:00:00Z`))}
              </option>
            ))}
          </FilterDropdown>
          <FilterDropdown
            aria-label="Filter payments by status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="">All statuses</option>
            {availableStatuses.map((status) => <option key={status} value={status}>{status}</option>)}
          </FilterDropdown>
          <FilterDropdown
            aria-label="Filter payments by type"
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
          >
            <option value="">All payment types</option>
            {availableTypes.map((type) => <option key={type} value={type}>{type}</option>)}
          </FilterDropdown>
 
          <button type="button" className="store-payment-reset-btn" onClick={clearFilters}>
            <i className="bi bi-arrow-counterclockwise" aria-hidden="true" />
            Reset
          </button>
 
          <span className="store-payment-records-count">
            {filteredPayments.length} items
          </span>
        </div>
 
        <div className="store-payment-records-table-wrapper">
          <table className="store-payment-records-table">
            <thead>
              <tr>
                <th>Payment Type</th>
                <th>Order ID</th>
                <th>Client Order ID</th>
                <th>Order Total</th>
                <th>Tender Amount</th>
                <th>Remaining Amount</th>
                <th>Change Amount</th>
                <th>Payment Accepted By</th>
                <th>Date</th>
                <th>Status</th>
              </tr>
            </thead>
 
            <tbody>
              {loading ? (
                <tr><td colSpan="11" className="store-payment-records-empty">Loading payment records…</td></tr>
              ) : error && !samplePreview ? (
                <tr><td colSpan="11" className="store-payment-records-empty">{error}</td></tr>
              ) : filteredPayments.length ? (
                paginatedPayments.map((payment) => (
                  <PaymentRecordRow
                    key={payment.id}
                    payment={payment}
                    currency={store?.currency}
                    currencySymbol={store?.currencySymbol}
                    onView={() => setSelectedPayment(payment)}
                  />
                ))
              ) : (
                <tr>
                  <td colSpan="11" className="store-payment-records-empty">
                    No payment records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
 
        {!loading && !error && <Pagination
          currentPage={currentPage}
          totalPages={pageCount}
          totalItems={filteredPayments.length}
          pageSize={rowsPerPage}
          onPageChange={setCurrentPage}
          onPageSizeChange={setRowsPerPage}
          itemLabel="payments"
          showWhenEmpty
          pageSizeOptions={[5, 10, 25, 50, 100]}
        />}
      </div>
 
      <BentoDetailModal
        open={Boolean(selectedPayment)}
        onClose={() => setSelectedPayment(null)}
        headerIcon="bi-receipt"
        title="Payment Details"
        compactSpacing
        hero={
          selectedPayment
            ? {
                icon: "bi-credit-card",
                title: selectedPayment.title,
                subtitle: `Order #${selectedPayment.orderId || "—"}`,
                status: formatPaymentStatus(selectedPayment.status),
                metricLabel: "AMOUNT PAID",
                metricValue: money(selectedPayment.tenderAmount || selectedPayment.orderTotal || 0),
              }
            : null
        }
        layout="bento-3"
        sections={
          selectedPayment
            ? [
                {
                  title: "TRANSACTION TOTALS",
                  fields: [
                    {
                      label: "ORDER TOTAL",
                      value: money(selectedPayment.orderTotal),
                    },
                    {
                      label: "TENDER AMOUNT",
                      value: money(selectedPayment.tenderAmount),
                    },
                    {
                      label: "REMAINING AMOUNT",
                      value: money(selectedPayment.balanceAmount),
                    },
                    {
                      label: "CHANGE AMOUNT",
                      value: money(selectedPayment.changeAmount),
                    },
                  ],
                },
                {
                  title: "METHOD & ORDER",
                  fields: [
                    {
                      label: "PAYMENT METHOD",
                      value: selectedPayment.paymentMethod,
                    },
                    {
                      label: "ORDER ID",
                      value: selectedPayment.orderId,
                      mono: true,
                    },
                    {
                      label: "TRANSACTION ID",
                      value: selectedPayment.transactionId,
                      mono: true,
                    },
                  ],
                },
                {
                  title: "OPERATIONAL AUDIT",
                  fields: [
                    {
                      label: "ACCEPTED BY",
                      value: selectedPayment.paymentAcceptedBy,
                    },
                    {
                      label: "SHIFT REFERENCE",
                      value: selectedPayment.shiftId,
                      mono: true,
                    },
                    {
                      label: "PAYMENT DATE",
                      value: (
                        <span className="payment-date">
                          {formatPaymentTimestamp(selectedPayment.dateTime, selectedPayment.date)}
                        </span>
                      ),
                    },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}

function uniquePaymentValues(payments, key) {
  const values = new Map();
  for (const payment of payments) {
    const value = String(payment[key] || "").trim();
    if (!value || value === "—") continue;
    const normalized = value.toLowerCase();
    if (!values.has(normalized)) values.set(normalized, value);
  }
  return [...values.values()].sort((a, b) => a.localeCompare(b));
}
 
function mapPaymentRecord(payment, employeeNames = {}) {
  const order = payment.order && typeof payment.order === "object" ? payment.order : {};
  const orderId = payment.order_number || payment.orderNumber || payment.order_id || payment.orderId ||
    order.order_number || order.orderNumber || order.number || order.id || "—";
  const clientOrderId = payment.client_order_id || payment.clientOrderId || payment.client_orderID ||
    order.client_order_id || order.clientOrderId || "—";
  const method = payment.payment_method_title || payment.payment_method || "Payment";
  const methodName = String(method).trim().replace(/^pos[\s_-]*/i, "").replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ").replace(/\b\w/g, (character) => character.toUpperCase());
 
  return {
    id: payment.id,
    title: `POS ${methodName}`,
    orderId,
    clientOrderId,
    orderTotal: Number(payment.order_total || 0),
    tenderAmount: Number(payment.amount || 0),
    balanceAmount: Number(payment.remaining || 0),
    changeAmount: Number(payment.change_amount || payment.pos_change_returned || metaValue(payment.metadata, "pos_change_returned") || 0),
    transactionId: payment.providerTransactionId || payment.provider_transaction_id || payment.transactionId || payment.transaction_id ||
      payment.transactionNumber || payment.transaction_number || payment.txnId || payment.txn_id ||
      payment.transactionReference || payment.transaction_reference || payment.paymentReference || payment.payment_reference ||
      payment.reference || payment.transaction?.id || payment.provider_transaction?.id || payment.localId || payment.local_id || "—",
    paymentAcceptedBy: acceptedByName(payment, employeeNames),
    status: payment.status || "—",
    dateTime: payment.payment_at,
    date: formatPaymentDate(payment.payment_at),
    paymentMethod: method,
    paymentType: payment.payment_type || "—",
    shiftId: payment.shift_id || "—",
    notes: payment.notes || "",
  };
}

function acceptedByName(payment, employeeNames) {
  const acceptedBy = payment.accepted_by ?? payment.acceptedBy;
  const candidates = [
    payment.user?.name, payment.user?.full_name, payment.user?.fullName,
    payment.employee?.name, payment.employee?.full_name,
    payment.user_name, payment.user_full_name, payment.accepted_by_name, payment.acceptedByName,
    typeof acceptedBy === "object" ? acceptedBy.name || acceptedBy.full_name || acceptedBy.fullName : null,
  ];
  const directName = candidates.find((value) => typeof value === "string" && value.trim());
  if (directName) return directName.trim();
  const ids = [payment.user_id, payment.userId, payment.employee_id, payment.employeeId,
    payment.accepted_by_id, payment.acceptedById, typeof acceptedBy === "object" ? acceptedBy.id || acceptedBy.employee_id || acceptedBy.employeeId : acceptedBy,
    payment.user?.id, payment.employee?.id];
  const resolvedName = ids.map((id) => findEmployeeName(employeeNames, id)).find(Boolean);
  if (resolvedName) return resolvedName;
  // Some API versions return the accepted employee's display name directly in
  // `accepted_by`; only show it as a name when it is not an ID-like value.
  if (typeof acceptedBy === "string" && acceptedBy.trim() && !/^[\d-]+$/.test(acceptedBy.trim()) && !/^[\da-f]{8}-[\da-f-]{27,}$/i.test(acceptedBy.trim())) {
    return acceptedBy.trim();
  }
  return "—";
}

function findEmployeeRows(value, depth = 0) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object" || depth > 5) return [];
  for (const key of ["employees", "items", "results", "records", "data"]) {
    const rows = findEmployeeRows(value[key], depth + 1);
    if (rows.length) return rows;
  }
  return [];
}
 
function employeeIdKeys(value) {
  if (value === undefined || value === null || value === "") return [];
  const exact = String(value).trim();
  const keys = [exact, exact.toLowerCase()];
  const codeNumber = exact.match(/(?:^|\D)(\d+)$/)?.[1];
  if (codeNumber) keys.push(String(Number(codeNumber)));
  return [...new Set(keys)];
}
 
function findEmployeeName(names, value) {
  return employeeIdKeys(value).map((key) => names[key]).find(Boolean);
}
 
function formatPaymentDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const datePart = new Intl.DateTimeFormat("en-CA").format(date).replaceAll("-", "/");
  const timePart = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date).toLowerCase();
  return `${datePart} at ${timePart}`;
}
 
function PaymentRecordRow({ payment, currency = "USD", currencySymbol, onView }) {
  return (
    <tr
      className="store-payment-record-clickable"
      onClick={onView}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onView?.();
        }
      }}
    >
      <td>
        <button
          type="button"
          className="store-payment-title-link"
          onClick={(event) => {
            event.stopPropagation();
            onView?.();
          }}
        >
          {payment.paymentMethod}
        </button>
      </td>
 
      <td>{payment.orderId}</td>
      <td>{payment.clientOrderId}</td>
      <td>{formatCurrency(payment.orderTotal, currency, currencySymbol)}</td>
      <td>{formatCurrency(payment.tenderAmount, currency, currencySymbol)}</td>
      <td>{formatCurrency(payment.balanceAmount, currency, currencySymbol)}</td>
      <td className={payment.changeAmount > 0 ? "change-positive" : ""}>
        {formatCurrency(payment.changeAmount, currency, currencySymbol)}
      </td>
      <td>{payment.paymentAcceptedBy}</td>
      <td>
        <span className="payment-date">
          {formatPaymentTimestamp(payment.dateTime, payment.date)}
        </span>
      </td>
      <td>
        <span className={`payment-status ${paymentStatusClass(payment.status)}`}>
          <i className="bi bi-circle-fill" aria-hidden="true" />
          {payment.status}
        </span>
      </td>
    </tr>
  );
}

function formatPaymentTimestamp(value, fallback) {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return <>
    <span>{date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
    <small>{date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })}</small>
  </>;
}

function paymentStatusClass(status) {
  const value = String(status || "").toLowerCase();
  if (value.includes("complete")) return "completed";
  if (value.includes("pending")) return "pending";
  if (value.includes("cancel")) return "cancelled";
  if (value.includes("refund")) return "refunded";
  if (value.includes("partial")) return "partial";
  if (value.includes("create")) return "created";
  return "processing";
}

function formatPaymentStatus(status) {
  const label = String(status || "Completed").replace(/[_-]+/g, " ").trim().toLowerCase();
  return label.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function metaValue(metadata, key) {
  if (Array.isArray(metadata)) {
    return metadata.find((entry) => entry?.key === key)?.value;
  }
  return metadata && typeof metadata === "object" ? metadata[key] : undefined;
}
 
 
