import { buildStoreSetupPayload, toSnakeCaseApiPayload } from "../api/storeDetails";
import { uploadStoreMedia } from "../api/media";
import { allocateId } from "../api/ids";
import { useLocationOptions } from "../data/useLocationOptions";
import { phoneDigitLimitForCountry, validatePhoneForCountry } from "../utils/phoneValidation";
import { formatPhoneDisplay } from "../utils/formatPhoneDisplay";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import PhoneInputModule from "react-phone-input-2";
import "react-phone-input-2/lib/style.css";
import {
  listMerchantEmployees,
  listStoreEmployees,
  listStoreRolePermissions,
  saveStoreEmployees,
} from "../api/employees";
import { getMerchant, listMerchants } from "../api/merchants";
import { useAuth } from "../auth/AuthContext";
import { listFeatures } from "../api/features";
import { listPlans } from "../api/plans";
import { storeTypesApi } from "../api/storeTypes";
import {
  merchantRoleTemplatesApi,
  readAvailableRoleTemplates,
} from "../api/merchantRoleTemplatesApi";
import {
  readRoleTemplatesList,
  roleTemplatesApi,
} from "../api/roleTemplatesApi";
import {
  storeRoleTemplatesApi,
  readStoreRoleTemplates,
} from "../api/storeRoleTemplatesApi";
import FilterDropdown from "../components/FilterDropdown";
import FiltersBar from "../components/FiltersBar";
import Pagination from "../components/Pagination";
import { PrimaryButton, SecondaryButton } from "../components/Buttons";
import StatusBadge from "../components/StatusBadge";
import { api, ApiError, pendingStoreRead } from "../api/http";
import { endpoints } from "../api/endpoints";
import { normalizeStore, storeListFromResponse } from "../api/stores";
import {
  extractActiveSubscription,
} from "../api/subscriptions_stores";
import { listSubscriptions } from "../api/subscriptions";
import "../styles/add-store.css";

const PhoneInput = PhoneInputModule.default || PhoneInputModule;

function subscriptionRowsForMerchant(response, merchantId) {
  const rows = Array.isArray(response)
    ? response
    : response?.subscriptions || response?.data?.subscriptions || response?.data?.data?.subscriptions ||
      (Array.isArray(response?.data) ? response.data : null);
  if (!Array.isArray(rows)) return null;
  const target = String(merchantId || "").trim().toLowerCase();
  return rows.filter((item) => [
    item.merchant_uuid, item.merchantUuid, item.merchantId, item.merchant_id,
    item.merchant?.id, item.merchant?.uuid, item.merchant?.merchantId, item.merchant?.merchant_id,
  ].some((value) => String(value || "").trim().toLowerCase() === target));
}

function configuredStoreLimit(subscription) {
  if (!subscription || typeof subscription !== "object") return NaN;
  const plans = [
    subscription.planDetails,
    subscription.plan_details,
    subscription.plan,
    subscription.subscriptionPlan,
    subscription.subscription_plan,
    subscription.subscriptionPlanDetails,
    subscription.subscription_plan_details,
  ].filter((value) => value && typeof value === "object");
  const values = [
    subscription.maxStoresAllowed,
    subscription.max_stores_allowed,
    subscription.storeLimit,
    subscription.store_limit,
    subscription.maxStores,
    subscription.max_stores,
    subscription.locationLimit,
    subscription.location_limit,
    subscription.licensedStoreCount,
    subscription.licensed_store_count,
    ...plans.flatMap((plan) => [
      plan.maxStoresAllowed,
      plan.max_stores_allowed,
      plan.storeLimit,
      plan.store_limit,
      plan.maxStores,
      plan.max_stores,
      plan.storesLimit,
      plan.stores_limit,
      plan.includedStores,
      plan.included_stores,
    ]),
    subscription.includedStores,
    subscription.included_stores,
    subscription.storesLimit,
    subscription.stores_limit,
  ];
  return values
    .map((value) => value === null || value === "" || value === undefined ? NaN : Number(value))
    .find((value) => Number.isFinite(value) && value > 0) ?? NaN;
}

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const COUNTRIES = {
  India: { currency: "INR", zones: ["Asia/Kolkata"] },
  China: { currency: "CNY", zones: ["Asia/Shanghai"] },
  "United States": {
    currency: "USD",
    zones: [
      "America/New_York",
      "America/Chicago",
      "America/Denver",
      "America/Phoenix",
      "America/Los_Angeles",
    ],
  },
  Canada: {
    currency: "CAD",
    zones: [
      "America/Toronto",
      "America/Vancouver",
      "America/Edmonton",
      "America/Winnipeg",
    ],
  },
  "United Kingdom": { currency: "GBP", zones: ["Europe/London"] },
  Australia: {
    currency: "AUD",
    zones: [
      "Australia/Sydney",
      "Australia/Melbourne",
      "Australia/Brisbane",
      "Australia/Perth",
    ],
  },
};
const PRIMARY_PHONE_COUNTRIES = {
  "1": "United States",
  "44": "United Kingdom",
  "61": "Australia",
};
const TIME_ZONE_OPTIONS = (() => {
  let supported = [];
  try {
    supported = typeof Intl.supportedValuesOf === "function"
      ? Intl.supportedValuesOf("timeZone")
      : [];
  } catch {
    // Use the country defaults below in browsers without timezone enumeration.
  }
  return [...new Set([
    "UTC",
    ...Object.values(COUNTRIES).flatMap((country) => country.zones),
    ...supported,
  ])];
})();
function validatePostalCode(value, country) {
  const postalCode = String(value || "").trim();
  if (!postalCode) return "";
  if (!/^\d{1,20}$/.test(postalCode)) return "ZIP / Postal Code must contain digits only and cannot exceed 20 digits.";
  return "";
}

function phoneInputValue(value, callingCode) {
  const phone = String(value || "").trim();
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  if (phone.startsWith("+")) return digits;
  if (phone.startsWith("00")) return digits;
  const dial = String(callingCode || "").replace(/\D/g, "");
  return dial && !digits.startsWith(dial) ? `${dial}${digits}` : digits;
}

const STEPS = [
  "Store Details",
  "Subscription",
  "Features",
  "Roles & Permissions",
  "Employees",
  "Review & Provision",
];
const STEP_HINTS = [
  "Enter basic information",
  "Review merchant subscription",
  "Enable or disable features",
  "Configure store level access",
  "Assign employees to this store",
  "Review and create store",
];
const STANDARD_ACTIONS = ["View", "Create", "Edit", "Delete"];
const normalizePermissionAction = (value) => {
  const key = String(value || "").toLowerCase();
  if (!key) return "";
  if (/(view|read|list|get)/.test(key)) return "View";
  if (/(create|add|insert)/.test(key)) return "Create";
  if (/(edit|update|write|modify)/.test(key)) return "Edit";
  if (/(delete|remove|destroy)/.test(key)) return "Delete";
  return "";
};
const formatBillingLabel = (value) => {
  const key = String(value || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  const labels = {
    PER_STORE: "Per store",
    PER_DEVICE: "Per device",
    PER_TERMINAL: "Per terminal",
    FLAT: "Flat rate",
    FLAT_RATE: "Flat rate",
    MONTHLY: "Monthly",
    QUARTERLY: "Quarterly",
    ANNUAL: "Annual",
    YEARLY: "Annual",
    FREE_TRIAL: "Free trial",
  };
  return labels[key] || String(value || "").trim();
};
const listFrom = (value) => {
  if (Array.isArray(value)) return value;
  const containers = [
    value,
    value?.all,
    value?.data,
    value?.data?.all,
    value?.result,
    value?.result?.all,
  ];
  for (const container of containers) {
    if (Array.isArray(container)) return container;
    const rows =
      container?.features ??
      container?.storeTypeFeatures ??
      container?.items ??
      container?.results;
    if (Array.isArray(rows)) return rows;
  }
  return [];
};
const featureName = (item) =>
  typeof item === "string"
    ? item
    : (item?.name ??
      item?.featureName ??
      item?.feature_name ??
      item?.featureLabel ??
      item?.feature_label ??
      item?.featureKey ??
      item?.feature_key ??
      item?.code ??
      "");
const planStoreTypeRefs = (candidate) => {
  const rawType = candidate?.applicableStoreType ?? candidate?.applicable_store_type ?? candidate?.storeType ?? candidate?.store_type ?? candidate?.store_type_id;
  const nested = rawType && typeof rawType === "object"
    ? [rawType.id, rawType.storeTypeId, rawType.store_type_id, rawType.code, rawType.storeTypeCode, rawType.name, rawType.storeTypeName]
    : [rawType];
  return [candidate?.storeTypeId, candidate?.store_type_id, candidate?.storeTypeName, candidate?.store_type_name, ...nested]
    .filter(Boolean)
    .map((value) => String(value).trim().toLowerCase());
};
const featureActions = (item) =>
  Array.isArray(item?.actions)
    ? item.actions
        .map((action) =>
          typeof action === "string"
            ? action
            : (action?.name ?? action?.action_name ?? action?.action ?? action?.code),
        )
        .filter(Boolean)
    : [];

const idOf = (value) =>
  String(
    value?.merchantId ??
      value?.merchant_id ??
      value?.merchantCode ??
      value?.merchant_code ??
      value?.id ??
      value?._id ??
      (typeof value === "string" || typeof value === "number" ? value : ""),
  );
const initials = (value) =>
  String(value || "Store")
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || "")
    .join("")
    .toUpperCase();
const blankHours = () =>
  DAYS.map((day) => ({
    day,
    status: "Closed",
    open: "",
    close: "",
    shifts: 0,
  }));
const normalizeHours = (value) => {
  const source = Array.isArray(value) ? value : [];
  return DAYS.map((day) => {
    const row =
      source.find(
        (item) => String(item?.day || "").toLowerCase() === day.toLowerCase(),
      ) || {};
    const status =
      String(row.status || "").toLowerCase() === "open" ? "Open" : "Closed";
    const shifts = Number(row.shifts);
    return {
      day,
      status,
      // Keep the values returned for closed days too; the API payload must
      // round-trip all seven schedule rows without discarding saved values.
      open: String(row.open || ""),
      close: String(row.close || ""),
      shifts: Number.isInteger(shifts) && shifts >= 0 ? shifts : 0,
    };
  });
};
const flattenRolePermissions = (value) => {
  if (value && !Array.isArray(value) && typeof value === "object") {
    const nested =
      value.role_permissions ||
      value.rolePermissions ||
      value.role_permission ||
      value.rolePermission ||
      value.permissions ||
      value.data ||
      value.result ||
      value.payload;
    if (Array.isArray(nested) || (nested && typeof nested === "object"))
      return flattenRolePermissions(nested);
    return Object.entries(value).flatMap(([roleId, permissions]) =>
      permissions && typeof permissions === "object"
        ? flattenRolePermissions([{ role_template_id: roleId, permissions }])
        : [],
    );
  }
  if (!Array.isArray(value)) return [];
  if (value.some((row) => row?.permission_action || row?.permissionAction)) {
    return value.map((row) => ({
      role_template_id: row.role_template_id || row.roleTemplateId || row.role_template?.id || "",
      role_name: row.role_name || row.roleName || row.role_template?.name || "",
      feature_name: row.feature_name || row.featureName || row.feature_label || row.featureLabel || row.feature_key || row.featureKey || row.feature?.name || row.feature?.feature_name || "",
      permission_action: row.permission_action || row.permissionAction || row.action || row.permission_name || row.permissionName || row.permission_key || "",
      allowed: row.allowed ?? row.is_allowed ?? row.isAllowed ?? row.enabled,
    }));
  }
  const flat = [];
  for (const role of value) {
    const matrix =
      role?.permissions && typeof role.permissions === "object"
        ? role.permissions
        : {};
    for (const [featureName, actions] of Object.entries(matrix)) {
      for (const [rawAction, allowed] of Object.entries(actions || {})) {
        const action = STANDARD_ACTIONS.includes(rawAction) ? rawAction : normalizePermissionAction(rawAction);
        if (!action) continue;
        flat.push({
          role_template_id: role.role_template_id || role.roleTemplateId || role.id || "",
          role_name: role.name || role.role_name || role.roleName || "",
          feature_name: featureName,
          permission_action: action,
          allowed,
        });
      }
    }
  }
  return flat;
};
const blankStore = (merchantId = "") => ({
  merchantId,
  name: "",
  type: "",
  storeTypeId: "",
  storeCode: "",
  id: "",
  phone: "",
  email: "",
  url: "",
  logo: "",
  currency: "INR",
  status: "Active",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  zip: "",
  country: "India",
  timezone: "Asia/Kolkata",
  defaultLanguage: "",
  hours: blankHours(),
});

const unwrapMerchant = (result) => {
  const raw = result?.raw || result || {};
  const merchant = raw.merchant || raw.data?.merchant || raw.data || raw;
  const draft = merchant?._onboarding;
  const owner = {
    ...(draft?.merchant || {}),
    ...merchant,
    ...(result?.merchant || {}),
  };
  const sub =
    result?.subscription || raw.subscription || owner.subscription || {};
  const plan = [
    sub.planDetails,
    sub.plan_details,
    sub.plan,
    sub.subscriptionPlan,
    sub.subscription_plan,
    sub.subscriptionPlanDetails,
    sub.subscription_plan_details,
  ].find((candidate) => candidate && typeof candidate === "object") || {};
  const storeType =
    owner.storeType ??
    raw.storeType ??
    sub.applicableStoreType ??
    sub.applicable_store_type ??
    plan.applicableStoreType ??
    plan.applicable_store_type ??
    plan.storeType ??
    plan.store_type ??
    raw.data?.storeType ??
    result?.storeType;
  const typeName = [
    owner.storeTypeName,
    sub.storeTypeName,
    sub.store_type_name,
    plan.storeTypeName,
    plan.store_type_name,
    typeof plan.storeType === "object" ? plan.storeType?.name || plan.storeType?.storeTypeName : plan.storeType,
    typeof plan.store_type === "object" ? plan.store_type?.name || plan.store_type?.store_type_name : plan.store_type,
    typeof plan.applicableStoreType === "object" ? plan.applicableStoreType?.name || plan.applicableStoreType?.storeTypeName : plan.applicableStoreType,
    sub.storeType?.name,
    sub.storeType?.storeTypeName,
    typeof sub.storeType === "string" ? sub.storeType : "",
    typeof storeType === "string" ? storeType : "",
    storeType?.name,
    storeType?.storeTypeName,
    owner.type,
  ].find((value) => value && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(value))) || "";
  return {
    owner,
    subscription: sub,
    typeId: String([
      owner.storeTypeId,
      storeType?.id,
      storeType?.storeTypeId,
      sub.storeTypeId,
      sub.storeType?.id,
      sub.store_type_id,
      storeType?.store_type_id,
      storeType?.storeTypeId,
      plan.storeTypeId,
      plan.store_type_id,
      plan.storeType?.id,
      plan.store_type?.id,
      plan.applicableStoreType?.id,
      plan.applicable_store_type?.id,
      draft?.merchant?.storeTypeId,
    ].find(Boolean) || ""),
    typeName,
    roles: result?.roles || raw.roles || owner.roles || draft?.roles || [],
    plan,
  };
};
const levelForRole = (role) => {
  const scope = String(role?.scopeType || role?.level || "").toUpperCase();
  if (scope.includes("MERCHANT") || scope.includes("FULL"))
    return "Full Access";
  if (scope.includes("OPS") || scope.includes("OPERATION")) return "Operations";
  if (scope.includes("SALE") || scope.includes("CASH")) return "Sales";
  if (scope.includes("STORE")) return "Store";
  return role?.level || scope || "Custom";
};
const isDefaultPermissionRole = (role) => {
  const scope = String(role?.scopeType || role?.level || "").trim().toUpperCase();
  const identity = String(role?.name || role?.roleName || role?.roleCode || role?.code || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  if (!["admin", "merchant"].includes(identity)) return false;
  // Admin and Merchant receive the same initial permission defaults for a store.
  return !scope || scope.includes("STORE") || scope.includes("MERCHANT") || scope.includes("FULL");
};
const readMerchantSelectedTemplates = (response) => {
  const available = readAvailableRoleTemplates(response);
  if (available.roleTemplates.length) {
    const selected = available.roleTemplates.filter((row) => row.selected);
    if (selected.length) {
      return selected.map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description,
        roleCode: row.roleCode,
        scopeType: row.scopeType,
        level: levelForRole(row),
        required: row.required,
        defaultEnabled: row.defaultEnabled,
        selected: row.selected,
        storeTypeId: row.storeTypeId,
        status: row.status,
      }));
    }
  }
  const responseRoot = response?.data ?? response ?? {};
  const listedTemplates =
    responseRoot.roleTemplates ??
    responseRoot.role_templates ??
    responseRoot.items ??
    [];
  const listed = Array.isArray(listedTemplates)
    ? listedTemplates.filter(
        (row) =>
          row.sourceRoleTemplateId ||
          row.source_role_template_id ||
          row.roleTemplateId ||
          row.role_template_id,
      )
    : [];
  return listed
    .map((row, index) => {
      const id = String(
        row.sourceRoleTemplateId ||
          row.source_role_template_id ||
          row.roleTemplateId ||
          row.role_template_id ||
          row.id ||
          `merchant-role-${index}`,
      );
      return {
        id,
        name: String(row.name || row.roleName || row.role_name || "Unnamed role").trim(),
        description: String(row.description || "").trim(),
        roleCode: String(row.roleCode || row.role_code || "").trim(),
        scopeType: String(row.scopeType || row.scope_type || "STORE"),
        level: levelForRole(row),
        required: false,
        defaultEnabled: false,
      };
    })
    .filter((row) => row.id && row.name);
};
const buildRolePermissionState = (featuresPayload, enabledNames = []) => {
  const listedFeatures = listFrom(featuresPayload);
  const responseContainers = [
    featuresPayload,
    featuresPayload?.data,
    featuresPayload?.result,
    featuresPayload?.roleTemplate,
    featuresPayload?.role_template,
    featuresPayload?.data?.roleTemplate,
    featuresPayload?.data?.role_template,
  ].filter(Boolean);
  const features = listedFeatures.length
    ? listedFeatures
    : responseContainers
        .flatMap((container) => [
          container?.featurePermissions,
          container?.feature_permissions,
          container?.roleTemplateFeatures,
          container?.role_template_features,
        ])
        .find(Array.isArray) || [];
  const enabled = new Set(
    (enabledNames || []).map((name) => String(name).toLowerCase()),
  );
  const matrix = {};
  const availability = {};
  const rows = [];
  for (const item of features) {
    const feature =
      item?.feature ||
      item?.featureDetails ||
      item?.feature_definition ||
      item?.featureDefinition ||
      item?.store_type_feature?.feature ||
      item?.storeTypeFeature?.feature ||
      item?.data?.feature ||
      item;
    const name = featureName(feature) || featureName(item);
    if (!name) continue;
    if (enabled.size && !enabled.has(name.toLowerCase())) continue;
    const actions = Object.fromEntries(
      STANDARD_ACTIONS.map((action) => [action, false]),
    );
    const available = Object.fromEntries(
      STANDARD_ACTIONS.map((action) => [action, true]),
    );
    for (const permission of feature.permissions || []) {
      const action =
        normalizePermissionAction(permission.name) ||
        normalizePermissionAction(permission.permissionKey) ||
        normalizePermissionAction(permission.action);
      if (!action) continue;
      if (permission.checked || permission.defaultAllowed)
        actions[action] = true;
    }
    matrix[name] = actions;
    availability[name] = available;
    rows.push({
      id: item?.featureId || item?.feature_id || feature.id || feature.feature_id || name,
      name,
      description: feature.description || feature.feature_description || "",
      category: feature.category || feature.category_name || feature.feature_category || "More",
    });
  }
  return { matrix, availability, rows };
};
const permissionAllowed = (value) =>
  value === true || value === "true" || value === "t" || value === 1 || value === "1" || value === "yes";
