import { isUuid, normalizeStoreForConfiguration } from "../api/storeDetails";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { NavLink, useLocation, useNavigate, useParams } from "react-router-dom";

import { getMerchant } from "../api/merchants";
import { getStoreCoupons } from "../api/storeCoupons";
import AddStore from "./AddStore";
import { getActiveSubscriptions, extractActiveSubscription } from "../api/subscriptions_stores";

import PosConfiguration from "./pos/PosConfiguration";
import Zones from "./pos/restaurant/Zones";
import Tables from "./pos/restaurant/Tables";
import Products from "./Products";
import MenuManagement from "./MenuManagement";
import Coupons from "./Coupons";
import Discounts from "./Discounts";
import Orders from "./Orders";
import StoreCustomers from "./StoreCustomers";
import FastKeys from "./FastKeys";
import StoreCategories from "./StoreCategories";
import StoreTags from "./StoreTags";
import StoreAttributes from "./StoreAttributes";
import StoreShifts from "./StoreShifts"; 
import SafeDrops from "./SafeDrops";
import StorePaymentRecords from "./StorePaymentRecords";
import VendorPayments from "./VendorPayments";
import MerchantVendors from "./MerchantVendors";
import EmployeeAttendance, { AttendanceDetails } from "./EmployeeAttendance";

import { api, ApiError, pendingStoreRead } from "../api/http";
import { endpoints } from "../api/endpoints";
import { getPosCurrencyTax } from "./pos/currency-tax/api";
import { getCurrencySymbol } from "../utils/currency";
import { formatPhoneDisplay } from "../utils/formatPhoneDisplay";


import {
  fetchWordpressConnector,
  getWordpressConnector,
  saveWordpressConnector,
  syncWordpressAttributes,
  syncWordpressCategories,
  syncWordpressDiscounts,
  syncWordpressProducts,
  syncWordpressTags,
} from "../api/storeConnector";


/* =========================================================
   SIDEBAR GROUPS
   ========================================================= */

const navGroups = [
  {
    id: "store-setup",
    label: "Store Overview",
    items: [
      ["details", "bi-shop", "Store Details"],
      ["subscription", "bi-credit-card", "Subscription"],
    ],
  },
  {
    id: "access",
    label: "Access & Permissions",
    items: [
      ["features", "bi-grid", "Features"],
      ["roles", "bi-shield-check", "Roles & Permissions"],
    ],
  },

  {
    id: "configurations",
    label: "Configuration",
    collapsible: true,
    items: [
      ["overview", "bi-globe", "Website Connection"],
      ["pos", "bi-phone", "POS Configuration"],
    ],
  },

  {
    id: "people",
    label: "Users",
    items: [
      ["users", "bi-people", "Employees"],
      ["customers", "bi-person-lines-fill", "Customers"],
      ["vendors", "bi-truck", "Vendors"],
    ],
  },

  {
    id: "catalog",
    label: "Catalog",
    items: [
      ["menu", "bi-journal-richtext", "Menu Management"],
      ["modifiers", "bi-sliders", "Add-ons & Modifiers"],
      ["categories", "bi-tags", "Categories"],
      ["tags", "bi-hash", "Tags"],
      ["attributes", "bi-sliders", "Attributes"],
      ["products", "bi-box-seam", "Products"],
      ["fastkeys", "bi-key-fill", "Fast Keys"],
    ],
  },
  {
    id: "restaurant",
    label: "Table Management",
    items: [
      ["zones", "bi-grid-3x3-gap", "Zones"],
      ["tables", "bi-table", "Tables"],
    ],
    restaurantOnly: true,
  },

  {
    id: "sales",
    label: "Sales & Payments",
    items: [
      ["orders", "bi-receipt", "Orders"],
      ["paymentrecords", "bi-credit-card", "Payment History"],
      ["vendorhistory", "bi-clock-history", "Vendor History"],
    ],
  },

  {
    id: "promotions",
    label: "Promotions",
    items: [
      ["coupons", "bi-ticket-perforated", "Coupons"],
      ["discounts", "bi-percent", "Discounts"],
    ],
  },

  {
    id: "operations",
    label: "Store Operations",
    items: [
      ["shifts", "bi-clock-history", "Shift Management"],
      ["attendance", "bi-calendar-check", "Employee Attendance"],
      ["safedrops", "bi-safe", "Safe Drops"],
    ],
  },
];

