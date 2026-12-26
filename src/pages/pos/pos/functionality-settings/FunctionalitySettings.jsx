import { useEffect } from "react";
import { PrimaryButton, SecondaryButton } from "../../../../components/Buttons";
import { ApiError } from "../../../../api/http";
import { ConfigHeader, ConfigSwitch, useConfigState, usePosSettings, useSaveAction } from "../../shared";
import { loadStorePosConfiguration, saveStorePosConfiguration } from "../../storePosConfiguration";
import { getPosCashback, updatePosCashback } from "../../cashback/api";
import { getPosSafeDrop, syncPosSafeDropEnabled } from "../../safe-drop/api";
 
const FEATURE_GROUPS = [
  {
    title: "Features",
    items: [
      ["payouts", "Payouts"],
      ["fastKeys", "Fast Keys"],
      ["customItems", "Custom Items"],
      ["cardPayments", "Card Payments"],
      ["partialPayments", "Partial Payments"],
      ["ebtPayments", "EBT Payments"],
      ["fullRefunds", "Full Refunds"],
      ["partialRefunds", "Partial Refunds"],
      ["cashback", "Cashback"],
      ["safe", "Safe"],
      ["safeDrop", "Safe Drop"],
    ],
  },
  {
    title: "Discounts",
    items: [
      ["merchantDiscounts", "Merchant Discounts"],
      ["coupons", "Coupons"],
      ["loyalty", "Loyalty"],
      ["customerDisplay", "Customer Display"],
      ["weighingScale", "Weighing Scale (Grocery-specific)"],
    ],
  },
];
const RESTAURANT_FEATURE_GROUPS = [
  {
    title: "Restaurant Features",
    items: [
      ["cardPayments", "Card Payments"],
      ["partialPayments", "Partial Payments"],
    ],
  },
  {
    title: "Restaurant Ordering",
    items: [
      ["reservations", "Reservations"],
      ["takeAway", "Take Away"],
      ["onlineOrders", "Online Orders"],
    ],
  },
  {
    title: "KOT & Order Management",
    items: [
      ["voidKot", "Void KOT"],
      ["transferKot", "Transfer KOT"],
      ["editOrder", "Edit Order"],
      ["tips", "Tips"],
    ],
  },
  {
    title: "Discounts & Offers",
    items: [
      ["merchantDiscounts", "Merchant Discounts / NC"],
      ["coupons", "Coupons"],
    ],
  },
];
const DEFAULTS = {
  ...Object.fromEntries(FEATURE_GROUPS.flatMap(({ items }) => items.map(([key]) => [key, false]))),
  payLater: false,
};
const RESTAURANT_FEATURE_KEYS = RESTAURANT_FEATURE_GROUPS.flatMap(({ items }) => items.map(([key]) => key));
const CONVENIENCE_STORE_RESTRICTED_FEATURES = new Set(["payLater", "weighingScale"]);
 
