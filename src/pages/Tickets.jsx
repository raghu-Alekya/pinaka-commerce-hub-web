import { useEffect, useMemo, useState } from "react";
import { ShoppingBag, ReceiptText, BadgeDollarSign, WalletCards } from "lucide-react";
import { apiRequest } from "../api/http";
import { isUuid } from "../api/storeDetails";
import FiltersBar from "../components/FiltersBar";
import Pagination from "../components/Pagination";
import ListActions from "../components/ListActions";
import MoneyInput from "../components/MoneyInput";
import CustomDateRange from "../components/CustomDateRange";
import "../styles/orders.css";
import "../styles/employee-view.css";
import "../styles/tickets.css";

const money = (value) => `$${Number(value || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function customerRows(response) {
  if (Array.isArray(response)) return response;
  if (Array.isArray(response?.customers)) return response.customers;
  if (Array.isArray(response?.data?.customers)) return response.data.customers;
  return [];
}

function normalizeOrder(order) {
  if (!order) return null;
  const amount = Number(order.total ?? order.amount ?? 0);
  const paid = Number(order.total_paid ?? order.paid ?? 0);
  return {
    ...order,
    id: order.id ?? order.order_id,
    number: order.order_number ?? order.number ?? order.id,
    date: String(order.created_at ?? order.date ?? "").slice(0, 10),
    status: order.status || order.order_status || "Pending payment",
    amount,
    paid,
    balance: Number(order.balance_amount ?? order.balance ?? Math.max(0, amount - paid)),
    currency: order.currency || "USD",
  };
}

function normalizeCustomer(customer, index) {
  return {
    ...customer,
    id: customer.id ?? customer.customer_id ?? customer.mobile ?? index,
    name: customer.name || customer.customer_name || "Unnamed Customer",
    mobile: customer.mobile ?? customer.phone ?? customer.contact ?? "",
    email: customer.email || "",
    total_orders: Number(customer.total_orders) || 0,
    order_total: Number(customer.order_total) || 0,
    total_paid: Number(customer.total_paid) || 0,
    balance_amount: Number(customer.balance_amount) || 0,
    orders: [],
  };
}

function normalizeCustomerDetails(customer, response) {
  const details = response?.customer || {};
  const summary = response?.summary || {};
  const orders = Array.isArray(response?.orders) ? response.orders.map(normalizeOrder) : [];
  return {
    ...customer,
    ...details,
    ...summary,
    id: customer.id,
    name: details.name || details.customer_name || customer.name,
    mobile: details.phone || details.mobile || customer.mobile,
    email: details.email || customer.email,
    total_orders: Number(summary.total_orders ?? customer.total_orders) || 0,
    order_total: Number(summary.order_total ?? customer.order_total) || 0,
    total_paid: Number(summary.total_paid ?? customer.total_paid) || 0,
    balance_amount: Number(summary.balance_amount ?? customer.balance_amount) || 0,
    orders,
  };
}

function summaryFor(customer, orders, filtered) {
  const rows = orders || [];
  if (rows.length || filtered) {
    const orderTotal = rows.reduce((sum, order) => sum + order.amount, 0);
    const totalPaid = rows.reduce((sum, order) => sum + order.paid, 0);
    return { orders: rows.length, orderTotal, totalPaid, balance: Math.max(0, orderTotal - totalPaid) };
  }
  return {
    orders: Number(customer.total_orders || 0),
    orderTotal: Number(customer.order_total || 0),
    totalPaid: Number(customer.total_paid || 0),
    balance: Number(customer.balance_amount || 0),
  };
}

function paymentApiError(error) {
  const body = error?.body;
  if (typeof body === "string" && body.trim()) return body;
  if (body && typeof body === "object") {
    const detail = body.message || body.error || body.details || body.detail;
    if (Array.isArray(detail)) return detail.join(", ");
    if (detail) return String(detail);
  }
  return error?.message || "Unable to record payment.";
}

export default function Tickets({ embedded = false, merchantId, storeId, store }) {
  const [customers, setCustomers] = useState([]);
  const [loadingCustomers, setLoadingCustomers] = useState(true);
  const [customerError, setCustomerError] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerLoading, setCustomerLoading] = useState(false);
  const [customerDetailError, setCustomerDetailError] = useState("");
  const [viewedOrder, setViewedOrder] = useState(null);
  const [orderDetails, setOrderDetails] = useState(null);
  const [orderLoading, setOrderLoading] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [activeCard, setActiveCard] = useState("");
  const [quickFilter, setQuickFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [appliedDates, setAppliedDates] = useState({ from: "", to: "" });
  const [draftFromDate, setDraftFromDate] = useState("");
  const [draftToDate, setDraftToDate] = useState("");
  const [customDateRangeOpen, setCustomDateRangeOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [customerSearch, setCustomerSearch] = useState("");
  const [balanceFilter, setBalanceFilter] = useState("");
  const [customerPage, setCustomerPage] = useState(1);
  const [customerPageSize, setCustomerPageSize] = useState(5);

  const payLaterMerchantId = merchantId || store?.merchantId || store?.merchant_id || store?.merchant?.id || store?.merchant?.merchantId || store?.merchant?.merchant_id || "";
  const payLaterStoreId = [store?.uuid, store?.storeUUID, store?.storeUuid, store?.store_uuid, store?.id, storeId].find(isUuid) || "";
  const payLaterBase = payLaterStoreId ? `/connector/api/v1/stores/${encodeURIComponent(payLaterStoreId)}/pay-later` : "";
  const payLaterHeaders = payLaterMerchantId ? { "x-merchant-id": payLaterMerchantId } : undefined;

  const fetchCustomers = async () => {
    if (!payLaterBase) throw new Error("Store information is unavailable.");
    const response = await apiRequest(`${payLaterBase}/customers`, { headers: payLaterHeaders });
    return customerRows(response).map(normalizeCustomer).filter((customer) => customer.balance_amount > 0);
  };

  useEffect(() => {
    let active = true;
    setLoadingCustomers(true);
    setCustomerError("");
    fetchCustomers().then((rows) => {
      if (active) setCustomers(rows);
    }).catch((error) => {
      if (!active) return;
      setCustomers([]);
      setCustomerError(error?.message || "Unable to load Pay Later customers.");
    }).finally(() => {
      if (active) setLoadingCustomers(false);
    });
    return () => { active = false; };
  }, [payLaterBase, payLaterMerchantId]);

  const visibleOrders = useMemo(() => {
    if (!selectedCustomer) return [];
    return (selectedCustomer.orders || []).filter((order) => {
      const date = order.date;
      return (!appliedDates.from || date >= appliedDates.from) && (!appliedDates.to || date <= appliedDates.to);
    });
  }, [selectedCustomer, appliedDates]);

  const displayedSummary = selectedCustomer
    ? summaryFor(selectedCustomer, visibleOrders, Boolean(appliedDates.from || appliedDates.to))
    : null;

  const visibleCustomers = useMemo(() => {
    const query = customerSearch.trim().toLowerCase();
    return customers.filter((customer) => {
      const matchesSearch = !query || `${customer.name} ${customer.mobile} ${customer.email}`.toLowerCase().includes(query);
      const balance = Number(customer.balance_amount) || 0;
      const matchesBalance = !balanceFilter
        || (balanceFilter === "under-100" && balance < 100)
        || (balanceFilter === "100-500" && balance >= 100 && balance <= 500)
        || (balanceFilter === "over-500" && balance > 500);
      return matchesSearch && matchesBalance;
    });
  }, [customers, customerSearch, balanceFilter]);
  const customerTotalPages = Math.ceil(visibleCustomers.length / customerPageSize);
  const paginatedCustomers = visibleCustomers.slice((customerPage - 1) * customerPageSize, customerPage * customerPageSize);

  useEffect(() => {
    setCustomerPage((page) => Math.min(page, Math.max(1, customerTotalPages)));
  }, [customerTotalPages]);

  const resetFilters = () => {
    setQuickFilter("");
    setFromDate("");
    setToDate("");
    setAppliedDates({ from: "", to: "" });
    setDraftFromDate("");
    setDraftToDate("");
    setCustomDateRangeOpen(false);
  };

  const handleQuickFilterChange = (value) => {
    setQuickFilter(value);
    if (value === "all") {
      setFromDate("");
      setToDate("");
      setAppliedDates({ from: "", to: "" });
      setCustomDateRangeOpen(false);
    } else if (value === "today") {
      const today = new Date();
      const localToday = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
      setFromDate(localToday);
      setToDate(localToday);
      setAppliedDates({ from: localToday, to: localToday });
      setCustomDateRangeOpen(false);
    } else if (value === "custom") {
      setDraftFromDate(fromDate || appliedDates.from);
      setDraftToDate(toDate || appliedDates.to);
      setCustomDateRangeOpen(true);
    } else {
      setCustomDateRangeOpen(false);
    }
  };

  const openCustomer = async (customer) => {
    setSelectedCustomer({ ...customer, orders: [] });
    setActiveCard("");
    setCustomerLoading(true);
    setCustomerDetailError("");
    resetFilters();
    try {
      const response = await apiRequest(`${payLaterBase}/customers/${encodeURIComponent(customer.id)}`, { headers: payLaterHeaders });
      setSelectedCustomer(normalizeCustomerDetails(customer, response));
    } catch (error) {
      setCustomerDetailError(error?.message || "Unable to load customer details.");
    } finally {
      setCustomerLoading(false);
    }
  };

  const openOrder = async (order) => {
    setViewedOrder(order);
    setOrderDetails(null);
    setOrderLoading(true);
    setOrderError("");
    setPaymentError("");
    try {
      const response = await apiRequest(`${payLaterBase}/customers/${encodeURIComponent(selectedCustomer.id)}/orders/${encodeURIComponent(order.id)}`, { headers: payLaterHeaders });
      setOrderDetails(response);
      const savedOrder = normalizeOrder(response?.order);
      if (savedOrder) setViewedOrder(savedOrder);
    } catch (error) {
      setOrderError(error?.message || "Unable to load order details.");
    } finally {
      setOrderLoading(false);
    }
  };

  const completePayment = async (event) => {
    event.preventDefault();
    const amount = Number(paymentAmount);
    const remaining = Number(orderDetails?.payment_summary?.balance ?? viewedOrder?.balance ?? 0);
    if (!viewedOrder || !Number.isFinite(amount) || amount <= 0 || amount > remaining) return;
    if (!payLaterStoreId) {
      setPaymentError("Store information is unavailable; payment was not submitted.");
      return;
    }
    setPaymentSaving(true);
    setPaymentError("");
    let paymentRecorded = false;
    try {
      const paymentMethodValue = paymentMethod.toLowerCase() === "bank transfer" ? "bank_transfer" : paymentMethod.toLowerCase();
      const paymentResponse = await apiRequest(`${payLaterBase}/orders/${encodeURIComponent(viewedOrder.id)}/payments`, {
        method: "POST",
        headers: payLaterHeaders,
        body: { amount, payment_method: paymentMethodValue },
      });
      if (paymentResponse?.success === false) {
        throw new Error(paymentResponse.message || paymentResponse.error || "The payment API did not confirm the payment.");
      }
      paymentRecorded = true;
      setPaymentAmount("");

      const [customerResponse, customerRowsAfterPayment, refreshedOrderResponse] = await Promise.all([
        apiRequest(`${payLaterBase}/customers/${encodeURIComponent(selectedCustomer.id)}`, { headers: payLaterHeaders }),
        fetchCustomers(),
        apiRequest(`${payLaterBase}/customers/${encodeURIComponent(selectedCustomer.id)}/orders/${encodeURIComponent(viewedOrder.id)}`, { headers: payLaterHeaders }),
      ]);
      const refreshedCustomer = normalizeCustomerDetails(selectedCustomer, customerResponse);
      setSelectedCustomer(refreshedCustomer);
      setCustomers(customerRowsAfterPayment);
      setOrderDetails(refreshedOrderResponse);
      const refreshedOrder = normalizeOrder(refreshedOrderResponse?.order);
      if (refreshedOrder) setViewedOrder(refreshedOrder);
    } catch (error) {
      setPaymentError(paymentRecorded
        ? `Payment recorded, but balance refresh failed: ${paymentApiError(error)}`
        : paymentApiError(error));
    } finally {
      setPaymentSaving(false);
    }
  };

  const resetCustomerView = () => {
    setViewedOrder(null);
    setOrderDetails(null);
    setSelectedCustomer(null);
    setActiveCard("");
    resetFilters();
  };

  if (viewedOrder && selectedCustomer) {
    const currentOrder = viewedOrder;
    const orderItems = Array.isArray(orderDetails?.items) ? orderDetails.items : [];
    const paymentHistory = Array.isArray(orderDetails?.payment_history) ? orderDetails.payment_history : [];
    const paymentSummary = orderDetails?.payment_summary || {
      order_total: currentOrder.amount,
      total_paid: currentOrder.paid,
      balance: currentOrder.balance,
    };
    return <div className={`employee-view-page order-detail-page tickets-order-screen${embedded ? " tickets-order-screen-embedded" : ""}`}>
      <div className="employee-view-header order-detail-heading-row">
        <div><h1>Order #{currentOrder.number}</h1><p>Order and payment details for {selectedCustomer.name}.</p></div>
        <button className="order-detail-back-button" type="button" onClick={() => { setViewedOrder(null); setOrderDetails(null); setPaymentAmount(""); }}>← Back</button>
      </div>
      {orderError && <p className="tickets-state" role="alert">{orderError}</p>}
      {orderLoading && <p className="tickets-state">Loading order details...</p>}
      <div className="employee-view-sections order-detail-layout tickets-order-sections">
        <section className="employee-view-card order-detail-block"><div className="employee-view-card-header"><h2>Order</h2></div>
          <dl className="employee-view-grid tickets-order-fields">
            {[["Customer", selectedCustomer.name], ["Status", currentOrder.status], ["Order Date", currentOrder.date || "—"], ["Order Total", money(currentOrder.amount)]].map(([label, value]) => <div className="employee-view-field" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </section>
        <section className="employee-view-card order-detail-block"><div className="employee-view-card-header"><h2>Items</h2></div>
          <div className="order-detail-table-wrap"><table className="orders-table order-detail-table"><thead><tr><th>Product</th><th>Qty</th><th>Total</th></tr></thead><tbody>
            {orderItems.map((item, index) => <tr key={item.id || item.product_id || index}><td>{item.name || item.product_name || item.title || "Item"}</td><td>{item.quantity ?? item.qty ?? 1}</td><td>{money(item.total ?? item.subtotal ?? item.price)}</td></tr>)}
            {!orderLoading && orderItems.length === 0 && <tr><td colSpan="3">No items found for this order.</td></tr>}
          </tbody></table></div>
        </section>
        <section className="employee-view-card order-detail-block"><div className="employee-view-card-header"><h2>Payment Summary</h2></div>
          <dl className="employee-view-grid tickets-payment-fields">
            {[["Order Total", money(paymentSummary.order_total)], ["Total Paid", money(paymentSummary.total_paid)], ["Balance", money(paymentSummary.balance)]].map(([label, value]) => <div className="employee-view-field" key={label}><dt>{label}</dt><dd className={label === "Balance" ? "tickets-balance" : ""}>{value}</dd></div>)}
          </dl>
        </section>
        <section className="employee-view-card order-detail-block"><div className="employee-view-card-header"><h2>Payment History</h2></div>
          <div className="order-detail-table-wrap"><table className="orders-table order-detail-table"><thead><tr><th>Payment ID</th><th>Date</th><th>Method</th><th>Amount</th><th>Status</th></tr></thead><tbody>
            {paymentHistory.map((payment, index) => <tr key={payment.payment_id || payment.id || index}><td>{payment.payment_id || payment.id || "—"}</td><td>{payment.payment_at ? new Date(payment.payment_at).toLocaleString("en-GB") : "—"}</td><td>{payment.method || payment.payment_method_title || payment.payment_method || "—"}</td><td>{money(payment.amount)}</td><td>{payment.is_void ? "Voided" : payment.status || "Completed"}</td></tr>)}
            {paymentHistory.length === 0 && <tr><td colSpan="5">No Payments Found</td></tr>}
          </tbody></table></div>
        </section>
        <section className="employee-view-card order-detail-block tickets-receive-payment"><div className="employee-view-card-header"><h2>Receive Payment</h2></div>
          <form className="tickets-payment-form" onSubmit={completePayment}>
            <label>Amount<div className="tickets-payment-amount"><MoneyInput min="0.01" max={paymentSummary.balance} step="0.01" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} disabled={Number(paymentSummary.balance) <= 0 || paymentSaving} /><small>Remaining Balance: <strong>{money(paymentSummary.balance)}</strong></small></div></label>
            <label>Payment Method<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} disabled={paymentSaving}><option>Cash</option><option>Card</option><option>Bank Transfer</option><option>Other</option></select></label>
            {paymentError && <p role="alert" className="tickets-state">{paymentError}</p>}
            <button type="submit" disabled={!paymentAmount || Number(paymentSummary.balance) <= 0 || paymentSaving}>{paymentSaving ? "Recording…" : "Complete Payment"}</button>
          </form>
        </section>
      </div>
    </div>;
  }

  if (selectedCustomer) {
    return <section className={`tickets-page${embedded ? " tickets-page-embedded" : ""}`}>
      <div className="tickets-customer-screen-header">
        <button type="button" className="order-detail-back-button" onClick={resetCustomerView}>← Back to Tickets</button>
        <div><h1>{selectedCustomer.name}</h1><p>Pay Later account and order summary</p></div>
      </div>
      <div className="tickets-selected-customer"><strong>Selected Customer:</strong> {selectedCustomer.name}</div>
      {customerDetailError && <p className="tickets-state" role="alert">{customerDetailError}</p>}
      <div className="pch-date-range-anchor">
        <div className="tickets-filters">
          <label>Quick Filter<select value={quickFilter} onChange={(event) => handleQuickFilterChange(event.target.value)}><option value="">Select</option><option value="all">All</option><option value="today">Today</option><option value="custom">Custom date range</option></select></label>
          <button className="tickets-reset-button" type="button" onClick={resetFilters}>Reset</button>
        </div>
        {customDateRangeOpen && <CustomDateRange
          startDate={draftFromDate}
          endDate={draftToDate}
          onStartDateChange={setDraftFromDate}
          onEndDateChange={setDraftToDate}
          onApply={(from, to) => { setFromDate(from); setToDate(to); setAppliedDates({ from, to }); setQuickFilter(""); setCustomDateRangeOpen(false); }}
          onClear={() => { setFromDate(""); setToDate(""); setAppliedDates({ from: "", to: "" }); setQuickFilter(""); setCustomDateRangeOpen(false); }}
        />}
      </div>
      <div className="tickets-cards">
        <button type="button" className="tickets-metric-card" onClick={() => setActiveCard(activeCard === "orders" ? "" : "orders")} aria-expanded={activeCard === "orders"}>
          <span className="tickets-metric-icon"><ShoppingBag /></span><span className="tickets-metric-copy"><small>TOTAL ORDERS</small><strong>{displayedSummary.orders}</strong></span>
        </button>
        <div className="tickets-metric-card"><span className="tickets-metric-icon"><ReceiptText /></span><span className="tickets-metric-copy"><small>ORDER TOTAL</small><strong>{money(displayedSummary.orderTotal)}</strong></span></div>
        <div className="tickets-metric-card"><span className="tickets-metric-icon"><BadgeDollarSign /></span><span className="tickets-metric-copy"><small>TOTAL PAID</small><strong>{money(displayedSummary.totalPaid)}</strong></span></div>
        <div className="tickets-metric-card"><span className="tickets-metric-icon"><WalletCards /></span><span className="tickets-metric-copy"><small>BALANCE AMOUNT</small><strong>{money(displayedSummary.balance)}</strong></span></div>
      </div>
      {activeCard === "orders" && <div className="tickets-orders-panel">
        <h2>Customer Orders</h2>
        {customerLoading ? <p>Loading customer orders...</p> : visibleOrders.length ? <div className="tickets-table-wrap"><table className="tickets-orders-table"><thead><tr><th>Order ID</th><th>Date</th><th>Status</th><th>Total</th><th>Balance</th><th>Action</th></tr></thead><tbody>
          {visibleOrders.map((order) => <tr key={order.id}><td>#{order.number}</td><td>{order.date || "—"}</td><td>{order.status}</td><td>{money(order.amount)}</td><td>{money(order.balance)}</td><td><button className="tickets-order-view" type="button" onClick={() => openOrder(order)}>View</button></td></tr>)}
        </tbody></table></div> : <p>No orders found for the selected date range.</p>}
      </div>}
    </section>;
  }

  return <section className={`tickets-page${embedded ? " tickets-page-embedded" : ""}`}>
    <header className="tickets-customer-list-header">
      <div><h1 className="tickets-title">Pay-Later</h1><p>Review customers with outstanding balances and their account details.</p></div>
      <div className="tickets-summary">
        <span className="tickets-summary-icon"><i className="bi bi-wallet2" aria-hidden="true" /></span>
        <span className="tickets-summary-copy"><span>Customers with outstanding balance</span><strong>{visibleCustomers.length}</strong></span>
      </div>
    </header>
    <FiltersBar
      className="tickets-customer-filters"
      searchValue={customerSearch}
      onSearchChange={(value) => { setCustomerSearch(value); setCustomerPage(1); }}
      searchPlaceholder="Search customers, mobile, or email..."
      searchAriaLabel="Search Pay Later customers"
      filters={[{
        key: "balance",
        label: "Filter by balance due",
        value: balanceFilter,
        onChange: (value) => { setBalanceFilter(value); setCustomerPage(1); },
        options: [
          { label: "All balances", value: "" },
          { label: "Under $100", value: "under-100" },
          { label: "$100 to $500", value: "100-500" },
          { label: "Over $500", value: "over-500" },
        ],
      }]}
      onClear={() => { setCustomerSearch(""); setBalanceFilter(""); setCustomerPage(1); }}
    />
    <div className="tickets-table-wrap">
      <table className="tickets-table tickets-paylater-customers-table">
        <thead><tr><th>#</th><th>Customer Name</th><th>Mobile</th><th>Email</th><th>Balance Due</th><th>Actions</th></tr></thead>
        <tbody>
          {paginatedCustomers.map((customer, index) => <tr key={customer.id} className={selectedCustomer?.id === customer.id ? "is-selected" : ""}>
            <td>{(customerPage - 1) * customerPageSize + index + 1}</td><td><strong>{customer.name}</strong></td><td>{customer.mobile || "—"}</td><td>{customer.email || "—"}</td><td className="tickets-balance-due">{money(customer.balance_amount)}</td>
            <td className="tickets-actions"><ListActions onView={() => openCustomer(customer)} viewLabel={`View ${customer.name}`} viewDisabled={customerLoading} /></td>
          </tr>)}
          {loadingCustomers && <tr><td colSpan="6" className="tickets-state">Loading Pay Later customers...</td></tr>}
          {!loadingCustomers && customerError && <tr><td colSpan="6" className="tickets-state" role="alert">{customerError}</td></tr>}
          {!loadingCustomers && !customerError && visibleCustomers.length === 0 && <tr><td colSpan="6" className="tickets-state">{customers.length ? "No customers match your search or balance filter." : "No customers have an outstanding Pay Later balance."}</td></tr>}
        </tbody>
      </table>
    </div>
    {!loadingCustomers && !customerError && <div className="tickets-customer-pagination"><Pagination
      currentPage={customerPage}
      totalPages={customerTotalPages}
      totalItems={visibleCustomers.length}
      pageSize={customerPageSize}
      itemLabel="customers"
      showWhenEmpty
      onPageChange={setCustomerPage}
      onPageSizeChange={(size) => { setCustomerPageSize(size); setCustomerPage(1); }}
    /></div>}
  </section>;
}