function isRestaurantStore(store) {
  const candidates = [store?.storeTypeName, store?.store_type_name, store?.storeTypeCode, store?.store_type_code,
    store?.type?.name, store?.type?.code, store?.storeType?.name, store?.storeType?.code, store?.storeType?.title, store?.storeType?.label,
    store?.store_type?.name, store?.store_type?.code, store?.store_type?.title, store?.store_type?.label,
    typeof store?.storeType === "string" ? store.storeType : "", typeof store?.store_type === "string" ? store.store_type : "", typeof store?.type === "string" ? store.type : ""];
  return candidates.some((value) => /\brestaurants?\b/i.test(String(value || "").replace(/[_-]+/g, " ")));
}

const sectionIntro = {
  features: ["Features", "Review the features available to this store and update its access when needed."],
  roles: ["Roles & Permissions", "Manage the roles and permissions that control access to this store."],
  users: ["Employees", "Manage employee assignments, store roles, and login access."],
  attendance: ["Employee Attendance", "Review attendance records and working hours for this store."],
  customers: ["Customers", "Browse customer profiles and activity associated with this store."],
  vendors: ["Vendors", "Manage the vendors that supply this store."],
  overview: ["Website Connection", "Manage the store website connection and sync catalog data."],
  pos: ["POS Configuration", "Configure point of sale settings used by this store."],
  categories: ["Categories", "Organize the product categories available at this store."],
  tags: ["Tags", "Manage the tags used to organize products at this store."],
  attributes: ["Attributes", "Manage product attributes and their available terms."],
  menu: ["Menu Management", "Manage the items and availability shown to dine-in and online order customers."],
  modifiers: ["Add-ons & Modifiers", "Configure item options and choose which menu items can use them."],
  products: ["Products", "Manage the products listed in this store's catalog."],
  fastkeys: ["Fast Keys", "Configure quick access keys used by the store's point of sale."],
  orders: ["Orders", "Review and manage orders placed through this store."],
  paymentrecords: ["Payment History", "Review payment transactions recorded for this store."],
  vendorhistory: ["Vendor History", "Review payment history for this store's vendors."],
  coupons: ["Coupons", "Create and manage coupon offers available at this store."],
  discounts: ["Discounts", "Manage the discount offers applied to this store's catalog."],
  shifts: ["Shift Management", "Set up and review employee shifts for this store."],
  safedrops: ["Safe Drops", "Review and manage safe drop records for this store."],
};

// These embedded pages already render their own page heading and description.
const sectionsWithPageHeading = new Set([
  "features", "roles", "users", "attendance", "customers", "vendors",
  "overview", "pos", "categories", "tags", "attributes", "products", "menu", "modifiers", "fastkeys", "zones", "tables", "vendorhistory",
  "paymentrecords", "coupons", "discounts", "shifts", "safedrops", "orders",
]);

/* =========================================================
   STORE CONFIGURATION
   ========================================================= */

function StoreOverviewCardHeading({ title, subtitle }) {
  return <div className="store-overview-card-heading">
    <h2>{title}</h2>
    <p>{subtitle}</p>
  </div>;
}

function SummaryFields({ title, subtitle, items }) {
  return <section className="store-overview-card">
    <StoreOverviewCardHeading title={title} subtitle={subtitle} />
    <dl>{items.map(([label, value]) => <div key={label}>
      <dt>{label}</dt><dd>{value == null || value === "" ? "—" : value}</dd>
    </div>)}</dl>
  </section>;
}