const permissionFeatureKey = (value) => String(value || "").trim().toLowerCase().replace(/[\s_-]+/g, "");
const roleTemplateKeys = (role) => [
  role?.id,
  role?.roleTemplateId,
  role?.sourceRoleTemplateId,
  role?.roleTemplate?.id,
  role?.template?.id,
  role?.roleCode,
  role?.code,
  role?.name,
  role?.roleName,
].filter(Boolean).map((value) => String(value).trim().toLowerCase());
const applySavedRolePermissions = (
  matrix,
  savedRows,
  roleId,
  roleName = "",
) => {
  if (!matrix || !Array.isArray(savedRows) || !savedRows.length) return matrix;
  const roleKey = String(roleId || "").toLowerCase();
  const nameKey = String(roleName || "")
    .trim()
    .toLowerCase();
  const next = Object.fromEntries(
    Object.entries(matrix).map(([feature, actions]) => [
      feature,
      { ...actions },
    ]),
  );
  for (const row of savedRows) {
    const templateId = String(row.role_template_id || row.roleTemplateId || row.role_template?.id || row.role_id || "").toLowerCase();
    const rowName = String(row.role_name || "")
      .trim()
      .toLowerCase();
    const normalizedRowName = String(row.role_name || row.roleName || row.name || row.role_template?.name || "")
      .trim()
      .toLowerCase();
    const idMatch = Boolean(templateId) && templateId === roleKey;
    const nameMatch = Boolean(nameKey) && (rowName === nameKey || normalizedRowName === nameKey);
    if (!idMatch && !nameMatch) continue;
    const rawAction = row.permission_action || row.permissionAction || row.action || row.permission_name || row.permissionName || row.permission_key;
    const action = STANDARD_ACTIONS.includes(rawAction) ? rawAction : normalizePermissionAction(rawAction);
    if (!action) continue;
    const savedFeatureName = String(row.feature_name || row.featureName || row.feature_label || row.featureLabel || row.feature_key || row.featureKey || row.feature?.name || row.feature?.feature_name || "");
    const match = Object.keys(next).find(
      (name) => permissionFeatureKey(name) === permissionFeatureKey(savedFeatureName),
    );
    if (!match) continue;
    next[match][action] = permissionAllowed(row.allowed ?? row.is_allowed ?? row.isAllowed ?? row.enabled);
  }
  return next;
};
const savedPermissionMatrixForRole = (savedRows, roleId, roleName = "") => {
  const matrix = {};
  const roleKey = String(roleId || "").toLowerCase();
  const nameKey = String(roleName || "").trim().toLowerCase();
  for (const row of Array.isArray(savedRows) ? savedRows : []) {
    const rowRoleId = String(row.role_template_id || row.roleTemplateId || row.role_template?.id || row.role_id || "").toLowerCase();
    const rowRoleName = String(row.role_name || row.roleName || row.name || row.role_template?.name || "").trim().toLowerCase();
    if (!(rowRoleId && rowRoleId === roleKey) && !(nameKey && rowRoleName === nameKey)) continue;
    const feature = String(row.feature_name || row.featureName || row.feature_label || row.featureLabel || row.feature_key || row.featureKey || row.feature?.name || row.feature?.feature_name || "");
    const rawAction = row.permission_action || row.permissionAction || row.action || row.permission_name || row.permissionName || row.permission_key;
    const action = STANDARD_ACTIONS.includes(rawAction) ? rawAction : normalizePermissionAction(rawAction);
    if (!feature || !action) continue;
    matrix[feature] = {
      ...(matrix[feature] || {}),
      [action]: permissionAllowed(row.allowed ?? row.is_allowed ?? row.isAllowed ?? row.enabled),
    };
  }
  return matrix;
};
const renderFieldLabel = (label) => { if (label == null || typeof label !== "string") return label; if (!label.includes("*")) return label; const parts = label.split("*"); return (<>{parts.map((part, index) => (<span key={index}>{part}{index < parts.length - 1 && (<span className="text-red-500" style={{ color: "#dc2626" }}>*</span>)}</span>))}</>); };

const Field = ({
  label,
  value,
  onChange,
  type = "text",
  optional = false,
  invalid = false,
  error = "",
  ...props
}) => (
  <label className={`sf-field${invalid ? " sf-field-invalid" : ""}`}>
    <span>
      {renderFieldLabel(label)}
      {optional && <small> (Optional)</small>}
    </span>
    <input
      type={type}
      value={value ?? ""}
      onChange={(event) => onChange(event.target.value)}
      {...props}
    />
    {error && <small className="sf-field-error" role="alert">{error}</small>}
  </label>
);

const SelectField = ({
  label,
  value,
  onChange,
  options,
  required = false,
  optional = false,
  invalid = false,
  error = "",
  ...props
}) => (
  <label className={`sf-field${invalid ? " sf-field-invalid" : ""}`}>
    <span>
      {renderFieldLabel(label)}
      {optional && <small> (Optional)</small>}
    </span>
    <FilterDropdown
      value={value ?? ""}
      aria-required={required}
      aria-invalid={invalid}
      onChange={(event) => onChange(event.target.value)}
      {...props}
    >
      {options.map((option) =>
        typeof option === "string" ? (
          <option key={option} value={option}>
            {option}
          </option>
        ) : (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ),
      )}
    </FilterDropdown>
    {error && <small className="sf-field-error" role="alert">{error}</small>}
  </label>
);

const SCHEDULE_HOURS = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];
const SCHEDULE_MINUTES = Array.from({ length: 60 }, (_, idx) => String(idx).padStart(2, "0"));
const SCHEDULE_PERIODS = ["AM", "PM"];

function parseScheduleTime(value) {
  const match = String(value || "").trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;
  const h24 = Number(match[1]);
  return {
    hour: String(h24 % 12 || 12).padStart(2, "0"),
    minute: match[2],
    period: h24 >= 12 ? "PM" : "AM",
  };
}

function formatScheduleTime(value) {
  const parts = parseScheduleTime(value);
  return parts ? `${parts.hour}:${parts.minute} ${parts.period}` : "--:-- --";
}

function buildScheduleTime({ hour, minute, period }) {
  const hour24 = (Number(hour) % 12) + (period === "PM" ? 12 : 0);
  return `${String(hour24).padStart(2, "0")}:${minute}`;
}

