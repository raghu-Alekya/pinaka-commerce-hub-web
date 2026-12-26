import { useEffect, useMemo, useState } from "react";
import { BackButton, PrimaryButton, SecondaryButton } from "../components/Buttons";
import FilterDropdown from "../components/FilterDropdown";
import Pagination from "../components/Pagination";
import BentoDetailModal from "../components/BentoDetailModal";
import { apiRequest, pendingStoreRead } from "../api/http";
import { isUuid } from "../api/storeDetails";
import "../styles/store-customers.css";
import { isGroceryStore } from "../utils/storeType";

const customerRequests = new Map();

function formatCustomerDate(value) {
  if (!value || value === "—" || value === "â€”") return "—";
  const isoDate = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  const date = isoDate
    ? new Date(Number(isoDate[1]), Number(isoDate[2]) - 1, Number(isoDate[3]))
    : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

function latestPointsActivity(transactions) {
  if (!Array.isArray(transactions)) return null;
  return transactions.reduce((latest, transaction) => {
    const date = transaction?.points_created_date;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(date) || Number.isNaN(Date.parse(date))) return latest;
    return !latest || Date.parse(date) > Date.parse(latest) ? date : latest;
  }, null);
}

function responseCustomers(response) {
  if (Array.isArray(response)) return response;
  if (Array.isArray(response?.customers)) return response.customers;
  if (Array.isArray(response?.data)) return response.data;
  if (Array.isArray(response?.data?.customers)) return response.data.customers;
  return [];
}