function StoreDetailsSummary({ store, merchant }) {
  const address = typeof store.address === "object" && store.address ? store.address : {};
  const hours = store.hours || store.onboardingSetup?.hours || [];
  return <>
    <SummaryFields title="Store Details" subtitle="Basic information about this store." items={[
      ["Store Name", store.name], ["Store Code", store.storeCode || store.id],
      ["Merchant", merchant?.name || store.merchantName],
      ["Store Type", store.storeTypeName || (typeof store.type === "object" ? store.type.name || store.type.storeTypeName || store.type.code : store.type)],
      ["Status", store.status], ["Currency", store.currency ? `${store.currency} (${store.currencySymbol || getCurrencySymbol(store.currency)})` : "—"],
    ]} />
    <SummaryFields title="Contact & Location" subtitle="Contact details and the store's physical location." items={[
      ["Phone", formatPhoneDisplay(store.phone, store.country || address.country)], ["Email", store.email || store.storeEmail], ["Website", store.url],
      ["Country", store.country || address.country], ["State / Province", store.state || address.state],
      ["City", store.city || address.city],
      ["Address", store.addressLine1 || address.street || address.addressLine1 || (typeof store.address === "string" ? store.address : "")],
      ["Address Line 2", store.addressLine2 || address.addressLine2],
      ["Zip / Postal Code", store.zip || store.postalCode || address.zipCode || address.postalCode],
    ]} />
    <section className="store-overview-card">
      <StoreOverviewCardHeading title="Operating Hours" subtitle="View the store's weekly opening times and shifts." />
      <div className="store-overview-table"><table>
        <thead><tr>{["Day", "Status", "Open", "Close", "Shifts"].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{Array.isArray(hours) && hours.length ? hours.map((row, index) => <tr key={row.day || index}>
          <td>{row.day || "—"}</td><td>{row.status || "—"}</td><td>{row.open || "—"}</td><td>{row.close || "—"}</td><td>{row.shifts ?? "—"}</td>
        </tr>) : <tr><td colSpan={5}>No operating hours saved.</td></tr>}</tbody>
      </table></div>
    </section>
  </>;
}

function StoreSubscriptionSummary({ merchantId }) {
  const [subscription, setSubscription] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(""); setSubscription(null);
    async function load() {
      try {
        if (!merchantId) throw new Error("Merchant information is unavailable for this store.");
        const result = await pendingStoreRead(`merchant-active-subscriptions:${merchantId}`, () => getActiveSubscriptions(merchantId));
        if (active) setSubscription(extractActiveSubscription(result));
      } catch (err) {
        if (active) setError(err.message || "Unable to load subscription.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [merchantId, attempt]);
  if (loading) return <p role="status">Loading subscription…</p>;
  if (error) return <div className="alert alert-danger" role="alert">{error} <button type="button" className="btn btn-secondary" onClick={() => setAttempt(value => value + 1)}>Retry</button></div>;
  if (!subscription) return <section className="store-overview-card">
    <StoreOverviewCardHeading title="Subscription" subtitle="Plan and billing details for this store." />
    <p className="store-overview-empty">No active subscription found.</p>
  </section>;
  const plan = subscription.plan || subscription.subscriptionPlan || {};
  return <SummaryFields title="Subscription" subtitle="Plan and billing details for this store." items={[
    ["Plan", subscription.planName || plan.name || (typeof plan === "string" ? plan : "")],
    ["Status", subscription.status], ["Billing Cycle", subscription.billingCycle || subscription.billing_cycle || subscription.billingPeriod || subscription.billing_period || plan.billingCycle || plan.billing_cycle],
    ["Price", subscription.price ?? subscription.amount ?? plan.price], ["Currency", subscription.currency || plan.currency],
    ["Start Date", subscription.startDate || subscription.start_date || subscription.startsAt || subscription.starts_at || subscription.currentPeriodStart || subscription.current_period_start || subscription.periodStart || subscription.period_start],
    ["End Date", subscription.renewalDate || subscription.renewal_date || subscription.endDate || subscription.end_date || subscription.expiresAt || subscription.expires_at || subscription.currentPeriodEnd || subscription.current_period_end || subscription.periodEnd || subscription.period_end],
    ["Store Limit", subscription.storeLimit ?? subscription.locationLimit ?? plan.includedStores ?? plan.included_stores],
  ]} />;
}

function StoreCouponOverview({ merchantId, storeId }) {
  const [coupons, setCoupons] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    getStoreCoupons(merchantId, storeId)
      .then((rows) => { if (active) setCoupons(rows); })
      .catch((failure) => { if (active) setError(failure.message || "Unable to load coupons."); });
    return () => { active = false; };
  }, [merchantId, storeId]);
  const activeCoupons = coupons.filter((coupon) => {
    const expiry = coupon.date_expires || coupon.expiryDate || coupon.expiry_date;
    const used = Number(coupon.usage_count ?? coupon.usedCount ?? coupon.used_count ?? 0);
    const limit = Number(coupon.usage_limit ?? coupon.usageLimit ?? 0);
    return (!expiry || new Date(expiry) >= new Date()) && !(limit > 0 && used >= limit) &&
      ["active", "enabled", ""].includes(String(coupon.status || "active").toLowerCase());
  });
}

export default function StoreConfiguration() {
  const {
    merchantId,
    storeId,
    section = "details",
  } = useParams();

  const nav = useNavigate();
  const location = useLocation();
  const [editingSection, setEditingSection] = useState(false);
  const [revision, setRevision] = useState(0);
  const [attendanceDetailRecord, setAttendanceDetailRecord] = useState(null);
  useEffect(() => {
    setEditingSection(false);
    setAttendanceDetailRecord(null);
  }, [section, storeId]);

  /* =======================================================
     STORE STATE
     ======================================================= */

  const [merchant, setMerchant] = useState(null);
  const [storeResponse, setStoreResponse] = useState(null);
  const [store, setStore] = useState(null);
  const updateStoreCurrency = (currency, currencySymbol = getCurrencySymbol(currency)) => {
    if (currency) setStore((current) => current ? { ...current, currency, currencySymbol } : current);
  };

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  /* =======================================================
     WORDPRESS CONNECTION STATE
     ======================================================= */

  const [siteUrl, setSiteUrl] = useState("");
  const [jwtToken, setJwtToken] = useState("");
  const [showToken, setShowToken] = useState(false);

  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState(null);

  const [message, setMessage] = useState("");
  const [connected, setConnected] = useState(false);
  const [jwtConfigured, setJwtConfigured] = useState(false);

  /* =======================================================
     SIDEBAR GROUP STATE
     ======================================================= */

  const restaurantStore = isRestaurantStore(store);
  const visibleNavGroups = useMemo(() => {
    return navGroups
      .filter((group) => !group.restaurantOnly || restaurantStore)
      .map((group) => ({ ...group, items: group.items.filter(([id]) => !(restaurantStore && ["fastkeys", "safedrops"].includes(id)) && !(["menu", "modifiers"].includes(id) && !restaurantStore)) }))
      .filter((group) => group.items.length > 0);
  }, [restaurantStore]);

  const activeGroupId = useMemo(() => {
    return (
      visibleNavGroups.find((group) =>
        group.items.some(([id]) => id === section)
      )?.id || "store-setup"
    );
  }, [section, visibleNavGroups]);
  const [openGroups, setOpenGroups] = useState(() => new Set([activeGroupId]));

  /* Keep the active section's group open and collapse other groups. */
  useLayoutEffect(() => {
    setOpenGroups(new Set([activeGroupId]));
  }, [activeGroupId]);

  /* =======================================================
     BASE PATH
     ======================================================= */

  const basePath = merchantId
    ? `/merchants/${merchantId}/stores/${storeId}/configuration`
    : `/stores/${storeId}/configuration`;

  useEffect(() => {
    if (restaurantStore && section === "fastkeys") nav(`${basePath}/products`, { replace: true });
    if (restaurantStore && section === "safedrops") nav(`${basePath}/shifts`, { replace: true });
    if (!loading && store && !restaurantStore && ["zones", "tables"].includes(section)) nav(`${basePath}/pos`, { replace: true });
  }, [basePath, loading, nav, restaurantStore, section, store]);

  /* =======================================================
     LOAD STORE
     ======================================================= */

  useEffect(() => {
    let cancelled = false;

    async function loadStore() {
      setLoading(true);
      setError("");

      try {
        const response = await pendingStoreRead(`store:${storeId}`, () => api.get(endpoints.store(encodeURIComponent(storeId))));
        const raw = response?.store || response?.data?.store || response?.data || response;
        if (!raw || typeof raw !== "object" || ![raw.id,raw.storeId,raw.storeID,raw.storeName,raw.name].some(Boolean)) throw new Error("Store not found.");
        const found = normalizeStoreForConfiguration(raw);
        found.uuid = [raw.id, raw._id, raw.storeUUID, raw.storeUuid, raw.store_uuid, raw.uuid, raw.storeId, raw.storeID]
          .find(isUuid) || "";
        const owner = found.merchantId || found.merchant_id || found.merchant?.id || found.merchant_uuid || merchantId;
        const hasMerchantName = Boolean(found.merchantName || found.merchant?.name);
        const result = owner && !hasMerchantName
          ? await pendingStoreRead(`merchant:${owner}`, () => getMerchant(owner)).catch(() => null)
          : null;
        if (!cancelled) { setStoreResponse(raw); setStore(found); setMerchant(result?.merchant || {name:found.merchantName || found.merchant?.name || "",id:owner}); }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Unable to load this store."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadStore();

    return () => {
      cancelled = true;
    };
  }, [merchantId, storeId, revision]);

  useEffect(() => {
    if (!store?.uuid) return undefined;
    let active = true;
    getPosCurrencyTax(store.uuid)
      .then((settings) => {
        if (active && settings?.currency) {
          updateStoreCurrency(settings.currency, settings.currencySymbol || getCurrencySymbol(settings.currency));
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [store?.uuid]);

  /* =======================================================
     LOAD WORDPRESS CONNECTOR
     ======================================================= */

  useEffect(() => {
    let cancelled = false;

    async function loadConnector() {
      /*
       * Load saved connector information from the store record.
       */
      try {
        const saved = await pendingStoreRead(`connector:${storeId}:${merchantId}`, () => fetchWordpressConnector(storeId, merchantId));

        if (saved && !cancelled) {
          setSiteUrl(saved.siteUrl || "");
          setJwtToken(saved.jwtToken || "");
          setConnected(Boolean(saved.connected));
          setJwtConfigured(Boolean(saved.wordpressJwtConfigured || saved.jwtToken));

          if (saved.lastTestMessage) {
            setMessage(saved.lastTestMessage);
          }
        }
      } catch (err) {
        console.warn(
          "Could not load saved WordPress connector:",
          err
        );
      }
    }

    if (storeId && section === "overview") {
      loadConnector();
    }

    return () => {
      cancelled = true;
    };
  }, [merchantId, storeId, section]);

  /* =======================================================
     SET WEBSITE URL FROM STORE
     ======================================================= */

  useEffect(() => {
    if (!siteUrl && store?.url) {
      setSiteUrl(store.url);
    }
  }, [store, siteUrl]);

  /* =======================================================
     SAVE WORDPRESS CONNECTION
     ======================================================= */

  const restoreConnection = () => {
    const saved = getWordpressConnector(storeId);
    setSiteUrl(saved?.siteUrl || store?.url || "");
    setJwtToken(saved?.jwtToken || "");
    setConnected(Boolean(saved?.connected));
    setJwtConfigured(Boolean(saved?.wordpressJwtConfigured || saved?.jwtToken));
    setMessage("");
    setShowToken(false);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (!editingSection || saving || syncing) return;

    if (!siteUrl.trim() || !jwtToken.trim()) {
      setMessage(
        "Enter the WordPress site URL and JWT token."
      );
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      const saved = await saveWordpressConnector(
        storeId,
        merchantId,
        {
          siteUrl,
          jwtToken,
          connected,
        }
      );

      setConnected(Boolean(saved?.connected));
      setJwtConfigured(Boolean(saved?.wordpressJwtConfigured || saved?.jwtToken));
      setMessage(
        saved?.lastTestMessage ||
          (saved?.syncedToApi
            ? "WordPress JWT saved for this store."
            : "WordPress JWT saved for this store on this browser.")
      );
      setEditingSection(false);
      setShowToken(false);
    } catch (err) {
      setMessage(
        err?.message ||
          "Unable to save the WordPress token."
      );
    } finally {
      setSaving(false);
    }
  };

  /* =======================================================
     TEST WORDPRESS CONNECTION
     ======================================================= */

  const runSyncSteps = async (steps, doneMessage) => {
    if (syncing || saving || !connected) return;
    setSyncing(true);
    setMessage("");
    try {
      for (let index = 0; index < steps.length; index += 1) {
        const [label, action] = steps[index];
        setSyncProgress({
          label,
          percent: Math.round((index / steps.length) * 100),
        });
        await action(storeId);
      }
      setSyncProgress({ label: "Sync complete", percent: 100 });
      setMessage(doneMessage);
    } catch (err) {
      setMessage(err?.message || "Unable to sync WordPress data.");
      setSyncProgress(null);
    } finally {
      setSyncing(false);
    }
  };

  const handleSyncProducts = () => runSyncSteps(
    [["Syncing Products", syncWordpressProducts]],
    "Products synced.",
  );

  const handleSyncCategories = () => runSyncSteps(
    [
      ["Syncing Categories", syncWordpressCategories],
      ["Syncing Attributes", syncWordpressAttributes],
      ["Syncing Tags", syncWordpressTags],
    ],
    "Categories, attributes, and tags synced.",
  );

  const handleSyncDiscounts = async () => {
    if (syncing || saving || !connected) return;
    setSyncing(true);
    setMessage("");
    setSyncProgress({ label: "Syncing Discounts", percent: 0 });
    try {
      const response = await syncWordpressDiscounts(storeId);
      if (response?.success === false || ["error", "failed"].includes(String(response?.status || "").toLowerCase())) {
        throw new Error(response.message || "Unable to sync discounts.");
      }
      setSyncProgress({ label: "Sync complete", percent: 100 });
      setMessage(response?.message || "Discounts synced successfully.");
    } catch (err) {
      setMessage(err?.message || "Unable to sync discounts.");
      setSyncProgress(null);
    } finally {
      setSyncing(false);
    }
  };

  /* =======================================================
     BACK TO STORES
     ======================================================= */

  const backToStores = () => {
    if (merchantId) {
      nav("/merchants", { replace: true });
      return;
    }
    if (location.state?.returnTo) {
      nav(location.state.returnTo);
      return;
    }
    nav("/stores");
  };

  const statusClass = useMemo(
    () =>
      (store?.status || "active")
        .toLowerCase()
        .replace(/\s+/g, "-"),
    [store]
  );

  const isWebsiteConnection = section === "overview" || location.pathname.endsWith("/overview");
  const headerStatusText = isWebsiteConnection
    ? "Website Connected"
    : store?.status || "Active";
  const headerStatusClass = isWebsiteConnection
    ? "active"
    : statusClass;

  const displayStoreCode = store?.storeCode || (String(store?.id || "").startsWith("STR-") ? store.id : "");
  const displayStoreName = store?.name && !isUuid(store.name)
    ? store.name
    : displayStoreCode || "Store";

  /* =======================================================
     RENDER
     ======================================================= */

  return (
    <div className="page-content store-workspace-page">

      {/* ===================================================
          BREADCRUMB
          =================================================== */}

      <header className="breadcrumb-area store-workspace-topbar">

        {section === "attendance" && attendanceDetailRecord ? <>
          <button className="link-button" onClick={backToStores}><i className="bi bi-arrow-left" />Stores</button>
          <span>/</span><span>Store Details &amp; Configuration</span><span>/</span><span>Employee Attendance</span><span>/</span><strong>View Details</strong>
        </> : <>
          <button className="link-button" onClick={backToStores}><i className="bi bi-arrow-left" />Stores</button>
        </>}

      </header>

      {/* ===================================================
          LOADING
          =================================================== */}

      {loading ? (
        <section className="store-workspace-card">
          Loading store...
        </section>
      ) : error ? (
        <section className="store-workspace-card">
          {error}
        </section>
      ) : (
        <>
          {/* ===============================================
              STORE HEADER
              =============================================== */}

          {/* ===============================================
              WORKSPACE
              =============================================== */}

          <div className="store-workspace">

            {/* =============================================
                SIDEBAR
                ============================================= */}

            <aside className="store-subnav">

              {visibleNavGroups.map((group) => {

                const isCollapsible = group.collapsible !== false;
                const isActive = group.items.some(([id]) => id === section);
                const isOpen =
                  !isCollapsible || openGroups.has(group.id);

                return (
                  <div
                    className={`store-subnav-group ${
                      isOpen ? "open" : ""
                    } ${!isCollapsible ? "store-subnav-group-direct" : ""}`}
                    key={group.id}
                  >

                    {/* GROUP HEADER */}

                    {isCollapsible && <button
                      type="button"
                      className={`store-subnav-group-header ${
                        isOpen ? "open" : ""
                      } ${isActive ? "active" : ""}`}
                      onClick={() => setOpenGroups((current) => {
                        return current.has(group.id)
                          ? new Set()
                          : new Set([group.id]);
                      })}
                      aria-expanded={isOpen}
                    >

                      <span>
                        {group.label}
                      </span>

                      <i
                        className={`bi ${
                          isOpen
                            ? "bi-chevron-up"
                            : "bi-chevron-down"
                        }`}
                      />

                    </button>}

                    {/* GROUP ITEMS */}

                    {isOpen && (
                      <div className="store-subnav-group-items">

                        {group.items.map(
                          ([id, icon, label]) => (
                            <NavLink
                              key={id}
                              to={`${basePath}/${id}`}
                              end
                              className={`store-subnav-item ${
                                section === id
                                  ? "active"
                                  : ""
                              }`}
                            >

                              <i
                                className={`bi ${icon}`}
                              />

                              <span>
                                {label}
                              </span>

                            </NavLink>
                          )
                        )}

                      </div>
                    )}

                  </div>
                );
              })}

            </aside>

            {/* =============================================
                MAIN CONTENT
                ============================================= */}

            <section className="store-workspace-main">
              <div className="store-workspace-header">

                <div>

                  <h1>
                    {displayStoreName}
                  </h1>

                  <p>
                    {displayStoreCode || "Store ID unavailable"}

                    {merchant?.name
                      ? ` • ${merchant.name}`
                      : ""}
                  </p>

                </div>

                <span
                  className={`store-status ${headerStatusClass}`}
                >
                  {headerStatusText}


                </span>

              </div>

              {/* ===========================================
                  STORE OVERVIEW & SETUP
                  =========================================== */}

              <div className="store-workspace-card">
              {sectionIntro[section] && !sectionsWithPageHeading.has(section) && <header className="store-section-intro">
                <h2>{sectionIntro[section][0]}</h2>
                <p>{sectionIntro[section][1]}</p>
              </header>}
              {section === "attendance" && attendanceDetailRecord ? (
                <AttendanceDetails record={attendanceDetailRecord} store={store} onBack={() => setAttendanceDetailRecord(null)} />
              ) : section === "details" ? (
                <StoreDetailsSummary store={store} merchant={merchant} />
              ) : section === "subscription" ? (
                <StoreSubscriptionSummary merchantId={merchantId || store.merchantId || merchant?.id} />
              ) : ["features", "roles", "users"].includes(section) ? (
                <div>
                  <AddStore existingStore={storeResponse} merchantContext={merchant} key={section + ":" + revision + ":" + editingSection} embeddedStep={{features:2,roles:3,users:4}[section]} readOnly={!editingSection} onEdit={() => setEditingSection(true)} onDone={() => {setEditingSection(false);setRevision(v => v + 1);}} />
                </div>
              ) : section === "overview" ? (
                <>
                <div className="store-panel">
                  <div className="store-panel-heading">
                    <div><h2>Website Connection</h2><p>{editingSection ? "Update the website URL and JWT token for this store." : "View the saved JWT connection status."}</p></div>
                    <div className="store-panel-actions">
                      {connected && <>
                        <button type="button" className="sf-outline" onClick={handleSyncCategories} disabled={syncing || saving}>Sync Category</button>
                        <button type="button" className="sf-outline" onClick={handleSyncProducts} disabled={syncing || saving}>Sync Product</button>
                        <button type="button" className="sf-outline" onClick={handleSyncDiscounts} disabled={syncing || saving}>Sync Discount</button>
                      </>}
                      {!editingSection && <button type="button" className="store-config-btn" onClick={() => {restoreConnection();setEditingSection(true);}}><i className="bi bi-pencil" aria-hidden="true" /> Edit</button>}
                    </div>
                  </div>
                  {!editingSection ? (
                    <SummaryFields title="Website Connection" items={[
                      ["Connection Status", <span className={`connection-pill ${connected ? "connected" : "not-connected"}`}>{connected ? "Connected" : "Not connected"}</span>],
                      ["Website URL", siteUrl],
                      ["JWT Token", jwtConfigured || jwtToken ? "Configured" : "Not configured"],
                    ]} />
                  ) : (
                    <form className="store-connection-section" onSubmit={handleSave}>
                      <fieldset disabled={saving || syncing} style={{border:0,padding:0,margin:0,minWidth:0}}>
                        <label className="store-field">WordPress Site URL
                          <input type="url" placeholder="https://your-store.com" value={siteUrl} onChange={event => setSiteUrl(event.target.value)} required />
                        </label>
                        <label className="store-field">WordPress JWT Token
                          <div className="token-input">
                            <textarea rows={5} placeholder="Paste the JWT generated by WordPress" value={jwtToken} onChange={event => setJwtToken(event.target.value)} required spellCheck={false} style={{WebkitTextSecurity:showToken ? "none" : "disc"}} />
                          </div>
                        </label>
                        <div className="store-form-actions">
                          <button type="button" className="sf-outline" onClick={() => {restoreConnection();setEditingSection(false);}}>Cancel</button>
                          <button type="submit" className="store-config-btn">{saving ? "Saving…" : "Update Changes"}</button>
                        </div>
                      </fieldset>
                    </form>
                  )}
                  {syncProgress && <div className="store-sync-progress" role="status">
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                      <span>{syncProgress.label}</span>
                      <span>{syncProgress.percent}%</span>
                    </div>
                    <progress max={100} value={syncProgress.percent} style={{ width: "100%" }} />
                  </div>}
                  {message && <div className="store-message info" role="status">{message}</div>}
                </div>
                <StoreCouponOverview merchantId={merchant?.id || merchant?.merchantId || merchant?.merchant_id || store?.merchantId || store?.merchant_id || store?.merchant?.id || merchantId} storeId={store?.uuid || storeId} />
                </>

              ) : section === "pos" ? (

                <PosConfiguration
                  key={store?.uuid || storeId}
                  merchantId={merchant?.id || merchant?.merchantId || merchant?.merchant_id || store?.merchantId || store?.merchant_id || store?.merchant?.id || merchantId}
                  storeId={store?.uuid || ""}
                  store={store}
                  onCurrencyChange={updateStoreCurrency}
                  embedded
                />

              ) : section === "zones" ? (

                <Zones />

              ) : section === "tables" ? (

                <Tables />

              /* ===========================================
                 EMPLOYEES
                 =========================================== */

              ) : section === "menu" ? (

                <MenuManagement
                  merchantId={merchantId}
                  storeId={storeId}
                  store={store}
                />

              ) : section === "modifiers" ? (

                <Products
                  merchantId={merchantId}
                  storeId={storeId}
                  store={store}
                  menuManagement
                  menuManagementView="modifiers"
                  embedded
                />

              ) : section === "products" ? (

                <Products
                  merchantId={merchantId}
                  storeId={storeId}
                  store={store}
                  embedded
                />

              /* ===========================================
                 CATEGORIES
                 =========================================== */

              ) : section === "categories" ? (

                <StoreCategories
                  key={section}
                  merchantId={merchantId}
                  storeId={storeId}
                  store={store}
                  embedded
                />

              ) : section === "tags" ? (

                <StoreTags key={section} merchantId={merchantId} storeId={storeId} store={store} embedded />

              ) : section === "attributes" ? (

                <StoreAttributes key={section} merchantId={merchantId} storeId={storeId} store={store} embedded />

              /* ===========================================
                 VENDORS
                 =========================================== */

              ) : section === "vendors" ? (

                <MerchantVendors
                  storeId={store?.uuid || storeId}
                  store={store}
                  merchantId={merchant?.id || merchant?.merchantId || merchant?.merchant_id || store?.merchantId || store?.merchant_id || store?.merchant?.id || merchantId}
                  currency={store?.currency}
                  currencySymbol={store?.currencySymbol}
                />

              ) : section === "vendorhistory" ? (

                <VendorPayments
                  key={section}
                  viewMode="payments"
                  merchantId={merchantId}
                  storeId={storeId}
                  store={store}
                  embedded
                />

              /* ===========================================
                 COUPONS
                 =========================================== */

              ) : section === "coupons" ? (

                <Coupons
                  merchantId={merchantId}
                  storeId={storeId}
                  store={store}
                  embedded
                />

              ) : section === "discounts" ? (

                <Discounts
                  merchantId={merchantId}
                  storeId={storeId}
                  store={store}
                  embedded
                />

              /* ===========================================
                 ORDERS
                 =========================================== */

              ) : section === "orders" ? (

                <Orders
                  merchantId={merchantId || merchant?.id || store?.merchantId || store?.merchant_id || store?.merchant?.id}
                  storeId={storeId}
                  store={store}
                  embedded
                />

              /* ===========================================
                 FAST KEYS
                 =========================================== */

              ) : section === "fastkeys" ? (

                <FastKeys />

              /* ===========================================
                 SHIFT MANAGEMENT
                 =========================================== */

              ) : section === "shifts" ? (

                <StoreShifts
                  merchantId={merchantId || store?.merchantId || store?.merchant_id || merchant?.id}
                  storeId={storeId}
                  store={store}
                  embedded
                />

              ) : section === "safedrops" ? (

                <SafeDrops
                  merchantId={merchantId}
                  storeId={storeId}
                  store={store}
                />

              ) : section === "attendance" ? (

                <EmployeeAttendance store={store} embedded onViewRecord={setAttendanceDetailRecord} />

              /* ===========================================
                 PAYMENT RECORDS
                 =========================================== */

              ) : section === "paymentrecords" ? (

                <StorePaymentRecords
                  merchantId={merchantId || merchant?.id || store?.merchantId || store?.merchant_id || store?.merchant?.id}
                  storeId={storeId}
                  store={store}
                  embedded
                />

              /* ===========================================
                 CUSTOMERS
                 =========================================== */

              ) : section === "customers" ? (

                <StoreCustomers
                  merchantId={merchantId}
                  storeId={storeId}
                  store={store}
                  embedded
                />

              /* ===========================================
                 FALLBACK
                 =========================================== */

              ) : (

                <div className="store-panel">

                  <h2>
                    Store Configuration
                  </h2>

                  <p>
                    Select a configuration
                    section from the sidebar.
                  </p>

                </div>

              )}

              </div>
            </section>

          </div>
        </>
      )}
    </div>
  );
}