function ScheduleTimePicker({ value, disabled, onChange, ariaLabel, ariaInvalid }) {
  const menuId = useId();
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const hourColRef = useRef(null);
  const minuteColRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const parts = parseScheduleTime(value);
  const partsRef = useRef(parts);
  partsRef.current = parts;

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const trigger = triggerRef.current;
      const menu = menuRef.current;
      if (!trigger || !menu) return;
      const rect = trigger.getBoundingClientRect();
      const width = Math.min(Math.max(rect.width, 196), Math.max(160, window.innerWidth - 16));
      menu.style.width = `${width}px`;
      const menuHeight = menu.offsetHeight || 268;
      const below = Math.max(0, window.innerHeight - rect.bottom - 12);
      const above = Math.max(0, rect.top - 12);
      const upwards = below < menuHeight && above > below;
      const maxLeft = Math.max(8, window.innerWidth - width - 8);
      const left = Math.max(8, Math.min(rect.left, maxLeft));
      setPosition(
        upwards
          ? { width, left, top: "auto", bottom: window.innerHeight - rect.top + 4 }
          : { width, left, top: rect.bottom + 4, bottom: "auto" },
      );
    };
    place();
    const onScroll = (event) => {
      if (!menuRef.current?.contains(event.target)) place();
    };
    window.addEventListener("resize", place);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const scrollColumn = (col) => {
      const selected = col?.querySelector('[aria-selected="true"]');
      if (col && selected) {
        col.scrollTop = Math.max(0, selected.offsetTop - (col.clientHeight - selected.offsetHeight) / 2);
      }
    };
    const raf = requestAnimationFrame(() => {
      scrollColumn(hourColRef.current);
      scrollColumn(minuteColRef.current);
    });
    const onPointerOrFocus = (event) => {
      if (!triggerRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) {
        setOpen(false);
        setPosition(null);
      }
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        setPosition(null);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerOrFocus);
    document.addEventListener("focusin", onPointerOrFocus);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("pointerdown", onPointerOrFocus);
      document.removeEventListener("focusin", onPointerOrFocus);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const close = (restore = true) => {
    setOpen(false);
    setPosition(null);
    if (restore) triggerRef.current?.focus();
  };

  const selectPart = (patch) => {
    const base = partsRef.current || { hour: "09", minute: "00", period: "AM" };
    const next = { ...base, ...patch };
    partsRef.current = next;
    onChange(buildScheduleTime(next));
  };

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className={`sf-time-trigger${parts ? "" : " is-placeholder"}`}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid || undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          if (open) close(false);
          else setOpen(true);
        }}
      >
        <span>{formatScheduleTime(value)}</span>
        <i className="bi bi-clock" aria-hidden="true" />
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          id={menuId}
          role="dialog"
          aria-label={ariaLabel}
          className="pch-filter-menu sf-time-menu"
          style={position || { visibility: "hidden" }}
        >
          <div className="sf-time-grid-head" aria-hidden="true">
            <span>Hour</span>
            <span>Min</span>
            <span>AM/PM</span>
          </div>
          <div className="sf-time-grid">
            <div ref={hourColRef} className="sf-time-col" role="listbox" aria-label={`${ariaLabel} hour`}>
              {SCHEDULE_HOURS.map((h) => (
                <button
                  key={h}
                  type="button"
                  role="option"
                  aria-selected={parts?.hour === h}
                  className="sf-time-option"
                  onClick={() => selectPart({ hour: h })}
                >
                  {h}
                </button>
              ))}
            </div>
            <div ref={minuteColRef} className="sf-time-col" role="listbox" aria-label={`${ariaLabel} minute`}>
              {SCHEDULE_MINUTES.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="option"
                  aria-selected={parts?.minute === m}
                  className="sf-time-option"
                  onClick={() => selectPart({ minute: m })}
                >
                  {m}
                </button>
              ))}
            </div>
            <div className="sf-time-col sf-time-col-period" role="listbox" aria-label={`${ariaLabel} period`}>
              {SCHEDULE_PERIODS.map((p) => (
                <button
                  key={p}
                  type="button"
                  role="option"
                  aria-selected={parts?.period === p}
                  className="sf-time-option"
                  onClick={() => selectPart({ period: p })}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="sf-time-footer">
            <button
              type="button"
              className="sf-time-footer-btn"
              disabled={!value}
              onClick={() => {
                partsRef.current = null;
                onChange("");
                close(true);
              }}
            >
              Clear
            </button>
            <button
              type="button"
              className="sf-time-footer-btn is-primary"
              onClick={() => close(true)}
            >
              Done
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

const Panel = ({ title, subtitle, action, children, className = "" }) => (
  <section className={`sf-panel ${className}`}>
    {(title || action) && (
      <div
        className="sf-panel-head"
      >
        <div>
          {title && <h2>{title}</h2>}
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </div>
    )}
    {children}
  </section>
);

const ValidationSummary = ({ error, summaryRef, onDismiss }) => {
  const lines = error.split("\n");
  const otherIssues = lines.filter((line) => !line.startsWith("FIELD::"));
  if (!otherIssues.length) return null;
  const summary = otherIssues.join("; ");

  return (
    <div className="sf-error" role="alert" ref={summaryRef}>
      <div className="sf-error-content">
        <strong>Please fill in valid data for the following fields.</strong>
        <p>{summary}</p>
      </div>
      <button type="button" onClick={onDismiss} aria-label="Dismiss validation errors">
        ×
      </button>
    </div>
  );
};

const getFieldValidationMessage = (error, field) =>
  String(error || "")
    .split("\n")
    .filter((line) => line.startsWith(`FIELD::${field}::`))
    .map((line) => line.slice(`FIELD::${field}::`.length))
    .join(" ");

const SelectedStoreContext = ({ store, typeName, planName }) => (
  <div className="sf-role-context">
    <span className="sf-icon-square bi bi-shop" />
    <div>
      <small>Selected Store</small>
      <strong>{store.name || "New Store"}</strong>
      <small>{typeName || "Store type"} | {planName}</small>
    </div>
  </div>
);

const Detail = ({ label, children }) => (
  <div className="sf-detail">
    <span>{label}</span>
    <strong>{children || "—"}</strong>
  </div>
);

export default function AddStore({ embeddedStep = null, readOnly = false, onEdit, onDone, existingStore = null, merchantContext = null } = {}) {
  const { user } = useAuth();
  const scopedToMerchant = user?.accountType === "merchant" || user?.accountType === "employee";
  const ownMerchantId = scopedToMerchant ? String(user?.merchantId || "") : "";
  const navigate = useNavigate();
  const location = useLocation();
  const { merchantId: routeMerchantId, storeId } = useParams();
  const editing = Boolean(storeId);
  const [store, setStore] = useState(() => blankStore(ownMerchantId || routeMerchantId || ""));
  const locationOptions = useLocationOptions(store);
  const autoSyncedPhoneCountryRef = useRef("");
  useEffect(() => {
    const phone = String(store.phone || "").trim();
    if (!phone.startsWith("+") || !locationOptions.locationRecords.length) return;

    const digits = phone.replace(/\D/g, "");
    const candidates = locationOptions.locationRecords
      .map((country) => ({
        country,
        dialCode: String(country.phoneCode || country.phone_code || "").replace(/\D/g, ""),
      }))
      .filter(({ dialCode }) => dialCode && digits.startsWith(dialCode))
      .sort((left, right) => right.dialCode.length - left.dialCode.length);
    const longestCode = candidates[0]?.dialCode;
    const matchingCountries = candidates.filter(({ dialCode }) => dialCode === longestCode);
    const matchedCountry = matchingCountries.length === 1
      ? matchingCountries[0].country
      : matchingCountries.find(({ country }) =>
          String(country.name || "").toLowerCase() === String(store.country || "").toLowerCase(),
        )?.country || matchingCountries.find(({ country }) =>
          country.name === PRIMARY_PHONE_COUNTRIES[longestCode],
        )?.country;
    if (!matchedCountry) return;
    const countryKey = String(matchedCountry.iso2 || matchedCountry.name || "").toLowerCase();
    const countryChanged = String(store.country || "").toLowerCase() !== String(matchedCountry.name || "").toLowerCase();
    const applyCountryDefaults = autoSyncedPhoneCountryRef.current !== countryKey;
    if (!countryChanged && !applyCountryDefaults) return;

    if (countryChanged) clearStoreValidation();
    autoSyncedPhoneCountryRef.current = countryKey;
    setStore((current) => {
      if (current.phone !== store.phone) return current;
      const settings = applyCountryDefaults ? COUNTRIES[matchedCountry.name] : null;
      return {
        ...current,
        country: matchedCountry.name,
        ...(settings ? { currency: settings.currency, timezone: settings.zones[0] } : {}),
      };
    });
  }, [store.phone, store.country, store.state, store.city, locationOptions.locationRecords]);
  const [merchants, setMerchants] = useState([]);
  const [merchantInfo, setMerchantInfo] = useState(null);
  const [subscription, setSubscription] = useState(null);
  const [activeSubscriptions, setActiveSubscriptions] = useState(null);
  const featuresOnly = embeddedStep === 2;
  const embeddedAccess = embeddedStep !== null;

  const roleResponses = useRef(new Map());
  const loadedStoreTypeCatalog = useRef("");
  const requestedFormPlanCatalog = useRef("");
  const requestedActiveSubscription = useRef("");
  const [merchantStores, setMerchantStores] = useState([]);
  const activeMerchantStoreCount = merchantStores.filter(
    (item) => item.status === "ACTIVE" && !item.isDeleted && !item.is_deleted,
  ).length;
  const [storeTypes, setStoreTypes] = useState([]);
  const [storeTypesLoading, setStoreTypesLoading] = useState(false);
  const [catalog, setCatalog] = useState([]);
  const [masterPlans, setMasterPlans] = useState([]);
  const [typeFeatures, setTypeFeatures] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [employeesLoading, setEmployeesLoading] = useState(false);
  const [merchantLoading, setMerchantLoading] = useState(false);
  const [subscriptionLoading, setSubscriptionLoading] = useState(false);
  const [merchantError, setMerchantError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const saveLock = useRef(false);
  const requestedPlanCatalog = useRef("");
  const hoursRef = useRef(blankHours());
  const permissionsRef = useRef({});
  const editedPermissionRoles = useRef(new Set());
  const loadedFeatureType = useRef("");
  const imageReads = useRef(0);
  const imageGeneration = useRef(0);
  const logoFile = useRef(null);
  const [enabledFeatures, setEnabledFeatures] = useState([]);
  const [roleDefinitions, setRoleDefinitions] = useState([]);
  const [storeTypeRoleIds, setStoreTypeRoleIds] = useState(null);
  const [storeTypeRolesLoading, setStoreTypeRolesLoading] = useState(false);
  const [rolesLoading, setRolesLoading] = useState(false);
  const [rolesError, setRolesError] = useState("");
  const [roles, setRoles] = useState([]);
  const [savedRoleKeys, setSavedRoleKeys] = useState([]);
  const appliedRoleSnapshot = useRef("");
  const lastLoadedStoreTypeRolesRef = useRef("");
  const [activeRole, setActiveRole] = useState("");
  const [permissions, setPermissions] = useState({});
  const [savedRolePermissions, setSavedRolePermissions] = useState([]);
  useEffect(() => {
    permissionsRef.current = permissions;
  }, [permissions]);
  const [permissionAvailability, setPermissionAvailability] = useState({});
  const [roleFeatureRows, setRoleFeatureRows] = useState({});
  const [permissionsLoading, setPermissionsLoading] = useState(false);
  const loadedRolePermissions = useRef(new Set());
  const [employeeAssignments, setEmployeeAssignments] = useState([]);
  const [pinEditorId, setPinEditorId] = useState("");
  const [pinDraft, setPinDraft] = useState("");
  const [pinError, setPinError] = useState("");
  const [step, setStep] = useState(embeddedStep ?? 0);
  const needsEmployees = step >= 4;
  const needsRoles = step >= 3;
  const rolesReadOnly = embeddedStep === 3 && readOnly;
  const needsFeatures = step >= 2;
  // The embedded Users panel needs employee and role assignment data, but it
  // does not display the feature catalog or role permission matrix.
  const needsFeatureEntitlements = needsFeatures && !needsEmployees;
  const [loading, setLoading] = useState(true);
  const [mastersLoading, setMastersLoading] = useState(true);
  const [featuresLoading, setFeaturesLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const invalidStoreFields = useMemo(
    () => new Set(Array.from(String(error).matchAll(/FIELD::([^:]+)::/g), (match) => match[1])),
    [error],
  );
  const errorBannerRef = useRef(null);
  const scrollToValidationSummary = () => {
    requestAnimationFrame(() => {
      const target = errorBannerRef.current ||
        document.querySelector(".sf-root .sf-field-invalid, .sf-root [aria-invalid='true']");
      target?.scrollIntoView({ block: "center", behavior: "smooth" });
    });
  };
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("All");
  const [employeePage, setEmployeePage] = useState(1);
  const [employeePageSize, setEmployeePageSize] = useState(5);
  const [featureSearch, setFeatureSearch] = useState("");
  const [featureCategory, setFeatureCategory] = useState("All Features");
  const [featurePage, setFeaturePage] = useState(1);
  const [featurePageSize, setFeaturePageSize] = useState(5);
  const [rolePermissionPage, setRolePermissionPage] = useState(1);
  const [rolePermissionPageSize, setRolePermissionPageSize] = useState(5);

  useEffect(() => {
    if (!error) return undefined;
    const frame = requestAnimationFrame(() => {
      const target = errorBannerRef.current ||
        document.querySelector(".sf-root .sf-field-invalid, .sf-root [aria-invalid='true']");
      target?.scrollIntoView({ block: "center", behavior: "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [error, step]);

  const merchantLookupId = ownMerchantId || routeMerchantId || store.merchantId;
  const merchantRecord = merchants.find(
    (item) =>
      String(item.id) === String(merchantLookupId) ||
      String(item.merchantId) === String(merchantLookupId),
  );

  const merchantId = idOf(ownMerchantId || routeMerchantId || store.merchantId);
  const merchantOptionValue = (item) =>
    String(item?.id || item?.merchantId || "");
  const merchantMatches = (item, value) => Boolean(value) &&
    [item?.id, item?.merchantId, item?.merchantCode].some(
      (candidate) => candidate && String(candidate) === String(value),
    );
  const selectedMerchant = merchants.find((item) =>
    merchantMatches(item, routeMerchantId || store.merchantId || merchantId),
  );
  const merchantSelectValue = selectedMerchant
    ? merchantOptionValue(selectedMerchant)
    : String(routeMerchantId || "");
  const merchant =
    merchantInfo?.owner ||
    selectedMerchant ||
    merchants.find((item) => merchantMatches(item, merchantId)) ||
    null;
  const merchantName =
    merchant?.name ||
    merchant?.merchantName ||
    merchant?.businessDisplayName ||
    "Selected merchant";
  const rawMerchantRecord =
    merchant?._raw?.merchant ||
    merchant?._raw?.data?.merchant ||
    merchant?._raw?.data ||
    merchant?._raw ||
    merchantRecord?._raw?.merchant ||
    merchantRecord?._raw?.data?.merchant ||
    merchantRecord?._raw?.data ||
    merchantRecord?._raw ||
    {};
  const merchantCode = [
    merchant?.merchantCode,
    merchant?.merchant_code,
    merchant?.code,
    merchant?.merchantId,
    merchant?.merchant_id,
    merchantRecord?.merchantCode,
    merchantRecord?.merchant_code,
    merchantRecord?.code,
    merchantRecord?.merchantId,
    rawMerchantRecord.merchantCode,
    rawMerchantRecord.merchant_code,
    rawMerchantRecord.code,
  ]
    .map((value) => String(value || "").trim())
    .find(
      (value) =>
        value &&
        !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value),
    ) || "";

  useEffect(() => {
    if (!routeMerchantId && !storeId && !scopedToMerchant) {
      setStore((current) => current.merchantId ? blankStore() : current);
    }
  }, [routeMerchantId, storeId, scopedToMerchant]);
  const plan =
    subscription?.planDetails && typeof subscription.planDetails === "object"
      ? subscription.planDetails
      : subscription?.plan_details && typeof subscription.plan_details === "object"
        ? subscription.plan_details
        : subscription?.plan && typeof subscription.plan === "object"
          ? subscription.plan
          : merchantInfo?.plan || null;
  const subscriptionStoreTypeRefs = [
    ...planStoreTypeRefs(subscription),
    ...planStoreTypeRefs(plan),
  ];
  const merchantStoreTypeRefs = [merchantInfo?.typeId, merchantInfo?.typeName]
    .filter(Boolean)
    .map((value) => String(value).trim().toLowerCase());
  const allowedPlanStoreTypeRefs = subscriptionStoreTypeRefs.length
    ? subscriptionStoreTypeRefs
    : merchantStoreTypeRefs;
  const storeTypeOptions = storeTypes.filter((item) => {
    if (!allowedPlanStoreTypeRefs.length) return false;
    const identities = [item.id, item._id, item.storeTypeId, item.store_type_id, item.code,
      item.storeTypeCode, item.store_type_code, item.storeTypeName, item.store_type_name, item.name]
      .filter(Boolean)
      .map((value) => String(value).trim().toLowerCase());
    return allowedPlanStoreTypeRefs.some((value) => identities.includes(value));
  });
  const activeStoreTypeId =
    store.storeTypeId ||
    (!editing ? merchantInfo?.typeId : "") ||
    (!editing ? subscription?.storeTypeId : "") ||
    "";
  const selectedType =
    storeTypeOptions.find((item) => [item.id, item._id, item.storeTypeId, item.store_type_id, item.code, item.storeTypeCode, item.storeTypeName, item.name]
      .filter(Boolean)
      .some((value) => String(value).trim().toLowerCase() === String(activeStoreTypeId).trim().toLowerCase())) ||
    storeTypeOptions.find(
      (item) => [item.name, item.storeTypeName, item.code, item.storeTypeCode]
        .filter(Boolean)
        .some((value) => String(value).trim().toLowerCase() === String(store.type).trim().toLowerCase()),
    );
  const typeName =
    (editing && !store.storeTypeId ? store.type : selectedType?.name || store.type) || merchantInfo?.typeName || "";
  const restaurantStore = [selectedType?.name, selectedType?.storeTypeName, selectedType?.code, selectedType?.storeTypeCode, store.type, typeName]
    .some((value) => /\brestaurants?\b/i.test(String(value || "").replace(/[_-]+/g, " ")));
  useEffect(() => {
    if (!editing || !activeSubscriptions || !activeStoreTypeId && !typeName) return;
    const matchingSubscription = extractActiveSubscription(activeSubscriptions, {
      id: activeStoreTypeId,
      name: typeName,
    });
    setSubscription(matchingSubscription);
  }, [editing, activeSubscriptions, activeStoreTypeId, typeName]);
  const planPrice =
    subscription?.price ??
    subscription?.agreementPrice ??
    plan?.price ??
    plan?.amount;
  const storeLimit = configuredStoreLimit(subscription);

  const matchedPlan = useMemo(() => {
    const targets = [subscription?.planId, subscription?.plan_id, subscription?.planCode,
      subscription?.plan_code, subscription?.planName, subscription?.plan_name,
      plan?.id, plan?.planId, plan?.code, plan?.planCode, plan?.name, plan?.planName,
      merchant?.planId, merchant?.plan_id, merchant?.plan]
      .filter(Boolean).map((value) => String(value).trim().toLowerCase());
    const typeRefs = [activeStoreTypeId, store.storeTypeId, selectedType?.id, selectedType?.storeTypeId,
      selectedType?.code, selectedType?.storeTypeCode, selectedType?.name, store.type, typeName]
      .filter(Boolean).map((value) => String(value).trim().toLowerCase());
    const storeTypePlans = typeRefs.length
      ? masterPlans.filter((candidate) => planStoreTypeRefs(candidate).some((value) => typeRefs.includes(value)))
      : [];
    if (storeTypePlans.length === 1) return storeTypePlans[0];
    return (storeTypePlans.length ? storeTypePlans : masterPlans).find((candidate) =>
      [candidate.id, candidate.planId, candidate.plan_id, candidate.code, candidate.planCode,
        candidate.plan_code, candidate.name, candidate.planName, candidate.plan_name]
        .filter(Boolean).some((value) => targets.includes(String(value).trim().toLowerCase())),
    ) || null;
  }, [masterPlans, subscription, plan, merchant, activeStoreTypeId, store.storeTypeId, selectedType, store.type, typeName]);

  const hasPlansForStoreType = masterPlans.some((candidate) => {
    const typeRefs = [activeStoreTypeId, store.storeTypeId, selectedType?.id, selectedType?.storeTypeId,
      selectedType?.code, selectedType?.storeTypeCode, selectedType?.name, store.type, typeName]
      .filter(Boolean).map((value) => String(value).trim().toLowerCase());
    return typeRefs.length > 0 && planStoreTypeRefs(candidate).some((value) => typeRefs.includes(value));
  });

  const planName = matchedPlan?.name || matchedPlan?.planName || (hasPlansForStoreType
    ? "No compatible plan"
    : plan?.name ||
      plan?.planName ||
      subscription?.planName ||
      subscription?.plan_name ||
      subscription?.planCode ||
      subscription?.plan_code ||
      (typeof subscription?.plan === "string" ? subscription.plan : "") ||
      merchant?.plan ||
      "No active plan");
  const displayedPlanPrice = matchedPlan
    ? matchedPlan.basePrice ?? matchedPlan.base_price ?? matchedPlan.price ?? planPrice
    : hasPlansForStoreType ? null : planPrice;

  const billingModel = formatBillingLabel(
    matchedPlan?.billingModel || matchedPlan?.billing_model || (hasPlansForStoreType ? "" :
      subscription?.billingModel || subscription?.billing_model || subscription?.billingType || plan?.billingModel || plan?.billing_model),
  );
  const billingCycle = formatBillingLabel(
    matchedPlan?.billingCycle || matchedPlan?.billing_cycle || (hasPlansForStoreType ? "" :
      subscription?.billingCycle || subscription?.billing_cycle || plan?.billingCycle || plan?.billing_cycle),
  );
  const billing = billingCycle || billingModel || "—";
  const billingType = billingModel || billingCycle || "—";

  // Prefer the selected master plan. Subscription entitlements can be stale,
  // and store-type feature flags describe availability rather than plan access.
  const planFeatureList =
    matchedPlan?.includedFeatures ??
    matchedPlan?.included_features ??
    matchedPlan?.features ??
    (hasPlansForStoreType ? undefined :
      plan?.included_features ??
      plan?.includedFeatures ??
      plan?.entitlements ??
      subscription?.included_features ??
      subscription?.includedFeatures ??
      subscription?.entitlements) ??
    (embeddedStep !== null && readOnly ? typeFeatures : undefined);

  const includedFeatures = useMemo(() => {
    const raw = listFrom(planFeatureList);
    const knownFeatures = [...catalog, ...typeFeatures]
      .map(
        (item) =>
          item?.feature ||
          item?.featureDetails ||
          item?.featureDefinition ||
          item?.storeTypeFeature?.feature ||
          item?.data?.feature ||
          item,
      )
      .filter((item) => featureName(item));
    const identityValues = (item) => {
      const feature =
        typeof item === "object" && item
          ? item.feature ||
            item.featureDetails ||
            item.featureDefinition ||
            item
          : item;
      return [
        featureName(feature),
        feature?.id,
        feature?._id,
        feature?.featureId,
        feature?.feature_id,
        feature?.featureKey,
        feature?.feature_key,
        feature?.feature_code,
        feature?.code,
        feature?.featureCode,
      ]
        .filter((value) => value != null && value !== "")
        .map((value) => String(value).trim().toLowerCase());
    };
    const unique = [];
    const seen = new Set();
    for (const entry of raw) {
      const featureData =
        entry?.feature ||
        entry?.featureDetails ||
        entry?.featureDefinition ||
        entry;
      const flags = [
        entry?.included,
        entry?.isIncluded,
        entry?.is_included,
        entry?.planIncluded,
        entry?.plan_included,
        featureData?.included,
        featureData?.isIncluded,
        featureData?.is_included,
        featureData?.planIncluded,
        featureData?.plan_included,
      ];
      if (flags.some((value) => value === false)) continue;
      const access = String(
        entry?.planAccess ?? entry?.plan_access ??
        featureData?.planAccess ?? featureData?.plan_access ?? "",
      )
        .trim()
        .toUpperCase()
        .replace(/[\s-]+/g, "_");
      if (["NOT_INCLUDED", "EXCLUDED", "UNAVAILABLE"].includes(access)) continue;
      const identities = new Set(identityValues(entry));
      const match = knownFeatures.find(feature =>
        identityValues(feature).some(value => identities.has(value)),
      );
      const name = featureName(match) || featureName(entry) || [...identities][0] || "";
      const lower = name.toLowerCase();
      if (name && !seen.has(lower)) {
        seen.add(lower);
        unique.push(name);
      }
    }
    return unique;
  }, [planFeatureList, catalog, typeFeatures]);

  const featureRows = useMemo(() => {
    const source = activeStoreTypeId ? typeFeatures : catalog;
    const unique = new Map();
    source.forEach((row) => {
      const nested =
        row.feature ||
        row.featureDetails ||
        row.featureDefinition ||
        row.storeTypeFeature?.feature ||
        row.data?.feature ||
        row;
      const name = featureName(nested);
      if (name && !unique.has(name))
        unique.set(name, {
          ...nested,
          name,
          actions: featureActions(nested),
          category:
            nested.category || nested.category_name || nested.feature_category || nested.categoryName || row.category || row.category_name || "More",
          description: nested.description || nested.feature_description || nested.featureDescription || "",
          included: nested.included ?? row.included,
          planAccess: nested.planAccess ?? nested.plan_access ?? row.planAccess ?? row.plan_access,
          enabledForStore: nested.enabledForStore ?? nested.enabled_for_store ?? row.enabledForStore ?? row.enabled_for_store,
          defaultEnabled: (row.defaultEnabled ?? row.default_enabled) !== false,
        });
    });
    return [...unique.values()];
  }, [typeFeatures, catalog, activeStoreTypeId]);
  const roleById = useMemo(
    () => Object.fromEntries(roleDefinitions.map((role) => [role.id, role])),
    [roleDefinitions],
  );
  const roleIsSelected = (role) => {
    const keys = roleTemplateKeys(role);
    return roles.some(
      (roleId) =>
        roleId === role.id || keys.includes(String(roleId).toLowerCase()),
    );
  };
  const roleName = (id) => {
    const roleKey = String(id || "").trim().toLowerCase();
    const definition = roleById[id] || roleDefinitions.find((role) =>
      roleTemplateKeys(role).includes(roleKey),
    );
    return definition?.name || id;
  };
  const entitled = (name) => {
    const target = String(name || "")
      .trim()
      .toLowerCase();
    if (
      includedFeatures.some(
        (item) =>
          String(item || "")
            .trim()
            .toLowerCase() === target,
      )
    )
      return true;
    const feature = featureRows.find(
      (row) =>
        String(row.name || "")
          .trim()
          .toLowerCase() === target,
    );
    if (
      feature?.id &&
      includedFeatures.some(
        (item) =>
          String(item || "")
            .trim()
            .toLowerCase() === String(feature.id).toLowerCase(),
      )
    )
      return true;
    if (
      feature?.code &&
      includedFeatures.some(
        (item) =>
          String(item || "")
            .trim()
            .toLowerCase() === String(feature.code).toLowerCase(),
      )
    )
      return true;
    if (
      feature?.featureKey &&
      includedFeatures.some(
        (item) =>
          String(item || "")
            .trim()
            .toLowerCase() === String(feature.featureKey).toLowerCase(),
      )
    )
      return true;
    return false;
  };
  const planFeatureRows = featureRows.filter((row) => entitled(row.name));
  useEffect(() => {
    if (
      !editing ||
      loading ||
      merchantLoading ||
      subscriptionLoading ||
      mastersLoading ||
      featuresLoading ||
      !activeStoreTypeId ||
      loadedFeatureType.current !== JSON.stringify([merchantId, activeStoreTypeId]) ||
      (planFeatureList == null && !matchedPlan)
    ) return;

    // Older store records may retain features that were later removed from
    // the merchant's plan. Keep the editable selection aligned with the
    // features currently available to this merchant.
    const available = new Map();
    planFeatureRows.forEach((row) => {
      [row.name, row.id, row.code, row.featureKey]
        .filter((value) => value != null && value !== "")
        .forEach((value) => available.set(String(value).trim().toLowerCase(), row.name));
    });
    setEnabledFeatures((current) => {
      const next = [...new Set(current
        .map((value) => available.get(String(value || "").trim().toLowerCase()))
        .filter(Boolean))];
      return next.length === current.length && next.every((value, index) => value === current[index])
        ? current
        : next;
    });
  }, [
    editing,
    loading,
    merchantLoading,
    subscriptionLoading,
    mastersLoading,
    featuresLoading,
    activeStoreTypeId,
    merchantId,
    planFeatureList,
    matchedPlan,
    planFeatureRows,
  ]);
  const categories = [
    "All Features",
    ...new Set(planFeatureRows.map((row) => row.category).filter((category) => String(category).toLowerCase() !== "more")),
  ];
  const filteredFeatures = planFeatureRows.filter((row) => {
    const matchesCategory =
      featureCategory === "All Features" || row.category === featureCategory;
    return (
      matchesCategory &&
      `${row.name} ${row.description}`
        .toLowerCase()
        .includes(featureSearch.toLowerCase())
    );
  });
  const featurePageCount = Math.max(1, Math.ceil(filteredFeatures.length / featurePageSize));
  const currentFeaturePage = Math.min(featurePage, featurePageCount);
  const pagedFeatures = filteredFeatures.slice(
    (currentFeaturePage - 1) * featurePageSize,
    currentFeaturePage * featurePageSize,
  );
  const selectableFeatureNames = filteredFeatures.filter((row) => entitled(row.name)).map((row) => row.name);
  const allVisibleFeaturesSelected = selectableFeatureNames.length > 0 && selectableFeatureNames.every((name) => enabledFeatures.includes(name));
  const roleAvailableForStoreType = (role) =>
    storeTypeRoleIds === null ||
    storeTypeRoleIds.size === 0 ||
    roleTemplateKeys(role).some((key) => storeTypeRoleIds.has(key));
  const selectableRoleDefinitions = roleDefinitions.filter(roleAvailableForStoreType);
  // The store role endpoint can contain templates that are no longer enabled
  // for this merchant. Only expose roles present in the merchant's selected
  // role catalog in the employee assignment dropdown.
  const employeeRoleOptions = needsEmployees
    ? roles.map((roleId) => {
        const key = String(roleId).trim().toLowerCase();
        const definition = roleDefinitions.find((role) =>
          role.id === roleId || roleTemplateKeys(role).includes(key),
        );
        return { id: roleId, name: definition?.name || roleName(roleId) };
      })
    : roles.filter((roleId) => {
        const key = String(roleId).trim().toLowerCase();
        return selectableRoleDefinitions.some((role) => roleTemplateKeys(role).includes(key));
      });
  const activeEmployees = employees.filter(
    (employee) =>
      String(employee.status || "").toUpperCase() === "ACTIVE" ||
      employee.status === "Active",
  );
  const employeeRows = activeEmployees.filter((employee) => {
    const query = employeeSearch.toLowerCase();
    const matchText =
      `${employee.name} ${employee.id} ${employee.phone} ${employee.email} ${employee.role}`
        .toLowerCase()
        .includes(query);
    const assigned = employeeAssignments.some(
      (item) => item.employeeId === String(employee.id ?? employee.employeeId),
    );
    return (
      matchText &&
      (employeeFilter === "All" ||
        (employeeFilter === "Assigned" ? assigned : !assigned))
    );
  });

  const pageSize = employeePageSize;
  const pageCount = Math.max(1, Math.ceil(employeeRows.length / pageSize));
  const currentEmployeePage = Math.min(employeePage, pageCount);
  const pagedEmployees = employeeRows.slice(
    (currentEmployeePage - 1) * pageSize,
    currentEmployeePage * pageSize,
  );
  const allActiveEmployeesSelected =
    activeEmployees.length > 0 &&
    activeEmployees.every((employee) => {
      const employeeId = String(employee.id ?? employee.employeeId ?? "");
      return employeeAssignments.some((item) => item.employeeId === employeeId);
    });

  const currencyCode =
    store.currency ||
    COUNTRIES[store.country]?.currency ||
    subscription?.currency ||
    "";
  const countrySettings = COUNTRIES[store.country];
  const enabledCount = enabledFeatures.length;
  const permissionCount = (role) =>
    Object.values(permissions[role] || {}).reduce(
      (sum, actions) =>
        sum + Object.values(actions || {}).filter(Boolean).length,
      0,
    );

  // Initial Load: Merchants, Global Feature Catalog, and Existing Store if editing
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setMastersLoading(true);
      setLoadError("");
      try {
        const [result, featuresResult] = await Promise.all([
          editing || embeddedStep !== null ? Promise.resolve([]) : pendingStoreRead("store-setup-merchants", () => listMerchants()).catch(() => []),
          editing || embeddedAccess || scopedToMerchant ? Promise.resolve([]) : pendingStoreRead("store-setup-features", () => listFeatures()).catch(() => []),
        ]);
        if (!cancelled) {
          setMerchants(
            Array.isArray(result)
              ? result
              : result?.merchants || result?.data?.merchants || [],
          );
          setCatalog(
            Array.isArray(featuresResult)
              ? featuresResult.filter(
                  (item) =>
                    String(item.status || "Active").toUpperCase() !==
                    "INACTIVE",
                )
              : [],
          );
        }
        if (storeId) {
          const response = existingStore || await pendingStoreRead(`store:${storeId}`, () => api.get(endpoints.store(encodeURIComponent(storeId))));
          const saved = response?.store || response;
          if (!cancelled) {
            const normalizedStore = normalizeStore(saved);
            const address =
              saved.address && typeof saved.address === "object"
                ? saved.address
                : {};
            const savedStore = {
              ...blankStore(
                routeMerchantId || normalizedStore.merchantId || saved.merchant,
              ),
              ...saved,
              merchantId:
                routeMerchantId || idOf(normalizedStore.merchantId || saved.merchant),
              id: normalizedStore.id || saved.storeID || saved.storeId || saved.store_id || saved.id || "",
              name: normalizedStore.storeName || saved.store_name || saved.name || "",
              type:
                saved.storeType?.storeTypeCode || saved.storeType?.code ||
                saved.store_type?.store_type_code || saved.store_type?.code ||
                saved.storeTypeCode || saved.store_type_code ||
                normalizedStore.storeTypeName || saved.store_type_name ||
                (typeof saved.storeType === "string" ? saved.storeType : "") ||
                (typeof saved.store_type === "string" ? saved.store_type : "") || saved.type || "",
              storeTypeId: String(
                normalizedStore.storeTypeId || saved.store_type_id || saved.storeType?.id || saved.store_type?.id || "",
              ),
              storeCode: normalizedStore.storeCode || saved.code || "",
              phone: normalizedStore.phone || "",
              email: normalizedStore.email || "",
              url: normalizedStore.url || "",
              logo: saved.logoUrl || saved.logo_url || saved.logo || "",
              addressLine1:
                normalizedStore.addressLine1 || saved.address_line1 ||
                address.addressLine1 ||
                address.address_line1 ||
                address.street ||
                (typeof saved.address === "string" ? saved.address : ""),
              addressLine2: normalizedStore.addressLine2 || saved.address_line2 || address.addressLine2 || address.address_line2 || "",
              city: normalizedStore.city || address.city || "",
              state: normalizedStore.state || address.state || "",
              zip: normalizedStore.zip || saved.postal_code || address.zipCode || address.zip_code || "",
              country: normalizedStore.country || address.country || "",
              timezone: normalizedStore.timezone || "",
              currency: normalizedStore.currency || "",
              defaultLanguage: normalizedStore.defaultLanguage || "",
              status: String(saved.status || "ACTIVE").toUpperCase() === "INACTIVE"
                ? "Inactive"
                : "Active",
              hours: normalizeHours(
                saved.hours || saved.onboardingSetup?.hours,
              ),
            };
            hoursRef.current = savedStore.hours;
            setStore(savedStore);
            setEnabledFeatures(
              (
                saved.features ||
                saved.enabled_features ||
                saved.enabledFeatures ||
                saved.onboardingSetup?.features ||
                saved.onboarding_setup?.features ||
                []
              )
                .map(featureName)
                .filter(Boolean),
            );
            setSavedRolePermissions(
              flattenRolePermissions(
                saved.role_permissions || saved.rolePermissions ||
                  saved.onboarding_setup?.role_permissions ||
                  saved.onboardingSetup?.rolePermissions,
              ),
            );
          }
        }
      } catch (err) {
        if (!cancelled)
          setLoadError(err?.message || "Unable to load the store setup.");
      } finally {
        if (!cancelled) {
          setLoading(false);
          setMastersLoading(false);
        }
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [routeMerchantId, storeId, reload, scopedToMerchant]);

  useEffect(() => {
    if (step < 1 || embeddedAccess || scopedToMerchant) return;
    const requestKey = `${merchantId || "global"}:${reload}`;
    if (requestedFormPlanCatalog.current === requestKey) return;
    requestedFormPlanCatalog.current = requestKey;
    let active = true;
    pendingStoreRead("store-setup-plans", () => listPlans())
      .then((rows) => {
        if (active) setMasterPlans(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (active) setMasterPlans([]);
      });
    return () => { active = false; };
  }, [step, embeddedAccess, scopedToMerchant, merchantId, reload]);

  useEffect(() => {
    let cancelled = false;
    if (embeddedAccess && (loading || merchantLoading || activeStoreTypeId)) {
      setStoreTypesLoading(false);
      return;
    }
    const catalogKey = `global:${reload}`;
    if (loadedStoreTypeCatalog.current === catalogKey) return;
    setStoreTypesLoading(true);

    async function loadStoreTypes() {
      try {
        if (scopedToMerchant) {
          const merchantRes = await storeTypesApi.getForMerchant(merchantId).catch(() => null);
          const merchantTypes = (
            merchantRes?.storeTypes ||
            merchantRes?.data?.storeTypes ||
            merchantRes?.data?.items ||
            merchantRes?.data ||
            (Array.isArray(merchantRes) ? merchantRes : [])
          ).filter((item) => String(item.status || "ACTIVE").toUpperCase() !== "INACTIVE");
          if (merchantTypes.length) {
            if (!cancelled) {
              setStoreTypes(merchantTypes);
              loadedStoreTypeCatalog.current = catalogKey;
            }
            return;
          }
          const typeId = merchantInfo?.typeId || store.storeTypeId;
          const typeName = merchantInfo?.typeName ||
            (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(store.type)) ? store.type : "") ||
            "Store type";
          if (!cancelled) setStoreTypes(typeId ? [{ id: typeId, name: typeName, storeTypeName: typeName, status: "Active" }] : []);
          return;
        }
        const masterRes = await pendingStoreRead("store-setup-store-types", () => storeTypesApi.getAll())
          .catch(() => ({ storeTypes: [] }));
        const masterTypes = (
          masterRes?.storeTypes ||
          masterRes?.data?.storeTypes ||
          masterRes?.data ||
          (Array.isArray(masterRes) ? masterRes : [])
        ).filter(
          (item) =>
            String(item.status || "ACTIVE").toUpperCase() !== "INACTIVE",
        );

        if (masterTypes.length) {
          if (!cancelled) {
            setStoreTypes(masterTypes);
            loadedStoreTypeCatalog.current = catalogKey;
          }
          return;
        }

        if (merchantId) {
          try {
            const merchantRes = await pendingStoreRead(`merchant-store-types:${merchantId}`, () => storeTypesApi.getForMerchant(merchantId));
            const merchantTypes = (
              merchantRes?.storeTypes ||
              merchantRes?.data?.storeTypes ||
              merchantRes?.data ||
              (Array.isArray(merchantRes) ? merchantRes : [])
            ).filter(
              (item) =>
                String(item.status || "ACTIVE").toUpperCase() !== "INACTIVE",
            );
            if (!cancelled) {
              setStoreTypes(merchantTypes);
              loadedStoreTypeCatalog.current = catalogKey;
            }
            return;
          } catch {
            // Fall back to the master store-type list for platform admins.
          }
        }
        if (!cancelled) {
          setStoreTypes(masterTypes);
          loadedStoreTypeCatalog.current = catalogKey;
        }
      } catch (err) {
        if (!cancelled) {
          setStoreTypes([]);
          setLoadError(err?.message || "Unable to load store types.");
        }
      } finally {
        if (!cancelled) setStoreTypesLoading(false);
      }
    }

    loadStoreTypes();
    return () => {
      cancelled = true;
    };
  }, [merchantId, merchantInfo?.typeId, merchantInfo?.typeName, store.storeTypeId, store.type, reload, featuresOnly, scopedToMerchant, embeddedAccess && loading, embeddedAccess && merchantLoading, embeddedAccess && activeStoreTypeId]);

  useEffect(() => {
    if (!storeTypeOptions.length) return;
    const wantedId = String(store.storeTypeId || "").trim().toLowerCase();
    const wantedName = String(store.type || "").trim().toLowerCase();
    if (!wantedId && !wantedName) return;
    const identities = (item) => [item.id, item.storeTypeId, item.store_type_id, item._id, item.code, item.storeTypeCode, item.store_type_code, item.name, item.storeTypeName]
      .filter(Boolean).map((value) => String(value).trim().toLowerCase());
    const match = (wantedId && storeTypeOptions.find((item) => identities(item).slice(0, 6).includes(wantedId))) ||
      (wantedName && storeTypeOptions.find((item) => identities(item).includes(wantedName)));
    if (!match) return;
    const value = String(
      match.id ?? match.storeTypeId ?? match.code ?? match.name,
    );
    if (store.storeTypeId === value) return;
    setStore((current) => ({
      ...current,
      storeTypeId: value,
      type: match.name || match.storeTypeName || current.type,
    }));
  }, [storeTypeOptions, store.storeTypeId, store.type]);

  // Load merchant context
  useEffect(() => {
    let cancelled = false;
    setMerchantInfo(null);
    setSubscription(null);
    setActiveSubscriptions(null);
    setMerchantStores([]);
    setMerchantError("");
    setRoleDefinitions([]);
    setRolesError("");
    setMerchantLoading(Boolean(merchantId));
    if (!merchantId) return;

    async function loadMerchantContext() {
      try {
        // Store Configuration's Employees panel already has the merchant ID
        // and display name from the loaded store. Avoid fetching the full
        // merchant record (which includes unrelated profile data) just to
        // render employee assignments and their role options.
        const employeePanelMerchant = editing && embeddedStep === 4
          ? {
              merchant: {
                ...(merchantContext || {}),
                id: merchantContext?.id || merchantId,
                storeTypeId: store.storeTypeId || existingStore?.storeTypeId || existingStore?.store_type_id,
                storeTypeName: store.storeTypeName || store.type || existingStore?.storeTypeName || existingStore?.store_type_name,
              },
              subscription: existingStore?.subscription,
            }
          : null;
        const embeddedReadOnlyMerchant = editing && embeddedStep !== null && readOnly
          ? {
              merchant: {
                ...(merchantContext || {}),
                id: merchantContext?.id || merchantId,
                storeTypeId: store.storeTypeId || existingStore?.storeTypeId || existingStore?.store_type_id,
                storeTypeName: store.storeTypeName || store.type || existingStore?.storeTypeName || existingStore?.store_type_name,
              },
              subscription: existingStore?.subscription,
            }
          : null;
        const [result, storesResult] = await Promise.all([
          employeePanelMerchant || embeddedReadOnlyMerchant || pendingStoreRead(`merchant:${merchantId}`, () => getMerchant(merchantId)).catch(() => ({
              merchant: merchantContext,
              subscription: existingStore?.subscription,
            })),
          !editing && !embeddedAccess
            ? pendingStoreRead(`merchant-stores:${merchantId}`, () => api.get(endpoints.merchantStores(encodeURIComponent(merchantId)))).catch(() => null)
            : Promise.resolve(null),
        ]);
        if (cancelled) return;

        const info = unwrapMerchant(result);
        if (!idOf(info.owner))
          throw new Error("Merchant details were not returned.");
        setMerchantInfo(info);
        if (editing) setMerchants([info.owner]);
        setActiveSubscriptions(null);
        setSubscription(info.subscription);
        const listed = storeListFromResponse(storesResult);
        const response = result?.raw || result || {};
        const fallback =
          result?.stores ??
          response.stores ??
          response.data?.stores ??
          info.owner.stores ??
          [];
        const rows = listed.length ? listed : storeListFromResponse(fallback);
        setMerchantStores(rows.map(normalizeStore));
        // A new store starts with no role assignments; the user selects them explicitly.
        if (!editing) {
          setStore((current) => ({
            ...current,
            merchantId,
            type: info.typeName,
            storeTypeId: info.typeId,
            country: "India",
            currency: "INR",
            timezone: "Asia/Kolkata",
            defaultLanguage: info.owner.defaultLanguage || "",
          }));
          setRoles([]);
          setActiveRole("");
          loadedRolePermissions.current = new Set();
          setPermissions({});
          setPermissionAvailability({});
          setRoleFeatureRows({});
        }
      } catch (err) {
        if (!cancelled)
          setMerchantError(
            err?.message || "Unable to load the selected merchant.",
          );
      } finally {
        if (!cancelled) setMerchantLoading(false);
      }
    }
    loadMerchantContext();
    return () => {
      cancelled = true;
    };
  }, [merchantId, editing, reload, embeddedAccess, merchantContext, existingStore]);

  useEffect(() => {
    if (!editing || step < 1 || !merchantId || (embeddedStep !== null && readOnly)) return;
    const requestKey = `${merchantId}:${reload}`;
    if (requestedActiveSubscription.current === requestKey) return;
    requestedActiveSubscription.current = requestKey;
    let active = true;
    pendingStoreRead("subscription-list", () => listSubscriptions())
      .then((result) => {
        if (!active) return;
        const rows = subscriptionRowsForMerchant(result, merchantId);
        const subscriptions = rows || result;
        setActiveSubscriptions(subscriptions);
        setSubscription(extractActiveSubscription(subscriptions) || merchantInfo?.subscription || null);
      })
      .catch(() => {
        if (active) setActiveSubscriptions(null);
      });
    return () => { active = false; };
  }, [editing, step, merchantId, reload, embeddedStep, readOnly, merchantInfo?.subscription]);
  useEffect(() => {
    if (!needsRoles || !merchantId) return;
    let active = true;
    pendingStoreRead(`merchant-available-roles:${merchantId}`, () => merchantRoleTemplatesApi.getAvailable(merchantId))
      .then(response => {
        if (!active) return;
        const definitions = readMerchantSelectedTemplates(response);
        setRoleDefinitions(definitions);
        if (rolesReadOnly) {
          const assigned = definitions.map((role) => role.id);
          setSavedRoleKeys([...new Set(definitions.flatMap((role) => roleTemplateKeys(role)))]);
          setRoles(assigned);
          setActiveRole((current) => assigned.includes(current) ? current : assigned[0] || "");
          setRolesLoading(false);
        }
      })
      .catch(error => { if (active) setRolesError(error.message); });
    return () => { active = false; };
  }, [needsRoles, merchantId, reload, rolesReadOnly]);
  useEffect(() => {
    let active = true;
    if (!needsEmployees || !merchantId) {
      setEmployees([]);
      setEmployeesLoading(false);
      return () => { active = false; };
    }
    setEmployeesLoading(true);
    pendingStoreRead(`employees:${merchantId}`, () => listMerchantEmployees(merchantId))
      .then(response => {
        if (!active) return;
        const rows = Array.isArray(response)
          ? response
          : response?.employees ?? response?.data?.employees ?? response?.data?.data?.employees ?? [];
        if (!Array.isArray(rows)) throw new Error("The merchant employee list could not be read.");
        setEmployees(rows.map(employee => ({ ...employee, id: employee.id || employee.employeeId, name: employee.name || employee.employeeName || [employee.firstName || employee.first_name, employee.lastName || employee.last_name].filter(Boolean).join(" ") })));
      }).catch(error => {
        if (active) {
          setEmployees([]);
          setMerchantError(error.message || "Unable to load merchant employees.");
        }
      }).finally(() => { if (active) setEmployeesLoading(false); });
    return () => { active = false; };
  }, [needsEmployees, merchantId, reload]);
  // Only offer role templates mapped to this store's selected store type.
  useEffect(() => {
    let cancelled = false;
    if (!activeStoreTypeId) {
      lastLoadedStoreTypeRolesRef.current = "";
      setStoreTypeRoleIds(null);
      setStoreTypeRolesLoading(false);
      setRolesError("");
      return;
    }
    if (!needsRoles) return;
    if (rolesReadOnly) {
      setStoreTypeRoleIds(new Set(roleDefinitions.flatMap((row) => roleTemplateKeys(row))));
      setStoreTypeRolesLoading(false);
      return;
    }
    // The embedded Employees panel gets its enabled role choices from the
    // merchant's available-role response and does not need the store-type
    // role-mapping catalog.
    if (needsEmployees) return;
    if (scopedToMerchant || embeddedStep === 3 || editing) {
      const ids = roleDefinitions
        .filter((row) => row.selected && String(row.storeTypeId).toLowerCase() === String(activeStoreTypeId).toLowerCase())
        .filter((row) => row.enabled !== false && row.active !== false && String(row.status || "ACTIVE").toUpperCase() === "ACTIVE")
        .flatMap((row) => roleTemplateKeys(row));
      setStoreTypeRoleIds(new Set(ids));
      setStoreTypeRolesLoading(false);
      return;
    }
    const cacheKey = `${activeStoreTypeId}:${reload}`;
    if (lastLoadedStoreTypeRolesRef.current === cacheKey && storeTypeRoleIds !== null) {
      return;
    }
    setStoreTypeRolesLoading(true);
    setRolesError("");
    pendingStoreRead(`store-type-roles:${activeStoreTypeId}:platform`, () => roleTemplatesApi.getForStoreType(activeStoreTypeId))
      .then((response) => {
        if (cancelled) return;
        lastLoadedStoreTypeRolesRef.current = cacheKey;
        const rows = readRoleTemplatesList(response);
        const ids = rows
          .filter((row) => {
            const status = String(
              row.status || row.roleTemplate?.status || "ACTIVE",
            ).toUpperCase();
            return (
              row.enabled !== false &&
              row.active !== false &&
              status === "ACTIVE"
            );
          })
          .flatMap((row) => roleTemplateKeys(row));
        setStoreTypeRoleIds(new Set(ids));
      })
      .catch((err) => {
        if (!cancelled) {
          setRolesError(
            err?.message ||
              "Unable to load role templates for this store type.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setStoreTypeRolesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeStoreTypeId, merchantId, reload, needsRoles, scopedToMerchant, embeddedStep, editing, roleDefinitions, rolesReadOnly]);

  useEffect(() => {
    if (storeTypeRoleIds === null || storeTypeRolesLoading || !activeStoreTypeId || storeTypeRoleIds.size === 0) return;
    setRoles((current) => {
      if (!editing && current.length === 0 && roleDefinitions.length > 0) {
        const defaultRoles = roleDefinitions
          .filter((role) => roleTemplateKeys(role).some((key) => storeTypeRoleIds.has(key)))
          .map((role) => role.id);
        if (defaultRoles.length > 0) {
          setActiveRole((act) => act || defaultRoles[0]);
          return defaultRoles;
        }
      }
      const allowed = current.flatMap((roleId) => {
        const role = roleDefinitions.find(
          (item) =>
            item.id === roleId ||
            roleTemplateKeys(item).includes(String(roleId).toLowerCase()),
        );
        if (!role) return [roleId];
        const keys = roleTemplateKeys(role);
        const saved = keys.some((key) => savedRoleKeys.includes(key));
        const allowedForType = keys.some((key) => storeTypeRoleIds.has(key));
        if (!allowedForType && !saved) return [];
        return [role.id];
      });
      const unique = [...new Set(allowed)];
      if (
        unique.length === current.length &&
        unique.every((id, index) => id === current[index])
      ) {
        return current;
      }
      return unique;
    });
  }, [storeTypeRoleIds, storeTypeRolesLoading, activeStoreTypeId, roleDefinitions, savedRoleKeys, editing]);

  // Load Store-Type Features
  useEffect(() => {
    let cancelled = false;
    if (!needsEmployees || !editing || !merchantId || !storeId) return;
    pendingStoreRead(`store-employees:${merchantId}:${storeId}`, () => listStoreEmployees(merchantId, storeId))
      .then((response) => {
        if (cancelled) return;
        const rows = Array.isArray(response) ? response : response?.employees ?? response?.data?.employees ?? [];
        setEmployeeAssignments(
          rows
            .map((item) => ({
              employeeId: String(item.employeeId || item.employee_id || item.id || ""),
              role:
                item.roleTemplateId ||
                item.role_template_id ||
                item.roleTemplate?.id ||
                item.role_template?.id ||
                item.role?.id ||
                item.role ||
                "",
              roleName: item.roleTemplate?.name || item.role_template?.name || item.roleName || item.role_name || item.role?.name || "",
              pin: "",
              savedPin: [item.loginPin, item.login_pin, item.employeeLoginPin, item.employee_login_pin, item.pin]
                .map(value => String(value ?? ""))
                .find(value => /^\d{6}$/.test(value)) || "",
              pinSet: [item.pinSet, item.pin_set, item.hasLoginPin].some(
                (value) => value === true || value === "t" || value === "true" || value === 1,
              ) || Boolean(item.loginPinHash || item.loginPin || item.login_pin || item.employeeLoginPin || item.employee_login_pin || item.pin),
            }))
            .filter((item) => item.employeeId),
        );
      })
      .catch(() => {
        if (!cancelled) setEmployeeAssignments([]);
      });
    return () => {
      cancelled = true;
    };
  }, [editing, merchantId, storeId, reload, needsRoles, needsEmployees]);

  useEffect(() => {
    let cancelled = false;
    if (!needsRoles || needsEmployees || !editing || !merchantId || !storeId) {
      setSavedRolePermissions([]);
      return;
    }
    pendingStoreRead(`store-role-permissions:${merchantId}:${storeId}`, () => listStoreRolePermissions(merchantId, storeId))
      .then((response) => {
        if (cancelled) return;
        const rows = flattenRolePermissions(response);
        if (rows.length) setSavedRolePermissions(rows);
      })
      .catch(() => {
        // Keep permissions already hydrated from store detail if this optional
        // flat permissions read is unavailable.
      });
    return () => {
      cancelled = true;
    };
  }, [editing, merchantId, storeId, reload, needsRoles, needsEmployees]);

  useEffect(() => {
    let cancelled = false;
    if (!needsRoles || !editing || !merchantId || !storeId) return;
    if (rolesReadOnly) {
      setRolesLoading(false);
      return;
    }
    setRolesLoading(true);
    setRolesError("");
    pendingStoreRead(`store-role-templates:${merchantId}:${storeId}`, () => storeRoleTemplatesApi.list(merchantId, storeId))
      .then((response) => {
        if (cancelled) return;
        const rows = readStoreRoleTemplates(response);
        const keys = [...new Set(rows.flatMap((row) => roleTemplateKeys(row)))];
        appliedRoleSnapshot.current = "";
        setSavedRoleKeys(keys);
        const assigned = rows
          .map((row) => row.roleTemplateId || row.id)
          .filter(Boolean);
        setRoles(assigned);
        setActiveRole(assigned[0] || "");
        loadedRolePermissions.current = new Set();
        // A role may have been edited earlier in this mounted wizard. Clear
        // that local-edit guard before hydrating the persisted permission
        // rows, or the edit screen will keep stale unchecked/default values.
        editedPermissionRoles.current = new Set();
      })
      .catch((err) => {
        if (!cancelled)
          setRolesError(err?.message || "Unable to load store role templates.");
      })
      .finally(() => {
        if (!cancelled) setRolesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [editing, merchantId, storeId, reload, needsRoles, needsEmployees, rolesReadOnly]);

  useEffect(() => {
    if (!rolesReadOnly || !savedRolePermissions.length || !roleDefinitions.length) return;
    const nextPermissions = {};
    const nextRows = {};
    roleDefinitions.forEach((role) => {
      const keys = new Set(roleTemplateKeys(role));
      const rows = savedRolePermissions.filter((row) =>
        keys.has(String(row.role_template_id || row.roleTemplateId || row.role_id || "").trim().toLowerCase()) ||
        keys.has(String(row.role_name || row.roleName || "").trim().toLowerCase()),
      );
      if (!rows.length) return;
      const matrix = {};
      const featureRows = new Map();
      rows.forEach((row) => {
        const name = String(row.feature_name || row.featureName || "").trim();
        const action = normalizePermissionAction(row.permission_action || row.permissionAction || "");
        if (!name || !action) return;
        matrix[name] ||= Object.fromEntries(STANDARD_ACTIONS.map((permission) => [permission, false]));
        matrix[name][action] = permissionAllowed(row.allowed);
        if (!featureRows.has(name)) featureRows.set(name, { name, actions: STANDARD_ACTIONS });
      });
      nextPermissions[role.id] = matrix;
      nextRows[role.id] = [...featureRows.values()];
      loadedRolePermissions.current.add(role.id);
    });
    setPermissions((current) => ({ ...current, ...nextPermissions }));
    setRoleFeatureRows((current) => ({ ...current, ...nextRows }));
    setPermissionsLoading(false);
  }, [rolesReadOnly, savedRolePermissions, roleDefinitions]);

  useEffect(() => {
    if (!editing) return;
    if (rolesLoading || merchantLoading || storeTypeRolesLoading || storeTypeRoleIds === null) return;
    if (!roleDefinitions.length) return;
    const snapshot = savedRoleKeys.join("|");
    if (appliedRoleSnapshot.current === snapshot) return;
    const selected = roleDefinitions
      .filter((role) => roleTemplateKeys(role).some((key) => savedRoleKeys.includes(key)))
      .map((role) => role.id);
    appliedRoleSnapshot.current = snapshot;
    if (savedRoleKeys.length && !selected.length) return;
    setRoles(selected);
    setActiveRole((current) => (selected.includes(current) ? current : selected[0] || ""));
  }, [
    editing,
    rolesLoading,
    merchantLoading,
    storeTypeRolesLoading,
    storeTypeRoleIds,
    roleDefinitions,
    savedRoleKeys,
  ]);

  useEffect(() => {
    let cancelled = false;
    if (!needsRoles || needsEmployees || !activeRole || !roles.includes(activeRole) || rolesReadOnly) return;
    if (editedPermissionRoles.current.has(activeRole)) return;
    setPermissionsLoading(true);
    const roleScope = JSON.stringify([activeRole, store.storeTypeId, reload]);
    if (!roleResponses.current.has(roleScope)) {
      roleResponses.current.set(roleScope,
        pendingStoreRead(`role-features:${roleScope}:${scopedToMerchant ? merchantId : "platform"}`, () => scopedToMerchant
          ? merchantRoleTemplatesApi.getFeatures(merchantId, activeRole, store.storeTypeId)
          : roleTemplatesApi.getFeatures(activeRole, store.storeTypeId ? [store.storeTypeId] : []))
          .catch(error => { roleResponses.current.delete(roleScope); throw error; }));
    }
    roleResponses.current.get(roleScope)
      .then((response) => {
        if (cancelled) return;
        const built = buildRolePermissionState(response, enabledFeatures);
        const roleDefinition = roleDefinitions.find((role) => role.id === activeRole);
        const roleName = roleDefinition?.name || "";
        const matrix = applySavedRolePermissions(
          built.matrix,
          savedRolePermissions,
          activeRole,
          roleName,
        );
        if (isDefaultPermissionRole(roleDefinition)) {
          for (const feature of built.rows) {
            if (!enabledFeatures.includes(feature.name) || !entitled(feature.name)) continue;
            matrix[feature.name] = Object.fromEntries(
              STANDARD_ACTIONS.map((action) => [action, true]),
            );
          }
        }
        loadedRolePermissions.current.add(activeRole);
        setPermissions((current) => {
          if (current[activeRole]) return current;
          return { ...current, [activeRole]: matrix };
        });
        setPermissionAvailability((current) => ({
          ...current,
          [activeRole]: built.availability,
        }));
        setRoleFeatureRows((current) => ({
          ...current,
          [activeRole]: built.rows,
        }));
      })
      .catch((err) => {
        if (!cancelled)
          setRolesError(
            err?.message || "Unable to load role template permissions.",
          );
      })
      .finally(() => {
        if (!cancelled) setPermissionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeRole,
    roles,
    store.storeTypeId,
    enabledFeatures,
    savedRolePermissions,
    roleDefinitions,
    merchantId,
    scopedToMerchant,
    rolesReadOnly,
  ]);

  useEffect(() => {
    let cancelled = false;
    if (!needsFeatureEntitlements) return;
    loadedFeatureType.current = "";
    setTypeFeatures([]);
    if (!merchantId || !activeStoreTypeId) {
      setFeaturesLoading(false);
      return;
    }
    setFeaturesLoading(true);
    const featureScope = JSON.stringify([merchantId, activeStoreTypeId]);
    pendingStoreRead(`merchant-store-type-features:${merchantId}:${activeStoreTypeId}`, () => scopedToMerchant
      ? storeTypesApi.getMerchantFeatures(merchantId, activeStoreTypeId)
      : storeTypesApi.getMerchantFeatures(merchantId, activeStoreTypeId).catch(() => storeTypesApi.getFeatures(activeStoreTypeId)))
      .then((data) => {
        if (!cancelled) {
          loadedFeatureType.current = featureScope;
          // This endpoint returns the merchant's selected feature assignments.
          // An empty selection is meaningful: do not substitute the full
          // store-type catalog (`all`) or the screen will expose unselected
          // features as if the merchant had enabled them.
          setTypeFeatures(listFrom(data));
        }
      })
      .catch((err) => {
        if (!cancelled)
          setLoadError(err?.message || "Unable to load store-type features.");
      })
      .finally(() => {
        if (!cancelled) setFeaturesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [merchantId, activeStoreTypeId, reload, needsFeatureEntitlements, scopedToMerchant]);

  // Embedded Features only needs the plan catalog when entitlement data is absent.
  useEffect(() => {
    if (scopedToMerchant || (embeddedStep !== null && readOnly) || ((!embeddedAccess && !editing) || !needsFeatureEntitlements || loading || merchantLoading || !merchantInfo)) return;
    const selectedPlanKey = String(
      subscription?.planId || subscription?.plan_id || subscription?.planCode ||
      subscription?.plan_code || subscription?.planName || subscription?.plan_name ||
      plan?.id || plan?.planId || plan?.code || plan?.planCode || plan?.name ||
      merchant?.planId || merchant?.plan_id || merchant?.plan || "",
    ).trim().toLowerCase();
    if (!selectedPlanKey || matchedPlan || masterPlans.length > 0) return;
    const requestScope = `${merchantId}:${selectedPlanKey}`;
    if (requestedPlanCatalog.current === requestScope) return;
    requestedPlanCatalog.current = requestScope;
    pendingStoreRead("store-setup-plans", () => listPlans())
      .then(rows => setMasterPlans(Array.isArray(rows) ? rows : []))
      .catch(error => setLoadError(error.message || "Unable to load plan entitlements."));
  }, [featuresOnly, needsFeatureEntitlements, loading, merchantLoading, merchantInfo, subscription, plan, merchant, matchedPlan, masterPlans.length, merchantId, scopedToMerchant]);
  const changeMerchant = (id) => {
    if (saveLock.current) return;
    imageGeneration.current += 1;
    loadedRolePermissions.current = new Set();
    setStore(blankStore(id));
    hoursRef.current = blankHours();
    permissionsRef.current = {};
    editedPermissionRoles.current = new Set();
    setMerchantInfo(null);
    setSubscription(null);
    setEmployees([]);
    setTypeFeatures([]);
    setEnabledFeatures([]);
    lastLoadedStoreTypeRolesRef.current = "";
    setStoreTypeRoleIds(null);
    setRoleDefinitions([]);
    setRoles([]);
    setActiveRole("");
    setPermissions({});
    setPermissionAvailability({});
    setRoleFeatureRows({});
    setRolesError("");
    setEmployeeAssignments([]);
    setPinEditorId("");
    setPinDraft("");
    setPinError("");
    setEmployeeSearch("");
    setEmployeeFilter("All");
    setEmployeePage(1);
    setFeatureSearch("");
    setFeatureCategory("All Features");
    setFeaturePage(1);
    setError("");
    setStep(0);
  };

  useEffect(() => {
    if (!editing) changeMerchant(ownMerchantId || routeMerchantId || "");
  }, [routeMerchantId, storeId, ownMerchantId]);

  const clearStoreValidation = () => setError((current) =>
    current.includes("FIELD::") ? "" : current,
  );
  const updateStore = (key, value) => {
    clearStoreValidation();
    setStore((current) => ({ ...current, [key]: value }));
  };
  const updateHours = (index, key, value) => {
    clearStoreValidation();
    const hours = hoursRef.current.map((row, i) =>
      i === index ? { ...row, [key]: value } : row,
    );
    hoursRef.current = hours;
    setStore((current) => ({ ...current, hours }));
  };
  const copyScheduleToAll = () => {
    const base = hoursRef.current[0] || blankHours()[0];
    const hours = DAYS.map((day) => ({ ...base, day }));
    hoursRef.current = hours;
    setStore((current) => ({ ...current, hours }));
  };
  const setLogoFile = (key, file) => {
    if (!file) return;
    const limit = key === "logo" ? 2 : 5;
    if (
      !["image/png", "image/jpeg"].includes(file.type) ||
      file.size > limit * 1024 * 1024
    ) {
      setError("Choose a PNG or JPG file no larger than " + limit + " MB.");
      return;
    }
    if (key === "logo") logoFile.current = file;
    const generation = imageGeneration.current;
    const reader = new FileReader();
    imageReads.current += 1;
    reader.onload = () => {
      if (generation === imageGeneration.current)
        updateStore(key, String(reader.result || ""));
    };
    reader.onerror = () =>
      setError("The image could not be read. Please try again.");
    reader.onloadend = () => {
      imageReads.current -= 1;
    };
    reader.readAsDataURL(file);
  };
  const toggleFeature = (name) =>
    entitled(name) &&
    setEnabledFeatures((current) =>
      current.includes(name)
        ? current.filter((item) => item !== name)
        : [...current, name],
    );
  const toggleRole = (roleId) => {
    const keys = new Set(
      roleTemplateKeys(roleById[roleId] || { id: roleId }),
    );
    setRoles((current) => {
      const selected = current.some(
        (item) => item === roleId || keys.has(String(item).toLowerCase()),
      );
      const next = selected
        ? current.filter(
            (item) => item !== roleId && !keys.has(String(item).toLowerCase()),
          )
        : [...current, roleId];
      setActiveRole((active) =>
        next.includes(active) ? active : next[0] || "",
      );
      return next;
    });
  };
  const togglePermission = (roleId, feature, action) => {
    editedPermissionRoles.current.add(roleId);
    setPermissions((current) => {
      const next = {
        ...current,
        [roleId]: {
          ...current[roleId],
          [feature]: {
            ...current[roleId]?.[feature],
            [action]: !current[roleId]?.[feature]?.[action],
          },
        },
      };
      permissionsRef.current = next;
      return next;
    });
  };
  const setEmployeeSelected = (employee, checked) => {
    const employeeId = String(employee.id ?? employee.employeeId ?? "");
    const empPin = [employee.loginPin, employee.login_pin, employee.employeeLoginPin, employee.employee_login_pin, employee.pin]
      .map((v) => String(v ?? ""))
      .find((v) => /^\d{6}$/.test(v)) || "";
    setEmployeeAssignments((current) =>
      checked
        ? current.some((item) => item.employeeId === employeeId)
          ? current
          : [...current, { employeeId, role: roles[0] || "", pin: empPin, savedPin: empPin }]
        : current.filter((item) => item.employeeId !== employeeId),
    );
    if (!checked && pinEditorId === employeeId) {
      setPinEditorId("");
      setPinDraft("");
      setPinError("");
    }
  };
  const setAllEmployeesSelected = (checked) => {
    const activeEmployeeIds = new Set(
      activeEmployees.map((employee) =>
        String(employee.id ?? employee.employeeId ?? ""),
      ),
    );

    setEmployeeAssignments((current) => {
      if (!checked) {
        return current.filter((item) => !activeEmployeeIds.has(item.employeeId));
      }

      const assignedIds = new Set(current.map((item) => item.employeeId));
      const newAssignments = activeEmployees
        .filter((employee) => {
          const id = String(employee.id ?? employee.employeeId ?? "");
          return id && !assignedIds.has(id);
        })
        .map((employee) => {
          const employeeId = String(employee.id ?? employee.employeeId ?? "");
          const empPin = [employee.loginPin, employee.login_pin, employee.employeeLoginPin, employee.employee_login_pin, employee.pin]
            .map((v) => String(v ?? ""))
            .find((v) => /^\d{6}$/.test(v)) || "";
          return {
            employeeId,
            role: roles[0] || "",
            pin: empPin,
            savedPin: empPin,
          };
        });
      return [...current, ...newAssignments];
    });

    if (!checked && activeEmployeeIds.has(pinEditorId)) {
      setPinEditorId("");
      setPinDraft("");
      setPinError("");
    }
  };
  const setEmployeeRole = (employeeId, role) =>
    setEmployeeAssignments((current) =>
      current.map((item) =>
        item.employeeId === employeeId ? { ...item, role } : item,
      ),
    );
  const assignedEmployeePin = (assignment) => {
    const employee = employees.find((item) =>
      String(item.id ?? item.employeeId ?? "") === assignment.employeeId,
    );
    return String(
      assignment.pin || assignment.savedPin || employee?.loginPin ||
      employee?.employeeLoginPin || employee?.login_pin || employee?.pin || "",
    );
  };
  const openPinEditor = (employee) => {
    const employeeId = String(employee.id ?? employee.employeeId ?? "");
    setEmployeeAssignments((current) =>
      current.some((item) => item.employeeId === employeeId)
        ? current
        : [...current, { employeeId, role: roles[0] || "", pin: "" }],
    );
    setPinEditorId(employeeId);
    const assignment = employeeAssignments.find(item => item.employeeId === employeeId);
    setPinDraft(assignment?.pin || assignment?.savedPin || "");
    setPinError("");
  };
  const saveEmployeePin = async (employeeId) => {
    if (!/^[1-9]\d{5}$/.test(pinDraft)) {
      setPinError("Enter a 6-digit PIN that does not start with 0.");
      return;
    }
    const duplicatePin = employeeAssignments.find((item) =>
      item.employeeId !== employeeId &&
      assignedEmployeePin(item) === pinDraft,
    );
    if (duplicatePin) {
      setPinError("This PIN is already assigned to another employee in this store.");
      return;
    }
    const updated = employeeAssignments.map((item) =>
      item.employeeId === employeeId ? { ...item, pin: pinDraft } : item,
    );
    if (editing && merchantId && storeId) {
      const orderedForSave = [
        ...updated.filter((item) => item.employeeId === employeeId),
        ...updated.filter((item) => item.employeeId !== employeeId),
      ];
      setSaving(true);
      try {
        await saveStoreEmployees(merchantId, storeId, orderedForSave.map((item) => ({
          employeeId: item.employeeId,
          ...(item.role ? { roleTemplateId: item.role } : {}),
          ...(item.pin || item.savedPin ? { loginPin: item.pin || item.savedPin } : {}),
        })));
      } catch (failure) {
        setPinError(failure.message || "Unable to save the employee PIN.");
        setSaving(false);
        return;
      }
      setSaving(false);
    }
    setEmployeeAssignments(updated);
    setPinEditorId("");
    setPinDraft("");
    setPinError("");
  };

  const fetchActiveSubscription = async (targetMerchantId = merchantId) => {
    if (!targetMerchantId) return null;
    setSubscriptionLoading(true);
    setError("");
    try {
      const res = await pendingStoreRead("subscription-list", () => listSubscriptions());
      const rows = subscriptionRowsForMerchant(res, targetMerchantId);
      const activeSub = rows
        ? extractActiveSubscription(rows)
        : extractActiveSubscription(res);
      setSubscription(activeSub);
      return activeSub;
    } catch (err) {
      const msg =
        err?.message || "Failed to load active subscription for this merchant.";
      setError(msg);
      throw err;
    } finally {
      setSubscriptionLoading(false);
    }
  };

  const validateStep = (index, draftOnly = false, subOverride = null) => {
    if (!merchantId) return "Select a merchant first.";
    if (
      loading ||
      mastersLoading ||
      merchantLoading ||
      featuresLoading ||
      subscriptionLoading
    )
      return "Wait for the merchant setup to finish loading.";
    if (loadError || merchantError || !merchantInfo)
      return (
        loadError ||
        merchantError ||
        "Merchant details are unavailable. Reload and try again."
      );
    if (imageReads.current > 0) return "Wait for the images to finish loading.";
    if (index === 0) {
      const errors = [];
      const addError = (field, message) => errors.push(`FIELD::${field}::${message}`);
      if (!store.name.trim()) addError("Store Name", "Enter the store name.");
      else if (store.name.trim().length > 150)
        addError("Store Name", "Store name must be 150 characters or fewer.");
      if (!draftOnly && !store.storeTypeId) addError("Store Type", "Select a store type.");
      if (
        store.storeTypeId &&
        !storeTypeOptions.some(
          (type) =>
            String(type.id) === String(store.storeTypeId) ||
            String(type.storeTypeId) === String(store.storeTypeId) ||
            String(type.code) === String(store.storeTypeId) ||
            String(type.name).toLowerCase() ===
              String(store.storeTypeId).toLowerCase(),
        )
      ) addError("Store Type", "Select an available store type.");
      if (!draftOnly) {
        for (const [key, field, label] of [
          ["addressLine1", "Address Line 1", "address"], ["city", "City", "city"],
          ["state", "State / Province", "state or province"], ["zip", "Zip / Postal Code", "postal code"],
          ["country", "Country", "country"], ["timezone", "Time Zone", "time zone"],
          ["currency", "Currency", "currency"], ["phone", "Store Phone", "phone number"],
          ["url", "Website URL", "website URL"],
        ]) {
          if (!String(store[key] || "").trim())
            addError(field, "Enter the store " + label + ".");
        }
      }
      const postalCodeError = validatePostalCode(store.zip, store.country);
      if (postalCodeError) addError("Zip / Postal Code", postalCodeError);
      if (String(store.phone || "").trim() && !String(store.country || "").trim())
        addError("Country", "Select the store country for this phone number.");
      const phoneError = validatePhoneForCountry(
        store.phone,
        store.country,
        locationOptions.selectedCountry?.phoneCode,
      );
      if (phoneError) addError("Store Phone", phoneError);
      if (store.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(store.email.trim()))
        addError("Store Email", "Enter a valid email address.");
      if (store.url) {
        try {
          const url = new URL(store.url.trim());
          if (!["https:", "http:"].includes(url.protocol) || !url.hostname || url.username || url.password)
            addError("Website URL", "Enter an HTTP or HTTPS website URL without embedded credentials.");
        } catch {
          addError("Website URL", "Enter a valid website URL, including https://.");
        }
      }
      if (store.timezone) {
        try { new Intl.DateTimeFormat("en", { timeZone: store.timezone }); }
        catch { addError("Time Zone", "Select a valid time zone."); }
      }
      if (store.currency && !/^[A-Z]{3}$/.test(store.currency))
        addError("Currency", "Select a valid three-letter currency code.");
      if (!restaurantStore) {
        for (const row of store.hours) {
          if (!["Open", "Closed"].includes(row.status))
            addError(`${row.day} Schedule`, "Select Open or Closed for " + row.day + ".");
          if (row.status === "Open" && (row.open || row.close) &&
            (!/^([01]\d|2[0-3]):[0-5]\d$/.test(row.open) ||
             !/^([01]\d|2[0-3]):[0-5]\d$/.test(row.close) || row.open === row.close))
            addError(`${row.day} Schedule`, "Enter different opening and closing times for " + row.day + ". Overnight hours are supported.");
          const shifts = Number(row.shifts);
          if (!Number.isInteger(shifts) || shifts < 0 || shifts > 100)
            addError(`${row.day} Schedule`, "Enter a shift count from 0 to 100 for " + row.day + ".");
        }
      }
      if (errors.length) return errors.join("\n");
    }
    if (index === 1 && !draftOnly) {
      const activeSub = subOverride !== null ? subOverride : subscription;
      if (!activeSub || !Object.keys(activeSub).length)
        return "This merchant has no active subscription details. Configure its subscription before creating a store.";
      if (
        ["inactive", "expired", "cancelled", "canceled", "suspended"].includes(
          String(activeSub.status || "").toLowerCase(),
        )
      )
        return "The merchant subscription is not active.";
      const expiry = Date.parse(
        activeSub.endDate ||
          activeSub.renewalDate ||
          activeSub.current_period_end ||
          activeSub.validUntil ||
          "",
      );
      if (Number.isFinite(expiry) && expiry < Date.now())
        return "The merchant subscription has expired.";

      const subStoreLimit = configuredStoreLimit(activeSub);
      if (
        !editing &&
        Number.isFinite(subStoreLimit) &&
        subStoreLimit >= 0 &&
        activeMerchantStoreCount >= subStoreLimit
      )
        return "This merchant has reached its store limit.";
    }
    if (
      index === 2 &&
      enabledFeatures.some(
        (name) =>
          !featureRows.some((row) => row.name === name) || !entitled(name),
      )
    )
      return "Remove features that are unavailable or not included in the merchant plan.";
    if (index === 3 && !draftOnly && !roles.length)
      return "Choose or create at least one store role.";
    if (index === 4) {
      if (pinEditorId)
        return "Save or cancel the open PIN editor before continuing.";
      for (const assignment of employeeAssignments) {
        if (
          !activeEmployees.some(
            (employee) =>
              String(employee.id ?? employee.employeeId) ===
              assignment.employeeId,
          )
        )
          return "An assigned employee is unavailable or inactive for this merchant. Remove that assignment.";
        if (!roles.includes(assignment.role))
          return "Select a valid store role for every assigned employee.";
        if (assignment.pin && !/^[1-9]\d{5}$/.test(assignment.pin))
          return "Employee PINs must be six digits and cannot start with zero.";
      }
      const storePins = employeeAssignments
        .map((assignment) => assignedEmployeePin(assignment))
        .filter(Boolean);
      if (new Set(storePins).size !== storePins.length)
        return "Each employee in this store must have a unique login PIN. Update one of the duplicate PINs.";
      if (
        new Set(employeeAssignments.map((item) => item.employeeId)).size !==
        employeeAssignments.length
      )
        return "An employee can be assigned only once.";
    }
    return "";
  };

  const goTo = async (index) => {
    if (saving || subscriptionLoading || rolesLoading || storeTypeRolesLoading) return;
    const next = Math.max(0, Math.min(STEPS.length - 1, index));
    if (next > step) {
      let currentSub = subscription;

      if (step === 0 && next >= 1) {
        const step0Problem = validateStep(0);
        if (step0Problem) {
          setError(step0Problem);
          setStep(0);
          scrollToValidationSummary();
          return;
        }

        try {
          currentSub = await fetchActiveSubscription(merchantId);
          if (!currentSub) {
            setError(
              "No active subscription found for this merchant. Please configure a subscription before proceeding.",
            );
            return;
          }
        } catch {
          return;
        }
      }

      for (let current = 0; current < next; current += 1) {
        const problem = validateStep(current, false, currentSub);
        if (problem) {
          setError(problem);
          setStep(current);
          scrollToValidationSummary();
          return;
        }
      }
    }
    setError("");
    setStep(next);
  };

  const backToStores = () => {
    if (saveLock.current) return;
    const merchantReturn = routeMerchantId
      ? "/merchants?" +
        new URLSearchParams({
          view: String(routeMerchantId),
          tab: "stores",
        }).toString()
      : "/stores";
    const returnTo = location.state?.returnTo;
    const expectedStandalone = routeMerchantId
      ? "/merchants/" + encodeURIComponent(routeMerchantId) + "/stores"
      : "/stores";
    const query =
      typeof returnTo === "string" && returnTo.startsWith("/merchants?")
        ? new URLSearchParams(returnTo.slice("/merchants?".length))
        : null;
    const validMerchantReturn =
      Boolean(routeMerchantId) &&
      query?.get("view") === String(routeMerchantId) &&
      query?.get("tab") === "stores";
    navigate(
      returnTo === expectedStandalone || validMerchantReturn
        ? returnTo
        : merchantReturn,
      { replace: true },
    );
  };

  const readDataUrl = (file) =>
    new Promise((resolve) => {
      if (!file || file.startsWith?.("data:") || typeof file !== "string")
        return resolve(file || "");
      resolve(file);
    });

  async function submit(event, saveDraft = false) {
    event.preventDefault();
    if (!saveDraft && step < STEPS.length - 1) {
      goTo(step + 1);
      return;
    }
    if (saveLock.current) return;
    const steps = saveDraft ? [0, 2, 4] : [0, 1, 2, 3, 4];
    for (const index of steps) {
      const problem = validateStep(index, saveDraft);
      if (problem) {
        setError(problem);
        setStep(index);
        scrollToValidationSummary();
        return;
      }
    }
    saveLock.current = true;
    setSaving(true);
    setError("");
    try {
      const storeCode = editing
        ? String(store.storeCode || store.id || storeId || "").trim().slice(0, 50)
        : "";
      const hours = normalizeHours(hoursRef.current).map((row) => ({
        day: row.day,
        status: row.status,
        open: row.open,
        close: row.close,
        shifts: row.shifts,
      }));
      const permissionState = Object.keys(permissionsRef.current).length
        ? permissionsRef.current
        : permissions;
      const storePayload = buildStoreSetupPayload(store, {
        merchantId,
        ...(editing ? { storeId: storeCode } : {}),
        storeTypeId: selectedType?.id || selectedType?.storeTypeId || selectedType?.store_type_id || activeStoreTypeId || selectedType?.storeTypeCode || selectedType?.code || store.type || typeName || "Retail",
        currency: currencyCode,
        status: saveDraft ? "PENDING" : String(store.status || "Active").toUpperCase(),
        hours,
        logo: await readDataUrl(store.logo),
        features: enabledFeatures,
        rolePermissions: roles.map(roleId => ({
          roleTemplateId: roleId,
          name: roleName(roleId),
          permissions: permissionState[roleId] && Object.keys(permissionState[roleId]).length
            ? permissionState[roleId]
            : savedPermissionMatrixForRole(savedRolePermissions, roleId, roleName(roleId)),
        })),
      });
      // Keep the write contract snake_case even if a form value or future
      // override adds the UI's camelCase merchantId back into the payload.
      const { merchantId: _uiMerchantId, ...storeRequest } = storePayload;
      const apiStorePayload = toSnakeCaseApiPayload({
        ...storeRequest,
        merchant_id: merchantId || storePayload.merchant_id,
      });
      if (!editing) {
        delete apiStorePayload.store_code;
        delete apiStorePayload.store_id;
      }
      if (storePayload.rolePermissions !== undefined) {
        apiStorePayload.role_permissions = Array.isArray(storePayload.rolePermissions)
          ? storePayload.rolePermissions.map((role) => ({
              role_template_id: role.roleTemplateId || role.role_template_id || role.id,
              name: role.name || role.roleName || role.role_name,
              // Keep permission actions in their API-defined case.
              permissions: role.permissions ?? {},
            }))
          : storePayload.rolePermissions;
        delete apiStorePayload.rolePermissions;
      }
      const path = editing
        ? endpoints.store(encodeURIComponent(storeCode))
        : merchantId
          ? endpoints.merchantStores(merchantId)
          : endpoints.stores;
      const saved = editing
        ? await api.put(path, apiStorePayload)
        : await api.post(path, apiStorePayload);
      const createdStore =
        saved?.store || saved?.data?.store || saved?.data || saved;
      const persistedStoreId = editing
        ? storeId
        : createdStore?.id ||
          createdStore?.storeId ||
          createdStore?.storeID ||
          store.storeCode;
      if (logoFile.current && persistedStoreId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(persistedStoreId))) {
        await uploadStoreMedia(persistedStoreId, logoFile.current, { caption: "Store logo" });
        logoFile.current = null;
      }
      if (merchantId && persistedStoreId && !saveDraft) {
        await storeRoleTemplatesApi.save(merchantId, persistedStoreId, roles);
      }
      if (merchantId && persistedStoreId) {
        await saveStoreEmployees(
          merchantId,
          persistedStoreId,
          employeeAssignments.map((item) => ({
            employeeId: item.employeeId,
            ...(item.role ? { roleTemplateId: item.role } : {}),
            ...(item.pin || item.savedPin ? { loginPin: item.pin || item.savedPin } : {}),
          })),
        );
      }
      if (editing) {
        // Confirm persistence from the canonical GET response before reporting
        // a successful update or leaving the edit flow.
        const verified = await api.get(
          endpoints.store(encodeURIComponent(storeCode)),
        );
        const current =
          verified?.store ||
          verified?.data?.store ||
          verified?.data ||
          verified;
        const actualName = current?.name || current?.storeName;
        if (actualName != null && String(actualName) !== storePayload.name) {
          throw new Error(
            "The store update could not be verified. The API returned a different store name.",
          );
        }
        const refreshedAddress =
          current?.address && typeof current.address === "object"
            ? current.address
            : {};
        setStore((previous) => ({
          ...previous,
          merchantId: current?.merchantId || previous.merchantId,
          id: current?.id || current?.storeId || previous.id,
          name: actualName || storePayload.name,
          type:
            current?.storeType?.storeTypeCode ||
            current?.storeTypeCode ||
            current?.type ||
            previous.type,
          phone: current?.phone ?? previous.phone,
          email: current?.email ?? previous.email,
          url: current?.url || current?.baseUrl || previous.url,
          currency: current?.currency || previous.currency,
          status: current?.status || previous.status,
          addressLine1:
            current?.addressLine1 ||
            refreshedAddress.addressLine1 ||
            refreshedAddress.street ||
            (typeof current?.address === "string"
              ? current.address
              : previous.addressLine1),
          addressLine2:
            current?.addressLine2 ||
            refreshedAddress.addressLine2 ||
            previous.addressLine2,
          city: current?.city || refreshedAddress.city || previous.city,
          state: current?.state || refreshedAddress.state || previous.state,
          zip:
            current?.zip ||
            current?.postalCode ||
            refreshedAddress.zipCode ||
            previous.zip,
          country:
            current?.country || refreshedAddress.country || previous.country,
          timezone: current?.timezone || previous.timezone,
          defaultLanguage: current?.defaultLanguage || previous.defaultLanguage,
          hours: normalizeHours(current?.hours || previous.hours),
        }));
        const refreshedFeatures = current?.features || current?.enabled_features || current?.enabledFeatures || current?.onboarding_setup?.features || current?.onboardingSetup?.features;
        if (Array.isArray(refreshedFeatures))
          setEnabledFeatures(
            refreshedFeatures.map(featureName).filter(Boolean),
          );
      }
      if (editing) {
        // Confirm persistence from the canonical GET response before reporting
        // a successful update or leaving the edit flow.
        const verified = await api.get(endpoints.store(encodeURIComponent(storeCode)));
        const current = verified?.store || verified?.data?.store || verified?.data || verified;
        const actualName = current?.name || current?.storeName;
        if (actualName != null && String(actualName) !== storePayload.name) {
          throw new Error("The store update could not be verified. The API returned a different store name.");
        }
        const refreshedAddress = current?.address && typeof current.address === "object" ? current.address : {};
        setStore(previous => ({
          ...previous,
          merchantId: current?.merchantId || previous.merchantId,
          id: current?.id || current?.storeId || previous.id,
          name: actualName || storePayload.name,
          type: current?.storeType?.storeTypeCode || current?.storeTypeCode || current?.type || previous.type,
          phone: current?.phone ?? previous.phone,
          email: current?.email ?? previous.email,
          url: current?.url || current?.baseUrl || previous.url,
          currency: current?.currency || previous.currency,
          status: current?.status || previous.status,
          addressLine1: current?.addressLine1 || refreshedAddress.addressLine1 || refreshedAddress.street || (typeof current?.address === "string" ? current.address : previous.addressLine1),
          addressLine2: current?.addressLine2 || refreshedAddress.addressLine2 || previous.addressLine2,
          city: current?.city || refreshedAddress.city || previous.city,
          state: current?.state || refreshedAddress.state || previous.state,
          zip: current?.zip || current?.postalCode || refreshedAddress.zipCode || previous.zip,
          country: current?.country || refreshedAddress.country || previous.country,
          timezone: current?.timezone || previous.timezone,
          defaultLanguage: current?.defaultLanguage || previous.defaultLanguage,
          hours: normalizeHours(current?.hours || previous.hours),
        }));
        const refreshedFeatures = current?.features || current?.enabled_features || current?.enabledFeatures || current?.onboarding_setup?.features || current?.onboardingSetup?.features;
        if (Array.isArray(refreshedFeatures)) setEnabledFeatures(refreshedFeatures.map(featureName).filter(Boolean));
      }
      saveLock.current = false;
      backToStores();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err?.message ||
              `Unable to ${editing ? "update" : "create"} this store.`,
      );
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }

  const subscriptionScreen = () => {
    const used = activeMerchantStoreCount;
    const limit = Number.isFinite(storeLimit) ? storeLimit : "—";
    const planTypeValue = editing
      ? selectedType?.name || selectedType?.storeTypeName || store.type || typeName
      :
      matchedPlan?.applicableStoreType ??
      matchedPlan?.storeType ??
      plan?.applicableStoreType ??
      plan?.storeType ??
      subscription?.subscriptionPlan?.storeType ??
      subscription?.subscription_plan?.store_type ??
      subscription?.storeType ??
      subscription?.storeTypeName ??
      subscription?.store_type_name ??
      "";
    const planTypeKey =
      planTypeValue && typeof planTypeValue === "object"
        ? planTypeValue.id ??
          planTypeValue.storeTypeId ??
          planTypeValue.code ??
          planTypeValue.storeTypeCode ??
          planTypeValue.name ??
          planTypeValue.storeTypeName
        : planTypeValue;
    const planTypeMatch = storeTypes.find((item) =>
      [item.id, item._id, item.storeTypeId, item.code, item.storeTypeCode, item.name, item.storeTypeName]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase() === String(planTypeKey).toLowerCase()),
    );
    const planStoreType = planTypeMatch
      ? planTypeMatch.name || planTypeMatch.storeTypeName || planTypeMatch.storeTypeCode || planTypeMatch.code
      : typeof planTypeValue === "object"
        ? planTypeValue.name || planTypeValue.storeTypeName || planTypeValue.storeTypeCode || planTypeValue.code || "—"
        : planTypeValue || "—";
    const validity =
      subscription?.endDate ||
      subscription?.renewalDate ||
      plan?.validUntil ||
      "Not provided";
    return (
      <>
        <Panel
          title="1. Choose Subscription Option"
          subtitle="Subscription and plan changes are managed at merchant level."
        >
          <div className="sf-sub-options">
            <div className="sf-sub-option selected">
              <span className="sf-option-icon bi bi-file-earmark-check" />
              <span>
                <strong>Use Existing Subscription</strong>
                <small>Use the plan assigned to this merchant.</small>
              </span>
              <i className="bi bi-check-circle-fill" />
            </div>
          </div>
        </Panel>
        <Panel
          title="2. Select a Plan"
          subtitle="Plan details from the selected merchant subscription."
        >
          <div className="sf-plan-table-wrap">
            <table className="sf-plan-table">
              <thead>
                <tr>
                  <th>Selected Plan</th>
                  <th>Plan Name</th>
                  <th>Store Type</th>
                  <th>Validity</th>
                  <th>Stores Used</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <span className="sf-radio-dot" />
                  </td>
                  <td>
                    <strong>{planName}</strong>
                  </td>
                  <td>{planStoreType}</td>
                  <td>{validity}</td>
                  <td>{used}/{limit}</td>
                  <td>
                    <span className={`sf-status-pill ${String(subscription?.status || "").trim().toLowerCase() === "inactive" ? "inactive" : "active"}`}>
                      {subscription?.status || "Not provided"}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Plan Details" className="sf-plan-details-card">
          <div className="sf-plan-details-table-wrap">
            <table className="sf-plan-details-table">
              <thead><tr><th>Plan</th><th>Price</th><th>Billing Type</th><th>Stores Used</th><th>Remaining to Map</th><th>Status</th><th>Key Features</th></tr></thead>
              <tbody><tr>
                <td><span className="sf-plan-details-name"><span className="" /><strong title={planName} data-tooltip={planName}>{planName}</strong></span></td>
                <td>{displayedPlanPrice == null ? "—" : `${matchedPlan?.currency || subscription?.currency || currencyCode} ${displayedPlanPrice}`}</td>
                <td>{billingType}</td>
                <td>{used} / {limit}</td>
                <td>{Number.isFinite(storeLimit) ? Math.max(0, storeLimit - used) : "—"}</td>
                <td><span className={`sf-status-pill ${String(subscription?.status || "").trim().toLowerCase() === "inactive" ? "inactive" : "active"}`}>{subscription?.status || "Not provided"}</span></td>
                <td><strong className="sf-plan-details-feature-count">{includedFeatures.length}</strong><small> included features</small></td>
              </tr></tbody>
            </table>
          </div>
        </Panel>
        <Panel
          className="sf-existing-stores-panel"
          title="Existing stores mapped to this merchant"
          subtitle={
            Number.isFinite(storeLimit)
              ? `${Math.max(0, storeLimit - used)} remaining store${Math.max(0, storeLimit - used) === 1 ? "" : "s"} allowed to map (${used} of ${limit} used).`
              : "Store allowance was not returned with this subscription."
          }
        >
          <div className={`sf-table-wrap${merchantStores.length ? " sf-existing-stores-has-data" : ""}`}>
            <table className="sf-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Store Name</th>
                  <th>Store Code</th>
                  <th>Store Type</th>
                  <th>Location</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {merchantStores.map((item, index) => {
                  const cityState = [item.city || item.address?.city, item.state || item.address?.state].filter(Boolean);
                  const locationParts = [...new Map(cityState.map((value) => [String(value).trim().toLowerCase(), String(value).trim()])).values()];
                  const locationText = locationParts.length
                    ? locationParts.join(", ")
                    : item.address?.street ||
                      (typeof item.address === "string" ? item.address : item.location) ||
                      "—";
                  return <tr key={item.storeCode || item.id || item.storeId || index}>
                    <td>{index + 1}</td>
                    <td>{item.storeName || item.name || "Unnamed store"}</td>
                    <td>{item.storeCode || item.code || "—"}</td>
                    <td>
                      {(typeof item.storeType === "string"
                        ? item.storeType
                        : item.storeType?.name || item.storeType?.storeTypeName || item.storeType?.store_type_name) ||
                        item.storeTypeName ||
                        item.store_type_name ||
                        item.type?.name ||
                        item.type ||
                        "—"}
                    </td>
                    <td>{locationText}</td>
                    <td>
                      <span className={`store-status ${String(item.status || "").trim().toLowerCase() === "inactive" ? "inactive" : "active"}`}>
                        {item.status || "—"}
                      </span>
                    </td>
                  </tr>;
                })}
                {!used && (
                  <tr>
                    <td colSpan="6" className="sf-empty">
                      No existing stores are mapped to this merchant.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      </>
    );
  };

  const storeDetailsScreen = () => (
    <>
      <div className="sf-details-layout">
        <div className="sf-details-main">
          <Panel
            title="Basic Information"
            subtitle="Provide the general information for this store."
          >
            <div className="sf-form-grid sf-basic-grid">
              <div className="sf-field sf-merchant-field">
                <label htmlFor="sf-merchant">Merchant <span className="text-red-500" style={{ color: "#dc2626" }}>*</span></label>
                {scopedToMerchant ? <div className="form-control" id="sf-merchant">{merchantName}</div> : <FilterDropdown
                  id="sf-merchant"
                  aria-required="true"
                  value={merchantSelectValue}
                  disabled={Boolean(routeMerchantId) || editing || saving}
                  onChange={(event) => changeMerchant(event.target.value)}
                >
                  <option value="">Select merchant</option>
                  {(merchant &&
                  !merchants.some((item) =>
                    merchantMatches(item, merchantSelectValue),
                  )
                    ? [{ ...merchant, id: merchantSelectValue }, ...merchants]
                    : merchants
                  ).map((item) => (
                    <option
                      key={merchantOptionValue(item) || idOf(item)}
                      value={merchantOptionValue(item)}
                    >
                      {item.name ||
                        item.merchantName ||
                        item.businessDisplayName ||
                        idOf(item)}
                    </option>
                  ))}
                </FilterDropdown>}
              </div>
              <Field
                label="Store Name *"
                invalid={invalidStoreFields.has("Store Name")}
                error={getFieldValidationMessage(error, "Store Name")}
                value={store.name}
                onChange={(value) => updateStore("name", value)}
                placeholder="Enter store name"
              />
              <SelectField
                label="Store Type *"
                invalid={invalidStoreFields.has("Store Type")}
                error={getFieldValidationMessage(error, "Store Type")}
                value={store.storeTypeId}
                disabled={storeTypesLoading || merchantLoading}
                onChange={(value) => {
                  const type = storeTypeOptions.find(
                    (item) =>
                      String(item.id) === value ||
                      String(item.storeTypeId) === value ||
                      String(item.code) === value ||
                      String(item.name).toLowerCase() === value.toLowerCase(),
                  );
                  setStore((current) => ({
                    ...current,
                    storeTypeId: value,
                    type: type?.name || type?.storeTypeName || value,
                  }));
                  setEnabledFeatures([]);
                  setPermissions({});
                  permissionsRef.current = {};
                  editedPermissionRoles.current = new Set();
                  setLoadError("");
                  clearStoreValidation();
                }}
                options={[
                  {
                    value: "",
                    label: storeTypesLoading
                      ? "Loading store types..."
                      : merchantLoading
                        ? "Loading merchant plan..."
                        : !store.merchantId
                          ? "Select a merchant first"
                          : !allowedPlanStoreTypeRefs.length
                            ? "No store type found in merchant plan"
                            : storeTypeOptions.length === 0
                              ? "Plan store type is unavailable"
                              : "Select store type",
                  },
                  ...storeTypeOptions.map((item) => ({
                    value: String(
                      item.id ??
                        item.storeTypeId ??
                        item._id ??
                        item.code ??
                        item.name,
                    ),
                    label:
                      item.name ||
                      item.storeTypeName ||
                      item.code ||
                      String(item.id),
                  })),
                ]}
              />
              <div className="sf-code-field">
                <Field
                  label="Store Code"
                  value={store.storeCode}
                  disabled
                  placeholder={
                    editing ? "Not available" : "Generated after saving"
                  }
                  aria-describedby="sf-code-help"
                />
                <small id="sf-code-help">
                  {editing
                    ? "Automatically generated and cannot be changed."
                    : "Automatically generated after saving the store."}
                </small>
              </div>
            </div>
          </Panel>
          <Panel
            title="Address Information"
            subtitle="Enter the complete address of the store."
          >
            <div className="sf-form-grid sf-address-grid">
              <Field
                label="Country *"
                invalid={invalidStoreFields.has("Country")}
                error={getFieldValidationMessage(error, "Country")}
                value={store.country}
                onChange={() => {}}
                readOnly
                aria-readonly="true"
                disabled={saving || readOnly}
              />
              <SelectField
                label="State / Province *"
                searchable
                invalid={invalidStoreFields.has("State / Province")}
                error={getFieldValidationMessage(error, "State / Province")}
                value={store.state}
                onChange={(value) => updateStore("state", value)}
                options={[
                  { value: "", label: store.country ? "Select state or province" : "Select country first" },
                  ...locationOptions.states.map((value) => ({ value, label: value })),
                ]}
              />
              <Field
                label="City *"
                invalid={invalidStoreFields.has("City")}
                error={getFieldValidationMessage(error, "City")}
                value={store.city}
                onChange={(value) => updateStore("city", value)}
                placeholder="City"
              />
              <Field
                label="Address Line 1 *"
                invalid={invalidStoreFields.has("Address Line 1")}
                error={getFieldValidationMessage(error, "Address Line 1")}
                value={store.addressLine1}
                onChange={(value) => updateStore("addressLine1", value)}
                placeholder="Street address"
              />
              <Field
                label="Address Line 2"
                optional
                value={store.addressLine2}
                onChange={(value) => updateStore("addressLine2", value)}
                placeholder="Apartment, suite, etc."
              />
              <Field
                label="Zip / Postal Code *"
                invalid={invalidStoreFields.has("Zip / Postal Code")}
                error={getFieldValidationMessage(error, "Zip / Postal Code")}
                value={store.zip}
                onChange={(value) => updateStore("zip", value.replace(/\D/g, "").slice(0, 20))}
                placeholder="Postal code"
                autoComplete="postal-code"
                inputMode="numeric"
                maxLength={20}
              />
            </div>
          </Panel>
          <Panel
            title="Operational Settings"
            subtitle="Configure time zone, currency and other settings."
          >
            <div className="sf-form-grid sf-three-cols">
              <SelectField
                label="Time Zone *"
                invalid={invalidStoreFields.has("Time Zone")}
                error={getFieldValidationMessage(error, "Time Zone")}
                value={store.timezone}
                onChange={(value) => updateStore("timezone", value)}
                options={[
                  { value: "", label: "Select time zone" },
                  ...[
                    ...new Set(
                      [
                        store.timezone,
                        ...(countrySettings?.zones || []),
                        ...TIME_ZONE_OPTIONS,
                      ].filter(Boolean),
                    ),
                  ].map((value) => ({
                    value,
                    label: value.replaceAll("_", " ").replaceAll("/", " / "),
                  })),
                ]}
              />
              <SelectField
                label="Currency *"
                invalid={invalidStoreFields.has("Currency")}
                error={getFieldValidationMessage(error, "Currency")}
                value={currencyCode}
                onChange={(value) => updateStore("currency", value)}
                options={[
                  { value: "", label: "Select currency" },
                  ...Object.values(COUNTRIES)
                    .map((item) => item.currency)
                    .filter(
                      (value, index, array) => array.indexOf(value) === index,
                    )
                    .map((value) => ({ value, label: value })),
                ]}
              />
              <SelectField
                label="Status"
                value={store.status}
                onChange={(value) => updateStore("status", value)}
                options={["Active", "Inactive"]}
              />
            </div>
          </Panel>
          {!restaurantStore && <Panel
            title="Operating Schedule"
            subtitle="Configure the opening and closing time for each day."
            action={
              <SecondaryButton onClick={copyScheduleToAll}>
                <i className="bi bi-copy" /> Copy to All
              </SecondaryButton>
            }
          >
            <div className="sf-table-wrap sf-hours-table-wrap">
              <table className="sf-table sf-hours-table">
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Status</th>
                    <th>Opens</th>
                    <th>Closes</th>
                    <th>Shifts</th>
                  </tr>
                </thead>
                <tbody>
                  {store.hours.map((row, index) => (
                    <tr key={row.day}>
                      <td>{row.day}</td>
                      <td>
                        <FilterDropdown
                          aria-label={`${row.day} status`}
                          aria-invalid={invalidStoreFields.has(`${row.day} Schedule`)}
                          value={row.status}
                          onChange={(event) =>
                            updateHours(index, "status", event.target.value)
                          }
                        >
                          <option>Open</option>
                          <option>Closed</option>
                        </FilterDropdown>
                      </td>
                      <td>
                        <ScheduleTimePicker
                          ariaLabel={`${row.day} opens`}
                          ariaInvalid={invalidStoreFields.has(`${row.day} Schedule`)}
                          value={row.open}
                          disabled={row.status === "Closed"}
                          onChange={(nextValue) =>
                            updateHours(index, "open", nextValue)
                          }
                        />
                      </td>
                      <td>
                        <ScheduleTimePicker
                          ariaLabel={`${row.day} closes`}
                          ariaInvalid={invalidStoreFields.has(`${row.day} Schedule`)}
                          value={row.close}
                          disabled={row.status === "Closed"}
                          onChange={(nextValue) =>
                            updateHours(index, "close", nextValue)
                          }
                        />
                      </td>
                      <td>
                        <input
                          aria-label={`${row.day} shifts`}
                          aria-invalid={invalidStoreFields.has(`${row.day} Schedule`)}
                          type="number"
                          min="0"
                          value={row.shifts}
                          onChange={(event) =>
                            updateHours(index, "shifts", event.target.value)
                          }
                        />
                        {getFieldValidationMessage(error, `${row.day} Schedule`) && (
                          <small className="sf-field-error" role="alert">
                            {getFieldValidationMessage(error, `${row.day} Schedule`)}
                          </small>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>}
        </div>
        <div className="sf-details-side">
          <Panel title="Store Logo" subtitle="Upload a logo for this store.">
            <div className="sf-upload-card">
              <div className="sf-image-preview">
                {store.logo ? (
                  <img src={store.logo} alt="Store logo preview" />
                ) : (
                  <i className="bi bi-shop-window" />
                )}
              </div>
              <label className="sf-upload-control">
                <span>Upload Logo</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(event) =>
                    setLogoFile("logo", event.target.files?.[0])
                  }
                />
              </label>
              <small>
                PNG, JPG (Max 2MB)
                <br />
                Recommended size: 512 × 512
              </small>
            </div>
          </Panel>
          <Panel
            title="Contact Information"
            subtitle="Provide the primary contact details for this store."
          >
            <div className={`sf-field sf-phone-field${invalidStoreFields.has("Store Phone") ? " sf-field-invalid" : ""}`}>
              <label htmlFor="store-phone">Store Phone <span style={{ color: "#ef3340" }}>*</span></label>
              <PhoneInput
                country={locationOptions.selectedCountry?.iso2?.toLowerCase() || "in"}
                enableSearch
                countryCodeEditable={false}
                value={phoneInputValue(store.phone, locationOptions.selectedCountry?.phoneCode)}
                onChange={(value, data) => {
                  const nextIso2 = data?.countryCode?.toLowerCase() || locationOptions.selectedCountry?.iso2?.toLowerCase() || "in";
                  const digits = value.replace(/\D/g, "");
                  const matchedCountry = locationOptions.locationRecords.find(
                    (country) => country.iso2?.toLowerCase() === nextIso2,
                  );
                  const dialCode = String(data?.dialCode || matchedCountry?.phoneCode || "").replace(/\D/g, "");
                  const nationalDigits = dialCode && digits.startsWith(dialCode)
                    ? digits.slice(dialCode.length)
                    : digits;
                  const digitLimit = phoneDigitLimitForCountry(
                    matchedCountry?.name || store.country,
                    nationalDigits,
                    dialCode,
                    data?.format,
                  );
                  const limitedDigits = dialCode && digits.startsWith(dialCode)
                    ? `${dialCode}${nationalDigits.slice(0, digitLimit)}`
                    : digits.slice(0, digitLimit);
                  clearStoreValidation();
                  autoSyncedPhoneCountryRef.current = nextIso2;
                  const settings = matchedCountry ? COUNTRIES[matchedCountry.name] : null;
                  setStore((current) => ({
                    ...current,
                    phone: limitedDigits ? `+${limitedDigits}` : "",
                    ...(matchedCountry ? {
                      country: matchedCountry.name,
                      ...(settings ? { currency: settings.currency, timezone: settings.zones[0] } : {}),
                    } : {}),
                  }));
                }}
                inputProps={{ id: "store-phone", name: "store-phone", type: "tel", autoComplete: "off", "aria-invalid": invalidStoreFields.has("Store Phone") }}
                placeholder="Enter phone number"
              />
              {getFieldValidationMessage(error, "Store Phone") && <small className="sf-field-error" role="alert">{getFieldValidationMessage(error, "Store Phone")}</small>}
            </div>
            <Field
              label="Store Email"
              invalid={invalidStoreFields.has("Store Email")}
              error={getFieldValidationMessage(error, "Store Email")}
              optional
              value={store.email}
              onChange={(value) => updateStore("email", value)}
              type="text"
              inputMode="email"
              name="new-store-contact"
              autoComplete="new-password"
              placeholder="store@example.com"
            />
            <Field
              label="Website URL *"
              invalid={invalidStoreFields.has("Website URL")}
              error={getFieldValidationMessage(error, "Website URL")}
              value={store.url}
              onChange={(value) => updateStore("url", value)}
              type="url"
              placeholder="https://example.com"
            />
          </Panel>
        </div>
      </div>
    </>
  );

  const featuresScreen = () => {
    return (
      <>
        <Panel className="sf-plan-summary">
          <div>
            <span className="sf-icon-square bi bi-shop-window" />
            <div>
              <small>Selected Plan</small>
              <strong>{planName}</strong>

            </div>
          </div>
          <div>
            <span className="sf-feature-summary-icon green"><i className="bi bi-grid" aria-hidden="true" /></span>
            <div><small>Total Features</small><strong>{planFeatureRows.length}</strong></div>
          </div>
          <div>
            <span className="sf-feature-summary-icon purple"><i className="bi bi-check-circle" aria-hidden="true" /></span>
            <div><small>Included</small><strong className="sf-green">{planFeatureRows.length}</strong></div>
          </div>
        </Panel>
        <Panel
          className="sf-feature-list-panel"
        >
          <div className="sf-feature-tools">
            <FiltersBar
              className="sf-feature-filters"
              searchValue={featureSearch}
              onSearchChange={(value) => {
                setFeatureSearch(value);
                setFeaturePage(1);
              }}
              searchPlaceholder="Search features..."
              searchAriaLabel="Search features"
              filters={[
                {
                  key: "feature-category",
                  label: "Feature category",
                  value: featureCategory,
                  options: categories.map((category) => ({
                    value: category,
                    label: `${category} (${category === "All Features" ? planFeatureRows.length : planFeatureRows.filter((row) => row.category === category).length})`,
                  })),
                  onChange: (value) => {
                    setFeatureCategory(value);
                    setFeaturePage(1);
                  },
                },
              ]}
              onClear={() => {
                setFeatureSearch("");
                setFeatureCategory("All Features");
                setFeaturePage(1);
              }}
              clearLabel="Reset"
              trailingAction={(
                <label className="sf-select-all-label sf-feature-select-all">
                  <input
                    type="checkbox"
                    disabled={readOnly || mastersLoading || !selectableFeatureNames.length}
                    checked={allVisibleFeaturesSelected}
                    onChange={(event) => setEnabledFeatures((current) => event.target.checked ? [...new Set([...current, ...selectableFeatureNames])] : current.filter((name) => !selectableFeatureNames.includes(name)))}
                  />
                  Select all features
                </label>
              )}
            />
          </div>
          <div className="sf-table-wrap sf-feature-table-wrap">
            <table className="sf-table sf-feature-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Feature</th>
                  <th>Description</th>
                  <th>Enable For This Store</th>
                </tr>
              </thead>
              <tbody>
                {pagedFeatures.map((feature, index) => {
                  const checked = enabledFeatures.includes(feature.name);
                  return (
                    <tr key={feature.id || feature.name}>
                      <td>{(currentFeaturePage - 1) * featurePageSize + index + 1}</td>
                      <td>{feature.name}</td>
                      <td>{feature.description || "—"}</td>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Enable ${feature.name} for this store`}
                          checked={checked}
                          disabled={readOnly || mastersLoading}
                          onChange={() => toggleFeature(feature.name)}
                        />
                      </td>
                    </tr>
                  );
                })}
                {!pagedFeatures.length && (
                  <tr>
                    <td colSpan="4" className="sf-empty">
                      No features match this search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={currentFeaturePage}
            totalPages={featurePageCount}
            totalItems={filteredFeatures.length}
            pageSize={featurePageSize}
            onPageChange={setFeaturePage}
            onPageSizeChange={(pageSize) => {
              setFeaturePageSize(pageSize);
              setFeaturePage(1);
            }}
            itemLabel="items"
            showWhenEmpty
            className="sf-feature-pagination"
          />
        </Panel>
      </>
    );
  };

  const rolesScreen = () => {
    const active = roles.includes(activeRole) ? activeRole : roles[0] || "";
    const activeName = roleName(active) || "Selected Role";
    const matrixRows = roleFeatureRows[active]?.length
      ? roleFeatureRows[active]
      : featureRows
          .filter((feature) => enabledFeatures.includes(feature.name))
          .map((feature) => ({
            name: feature.name,
            id: feature.id || feature.name,
          }));
    const rolePermissionPageCount = Math.max(1, Math.ceil(matrixRows.length / rolePermissionPageSize));
    const currentRolePermissionPage = Math.min(rolePermissionPage, rolePermissionPageCount);
    const pagedMatrixRows = matrixRows.slice(
      (currentRolePermissionPage - 1) * rolePermissionPageSize,
      currentRolePermissionPage * rolePermissionPageSize,
    );
    const availability = permissionAvailability[active] || {};
    return (
      <>
        <Panel
          title="Role Templates"
          subtitle={readOnly ? "Role templates assigned to this store." : "Choose from merchant-selected role templates for this store."}
          action={<div className="sf-role-panel-actions">
            {readOnly && onEdit && <button type="button" className="store-config-btn" onClick={onEdit}><i className="bi bi-pencil" aria-hidden="true" /> Edit</button>}
            <label className="sf-select-all-label sf-panel-select-all"><input type="checkbox" disabled={readOnly || !selectableRoleDefinitions.length || storeTypeRolesLoading} checked={selectableRoleDefinitions.length > 0 && selectableRoleDefinitions.every((role) => roleIsSelected(role))} onChange={(event) => {
            const ids = selectableRoleDefinitions.map((role) => role.id);
            const next = event.target.checked ? [...new Set([...roles, ...ids])] : roles.filter((roleId) => !ids.includes(roleId));
            setRoles(next);
            setActiveRole((current) => next.includes(current) ? current : next[0] || "");
          }} />Select all roles</label>
          </div>}
        >
          {rolesError && (
            <p className="sf-empty" role="alert">
              {rolesError}
            </p>
          )}
          {(rolesLoading || merchantLoading) && (
            <p className="sf-empty">Loading merchant role templates…</p>
          )}
          {!rolesLoading && !roleDefinitions.length && (
            <p className="sf-empty">
              No role templates are selected on this merchant. Save roles on the
              merchant Roles tab first.
            </p>
          )}
          {!rolesLoading && roleDefinitions.length > 0 && !selectableRoleDefinitions.length && !storeTypeRolesLoading && (
            <p className="sf-empty">No merchant roles are mapped to this store type yet.</p>
          )}
          <div className="sf-template-grid">
            {selectableRoleDefinitions.map((role, index) => (
              <label
                className={`sf-template ${roleIsSelected(role) ? "selected" : ""}`}
                key={role.id}
              >
                <input
                  type="checkbox" disabled={readOnly}
                  checked={roleIsSelected(role)}
                  onChange={() => toggleRole(role.id)}
                />
                <span className={`sf-template-icon icon-${index % 5}`}>
                  <i className="bi bi-person-badge" />
                </span>
                <span>
                  <strong>{role.name}</strong>
                </span>
              </label>
            ))}
          </div>
        </Panel>
        <div className="sf-permissions-layout">
          <Panel
            title="Roles for This Store"
          >
            <div className="sf-role-list">
              {roles.map((roleId) => (
                <button
                  type="button"
                  key={roleId}
                  className={active === roleId ? "active" : ""}
                  onClick={() => {
                    setActiveRole(roleId);
                    setRolePermissionPage(1);
                  }}
                >
                  <i className="bi bi-grip-vertical" />
                  <span>{roleName(roleId)}</span>
                  <small>{roleById[roleId]?.level || "Custom"}</small>
                  <i
                    className="bi bi-trash3"
                    onClick={(event) => {
                      event.stopPropagation();
                      setRoles((current) =>
                        current.filter((item) => item !== roleId),
                      );
                      setActiveRole((current) =>
                        current === roleId
                          ? roles.find((item) => item !== roleId) || ""
                          : current,
                      );
                    }}
                  />
                </button>
              ))}
              {!roles.length && (
                <p className="sf-empty">Select a merchant role above.</p>
              )}
            </div>
          </Panel>
          <Panel
            title={`Permissions for ${activeName}`}
            subtitle={readOnly ? "Saved access for the selected role." : "Set what this role can view, create, edit or delete."}
            className="sf-permissions-panel"
            action={
              <div className="sf-copy-permissions">
                <label className="sf-select-all-label">
                  <input type="checkbox" disabled={readOnly || !active || !matrixRows.length} checked={Boolean(active && matrixRows.length && matrixRows.every((item) => STANDARD_ACTIONS.every((action) => Boolean(permissions[active]?.[item.name]?.[action]))))} onChange={(event) => {
                    if (!active) return;
                    const checked = event.target.checked;
                    setPermissions((current) => {
                      const rolePermissions = { ...(current[active] || {}) };
                      matrixRows.forEach((item) => { rolePermissions[item.name] = { ...(rolePermissions[item.name] || {}), ...Object.fromEntries(STANDARD_ACTIONS.map((action) => [action, checked])) }; });
                      const next = { ...current, [active]: rolePermissions };
                      permissionsRef.current = next;
                      editedPermissionRoles.current.add(active);
                      return next;
                    });
                  }} />
                  Select all permissions
                </label>
              </div>
            }
          >
            {permissionsLoading && active && (
              <p className="sf-empty">Loading permissions for {activeName}…</p>
            )}
            {active && !permissionsLoading && (
              <div className="sf-table-wrap">
                <table className="sf-table sf-permission-table">
                  <thead>
                    <tr>
                      <th>Module / Feature</th>
                      {STANDARD_ACTIONS.map((action) => (
                        <th key={action}>{action}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pagedMatrixRows.map((item) => {
                      const name = item.name;
                      const values = permissions[active]?.[name] || {};
                      const available = availability[name] || {};
                      return (
                        <tr key={item.id || name}>
                          <td>
                            <i className="bi bi-grid-3x3-gap" /> {name}
                          </td>
                          {STANDARD_ACTIONS.map((action) => (
                            <td key={action}>
                              <input
                                type="checkbox" disabled={readOnly}
                                checked={Boolean(values[action])}
                                onChange={() =>
                                  togglePermission(active, name, action)
                                }
                              />
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                    {!matrixRows.length && (
                      <tr>
                        <td
                          colSpan={STANDARD_ACTIONS.length + 1}
                          className="sf-empty"
                        >
                          Enable store features first, or this role template has
                          no feature permissions.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
            {active && !permissionsLoading && <Pagination
              currentPage={currentRolePermissionPage}
              totalPages={rolePermissionPageCount}
              totalItems={matrixRows.length}
              pageSize={rolePermissionPageSize}
              onPageChange={setRolePermissionPage}
              onPageSizeChange={(pageSize) => {
                setRolePermissionPageSize(pageSize);
                setRolePermissionPage(1);
              }}
              itemLabel="features"
            />}
            {!active && (
              <p className="sf-empty">
                Select a role to configure permissions.
              </p>
            )}
          </Panel>
        </div>
      </>
    );
  };

  const employeesScreen = () => {
    const assigned = employeeAssignments.length;
    const pinOwners = new Map();
    employeeAssignments.forEach((assignment) => {
      const pin = assignedEmployeePin(assignment);
      if (pin) pinOwners.set(pin, [...(pinOwners.get(pin) || []), assignment.employeeId]);
    });
    const duplicatePinNames = [...pinOwners.values()]
      .filter((employeeIds) => employeeIds.length > 1)
      .flatMap((employeeIds) => employeeIds.map((employeeId) => {
        const employee = employees.find((item) => String(item.id ?? item.employeeId ?? "") === employeeId);
        return employee?.name || [employee?.firstName, employee?.lastName].filter(Boolean).join(" ") || employeeId;
      }));
    return (
      <>
        <Panel className="sf-employee-summary">
          <div>
            <span className="sf-employee-summary-icon"><i className="bi bi-person-plus" aria-hidden="true" /></span>
            <small>Available to Assign</small>
            <strong>{Math.max(0, activeEmployees.length - assigned)}</strong>
          </div>
          <div>
            <span className="sf-employee-summary-icon"><i className="bi bi-people" aria-hidden="true" /></span>
            <small>Total Employees</small>
            <strong>{employees.length}</strong>
          </div>
          <div>
            <span className="sf-employee-summary-icon"><i className="bi bi-person-check" aria-hidden="true" /></span>
            <small>Already Assigned</small>
            <strong>{assigned}</strong>
          </div>
        </Panel>
        <Panel
          className="sf-employee-assignment-panel"
        >
          {!readOnly && !employeeRoleOptions.length && (
            <div className="alert alert-danger" role="alert">
              Select and save at least one role for this merchant in Roles &amp; Permissions before assigning employees.
            </div>
          )}
          <div className="sf-employee-tools">
            <label className="sf-select-all-employees">
              <input
                type="checkbox"
                checked={allActiveEmployeesSelected}
                disabled={readOnly || activeEmployees.length === 0 || !employeeRoleOptions.length}
                onChange={(event) =>
                  setAllEmployeesSelected(event.target.checked)
                }
              />
              <span>Select all</span>
            </label>
            <label className="sf-search">
              <i className="bi bi-search" />
              <input
                placeholder="Search employees..."
                value={employeeSearch}
                onChange={(event) => {
                  setEmployeeSearch(event.target.value);
                  setEmployeePage(1);
                }}
              />
            </label>
            <label className="sf-field">
              <FilterDropdown
                aria-label="Employee assignment filter"
                value={employeeFilter}
                onChange={(event) => {
                  setEmployeeFilter(event.target.value);
                  setEmployeePage(1);
                }}
              >
                <option value="All">All</option>
                <option value="Assigned">Assigned</option>
                <option value="Available">Available</option>
              </FilterDropdown>
            </label>
            <button
              type="button"
              className="filter-reset-btn sf-employee-reset"
              onClick={() => {
                setEmployeeSearch("");
                setEmployeeFilter("All");
                setEmployeePage(1);
              }}
            >
              <i className="bi bi-arrow-counterclockwise" aria-hidden="true" />
              Reset
            </button>
          </div>
          {duplicatePinNames.length > 0 && (
            <div className="alert alert-danger" role="alert">
              Duplicate login PINs are assigned to {duplicatePinNames.join(", ")}. Change one PIN for this store before continuing.
            </div>
          )}
          <div className="sf-table-wrap sf-employees-table-wrap">
            <table className="sf-table sf-employees-table">
              <thead>
                <tr>
                  <th>
                    <span className="sr-only">Select</span>
                  </th>
                  
                  <th>Employee Name</th>
                  <th>Employee ID</th>
                  <th>Phone</th>
                  <th>Email</th>
                  <th>Store Role</th>
                  <th>Login PIN</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {pagedEmployees.map((employee) => {
                  const employeeId = String(
                    employee.id ?? employee.employeeId ?? "",
                  );
                  const assignment = employeeAssignments.find(
                    (item) => item.employeeId === employeeId,
                  );
                  const isAssigned = Boolean(assignment);
                  const editingPin = pinEditorId === employeeId;
                  const employeePin = employee.loginPin || employee.employeeLoginPin || employee.login_pin || employee.pin || "";
                  const visiblePin = assignment?.pin || assignment?.savedPin || employeePin;
                  const hasLoginPin = Boolean(visiblePin || assignment?.pinSet || employee.pinSet);
                  return (
                    <tr key={employeeId}>
                      <td>
                        <input
                          type="checkbox" disabled={readOnly || !employeeRoleOptions.length}
                          checked={isAssigned}
                          onChange={(event) =>
                            setEmployeeSelected(employee, event.target.checked)
                          }
                          aria-label={`Assign ${employee.name}`}
                        />
                      </td>
                      
                      <td className="sf-employee-name">
                        {employee.name ||
                          `${employee.firstName || ""} ${employee.lastName || ""}`.trim()}
                      </td>
                      <td>{employee.employeeCode || employeeId}</td>
                      <td>{formatPhoneDisplay(employee.phone || employee.phoneNumber || employee.phone_number || employee.contactNo || employee.contact_no, employee.country || employee.address?.country || store.country) || "—"}</td>
                      <td>{employee.email || "—"}</td>
                      <td>
                        <FilterDropdown
                          aria-label={`${employee.name || "Employee"} store role`}
                          value={assignment?.role || ""}
                          disabled={readOnly || !isAssigned}
                          onChange={(event) =>
                            setEmployeeRole(employeeId, event.target.value)
                          }
                        >
                          <option value="">{isAssigned ? "Select role" : "Select employee first"}</option>
                          {employeeRoleOptions.map((role) => (
                            <option key={role.id} value={role.id}>
                              {role.name}
                            </option>
                          ))}
                        </FilterDropdown>
                      </td>
                      <td className="sf-pin-cell">
                        {editingPin ? (
                          <div className="sf-pin-editor">
                            <input
                              autoFocus
                              type="text"
                              inputMode="numeric"
                              autoComplete="off"
                              maxLength={6}
                              aria-label={`Six-digit login PIN for ${employee.name}`}
                              placeholder="6-digit PIN"
                              value={pinDraft}
                              onChange={(event) => {
                                setPinDraft(
                                  event.target.value
                                    .replace(/\D/g, "")
                                    .slice(0, 6),
                                );
                                setPinError("");
                              }}
                            />
                            <div>
                              <button
                                type="button"
                                className="sf-pin-save"
                                onClick={() => saveEmployeePin(employeeId)}
                              >
                                {saving ? "Saving…" : "Save PIN"}
                              </button>
                              <button
                                type="button"
                                className="sf-pin-cancel"
                                onClick={() => {
                                  setPinEditorId("");
                                  setPinDraft("");
                                  setPinError("");
                                }}
                              >
                                Cancel
                              </button>
                            </div>
                            {pinError && <small role="alert">{pinError}</small>}
                          </div>
                        ) : (
                          <div className="sf-pin-action">
                            {hasLoginPin && (
                              <span className="sf-pin-set" data-tooltip={!visiblePin ? "PIN is stored securely and is not returned by the API." : undefined}>
                                {visiblePin || "PIN set"}
                              </span>
                            )}
                            <button
                              type="button"
                              className="sf-link"
                              disabled={readOnly}
                              onClick={() => openPinEditor(employee)}
                            >
                              {hasLoginPin
                                ? "Change PIN"
                                : "Assign PIN"}
                            </button>
                          </div>
                        )}
                      </td>
                      <td>
                        <span
                          className={
                            `sf-status-pill ${
                              isAssigned
                                ? "sf-status-assigned"
                                : "sf-status-available"
                            }`
                          }
                        >
                          {isAssigned ? "Assigned" : "Available"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {!pagedEmployees.length && (
                  <tr>
                    <td colSpan="8" className="sf-empty">
                      {employeesLoading
                        ? "Loading employees…"
                        : employees.length
                        ? "No active employees match this search."
                        : "No employees were returned for this merchant."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            className="employee-pagination-container"
            currentPage={currentEmployeePage}
            totalPages={pageCount}
            totalItems={employeeRows.length}
            pageSize={pageSize}
            onPageChange={setEmployeePage}
            onPageSizeChange={(size) => {
              setEmployeePageSize(size);
              setEmployeePage(1);
            }}
            itemLabel="employees"
            showWhenEmpty
            pageSizeOptions={[5, 10, 25, 50, 100]}
          />
        </Panel>
      </>
    );
  };

  const reviewScreen = () => (
    <>
      <div className="sf-review-grid">
        <Panel
          className="sf-review-merchant"
          title={
            <>
              <i className="bi bi-person-vcard" /> Merchant & Subscription
            </>
          }
          action={
            <button className="sf-link" type="button" onClick={() => goTo(1)}>
              ✎ Edit
            </button>
          }
        >
          <Detail label="Merchant">{merchantName}</Detail>
          <Detail label="Subscription Plan">{planName}</Detail>
          <Detail label="Plan Billing">{billing}</Detail>
          <Detail label="Store Entitlement">
            {activeMerchantStoreCount} /{" "}
            {Number.isFinite(storeLimit) ? storeLimit : "Unlimited"} stores used
            {Number.isFinite(storeLimit)
              ? `, ${Math.max(0, storeLimit - activeMerchantStoreCount)} remaining`
              : ""}
          </Detail>
        </Panel>
        <Panel
          className="sf-review-store"
          title={
            <>
              <i className="bi bi-shop" /> Store Details
            </>
          }
          action={
            <button className="sf-link" type="button" onClick={() => goTo(0)}>
              ✎ Edit
            </button>
          }
        >
          <Detail label="Store Name">{store.name}</Detail>
          <Detail label="Store Code">
            {store.storeCode || (editing ? "—" : "Generated after saving")}
          </Detail>
          <Detail label="Address">
            {[
              store.addressLine1,
              store.addressLine2,
              store.city,
              store.state,
              store.zip,
            ]
              .filter(Boolean)
              .join(", ")}
          </Detail>
          <Detail label="Country / State">
            {[store.country, store.state].filter(Boolean).join(" / ")}
          </Detail>
          <Detail label="Time Zone">{store.timezone}</Detail>
          <Detail label="Currency">{currencyCode}</Detail>
          <Detail label="Status">{store.status}</Detail>
        </Panel>
        <Panel
          className="sf-review-features"
          title={
            <>
              <i className="bi bi-grid" /> Features ({enabledCount} enabled)
            </>
          }
          action={
            <button className="sf-link" type="button" onClick={() => goTo(2)}>
              ✎ Edit
            </button>
          }
        >
          <div className="sf-review-feature-list">
            {featureRows.map((feature) => (
              <span
                className={
                  enabledFeatures.includes(feature.name)
                    ? "enabled"
                    : "disabled"
                }
                key={feature.name}
              >
                <i
                  className={`bi ${enabledFeatures.includes(feature.name) ? "bi-check-circle-fill" : "bi-dash-circle-fill"}`}
                />
                {feature.name}
              </span>
            ))}
          </div>
        </Panel>
        <Panel
          className="sf-review-roles"
          title={
            <>
              <i className="bi bi-shield-lock" /> Roles & Permissions (
              {roles.length} roles)
            </>
          }
          action={
            <button className="sf-link" type="button" onClick={() => goTo(3)}>
              ✎ Edit
            </button>
          }
        >
          <div className="sf-table-wrap">
            <table className="sf-table sf-review-table">
              <thead>
                <tr>
                  <th>Role Name</th>
                  <th>Access Level</th>
                  <th>No. Of Permissions</th>
                </tr>
              </thead>
              <tbody>
                {roles.map((roleId) => (
                  <tr key={roleId}>
                    <td>{roleName(roleId)}</td>
                    <td>{roleById[roleId]?.level || "Custom"}</td>
                    <td>{permissionCount(roleId)}</td>
                  </tr>
                ))}
                {!roles.length && (
                  <tr>
                    <td colSpan="3">No roles selected</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel
          className="sf-review-employees"
          title={
            <>
              <i className="bi bi-people" /> Employees (
              {employeeAssignments.length} assigned)
            </>
          }
          action={
            <button className="sf-link" type="button" onClick={() => goTo(4)}>
              ✎ Edit
            </button>
          }
        >
          <div className="sf-table-wrap">
            <table className="sf-table sf-review-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Employee Name</th>
                  <th>Employee ID</th>
                  <th>Role</th>
                </tr>
              </thead>
              <tbody>
                {employeeAssignments.map((item, index) => {
                  const employee = employees.find(
                    (row) =>
                      String(row.id ?? row.employeeId) === item.employeeId,
                  );
                  return (
                    <tr key={item.employeeId}>
                      <td>{index + 1}</td>
                      <td>{employee?.name || "Employee"}</td>
                      <td>{employee?.employeeCode || item.employeeId}</td>
                      <td>{item.roleName || roleName(item.role) || item.role}</td>
                    </tr>
                  );
                })}
                {!employeeAssignments.length && (
                  <tr>
                    <td colSpan="4">No employees assigned</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel
          className="sf-review-contact"
          title={
            <>
              <i className="bi bi-link-45deg" /> Store Base URL & Contact
            </>
          }
          action={
            <button className="sf-link" type="button" onClick={() => goTo(0)}>
              ✎ Edit
            </button>
          }
        >
          <Detail label="Store Base URL">{store.url}</Detail>
          <Detail label="Store Phone">{store.phone}</Detail>
          <Detail label="Store Email">{store.email}</Detail>
        </Panel>
      </div>
      <div className="sf-info-banner">
        <i className="bi bi-info-circle-fill" /> Once the store is created, you
        can manage these settings from the Store Details page.
      </div>
    </>
  );

  const screens = [
    storeDetailsScreen,
    subscriptionScreen,
    featuresScreen,
    rolesScreen,
    employeesScreen,
    reviewScreen,
  ];
  async function saveSection(event) {
    event.preventDefault();
    if (readOnly || saveLock.current) return;
    const problem = validateStep(step);
    if (problem) { setError(problem); scrollToValidationSummary(); return; }
    saveLock.current = true; setSaving(true); setError("");
    try {
      if (step === 4) {
        await saveStoreEmployees(merchantId, storeId, employeeAssignments.map(item => ({employeeId:item.employeeId,...(item.role ? {roleTemplateId:item.role} : {}),...(item.pin || item.savedPin ? {loginPin:item.pin || item.savedPin} : {})})));
      } else {
        const response = await api.get(endpoints.store(encodeURIComponent(storeId)));
        const saved = response?.store || response?.data?.store || response?.data || response;
        const code = store.storeCode || store.id || storeId;
        const permissionState = Object.keys(permissionsRef.current).length ? permissionsRef.current : permissions;
        const changes = {
          features: enabledFeatures,
          rolePermissions: roles.map(roleId => ({
            roleTemplateId: roleId,
            name: roleName(roleId),
            permissions: permissionState[roleId] && Object.keys(permissionState[roleId]).length
              ? permissionState[roleId]
              : savedPermissionMatrixForRole(savedRolePermissions, roleId, roleName(roleId)),
          })),
        };
        const payload = buildStoreSetupPayload(saved, {merchantId, storeId:code, ...changes});
        await api.put(endpoints.store(encodeURIComponent(code)), payload);
        if (step === 3) await storeRoleTemplatesApi.save(merchantId,storeId,roles);
      }
      onDone?.();
    } catch (err) { setError(err.message || "Unable to save changes."); }
    finally { saveLock.current = false; setSaving(false); }
  }
  if (loading) return <div className="sf-loading">Loading store setup…</div>;
  if (embeddedStep !== null) {
    const pending = saving || mastersLoading || merchantLoading || featuresLoading || subscriptionLoading || rolesLoading || storeTypeRolesLoading || permissionsLoading;
    const failure = loadError || merchantError || rolesError;
    return <div className={"sf-root store-section-editor" + (readOnly ? " store-section-readonly" : "")}>
      {step !== 3 && <div className="store-panel-heading">
        <div>
          <h2>{STEPS[step]}</h2>
          <p>{readOnly ? "View saved store information." : STEP_HINTS[step]}</p>
        </div>
        {readOnly && onEdit && <button type="button" className="store-config-btn" onClick={onEdit}><i className="bi bi-pencil" aria-hidden="true" /> Edit</button>}
      </div>}
      {error && <ValidationSummary error={error} summaryRef={errorBannerRef} onDismiss={() => setError("")} />}
      {failure && <div className="alert alert-danger" role="alert">{failure}<button type="button" onClick={() => setReload(v => v + 1)}>Retry</button></div>}
      {pending && <p role="status">Loading store selections…</p>}
      <form onSubmit={saveSection} autoComplete="off"><fieldset disabled={pending || Boolean(failure) || (readOnly && step < 2)} style={{border:0,padding:0,minWidth:0}}>{screens[step]()} {!readOnly && <div className="sf-footer"><SecondaryButton onClick={onDone}>Cancel</SecondaryButton><PrimaryButton type="submit">{saving ? "Saving…" : step === 3 ? "Update Changes" : "Save Changes"}</PrimaryButton></div>}</fieldset></form>
    </div>;
  }

  return (
    <div className="sf-root">
      <header className="sf-topbar">
        <button type="button" className="sf-back-link" onClick={backToStores}>
          <i className="bi bi-arrow-left" /> Stores
        </button>
        <span>/</span>
        <strong>{editing ? "Edit store" : "Add store"}</strong>
        <span className="sf-topbar-spacer" />
      
      </header>
      <div className="sf-shell">
        <aside className="sf-sidebar">
          <div className="sf-sidebar-caption">PROVISION A STORE</div>
          <nav>
            {STEPS.map((name, index) => (
              <button
                type="button"
                key={name}
                className={
                  step === index ? "active" : step > index ? "complete" : ""
                }
                onClick={() => goTo(index)}
              >
                <span className="sf-step-number">
                  {step > index ? <i className="bi bi-check-lg" /> : index + 1}
                </span>
                <span>
                  <strong>{name}</strong>
                  <small>{STEP_HINTS[index]}</small>
                </span>
              </button>
            ))}
          </nav>
          <div className="sf-sidebar-foot">
            Store setup · {step + 1} of {STEPS.length}
          </div>
        </aside>
        <main className="sf-main">
          <div className={`sf-heading-row${step === 1 ? " sf-subscription-heading" : ""}`}>
            <div>
              <div className="sf-eyebrow">
                STEP {step + 1} OF {STEPS.length}
              </div>
              <h1>{STEPS[step]}</h1>
              <p>
                {step === 0
                  ? "Enter the basic information and settings for this store. You can save and continue later."
                  : step === 5
                    ? "Review all the information below and create the store. You can go back to any step to make changes."
                    : STEP_HINTS[step]}
              </p>
            </div>
            {step >= 1 && step <= 4 && (
              <SelectedStoreContext store={store} typeName={typeName} planName={planName} />
            )}
          </div>
          {error && (
            <ValidationSummary error={error} summaryRef={errorBannerRef} onDismiss={() => setError("")} />
          )}
          {(loadError || merchantError) && (
            <div className="sf-error" role="alert">
              {loadError || merchantError}
              <button
                type="button"
                onClick={() => setReload((value) => value + 1)}
              >
                Retry
              </button>
            </div>
          )}
          {(mastersLoading ||
            merchantLoading ||
            featuresLoading ||
            subscriptionLoading ||
            rolesLoading ||
            storeTypeRolesLoading) && (
            <div className="sf-loading-note" role="status">
              {subscriptionLoading
                ? "Fetching active subscription…"
                : rolesLoading || storeTypeRolesLoading
                  ? "Loading roles available for this store type…"
                  : "Loading merchant setup…"}
            </div>
          )}
          <form onSubmit={submit} autoComplete="off" noValidate>
            <fieldset
              disabled={
                saving ||
                mastersLoading ||
                merchantLoading ||
                featuresLoading ||
                subscriptionLoading ||
                rolesLoading ||
                storeTypeRolesLoading
              }
              style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
            >
              <div className="sf-screen">{screens[step]()}</div>
              <div className="sf-footer">
  <div className="sf-footer-right">
    <SecondaryButton
      disabled={saving || subscriptionLoading}
      onClick={() => {
        if (step > 0) {
          goTo(step - 1);
        } else {
          backToStores();
        }
      }}
    >
      Back
    </SecondaryButton>

    {step < STEPS.length - 1 ? (
      <PrimaryButton
        type="button"
        disabled={saving || subscriptionLoading || (step === 4 && !roles.length)}
        onClick={(event) => {
          event.preventDefault();
          goTo(step + 1);
        }}
      >
        {step === 0 && subscriptionLoading
          ? "Checking Subscription…"
          : "Save & Continue"}
      </PrimaryButton>
    ) : (
      <PrimaryButton
        type="submit"
        disabled={saving || subscriptionLoading}
      >
        {saving
          ? "Creating…"
          : editing
            ? "Save Changes"
            : "Create Store"}
      </PrimaryButton>
    )}
  </div>
</div>
            </fieldset>
          </form>
        </main>
      </div>
    </div>
  );
}
