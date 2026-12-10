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
import ModifierManagement from "./ModifierManagement";
import MenuManagement from "./MenuManagement";
import Coupons from "./Coupons";
import Discounts from "./Discounts";
import DynamicPricing from "./DynamicPricing";
import Orders from "./Orders";
import StoreCustomers from "./StoreCustomers";
import FastKeys from "./FastKeys";
import StoreCategories from "./StoreCategories";
import StoreTags from "./StoreTags";
import StoreAttributes from "./StoreAttributes";
import MediaLibrary from "./MediaLibrary";
import StoreShifts from "./StoreShifts"; 
import SafeDrops from "./SafeDrops";
import VoidItems from "./VoidItems";
import StorePaymentRecords from "./StorePaymentRecords";
import Tickets from "./Tickets";
import VendorPayments from "./VendorPayments";
import MerchantVendors from "./MerchantVendors";
import EmployeeAttendance, { AttendanceDetails } from "./EmployeeAttendance";
import Reports from "./Reports";

import { api, ApiError, pendingStoreRead } from "../api/http";
import { endpoints } from "../api/endpoints";
import { getCurrencySymbol } from "../utils/currency";
import { formatPhoneDisplay } from "../utils/formatPhoneDisplay";
import { isGroceryStore } from "../utils/storeType";
import { getStoreType } from "../api/storeTypes";


