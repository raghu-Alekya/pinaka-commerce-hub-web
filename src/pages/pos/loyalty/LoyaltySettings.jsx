import { useEffect, useMemo, useRef, useState } from "react";
import { Award } from "lucide-react";
import MoneyInput from "../../../components/MoneyInput";
import { BackButton, PrimaryButton, SecondaryButton } from "../../../components/Buttons";
import FiltersBar from "../../../components/FiltersBar";
import ListActions from "../../../components/ListActions";
import Pagination from "../../../components/Pagination";
import StatusBadge from "../../../components/StatusBadge";
import { ConfigHeader, usePosSettings } from "../shared";
import { apiRequest, pendingStoreRead } from "../../../api/http";
import { loadStorePosConfiguration, saveStorePosConfiguration } from "../storePosConfiguration";
import "./loyalty-settings.css";

function formatLoyaltyTimestamp(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return <span className="loyalty-timestamp"><span>{date.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" })}</span><small>{date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })}</small></span>;
}

const DEFAULT_SETTINGS = {
  enabled: false,
  ratio_dollar: 10,
  ratio_point: 1,
  new_customer_points: 100,
  default_points: 15,
  expiry_days: 365,
  allow_expiry: true,
  calculation_mode: "order",
  loyalty_tag: "LoyaltyPoints",
  min_spend: 10,
  max_spend: 1000,
  redeem_point: 500,
  redeem_amt: 25,
  min_points: 100,
  max_points: 500,
  redeem_perc: 100,
  allow_redemption: true,
  allow_with_coupons: true,
};

const SAMPLE_CUSTOMERS = [
  { user_id: 29, name: "Customer 8668", contact: "0866868668", credited: 100, redeemed: 0, expired: 0, available: 100, last_updated: "2026-09-23 05:27", transactions: [{ order_id: "17137", order_amount: 116.13, credited_points: 100, redeemed_points: 0, expired_points: 0, order_redeem_points: 0, points_status: "Active", points_created_date: "2026-09-23 05:27", points_expiry_date: "2027-09-23" }] },
  { user_id: 28, name: "Customer 3210", contact: "9876543210", credited: 317, redeemed: 0, expired: 0, available: 317, last_updated: "2026-09-18 01:03", transactions: [] },
  { user_id: 27, name: "Customer 7878", contact: "799887878", credited: 764, redeemed: 500, expired: 0, available: 264, last_updated: "2026-06-05 04:12", transactions: [] },
  { user_id: 26, name: "Customer 9999", contact: "9999999999", credited: 0, redeemed: 0, expired: 0, available: 0, last_updated: "2026-06-05 10:54", transactions: [] },
  { user_id: 25, name: "Customer 5432", contact: "6789765432", credited: 0, redeemed: 0, expired: 0, available: 0, last_updated: "2026-06-05 10:54", transactions: [] },
  { user_id: 24, name: "Customer madhuri", contact: "madhuri@gmail.com", credited: 1, redeemed: 0, expired: 0, available: 1, last_updated: "2026-05-27 02:15", transactions: [] },
  { user_id: 23, name: "Customer 7872", contact: "6302557872", credited: 0, redeemed: 0, expired: 0, available: 0, last_updated: "2026-05-27 03:31", transactions: [] },
  { user_id: 22, name: "Customer 1982", contact: "9948681982", credited: 119, redeemed: 0, expired: 0, available: 119, last_updated: "2026-06-11 22:40", transactions: [] },
  { user_id: 21, name: "Customer 5112", contact: "6025165112", credited: 4, redeemed: 0, expired: 0, available: 4, last_updated: "2026-05-26 19:20", transactions: [] },
];

function getLoyaltyTransactionStatus(transaction) {
  const credited = Number(transaction.credited_points ?? transaction.creditedPoints ?? transaction.points_credited ?? 0);
  const redeemed = Number(transaction.redeemed_points ?? transaction.redeemedPoints ?? transaction.points_redeemed ?? 0) +
    Number(transaction.order_redeem_points ?? transaction.orderRedeemPoints ?? 0);
  const expired = Number(transaction.expired_points ?? transaction.expiredPoints ?? transaction.points_expired ?? 0);
  if (credited > 0 && redeemed > 0) return "Gained & Used";
  if (redeemed > 0) return "Used";
  if (expired > 0) return "Expired";
  if (credited > 0) return "Gained";
  const existing = String(transaction.points_status || transaction.status || "Unknown").trim();
  return existing ? existing.charAt(0).toUpperCase() + existing.slice(1).toLowerCase() : "Unknown";
}

export function LoyaltySettings() {
  const { currencySymbol, merchantId, storeId } = usePosSettings();
  const [tab, setTab] = useState("customers");
  const [customers, setCustomers] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const savedSettings = useRef(DEFAULT_SETTINGS);
  const [query, setQuery] = useState("");
  const [pointsFilter, setPointsFilter] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [transactionPage, setTransactionPage] = useState(1);
  const [transactionPageSize, setTransactionPageSize] = useState(5);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [notice, setNotice] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!notice) return undefined;
    const timeout = window.setTimeout(() => setNotice(""), 1800);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const headers = useMemo(() => ({
    "x-merchant-id": merchantId || "",
    "x-store-id": storeId || "",
  }), [merchantId, storeId]);

  useEffect(() => {
    if (!storeId) return;
    let active = true;
    if (tab === "customers") {
      if (merchantId) {
        pendingStoreRead(`loyalty-customers:${merchantId}:${storeId}`, () => apiRequest("/connector/api/v1/loyalty/get-all-customers", { headers }))
          .then((response) => { if (active) setCustomers(Array.isArray(response?.data) ? response.data : []); })
          .catch((error) => { if (active) setNotice(error?.message || "Unable to load loyalty customers."); });
      }
      return () => { active = false; };
    }
    Promise.allSettled([
      pendingStoreRead(`store-loyalty:${storeId}`, () => loadStorePosConfiguration(storeId, "store_loyalty")),
      merchantId ? pendingStoreRead(`loyalty-settings:${merchantId}:${storeId}`, () => apiRequest("/connector/api/v1/loyalty/get-settings", { headers })) : Promise.reject(new Error("Merchant ID unavailable")),
    ]).then(([configurationResult, settingsResult]) => {
      if (!active) return;
      const settingsResponse = settingsResult.status === "fulfilled" ? settingsResult.value : null;
      const data = configurationResult.status === "fulfilled" ? configurationResult.value : settingsResponse?.data || {};
      const field = (name, key) => data?.[key] ?? data?.[name];
      const current = savedSettings.current;
      const loaded = {
        ...current,
        enabled: String(field("enabled", "enable_loyalty_points") ?? "no").toLowerCase() === "yes",
        ratio_dollar: field("ratio_dollar", "pinaka_loyalty_ratio_dollar") ?? current.ratio_dollar,
        ratio_point: field("ratio_point", "pinaka_loyalty_ratio_point") ?? current.ratio_point,
        new_customer_points: field("new_customer_points", "pinaka_new_customer_points") ?? current.new_customer_points,
        default_points: field("default_points", "pinaka_loyalty_default_points") ?? current.default_points,
        loyalty_tag: field("loyalty_tag", "pinaka_loyalty_tag") ?? current.loyalty_tag,
        expiry_days: field("expiry_days", "pinaka_loyalty_expiry_days") ?? current.expiry_days,
        allow_expiry: Number(field("expiry_days", "pinaka_loyalty_expiry_days") ?? current.expiry_days) > 0,
        calculation_mode: field("mode", "pinaka_loyalty_mode") ?? current.calculation_mode,
        min_spend: field("min_spend", "pinaka_loyalty_min_spend") ?? current.min_spend,
        max_spend: field("max_spend", "pinaka_loyalty_max_spend") ?? current.max_spend,
        redeem_point: field("redeem_point", "pinaka_loyalty_redeem_point") ?? current.redeem_point,
        redeem_amt: field("redeem_amt", "pinaka_loyalty_redeem_amt") ?? current.redeem_amt,
        min_points: field("min_points", "pinaka_loyalty_min_points") ?? current.min_points,
        max_points: field("max_points", "pinaka_loyalty_max_points") ?? current.max_points,
        redeem_perc: field("redeem_perc", "pinaka_loyalty_redeem_perc") ?? current.redeem_perc,
        allow_with_coupons: field("conflict_rule", "pinaka_loyalty_conflict_rule") === "disable" ? false : field("conflict_rule", "pinaka_loyalty_conflict_rule") === "enable" ? true : current.allow_with_coupons,
      };
      savedSettings.current = loaded;
      setSettings(loaded);
      if (configurationResult.status === "rejected" && settingsResult.status === "rejected" && settingsResult.reason?.status !== 403) {
        setNotice(settingsResult.reason?.message || "Unable to load loyalty settings.");
      }
    });
    return () => { active = false; };
  }, [merchantId, storeId, headers, tab]);

  const filteredCustomers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return customers.filter((customer) => {
      const matchesSearch = [customer.name, customer.contact, customer.user_id]
        .some((value) => String(value || "").toLowerCase().includes(normalizedQuery));
      const available = Number(customer.available ?? 0);
      const redeemed = Number(customer.redeemed ?? 0);
      const expired = Number(customer.expired ?? 0);
      const matchesPoints = !pointsFilter || (pointsFilter === "available" && available > 0)
        || (pointsFilter === "redeemed" && redeemed > 0)
        || (pointsFilter === "expired" && expired > 0);
      return matchesSearch && matchesPoints;
    });
  }, [customers, query, pointsFilter]);
  const totalPages = Math.max(1, Math.ceil(filteredCustomers.length / pageSize));
  const rows = filteredCustomers.slice((page - 1) * pageSize, page * pageSize);
  const transactions = Array.isArray(selectedCustomer?.transactions) ? selectedCustomer.transactions : [];
  const transactionTotalPages = Math.max(1, Math.ceil(transactions.length / transactionPageSize));
  const visibleTransactions = transactions.slice((transactionPage - 1) * transactionPageSize, transactionPage * transactionPageSize);

  useEffect(() => { setPage(1); }, [query, pointsFilter]);

  const updateField = (event) => {
    const { name, value, type, checked } = event.target;
    setSettings((current) => ({ ...current, [name]: type === "checkbox" ? checked : value,
      ...(name === "expiry_days" ? { allow_expiry: Number(value) > 0 } : {}),
    }));
    setNotice("");
    setSaveError("");
  };

  const reset = () => {
    setSettings({ ...savedSettings.current });
    setSaveError("");
    setNotice("");
  };

  const save = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaveError("");
    try {
      const payload = {
          enable_loyalty_points: settings.enabled ? "yes" : "no",
          pinaka_loyalty_ratio_dollar: Number(settings.ratio_dollar),
          pinaka_loyalty_ratio_point: Number(settings.ratio_point),
          pinaka_new_customer_points: Number(settings.new_customer_points),
          pinaka_loyalty_default_points: Number(settings.default_points),
          pinaka_loyalty_tag: settings.loyalty_tag,
          pinaka_loyalty_expiry_days: settings.allow_expiry ? Number(settings.expiry_days) : 0,
          pinaka_loyalty_mode: settings.calculation_mode,
          pinaka_loyalty_min_spend: Number(settings.min_spend),
          pinaka_loyalty_max_spend: Number(settings.max_spend),
          pinaka_loyalty_redeem_point: Number(settings.redeem_point),
          pinaka_loyalty_redeem_amt: Number(settings.redeem_amt),
          pinaka_loyalty_min_points: Number(settings.min_points),
          pinaka_loyalty_max_points: Number(settings.max_points),
          pinaka_loyalty_redeem_perc: Number(settings.redeem_perc),
          pinaka_loyalty_conflict_rule: settings.allow_with_coupons ? "enable" : "disable",
      };
      await saveStorePosConfiguration(storeId, "store_loyalty", payload);
      const stored = await loadStorePosConfiguration(storeId, "store_loyalty");
      if (String(stored?.enable_loyalty_points ?? "") !== payload.enable_loyalty_points
        || Number(stored?.pinaka_loyalty_ratio_dollar) !== payload.pinaka_loyalty_ratio_dollar
        || String(stored?.pinaka_loyalty_tag ?? "") !== payload.pinaka_loyalty_tag
        || String(stored?.pinaka_loyalty_mode ?? "") !== payload.pinaka_loyalty_mode) {
        throw new Error("Loyalty settings could not be verified in store_pos_configurations.");
      }
      savedSettings.current = { ...settings };
      setNotice("Loyalty settings saved.");
    } catch (error) {
      setSaveError(error?.message || "Unable to save loyalty settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="loyalty-page pos-panel">
      {selectedCustomer ? (
        <>
          <header className="pc-heading">
            <div className="pc-heading-title">
              <span className="pc-icon"><i className="bi bi-award" aria-hidden="true" /></span>
              <div><h2>Loyalty Customer Details</h2><p>Customer point balance and transaction history.</p></div>
            </div>
            <div className="pc-heading-actions">
              <BackButton onClick={() => setSelectedCustomer(null)}>Back to Loyalty Points</BackButton>
            </div>
          </header>
          <div className="loyalty-summary-grid">
            <section className="loyalty-card loyalty-detail-section">
              <h2 className="loyalty-section-title">Customer Details</h2>
              <dl className="loyalty-detail-grid">
                <DetailField label="Customer Name" value={selectedCustomer.name} />
                <DetailField label="Mobile / Email" value={selectedCustomer.contact} />
                <DetailField label="Last Updated" value={selectedCustomer.last_updated} />
              </dl>
            </section>
            <section className="loyalty-card loyalty-detail-section">
              <h2 className="loyalty-section-title">Points Balance</h2>
              <dl className="loyalty-detail-grid">
                <DetailField label="Total Points" value={selectedCustomer.credited} />
                <DetailField label="Redeemed Points" value={selectedCustomer.redeemed} />
                <DetailField label="Expired Points" value={selectedCustomer.expired} />
                <DetailField label="Available Points" value={selectedCustomer.available} />
              </dl>
            </section>
          </div>
          <section className="loyalty-card">
            <div className="loyalty-card-heading"><div><h2>Points Transactions</h2><p>Transaction history for {selectedCustomer.name || "this customer"}.</p></div></div>
            <div className="loyalty-transaction-wrap">
              <table className="loyalty-transactions-table">
                <thead><tr><th>Order ID</th><th>Order Amount</th><th>Credited Pts</th><th>Redeemed Pts</th><th>Expired Pts</th><th>Order Redeem Pts</th><th>Status</th><th>Created Date</th><th>Expiry Date</th></tr></thead>
                <tbody>{visibleTransactions.length ? visibleTransactions.map((transaction, index) => (
                  <tr key={`${transaction.order_id ?? "order"}-${index}`}>
                    <td>{transaction.order_id ?? "—"}</td>
                    <td>{transaction.order_amount == null ? "—" : `${currencySymbol}${Number(transaction.order_amount).toFixed(2)}`}</td>
                    <td>{transaction.credited_points ?? "—"}</td>
                    <td>{transaction.redeemed_points ?? "—"}</td>
                    <td>{transaction.expired_points ?? "—"}</td>
                    <td>{transaction.order_redeem_points ?? "—"}</td>
                    <td>{(() => {
                      const pointsStatus = getLoyaltyTransactionStatus(transaction);
                      const tone = pointsStatus === "Gained" ? "Active" : "Inactive";
                      return <StatusBadge className="loyalty-status-badge" status={tone}>{pointsStatus}</StatusBadge>;
                    })()}</td>
                    <td>{transaction.points_created_date ?? "—"}</td>
                    <td>{transaction.points_expiry_date ?? "—"}</td>
                  </tr>
                )) : <tr><td colSpan={9} className="loyalty-table-message">No points transactions for this customer.</td></tr>}</tbody>
              </table>
            </div>
            <Pagination
              currentPage={Math.min(transactionPage, transactionTotalPages)}
              totalPages={transactionTotalPages}
              totalItems={transactions.length}
              pageSize={transactionPageSize}
              onPageChange={setTransactionPage}
              onPageSizeChange={(size) => { setTransactionPageSize(size); setTransactionPage(1); }}
              itemLabel="transactions"
              showWhenEmpty
              pageSizeOptions={[5, 10, 25, 50, 100]}
            />
          </section>
        </>
      ) : (
        <>
          <ConfigHeader title="Loyalty Settings" description="Manage customer points, earning rules, and redemption settings." />
          <div className="loyalty-tabs" role="tablist" aria-label="Loyalty settings sections">
            <button type="button" role="tab" aria-selected={tab === "customers"} className={tab === "customers" ? "active" : ""} onClick={() => setTab("customers")}>Loyalty Points</button>
            <button type="button" role="tab" aria-selected={tab === "settings"} className={tab === "settings" ? "active" : ""} onClick={() => setTab("settings")}>Loyalty Settings</button>
          </div>
          {notice && <div className="loyalty-success" role="status">{notice}</div>}
          {saveError && <div className="loyalty-alert" role="alert">{saveError}</div>}
          {tab === "customers" ? (
            <section className="loyalty-card">
              <FiltersBar
                className="loyalty-search-bar"
                searchValue={query}
                onSearchChange={setQuery}
                searchPlaceholder="Search by customer name or contact"
                searchAriaLabel="Search loyalty customers"
                filters={[
                  { key: "points", label: "Filter customers by points", value: pointsFilter, onChange: setPointsFilter, options: [
                    { value: "", label: "All customers" },
                    { value: "available", label: "Available points" },
                    { value: "redeemed", label: "Redeemed points" },
                    { value: "expired", label: "Expired points" },
                  ] },
                ]}
                onClear={() => { setQuery(""); setPointsFilter(""); }}
                showClear
                clearLabel="Reset"
              />
              <div className="loyalty-table-scroll"><table className="loyalty-table">
                <thead><tr><th>Customer Name</th><th>Mobile / Email</th><th>Total Points</th><th>Redeemed Pts</th><th>Expired Pts</th><th>Available Pts</th><th>Last Updated</th><th>Actions</th></tr></thead>
                <tbody>{rows.length ? rows.map((customer, index) => (
                  <CustomerRow key={customer.user_id ?? index} customer={customer} onView={() => { setSelectedCustomer(customer); setTransactionPage(1); }} />
                )) : <tr><td colSpan={8} className="loyalty-table-message">No loyalty customers match your search.</td></tr>}</tbody>
              </table></div>
              <Pagination currentPage={Math.min(page, totalPages)} totalPages={totalPages} totalItems={filteredCustomers.length} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} itemLabel="customers" showWhenEmpty />
            </section>
          ) : (
            <form className="loyalty-settings-form" onSubmit={save} autoComplete="off">
          <section className="loyalty-card">
            <label className="loyalty-field loyalty-field-wide loyalty-checkbox-field"><span>Enable Loyalty Points</span><span className="loyalty-checkbox-control"><input type="checkbox" name="enabled" checked={settings.enabled} onChange={updateField} /> {settings.enabled ? "Enabled" : "Disabled"}</span></label>
          </section>
          <section className="loyalty-card">
            <h2 className="loyalty-section-title"><Award size={20} /> Earning Settings</h2>
            <div className="loyalty-form-grid">
              <div className="loyalty-field loyalty-field-wide"><label>Earning Ratio <b>*</b></label><div className="loyalty-ratio"><span>{currencySymbol}</span><MoneyInput min="0" step="0.01" name="ratio_dollar" value={settings.ratio_dollar} onChange={updateField} required /><span>=</span><input type="number" min="0" step="1" name="ratio_point" value={settings.ratio_point} onChange={updateField} required /><span>point(s)</span></div><small>Example: spend {currencySymbol}{settings.ratio_dollar} to earn {settings.ratio_point} point(s).</small></div>
              <NumberField label="New Customer Reward Points" name="new_customer_points" value={settings.new_customer_points} onChange={updateField} help="Points awarded to newly registered customers." />
              <NumberField label="Points Expiry (Days)" name="expiry_days" value={settings.expiry_days} onChange={updateField} help="Number of days before points expire." />
              <NumberField label={`Minimum Amount to Earn (${currencySymbol})`} name="min_spend" value={settings.min_spend} onChange={updateField} help="Minimum spend required to earn points." monetary />
              <NumberField label={`Maximum Amount to Earn (${currencySymbol})`} name="max_spend" value={settings.max_spend} onChange={updateField} help="Spends above this amount will not earn extra points." monetary />
              <div className="loyalty-field"><label>Points Calculation Mode <b>*</b></label><div className="loyalty-radio-options"><label><input type="radio" name="calculation_mode" value="order" checked={settings.calculation_mode === "order"} onChange={updateField} /> Order Level</label><label><input type="radio" name="calculation_mode" value="item" checked={settings.calculation_mode === "item"} onChange={updateField} /> Item Level</label></div><small>Choose how loyalty points are calculated.</small></div>
              <label className="loyalty-field"><span>Loyalty Tag Name <b>*</b></span><input name="loyalty_tag" value={settings.loyalty_tag} onChange={updateField} required /><small>Tag used to identify loyalty point products.</small></label>
            </div>
          </section>

          <section className="loyalty-card">
            <h2 className="loyalty-section-title"><i className="bi bi-gift" /> Redeem Settings</h2>
            <div className="loyalty-form-grid">
              <div className="loyalty-field loyalty-field-wide"><label>Redeem Ratio <b>*</b></label><div className="loyalty-ratio"><input type="number" min="0" step="1" name="redeem_point" value={settings.redeem_point} onChange={updateField} required /><span>point(s) =</span><span>{currencySymbol}</span><MoneyInput min="0" step="0.01" name="redeem_amt" value={settings.redeem_amt} onChange={updateField} required /></div><small>Example: {settings.redeem_point} points = {currencySymbol}{settings.redeem_amt}.</small></div>
              <label className="loyalty-field loyalty-field-wide loyalty-checkbox-field"><span>Allow Loyalty with Coupons?</span><span className="loyalty-checkbox-control"><input type="checkbox" name="allow_with_coupons" checked={settings.allow_with_coupons} onChange={updateField} /> Enable</span><small>If enabled, customers can still earn loyalty points when coupons or discounts are used.</small></label>
            </div>
          </section>
          <div className="loyalty-form-actions"><SecondaryButton type="button" onClick={reset}>Reset</SecondaryButton><PrimaryButton type="submit">Save Settings</PrimaryButton></div>
            </form>
          )}
        </>
      )}
    </main>
  );
}

function NumberField({ label, name, value, onChange, help, disabled = false, monetary = false }) {
  const FieldInput = monetary ? MoneyInput : "input";
  return <label className={`loyalty-field${disabled ? " is-disabled" : ""}`}><span>{label} <b>*</b></span><FieldInput type="number" min="0" step={monetary ? "0.01" : "1"} name={name} value={value} onChange={onChange} required disabled={disabled} /><small>{help}</small></label>;
}

function DetailField({ label, value }) {
  return <div><dt>{label}</dt><dd>{value ?? "—"}</dd></div>;
}

function CustomerRow({ customer, onView }) {
  return <tr>
    <td>{customer.name || "—"}</td>
    <td>{customer.contact || "—"}</td>
    <td>{customer.credited ?? "—"}</td>
    <td>{customer.redeemed ?? "—"}</td>
    <td>{customer.expired ?? "—"}</td>
    <td>{customer.available ?? "—"}</td>
    <td>{formatLoyaltyTimestamp(customer.last_updated)}</td>
    <td><ListActions onView={onView} viewLabel={`View loyalty details for ${customer.name || customer.contact || "customer"}`} /></td>
  </tr>;
}