export function FunctionalitySettings() {
  const settings = usePosSettings();
  const [features, setFeatures] = useConfigState("features", DEFAULTS);
  const typeCandidates = [settings.store?.storeTypeName, settings.store?.store_type_name, settings.store?.storeTypeCode, settings.store?.store_type_code,
    settings.store?.storeType?.name, settings.store?.storeType?.code, settings.store?.storeType?.title, settings.store?.storeType?.label,
    settings.store?.store_type?.name, settings.store?.store_type?.code, settings.store?.store_type?.title, settings.store?.store_type?.label,
    settings.store?.type?.name, settings.store?.type?.code,
    typeof settings.store?.storeType === "string" ? settings.store.storeType : "",
    typeof settings.store?.store_type === "string" ? settings.store.store_type : "", typeof settings.store?.type === "string" ? settings.store.type : ""];
  const normalizedStoreTypeName = typeCandidates.map((value) => String(value || "").trim().replace(/[_-]+/g, " ").replace(/\s+/g, " ")).join(" | ");
  const isConvenienceStore = typeCandidates.some((value) => /^convenience(?:\s+store)?$/i.test(String(value || "").trim().replace(/[_-]+/g, " ").replace(/\s+/g, " ")));
  const isRestaurant = /\brestaurants?\b/i.test(normalizedStoreTypeName);
  const visibleFeatureGroups = isRestaurant ? RESTAURANT_FEATURE_GROUPS : FEATURE_GROUPS;
 
  useEffect(() => {
    if (!settings.storeId) return undefined;
    let active = true;
    Promise.allSettled([
      loadStorePosConfiguration(settings.storeId, "functionality_settings"),
      getPosSafeDrop(settings.storeId),
    ])
      .then(([functionalityResult, safeResult]) => {
        if (!active) return;
        const record = functionalityResult.status === "fulfilled" ? functionalityResult.value || {} : {};
        const safeRecord = safeResult.status === "fulfilled" ? safeResult.value : null;
        if (functionalityResult.status === "rejected" && !(functionalityResult.reason instanceof ApiError && functionalityResult.reason.status === 404)) {
          alert(functionalityResult.reason?.message || "Unable to load functionality settings.");
        }
        if (safeResult.status === "rejected" && !(safeResult.reason instanceof ApiError && safeResult.reason.status === 404)) {
          alert(safeResult.reason?.message || "Unable to load Safe & Safe Drop settings.");
        }
        const legacyFeatures = Object.fromEntries(
          ["payouts", "merchantDiscounts", "customItems", "coupons", "cashback"]
            .filter((key) => record[key] !== undefined)
            .map((key) => [key, record[key]]),
        );
        const savedFeatures = Object.fromEntries(
          [...Object.keys(DEFAULTS), ...RESTAURANT_FEATURE_KEYS]
            .filter((key) => record.features?.[key] !== undefined)
            .map((key) => [key, record.features[key]]),
        );
        const legacySafeEnabled = typeof record.features?.safeAndSafeDrop === "boolean"
          ? record.features.safeAndSafeDrop
          : undefined;
        const safeDropEnabled = typeof record.features?.safeDrop === "boolean"
          ? record.features.safeDrop
          : (typeof safeRecord?.dropEnabled === "boolean"
            ? safeRecord.dropEnabled
            : legacySafeEnabled ?? (typeof safeRecord?.enabled === "boolean" ? safeRecord.enabled : DEFAULTS.safeDrop));
        const safeEnabled = typeof record.features?.safe === "boolean"
          ? record.features.safe
          : (legacySafeEnabled ?? (typeof safeRecord?.enabled === "boolean" ? safeRecord.enabled : DEFAULTS.safe));
        setFeatures({
          ...DEFAULTS,
          ...legacyFeatures,
          ...savedFeatures,
          safe: safeEnabled || safeDropEnabled,
          safeDrop: safeDropEnabled,
        });
        settings.session.baseline = { ...settings.session.draft };
      })
      .catch((error) => { if (active) alert(error?.message || "Unable to load functionality settings."); });
    return () => { active = false; };
  }, [settings.storeId]);
 
  const saveSettings = useSaveAction(async () => {
    if (!settings.storeId) {
      alert("Open Functionality Settings from a store before saving.");
      return;
    }
    const visibleFeatures = Object.fromEntries(
      Object.keys(DEFAULTS).map((key) => [
        key,
        Boolean(features[key]) && !(isConvenienceStore && CONVENIENCE_STORE_RESTRICTED_FEATURES.has(key)),
      ]),
    );
    visibleFeatures.safeDrop = Boolean(features.safeDrop);
    visibleFeatures.safe = Boolean(features.safe) || visibleFeatures.safeDrop;
    visibleFeatures.safeAndSafeDrop = visibleFeatures.safe && visibleFeatures.safeDrop;
    if (isRestaurant) {
      RESTAURANT_FEATURE_KEYS.forEach((key) => {
        visibleFeatures[key] = Boolean(features[key]);
      });
    }
    const cashbackChanged = Boolean(settings.session.baseline.features?.cashback) !== visibleFeatures.cashback;
    await saveStorePosConfiguration(settings.storeId, "functionality_settings", {
      features: visibleFeatures,
    });
    await syncPosSafeDropEnabled(settings.storeId, visibleFeatures.safe, visibleFeatures.safeDrop);
    if (cashbackChanged) {
      try {
        const cashback = await getPosCashback(settings.storeId);
        if (cashback && typeof cashback === "object") {
          await updatePosCashback(settings.storeId, {
            enabled: visibleFeatures.cashback,
            ...(cashback.maxCashback == null ? {} : { max_cashback: cashback.maxCashback }),
            tiers: Array.isArray(cashback.tiers) ? cashback.tiers : [],
          });
        }
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 404)) throw error;
      }
    }
    return true;
  });
 
  return <div className="pos-panel functionality-settings-panel">
    <ConfigHeader />
    {visibleFeatureGroups.map(({ title, items }) => <section className="pc-card functionality-settings-card" key={title}>
      <h3>{title}</h3>
      <div className="functionality-settings-list">
        {items.map(([key, label]) => <ConfigSwitch
          key={key}
          label={label}
          checked={isConvenienceStore && CONVENIENCE_STORE_RESTRICTED_FEATURES.has(key) ? false : Boolean(features[key])}
          disabled={isConvenienceStore && CONVENIENCE_STORE_RESTRICTED_FEATURES.has(key)}
          onChange={(enabled) => setFeatures((current) => {
            if (key === "safeDrop") {
              return { ...current, safe: current.safe || enabled, safeDrop: enabled };
            }
            if (key === "safe") {
              return { ...current, safe: enabled, safeDrop: enabled ? current.safeDrop : false };
            }
            return { ...current, [key]: enabled };
          })}
        />)}
      </div>
    </section>)}
    <div className="pos-form-actions">
      <SecondaryButton onClick={() => settings.requestLeave(null)}>Cancel</SecondaryButton>
      <PrimaryButton onClick={saveSettings}>Save Changes</PrimaryButton>
    </div>
  </div>;
}
 