import {
  fetchWordpressConnector,
  getWordpressConnector,
  saveWordpressConnector,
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
      ["modifiers", "bi-sliders", "Modifiers"],
      ["categories", "bi-tags", "Categories"],
      ["tags", "bi-hash", "Tags"],
      ["attributes", "bi-sliders", "Attributes"],
      ["products", "bi-box-seam", "Products"],
      ["fastkeys", "bi-key-fill", "Fast Keys"],
      ["media", "bi-images", "Media"],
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
      ["reports", "bi-bar-chart-line", "Reports"],
      ["tickets", "bi-ticket-detailed", "Pay-Later"],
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
      ["dynamic-pricing", "bi-graph-up-arrow", "Dynamic Pricing"],
    ],
  },

  {
    id: "operations",
    label: "Store Operations",
    items: [
      ["shifts", "bi-clock-history", "Shift Management"],
      ["attendance", "bi-calendar-check", "Employee Attendance"],
      ["safedrops", "bi-safe", "Safe Drops"],
      ["voiditems", "bi-slash-circle", "Void Items"],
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

function isOrderOutFeatureEnabled(...sources) {
  const featureLists = sources.flatMap((source) => [
    source?.features,
    source?.enabledFeatures,
    source?.enabled_features,
    source?.storeType?.features,
    source?.store_type?.features,
    source?.type?.features,
    source?.storeTypeFeatures,
    source?.store_type_features,
    source?.onboardingSetup?.features,
    source?.onboarding_setup?.features,
  ]).filter(Array.isArray);
  return featureLists.flat().some((feature) => {
    const name = typeof feature === "string"
      ? feature
      : feature?.name || feature?.featureName || feature?.feature_name || feature?.featureLabel || feature?.feature_label || feature?.featureKey || feature?.feature_key || feature?.code || "";
    const disabled = feature && typeof feature === "object"
      && (feature.enabled === false || feature.isEnabled === false || feature.is_enabled === false || feature.active === false || feature.included === false || feature.selected === false || feature.isSelected === false || feature.is_selected === false);
    return !disabled && /order[\s_-]*out/i.test(String(name));
  });
}

const sectionIntro = {
  features: ["Features", "Review the features available to this store and update its access when needed."],
  roles: ["Roles & Permissions", "Manage the roles and permissions that control access to this store."],
  users: ["Employees", "Manage employee assignments, store roles, and login access."],
  attendance: ["Employee Attendance", "Review attendance records and working hours for this store."],
  customers: ["Customers", "Browse customer profiles and activity associated with this store."],
  vendors: ["Vendors", "Manage the vendors that supply this store."],
  overview: ["Website Connection", "Manage the website URL and authentication details for this store."],
  pos: ["POS Configuration", "Configure point of sale settings used by this store."],
  categories: ["Categories", "Organize the product categories available at this store."],
  tags: ["Tags", "Manage the tags used to organize products at this store."],
  attributes: ["Attributes", "Manage product attributes and their available terms."],
  menu: ["Menu Management", "Manage the items and availability shown to dine-in and online order customers."],
  modifiers: ["Add-ons & Modifiers", "Configure item options and choose which menu items can use them."],
  products: ["Products", "Manage the products listed in this store's catalog."],
  fastkeys: ["Fast Keys", "Configure quick access keys used by the store's point of sale."],
  media: ["Media", "Browse and upload images stored in this store's WordPress media library."],
  orders: ["Orders", "Review and manage orders placed through this store."],
  tickets: ["Tickets", "Review customers using Pay Later at this store."],
  paymentrecords: ["Payment History", "Review payment transactions recorded for this store."],
  vendorhistory: ["Vendor History", "Review payment history for this store's vendors."],
  coupons: ["Coupons", "Create and manage coupon offers available at this store."],
  discounts: ["Discounts", "Manage the discount offers applied to this store's catalog."],
  "dynamic-pricing": ["Dynamic Pricing", "Set time based prices for products and categories at this store."],
  shifts: ["Shift Management", "Set up and review employee shifts for this store."],
  safedrops: ["Safe Drops", "Review and manage safe drop records for this store."],
  voiditems: ["Void Items", "Review items voided from transactions at this store."],
};

// These embedded pages already render their own page heading and description.
const sectionsWithPageHeading = new Set([
  "features", "roles", "users", "attendance", "customers", "vendors", "media",
  "overview", "pos", "categories", "products", "fastkeys", "vendorhistory",
  "paymentrecords", "coupons", "discounts", "dynamic-pricing", "shifts", "safedrops", "voiditems", "orders", "tickets",
  "tags", "attributes", "menu", "modifiers", "zones", "tables", "reports",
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

function isMissingDetailValue(value) {
  return value == null || (typeof value === "string" && ["", "—", "–", "-"].includes(value.trim()));
}

function SummaryFields({ title, subtitle, items }) {
  return <section className="store-overview-card">
    <StoreOverviewCardHeading title={title} subtitle={subtitle} />
    <dl>{items.map(([label, value]) => <div key={label}>
      <dt>{label}</dt><dd>{isMissingDetailValue(value) ? "Not provided" : value}</dd>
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
    {!isRestaurantStore(store) && <section className="store-overview-card">
      <StoreOverviewCardHeading title="Operating Hours" subtitle="View the store's weekly opening times and shifts." />
      <div className="store-overview-table"><table>
        <thead><tr>{["Day", "Status", "Open", "Close", "Shifts"].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{Array.isArray(hours) && hours.length ? hours.map((row, index) => <tr key={row.day || index}>
          <td>{isMissingDetailValue(row.day) ? "Not provided" : row.day}</td><td>{isMissingDetailValue(row.status) ? "Not provided" : row.status}</td><td>{isMissingDetailValue(row.open) ? "Not provided" : row.open}</td><td>{isMissingDetailValue(row.close) ? "Not provided" : row.close}</td><td>{isMissingDetailValue(row.shifts) ? "Not provided" : row.shifts}</td>
        </tr>) : <tr><td colSpan={5}>No operating hours saved.</td></tr>}</tbody>
      </table></div>
    </section>}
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
        if (active) setSubscription(extractMerchantSubscription(result, merchantId));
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

function extractMerchantSubscription(response, merchantId) {
  const list = response?.subscriptions ?? response?.data?.subscriptions ?? response?.data?.data?.subscriptions;
  if (!Array.isArray(list)) return extractActiveSubscription(response);

  const target = String(merchantId || "").trim().toLowerCase();
  const matching = list.filter((item) => [
    item.merchant_uuid,
    item.merchantUuid,
    item.merchantId,
    item.merchant_id,
    item.merchantCode,
    item.merchant_code,
    item.merchant?.id,
    item.merchant?.uuid,
  ].some((value) => String(value || "").trim().toLowerCase() === target));

  return matching.find((item) => String(item.status || "").toUpperCase() === "ACTIVE") || matching[0] || null;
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

  const [message, setMessage] = useState("");
  const [connected, setConnected] = useState(false);
  const [jwtConfigured, setJwtConfigured] = useState(false);

  /* =======================================================
     SIDEBAR GROUP STATE
     ======================================================= */

  const restaurantStore = isRestaurantStore(store);
  const groceryStore = isGroceryStore(store);
  const showOrderOutOnboarding = restaurantStore && isOrderOutFeatureEnabled(storeResponse, store);
  const visibleNavGroups = useMemo(() => {
    return navGroups
      .filter((group) => !group.restaurantOnly || restaurantStore)
      .map((group) => ({ ...group, items: group.items.filter(([id]) => !(restaurantStore && ["fastkeys", "safedrops"].includes(id)) && !(["menu", "modifiers"].includes(id) && !restaurantStore) && !(id === "tickets" && !groceryStore)) }))
      .filter((group) => group.items.length > 0);
  }, [groceryStore, restaurantStore]);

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
    if (!loading && store && section === "tickets" && !groceryStore) nav(`${basePath}/orders`, { replace: true });
  }, [basePath, groceryStore, loading, nav, restaurantStore, section, store]);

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
        const rawStoreType = raw.storeType ?? raw.store_type ?? raw.type;
        const rawStoreTypeName = raw.storeTypeName || raw.store_type_name || rawStoreType?.name || rawStoreType?.storeTypeName || rawStoreType?.store_type_name;
        if (rawStoreTypeName) {
          found.storeTypeName = rawStoreTypeName;
          found.type = rawStoreTypeName;
        }
        const storeTypeId = [raw.storeTypeId, raw.store_type_id, rawStoreType?.id, rawStoreType?.storeTypeId, rawStoreType?.store_type_id, ...(typeof rawStoreType === "string" ? [rawStoreType] : [])].find(isUuid);
        found.uuid = [raw.id, raw._id, raw.storeUUID, raw.storeUuid, raw.store_uuid, raw.uuid, raw.storeId, raw.storeID]
          .find(isUuid) || "";
        const owner = found.merchantId || found.merchant_id || found.merchant?.id || found.merchant_uuid || merchantId;
        const hasMerchantName = Boolean(found.merchantName || found.merchant?.name);
        const [result, storeTypeDetails] = await Promise.all([
          owner &&
          !hasMerchantName &&
          !["users", "employees", "features", "roles"].includes(section)
            ? pendingStoreRead(`merchant:${owner}`, () => getMerchant(owner)).catch(() => null)
            : null,
          storeTypeId && !["features", "roles"].includes(section) ? getStoreType(storeTypeId).catch(() => null) : null,
        ]);
        if (storeTypeDetails?.name) {
          found.storeTypeName = storeTypeDetails.name;
          found.type = storeTypeDetails.name;
        }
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
    if (!editingSection || saving) return;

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
  const displayStoreName = [store?.storeName, store?.store_name, store?.name]
    .find((value) => value && !isUuid(value) && String(value).trim() !== displayStoreCode) || "Store";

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
                    {displayStoreCode || "Store ID unavailable"}
                  </h1>

                  <p>
                    {displayStoreName}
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
                      <fieldset disabled={saving} style={{border:0,padding:0,margin:0,minWidth:0}}>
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
                  {message && <div className="store-message info" role="status">{message}</div>}
                  {showOrderOutOnboarding && (
                    <OrderOutStorePublish
                      merchantId={merchant?.id || merchant?.merchantId || merchant?.merchant_id || store?.merchantId || store?.merchant_id || merchantId}
                      storeId={store?.uuid || storeId}
                      store={store}
                      storeResponse={storeResponse}
                      merchant={merchant}
                    />
                  )}
                </div>
                <StoreCouponOverview merchantId={merchant?.id || merchant?.merchantId || merchant?.merchant_id || store?.merchantId || store?.merchant_id || store?.merchant?.id || merchantId} storeId={store?.uuid || storeId} />
                </>

              ) : section === "pos" ? (

                <PosConfiguration
                  key={store?.uuid || storeId}
                  merchantId={merchant?.id || merchant?.merchantId || merchant?.merchant_id || store?.merchantId || store?.merchant_id || store?.merchant?.id || merchantId}
                  storeId={store?.uuid || storeId}
                  store={store}
                  onCurrencyChange={updateStoreCurrency}
                  embedded
                />

              ) : section === "zones" ? (

                <Zones storeId={storeId} merchantId={merchantId || store?.merchantId || store?.merchant_id || merchant?.id} />

              ) : section === "tables" ? (

                <Tables storeId={storeId} merchantId={merchantId || store?.merchantId || store?.merchant_id || merchant?.id} />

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

                <ModifierManagement storeId={storeId} store={store} />

              ) : section === "products" ? (

                <Products
                  merchantId={merchant?.id || merchant?.merchantId || merchant?.merchant_id || store?.merchantId || store?.merchant_id || store?.merchant?.id || merchantId}
                  storeId={store?.uuid || storeId}
                  store={store}
                  embedded
                />

              ) : section === "media" ? (

                <MediaLibrary storeId={store?.uuid || storeId} />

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

                <StoreAttributes
                  key={section}
                  merchantId={merchant?.id || merchant?.merchantId || merchant?.merchant_id || store?.merchantId || store?.merchant_id || store?.merchant?.id || merchantId}
                  storeId={store?.uuid || storeId}
                  store={store}
                  embedded
                />

              /* ===========================================
                 VENDORS
                 =========================================== */

              ) : section === "vendors" ? (

                <MerchantVendors
                  storeId={store?.uuid || storeId}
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

              ) : section === "dynamic-pricing" ? (

                <DynamicPricing merchantId={merchantId} storeId={storeId} store={store} embedded />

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

              ) : section === "reports" ? (

                <Reports
                  store={store}
                  merchantId={merchantId || merchant?.id || store?.merchantId || store?.merchant_id || store?.merchant?.id}
                  storeId={store?.uuid || storeId}
                  embedded
                />

              ) : section === "tickets" ? (

                <Tickets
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

              ) : section === "voiditems" ? (

                <VoidItems store={store} storeId={storeId} />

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
                  allowPayLater={groceryStore}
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

function orderOutErrorMessage(error) {
  const upstream = error?.body?.orderout;
  const upstreamMessage = upstream && typeof upstream === "object"
    ? upstream.message || upstream.error
    : typeof upstream === "string" ? upstream : "";
  const message = upstreamMessage || error?.body?.message || error?.message || "OrderOut publish failed";
  return Array.isArray(message) ? message.join(", ") : String(message);
}

function OrderOutStorePublish({ merchantId, storeId, store = {}, storeResponse = {}, merchant = {} }) {
  const details = store.orderOutBusinessInformation || store.order_out_business_information ||
    storeResponse.orderOutBusinessInformation || storeResponse.order_out_business_information || {};
  const settings = store.orderOutSettings || store.order_out_settings ||
    storeResponse.orderOutSettings || storeResponse.order_out_settings || {};
  const value = (...keys) => keys.map((key) => details[key] ?? settings[key] ?? store[key] ?? storeResponse[key] ?? merchant[key]).find((item) => item != null && item !== "") || "";
  const [accountId, setAccountId] = useState(value("orderOutAccountId", "order_out_account_id", "accountId", "account_id"));
  const [restaurantId, setRestaurantId] = useState(value("restaurantId", "restaurant_id", "orderOutRestaurantId", "order_out_restaurant_id"));
  const [publishing, setPublishing] = useState(false);
  const [status, setStatus] = useState(null);
  const accountName = value("orderOutAccountName", "order_out_account_name", "accountName", "account_name") ||
    `(PINAKA) (PINAKA) ${store.name || store.storeName || ""}`.trim();
  const storeLabel = value("storeInfo", "store_info") || store.storeCode || store.store_code || store.name || store.storeName || "";

  useEffect(() => {
    if (!merchantId || !storeId) return undefined;
    let active = true;
    api.get(`/connector/api/v1/orderout/merchants/${encodeURIComponent(merchantId)}/stores/${encodeURIComponent(storeId)}`)
      .then((mapping) => {
        if (!active || !mapping) return;
        if (mapping.orderout_account_id) setAccountId(String(mapping.orderout_account_id));
        if (mapping.orderout_restaurant_id) setRestaurantId(String(mapping.orderout_restaurant_id));
      })
      .catch(() => {});
    return () => { active = false; };
  }, [merchantId, storeId]);

  async function publishStore() {
    if (!merchantId || !storeId) {
      setStatus({ type: "error", text: "Merchant and store are required before publishing to OrderOut." });
      return;
    }
    setPublishing(true);
    setStatus(null);
    try {
      const account = await api.post(`/connector/api/v1/orderout/merchants/${encodeURIComponent(merchantId)}/account`);
      const restaurant = await api.post(`/connector/api/v1/orderout/merchants/${encodeURIComponent(merchantId)}/stores/${encodeURIComponent(storeId)}/restaurant`);
      if (account?.orderout_account_id) setAccountId(String(account.orderout_account_id));
      if (restaurant?.orderout_restaurant_id) setRestaurantId(String(restaurant.orderout_restaurant_id));
      setStatus({
        type: "success",
        text: restaurant?.already_mapped
          ? "This store is updated in OrderOut."
          : "This store is published to OrderOut.",
      });
    } catch (error) {
      setStatus({ type: "error", text: orderOutErrorMessage(error) });
    } finally {
      setPublishing(false);
    }
  }

  return <>
    <section className="orderout-business-panel" aria-labelledby="orderout-business-title">
      <h2 id="orderout-business-title">Pinaka User Business Information</h2>
      <form className="orderout-business-form" onSubmit={(event) => event.preventDefault()}>
        <label><span>OrderOut API KEY</span><input type="password" value="" placeholder="Configured on the server" readOnly /></label>
        <label><span>OrderOut Account Id</span><input type="text" value={accountId} readOnly /></label>
        <div className="orderout-business-note"><span>-</span><p>Publish uses the saved merchant and store. The account and restaurant ids appear here after OrderOut accepts the store.</p></div>
        <label><span>OrderOut Account Name</span><input type="text" value={accountName} readOnly /></label>
        <label><span>OrderOut Account Manager Email</span><input type="email" value={value("orderOutAccountManagerEmail", "order_out_account_manager_email", "email", "merchantEmail", "merchant_email")} readOnly /></label>
        <label><span>OrderOut Account Manager First Name</span><input type="text" value={value("orderOutAccountManagerFirstName", "order_out_account_manager_first_name", "firstName", "first_name")} readOnly /></label>
        <label><span>OrderOut Account Manager Last Name</span><input type="text" value={value("orderOutAccountManagerLastName", "order_out_account_manager_last_name", "lastName", "last_name")} readOnly /></label>
        <label><span>OrderOut Account Manager Phone</span><input type="tel" value={value("orderOutAccountManagerPhone", "order_out_account_manager_phone", "phone", "merchantPhoneNumber", "merchant_phone_number")} readOnly /></label>
        <label><span>Store Info</span><input type="text" value={storeLabel} readOnly /></label>
        <div className="orderout-settings-actions">
          <button type="button" className="store-config-btn" onClick={publishStore} disabled={publishing || !merchantId || !storeId}>
            {publishing ? "Publishing…" : restaurantId ? "Update store in OrderOut" : "Publish store to OrderOut"}
          </button>
        </div>
        {status && <div className={`store-message orderout-publish-status ${status.type}`} role="status">{status.text}</div>}
      </form>
    </section>
    <section className="orderout-settings-panel" aria-labelledby="orderout-settings-title">
      <h2 id="orderout-settings-title">OrderOut Settings</h2>
      <form className="orderout-settings-form" onSubmit={(event) => event.preventDefault()}>
        <label><span>OrderOut Restaurant ID</span><input type="text" value={restaurantId} readOnly /></label>
        <label><span>Billing ID</span><input type="text" value={value("billingId", "billing_id", "orderOutBillingId", "order_out_billing_id")} readOnly /></label>
        <label><span>Point Of Sale ID</span><input type="text" value={storeId || ""} readOnly /></label>
        <label><span>Point Of Account ID</span><input type="text" value={accountId} readOnly /></label>
        <label><span>OrderOut Connected On</span><input type="text" value={value("connectedOn", "connected_on", "orderOutConnectedOn", "order_out_connected_on")} readOnly /></label>
      </form>
    </section>
  </>;
}