function normalizedPhone(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function findLoyaltyMatch(customer, loyaltyCustomers) {
  const phone = normalizedPhone(customer?.contact);
  if (!phone) return null;
  return loyaltyCustomers.find((loyaltyCustomer) => normalizedPhone(loyaltyCustomer.contact) === phone) || null;
}

function findPayLaterMatch(customer, payLaterCustomers) {
  const phone = normalizedPhone(customer?.contact);
  if (!phone) return null;
  return payLaterCustomers.find((payLaterCustomer) => normalizedPhone(payLaterCustomer.contact) === phone) || null;
}

function normalizeCustomers(rows, customerType) {
  return rows.map((customer, index) => {
    const isPayLater = customerType === "paylater";
    return {
      ...customer,
      id: `${customerType}-${customer.id ?? customer.user_id ?? customer.mobile ?? customer.contact ?? index}`,
      customer_type: customerType === "customers" ? "customers" : customer.customer_type || customerType,
      name: customer.name || customer.customer_name || "Unnamed Customer",
      contact: customer.contact ?? customer.mobile ?? customer.phone ?? customer.phone_number ?? "",
      credited: customerType === "loyalty" ? Number(customer.credited) || 0 : null,
      redeemed: customerType === "loyalty" ? Number(customer.redeemed) || 0 : null,
      expired: customerType === "loyalty" ? Number(customer.expired) || 0 : null,
      available: customerType === "loyalty" ? Number(customer.available) || 0 : null,
      last_updated: customerType === "loyalty" ? customer.last_updated || customer.updated_at || "—" : null,
      last_activity: customerType === "loyalty" ? latestPointsActivity(customer.transactions) : null,
      total_orders: isPayLater ? Number(customer.total_orders) || 0 : null,
      order_total: isPayLater ? Number(customer.order_total) || 0 : null,
      total_paid: isPayLater ? Number(customer.total_paid) || 0 : null,
      balance_amount: isPayLater ? Number(customer.balance_amount) || 0 : null,
    };
  });
}

async function fetchStoreCustomerType(merchantId, storeId, storeTypeId, customerType) {
  const requestKey = `store-customers:${customerType}:${merchantId}:${storeId}:${storeTypeId}`;
  const params = new URLSearchParams({
    store_type_id: storeTypeId,
    customer_type: customerType,
    page: "1",
    page_size: "100",
  });
  const response = await pendingStoreRead(requestKey, () => apiRequest(
    `/api/v1/stores/${encodeURIComponent(storeId)}/customers?${params.toString()}`,
    { headers: merchantId ? { "x-merchant-id": merchantId } : {} },
  ));
  const responseRows = responseCustomers(response);
  const rows = customerType === "loyalty"
    ? responseRows.filter((customer) => customer.customer_type === "loyalty")
    : responseRows;
  const summary = response?.data && !Array.isArray(response.data) ? response.data : response;
  const counts = summary?.counts || (customerType === "loyalty"
    ? { loyalty: summary?.total_loyalty_customers, paylater: summary?.total_paylater_customers }
    : customerType === "customers" ? { customers: summary?.count } : { paylater: summary?.count });
  return {
    customers: normalizeCustomers(rows, customerType),
    counts: Object.fromEntries(Object.entries(counts).filter(([, value]) => value !== undefined && value !== null).map(([type, value]) => [type, Number(value) || 0])),
  };
}

export default function StoreCustomers({
  embedded = false,
  merchantId,
  storeId,
  store,
  allowPayLater: allowPayLaterProp,
}) {
  const allowPayLater = allowPayLaterProp ?? isGroceryStore(store);
  // ===================s======================================
  // FILTERSs
  // =========================================================

  const [search, setSearch] = useState("");
  const [pointsFilter, setPointsFilter] = useState("");
  // Stores without Pay Later show their loyalty customers directly.
  const [selectedCustomerType, setSelectedCustomerType] = useState(allowPayLater ? "" : "loyalty");
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [transactionPage, setTransactionPage] = useState(1);
  const [transactionPageSize, setTransactionPageSize] = useState(5);
  const [showCreateScreen, setShowCreateScreen] = useState(false);
  const [creatingCustomer, setCreatingCustomer] = useState(false);
  const [createError, setCreateError] = useState("");
  const [newCustomer, setNewCustomer] = useState({ name: "", contact: "", email: "", pay_later_enabled: false });
  const [customerLists, setCustomerLists] = useState({ customers: [], loyalty: [], paylater: [] });
  const [customerCounts, setCustomerCounts] = useState({ customers: null, loyalty: null, paylater: null });
  const [loadedCustomerTypes, setLoadedCustomerTypes] = useState({ customers: false, loyalty: false, paylater: false });
  const [loadingCustomerTypes, setLoadingCustomerTypes] = useState({});
  const [customerTypeErrors, setCustomerTypeErrors] = useState({});

  // =========================================================
  // PAGINATION
  // =========================================================

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  // =========================================================
  // CUSTOMER DATA
  // =========================================================

  const loyaltyMerchantId = merchantId || store?.merchantId || store?.merchant_id || store?.merchant?.id || store?.merchant?.merchantId || store?.merchant?.merchant_id || "";
  const loyaltyStoreId = [store?.uuid, store?.storeUUID, store?.storeUuid, store?.store_uuid, store?.id, storeId].find(isUuid) || "";
  const loyaltyStoreTypeId = [store?.storeTypeId, store?.store_type_id, store?.storeType?.id, store?.storeType?.storeTypeId, store?.storeType?.store_type_id, store?.store_type?.id, store?.store_type?.storeTypeId, store?.store_type?.store_type_id].find(isUuid) || "";

  useEffect(() => {
    setSelectedCustomerType(allowPayLater ? "" : "loyalty");
    setCustomerLists({ customers: [], loyalty: [], paylater: [] });
    setCustomerCounts({ customers: null, loyalty: null, paylater: null });
    setLoadedCustomerTypes({ customers: false, loyalty: false, paylater: false });
    setLoadingCustomerTypes({});
    setCustomerTypeErrors({});
  }, [allowPayLater, loyaltyMerchantId, loyaltyStoreId, loyaltyStoreTypeId]);

  const customers = selectedCustomerType ? customerLists[selectedCustomerType] : [];
  const loading = selectedCustomerType ? Boolean(loadingCustomerTypes[selectedCustomerType]) : false;
  const loadError = selectedCustomerType ? customerTypeErrors[selectedCustomerType] || "" : "";

  const loadCustomerType = async (customerType, force = false) => {
    if (customerType === "paylater" && !allowPayLater) return;
    if (loadedCustomerTypes[customerType] && !force) return;
    if (loadingCustomerTypes[customerType] && !force) return;
    if ((!loyaltyMerchantId && customerType !== "customers") || !loyaltyStoreId) {
      setCustomerTypeErrors((current) => ({ ...current, [customerType]: "Merchant or store information is unavailable." }));
      return;
    }
    setLoadingCustomerTypes((current) => ({ ...current, [customerType]: true }));
    setCustomerTypeErrors((current) => ({ ...current, [customerType]: "" }));
    try {
      const requestKey = JSON.stringify([loyaltyMerchantId, loyaltyStoreId, loyaltyStoreTypeId, customerType]);
      const cached = customerRequests.get(requestKey);
      if (force || (cached && Date.now() - cached.createdAt > 30000)) customerRequests.delete(requestKey);
      if (!customerRequests.has(requestKey)) {
        const request = fetchStoreCustomerType(loyaltyMerchantId, loyaltyStoreId, loyaltyStoreTypeId, customerType)
          .catch((error) => {
            if (customerRequests.get(requestKey)?.request === request) customerRequests.delete(requestKey);
            throw error;
          });
        customerRequests.set(requestKey, { request, createdAt: Date.now() });
      }
      const { customers: rows, counts } = await customerRequests.get(requestKey).request;
      setCustomerLists((current) => ({ ...current, [customerType]: rows }));
      setCustomerCounts((current) => ({ ...current, ...counts, [customerType]: counts[customerType] ?? rows.length }));
      setLoadedCustomerTypes((current) => ({ ...current, [customerType]: true }));
    } catch (error) {
      setCustomerTypeErrors((current) => ({ ...current, [customerType]: error?.message || `Unable to load ${customerType} customers.` }));
    } finally {
      setLoadingCustomerTypes((current) => ({ ...current, [customerType]: false }));
    }
  };

  const openCustomerType = (customerType) => {
    if (customerType === "paylater" && !allowPayLater) return;
    setSelectedCustomerType(customerType);
    setSearch("");
    setPointsFilter("");
    setCurrentPage(1);
    loadCustomerType(customerType);
  };

  useEffect(() => {
    if (!allowPayLater && selectedCustomerType === "paylater") {
      setSelectedCustomerType("");
      setSelectedCustomer(null);
      setShowCreateScreen(false);
    }
  }, [allowPayLater, selectedCustomerType]);

  useEffect(() => {
    // The loyalty response also contains the chooser counts for both groups.
    if ((allowPayLater && selectedCustomerType) || !loyaltyStoreId || !loyaltyStoreTypeId) return;
    loadCustomerType("loyalty");
  }, [allowPayLater, selectedCustomerType, loyaltyMerchantId, loyaltyStoreId, loyaltyStoreTypeId]);

  // =========================================================
  // =========================================================
  // FILTER CUSTOMERS
  // =========================================================

  const filteredCustomers = useMemo(() => {
    return customers.filter((customer) => {
      if (selectedCustomerType && customer.customer_type !== selectedCustomerType) return false;
      const searchText = `
        ${customer.name || ""}
        ${customer.contact || ""}
        ${customer.id || ""}
      `.toLowerCase();

      const matchesSearch =
        !search ||
        searchText.includes(search.toLowerCase());
      const matchesPoints = selectedCustomerType !== "loyalty" || !pointsFilter
        || (pointsFilter === "available" && Number(customer.available) > 0)
        || (pointsFilter === "redeemed" && Number(customer.redeemed) > 0)
        || (pointsFilter === "expired" && Number(customer.expired) > 0);

      return matchesSearch && matchesPoints;
    });
  }, [customers, search, selectedCustomerType, pointsFilter]);

  // =========================================================
  // PAGINATION
  // =========================================================

  const totalItems = filteredCustomers.length;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

  const paginatedCustomers = useMemo(() => {
    const startIndex =
      (currentPage - 1) * pageSize;

    const endIndex =
      startIndex + pageSize;

    return filteredCustomers.slice(
      startIndex,
      endIndex
    );
  }, [
    filteredCustomers,
    currentPage,
    pageSize,
  ]);

  // =========================================================
  // RESET PAGE WHEN FILTERS CHANGE
  // =========================================================

  useEffect(() => {
    setCurrentPage(1);
  }, [search, pointsFilter]);

  // =========================================================
  // KEEP PAGE VALID
  // =========================================================

  useEffect(() => {
    if (
      totalPages > 0 &&
      currentPage > totalPages
    ) {
      setCurrentPage(totalPages);
    }
  }, [
    currentPage,
    totalPages,
  ]);

  // =========================================================
  // SUMMARY
  // =========================================================

  const loyaltyCustomers = customerLists.loyalty;
  const payLaterCustomers = customerLists.paylater;
  const loyaltyCount = customerCounts.loyalty ?? (loadedCustomerTypes.loyalty ? loyaltyCustomers.length : null);
  const payLaterCount = customerCounts.paylater ?? (loadedCustomerTypes.paylater ? payLaterCustomers.length : null);
  const selectedLoyaltyCustomer = selectedCustomer?.customer_type === "paylater"
    ? findLoyaltyMatch(selectedCustomer, loyaltyCustomers)
    : null;
  const detailLoyaltyCustomer = selectedCustomer?.customer_type === "loyalty"
    ? selectedCustomer
    : selectedLoyaltyCustomer;
  const transactions = Array.isArray(detailLoyaltyCustomer?.transactions) ? detailLoyaltyCustomer.transactions : [];
  const transactionPages = Math.max(1, Math.ceil(transactions.length / transactionPageSize));
  const visibleTransactions = transactions.slice((transactionPage - 1) * transactionPageSize, transactionPage * transactionPageSize);

  // =========================================================
  // CLEAR FILTERS
  // =========================================================

  const clearFilters = () => {
    setSearch("");
    setPointsFilter("");
    setCurrentPage(1);
  };

  const createCustomer = async (event) => {
    event.preventDefault();
    if (!loyaltyMerchantId || !loyaltyStoreId) {
      setCreateError("Merchant or store information is unavailable.");
      return;
    }
    setCreatingCustomer(true);
    setCreateError("");
    try {
      await apiRequest(`/connector/api/v1/stores/${encodeURIComponent(loyaltyStoreId)}/pay-later/customers`, {
        method: "POST",
        headers: {
          "x-merchant-id": loyaltyMerchantId,
        },
        body: {
          name: newCustomer.name.trim(),
          ...(newCustomer.email.trim() ? { email: newCustomer.email.trim() } : {}),
          mobile: newCustomer.contact.trim(),
          enable_paylater: newCustomer.pay_later_enabled,
        },
      });
      setShowCreateScreen(false);
      setNewCustomer({ name: "", contact: "", email: "", pay_later_enabled: false });
      await loadCustomerType("paylater", true);
    } catch (error) {
      setCreateError(error?.message || "Unable to create customer.");
    } finally {
      setCreatingCustomer(false);
    }
  };

  const closeCreateScreen = () => {
    if (creatingCustomer) return;
    setShowCreateScreen(false);
    setCreateError("");
  };

  // =========================================================
  // RENDER
  // =========================================================

  return (
    <div className="store-customers-page">

      {/* =====================================================
          HEADER
      ===================================================== */}

      <div className="store-customers-header">

        <div className="store-customers-title-area">
          <div>
            <h1>{showCreateScreen ? "Create Customer" : allowPayLater && selectedCustomerType === "paylater" ? "Pay Later Customers" : allowPayLater && selectedCustomerType === "loyalty" ? "Loyalty Customers" : "Customers"}</h1>

            <p>
              {showCreateScreen ? "Add a customer to this store." : allowPayLater && selectedCustomerType === "paylater" ? "Review Pay Later accounts and balances for this store." : allowPayLater && selectedCustomerType === "loyalty" ? "Review loyalty points associated with this store." : allowPayLater ? "Choose a customer group to view its records." : "Browse customer records for this store."}
            </p>
          </div>

        </div>

        {showCreateScreen ? (
          <div className="store-customers-header-actions">
            <BackButton onClick={closeCreateScreen} disabled={creatingCustomer}>Pay Later Customers</BackButton>
          </div>
        ) : selectedCustomerType && allowPayLater && (
          <div className="store-customers-header-actions">
            <BackButton onClick={() => { setSelectedCustomerType(""); setSearch(""); setCurrentPage(1); }}>All customer types</BackButton>
            {selectedCustomerType === "paylater" && <PrimaryButton type="button" disabled={loading || creatingCustomer} onClick={() => { setCreateError(""); setShowCreateScreen(true); }}><i className="bi bi-plus-lg" aria-hidden="true" />Create Customer</PrimaryButton>}
          </div>
        )}

      </div>

      {showCreateScreen ? (
        <section className="store-customers-card store-customer-create-screen" aria-label="Create customer">
            <form onSubmit={createCustomer}>
              <label>Customer name<input required autoFocus value={newCustomer.name} onChange={(event) => setNewCustomer((current) => ({ ...current, name: event.target.value }))} placeholder="Enter customer name" /></label>
              <label>Phone number<input required type="tel" value={newCustomer.contact} onChange={(event) => setNewCustomer((current) => ({ ...current, contact: event.target.value }))} placeholder="Enter phone number" /></label>
              <label>Email address <input type="email" value={newCustomer.email} onChange={(event) => setNewCustomer((current) => ({ ...current, email: event.target.value }))} placeholder="name@example.com" /></label>
              <label className="store-customer-paylater-check"><input type="checkbox" checked={newCustomer.pay_later_enabled} onChange={(event) => setNewCustomer((current) => ({ ...current, pay_later_enabled: event.target.checked }))} /><span><strong>Enable Pay Later</strong><small>Allow this customer to use Pay Later at this store.</small></span></label>
              {createError && <p className="store-customer-create-error" role="alert">{createError}</p>}
              <div className="store-customer-create-actions">
                <SecondaryButton type="button" disabled={creatingCustomer} onClick={closeCreateScreen}>Cancel</SecondaryButton>
                <PrimaryButton type="submit" disabled={creatingCustomer}>{creatingCustomer ? "Creating…" : "Create Customer"}</PrimaryButton>
              </div>
            </form>
        </section>
      ) : allowPayLater && !selectedCustomerType ? (

        <section className="store-customer-type-chooser" aria-label="Customer types">
          {allowPayLater && <button type="button" className="store-customer-type-card paylater-card" onClick={() => openCustomerType("paylater")}>
            <span className="store-customer-type-card-icon"><i className="bi bi-wallet2" aria-hidden="true" /></span>
            <span className="store-customer-type-card-copy"><strong>Pay Later Customers</strong><small>View customer accounts, orders, payments, and balances.</small></span>
            <span className="store-customer-type-card-count">{payLaterCount !== null ? `${payLaterCount} customers` : loadingCustomerTypes.loyalty ? "Loading…" : "—"}</span>
            <i className="bi bi-arrow-right store-customer-type-card-arrow" aria-hidden="true" />
          </button>}
          <button type="button" className="store-customer-type-card loyalty-card" onClick={() => openCustomerType("loyalty")}>
            <span className="store-customer-type-card-icon"><i className="bi bi-stars" aria-hidden="true" /></span>
            <span className="store-customer-type-card-copy"><strong>Loyalty Customers</strong><small>View credited, redeemed, expired, and available points.</small></span>
            <span className="store-customer-type-card-count">{loyaltyCount !== null ? `${loyaltyCount} customers` : loadingCustomerTypes.loyalty ? "Loading…" : "—"}</span>
            <i className="bi bi-arrow-right store-customer-type-card-arrow" aria-hidden="true" />
          </button>
        </section>
      ) : (
        <>
          <div className="store-customers-toolbar">
          <div className="store-customers-search">
            <i className="bi bi-search" />
            <input
              type="text"
              placeholder="Search customer name or phone..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          {(selectedCustomerType === "loyalty" || selectedCustomerType === "customers") && <div className="store-customer-points-filter">
              <FilterDropdown aria-label="Filter loyalty customers by points" value={pointsFilter} onChange={(event) => setPointsFilter(event.target.value)}>
                <option value="">All customers</option>
                <option value="available">Available points</option>
                <option value="redeemed">Redeemed points</option>
                <option value="expired">Expired points</option>
              </FilterDropdown>
          </div>}
          <button
            type="button"
            className="store-customers-clear-btn"
            onClick={clearFilters}
          >
            <i className="bi bi-arrow-counterclockwise" />
            Reset
          </button>
          </div>

          <div className="store-customers-card">

        {/* ===================================================
            TABLE
        =================================================== */}

        <div className="store-customers-table-wrapper">

            <table className="store-customers-table">

              <thead>
                <tr>
                  <th>Customer Name</th>
                  <th>{selectedCustomerType === "paylater" ? "Phone" : "Contact"}</th>
                  {selectedCustomerType === "paylater" ? <><th>Total Orders</th><th>Order Total</th><th>Total Paid</th><th>Balance</th></> : <><th>Credited</th><th>Redeemed</th><th>Expired</th><th>Available</th><th>Last Activity</th></>}
                </tr>
              </thead>

              <tbody>
                {paginatedCustomers.map(
                  (customer) => (
                    <CustomerRow
                      key={customer.id || customer.customerId}
                      customer={customer}
                      hasLoyalty={selectedCustomerType === "paylater" && Boolean(findLoyaltyMatch(customer, loyaltyCustomers))}
                      hasPayLater={selectedCustomerType === "loyalty" && Boolean(findPayLaterMatch(customer, payLaterCustomers))}
                      onView={() => { setTransactionPage(1); setSelectedCustomer(customer); }}
                    />
                  )
                )}
                {loading && <tr><td colSpan={selectedCustomerType === "paylater" ? 6 : 7}>Loading customers...</td></tr>}
                {!loading && loadError && <tr><td colSpan={selectedCustomerType === "paylater" ? 6 : 7} role="alert">{loadError}</td></tr>}
                {!loading && !loadError && filteredCustomers.length === 0 && (
                  <tr>
                    <td colSpan={selectedCustomerType === "paylater" ? 6 : 7} className="store-customers-empty-cell">
                      <div className="store-customers-empty">
                        <h3>No customers found</h3>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>

            </table>

          </div>

        {/* ===================================================
            PAGINATION
        =================================================== */}

        <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalItems}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            itemLabel="customers"
            showWhenEmpty
            onPageSizeChange={(size) => {
              setPageSize(size);
              setCurrentPage(1);
            }}
          />

          </div>
        </>
      )}

      <BentoDetailModal
        open={Boolean(selectedCustomer)}
        onClose={() => setSelectedCustomer(null)}
        headerIcon="bi-person"
        title="Customer Details"
        compactSpacing
        containerClassName="store-customer-detail-modal"
        hero={
          selectedCustomer
            ? {
                icon: "bi-person-circle",
                title:
                  selectedCustomer.name ||
                  `${selectedCustomer.firstName || ""} ${selectedCustomer.lastName || ""}`.trim() ||
                  "Customer",
                subtitle: [
                  selectedCustomer.contact || "Phone number unavailable",
                  selectedCustomer.customer_type === "customers"
                    ? selectedCustomer.store_name || "Store customer"
                    : selectedLoyaltyCustomer
                    ? "Pay Later + Loyalty"
                    : selectedCustomer.customer_type === "paylater"
                      ? "Pay Later"
                      : "Loyalty",
                ].join(" · "),
                metricLabel: selectedCustomer.customer_type === "paylater" ? "BALANCE" : selectedCustomer.customer_type === "customers" ? "CUSTOMER ID" : "AVAILABLE POINTS",
                metricValue: selectedCustomer.customer_type === "paylater" ? selectedCustomer.balance_amount : selectedCustomer.customer_type === "customers" ? selectedCustomer.id.replace(/^customers-/, "") : selectedCustomer.available,
              }
            : null
        }
        layout="bento-2"
        maxWidth="max-w-4xl"
        sections={
          selectedCustomer
            ? [
                ...(selectedCustomer.customer_type === "paylater" ? [{
                  title: "PAY LATER ACCOUNT",
                  fields: [
                    { label: "TOTAL ORDERS", value: selectedCustomer.total_orders },
                    { label: "ORDER TOTAL", value: selectedCustomer.order_total },
                    { label: "TOTAL PAID", value: selectedCustomer.total_paid },
                    { label: "BALANCE", value: selectedCustomer.balance_amount },
                  ],
                }, ...(selectedLoyaltyCustomer ? [{
                  title: "LOYALTY POINTS",
                  fields: [
                    { label: "CREDITED", value: selectedLoyaltyCustomer.credited },
                    { label: "REDEEMED", value: selectedLoyaltyCustomer.redeemed },
                    { label: "EXPIRED", value: selectedLoyaltyCustomer.expired },
                    { label: "AVAILABLE", value: selectedLoyaltyCustomer.available },
                    { label: "LAST ACTIVITY", value: formatCustomerDate(selectedLoyaltyCustomer.last_activity) },
                  ],
                }] : [])] : selectedCustomer.customer_type === "customers" ? [] : [{
                  title: "LOYALTY POINTS",
                  fields: [
                    { label: "CREDITED", value: selectedCustomer.credited },
                    { label: "REDEEMED", value: selectedCustomer.redeemed },
                    { label: "EXPIRED", value: selectedCustomer.expired },
                    { label: "AVAILABLE", value: selectedCustomer.available },
                  ],
                }]),
                {
                  title: "CUSTOMER DETAILS",
                  fields: [
                    { label: "PHONE NUMBER", value: selectedCustomer.contact },
                    ...(selectedCustomer.customer_type === "paylater" || selectedCustomer.customer_type === "customers" ? [] : [{ label: "LAST ACTIVITY", value: formatCustomerDate(selectedCustomer.last_activity) }]),
                  ],
                },
              ]
            : []
        }
      >
        {detailLoyaltyCustomer && (
          <section className="store-customer-transactions">
            <h3>Points Transactions</h3>
            {transactions.length ? (
              <>
                <div className="store-customer-transactions-scroll">
                  <table>
                    <thead><tr>
                      <th>Order ID</th><th>Order Amount</th><th>Credited</th><th>Redeemed</th><th>Expired</th><th>Order Redeem</th><th>Status</th><th>Created</th><th>Expiry</th>
                    </tr></thead>
                    <tbody>{visibleTransactions.map((transaction, index) => (
                      <tr key={`${transaction.order_id ?? "order"}-${transactionPage}-${index}`}>
                        <td>{transaction.order_id || "—"}</td>
                        <td>{transaction.order_amount == null ? "—" : Number(transaction.order_amount).toFixed(2)}</td>
                        <td>{transaction.credited_points ?? "—"}</td>
                        <td>{transaction.redeemed_points ?? "—"}</td>
                        <td>{transaction.expired_points ?? "—"}</td>
                        <td>{transaction.order_redeem_points ?? "—"}</td>
                        <td>{transaction.points_status || "—"}</td>
                        <td>{formatCustomerDate(transaction.points_created_date)}</td>
                        <td>{formatCustomerDate(transaction.points_expiry_date)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
                <Pagination
                  currentPage={transactionPage}
                  totalPages={transactionPages}
                  totalItems={transactions.length}
                  pageSize={transactionPageSize}
                  onPageChange={setTransactionPage}
                  onPageSizeChange={(size) => { setTransactionPageSize(size); setTransactionPage(1); }}
                  itemLabel="transactions"
                  showWhenEmpty
                />
              </>
            ) : <p>No points transactions for this customer.</p>}
          </section>
        )}
      </BentoDetailModal>
    </div>
  );
}


// =========================================================
// CUSTOMER ROW
// =========================================================

function CustomerRow({ customer, onView, hasLoyalty = false, hasPayLater = false }) {
  const displayName = customer.name || "Unnamed Customer";

  return (
    <tr
      className="store-customer-row-clickable"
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
        <div className="store-customer-info">
          <div>
            <strong>{displayName}</strong>
            {hasLoyalty && <span className="store-customer-dual-membership" title="This customer is also enrolled in Loyalty"><i aria-hidden="true" />Loyalty member</span>}
            {hasPayLater && <span className="store-customer-dual-membership store-customer-dual-membership-paylater" title="This customer also has a Pay Later account"><i aria-hidden="true" />Pay Later member</span>}
          </div>
        </div>
      </td>
      <td>
        <span className="store-customer-phone">{customer.contact || "—"}</span>
      </td>
      {customer.customer_type === "paylater" ? <>
        <td>{customer.total_orders ?? "—"}</td>
        <td>{customer.order_total ?? "—"}</td>
        <td>{customer.total_paid ?? "—"}</td>
        <td><strong className="store-customer-spent">{customer.balance_amount ?? "—"}</strong></td>
      </> : <>
        <td>{customer.credited ?? "—"}</td>
        <td>{customer.redeemed ?? "—"}</td>
        <td>{customer.expired ?? "—"}</td>
        <td><strong className="store-customer-spent">{customer.available ?? "—"}</strong></td>
        <td>{formatCustomerDate(customer.last_activity)}</td>
      </>}
    </tr>
  );
}
