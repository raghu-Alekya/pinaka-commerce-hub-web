import ShiftSettings from "./restaurant/ShiftSettings";
import { useEffect, useMemo, useRef, useState } from "react";
import "../../styles/pos-configuration.css";
import { getCurrencySymbol } from "../../utils/currency";
import { CashRegisterIcon, PosSettingsContext, SettingsChangeDialog, snapshotKey } from "./shared";
import { OpeningBalanceSettings } from "./opening-balance/OpeningBalanceSettings";
import { TaxConfiguration } from "./currency-tax/TaxConfiguration";
import { CashbackSettings } from "./cashback/CashbackSettings";
import { ServiceChargeSettings } from "./service-charges/ServiceChargeSettings";
import { DenominationSettings } from "./cash-denominations/DenominationSettings";
import { PaymentSettings } from "./card-payments/PaymentSettings";
import { DeviceMapping } from "./device-mapping/DeviceMapping";
import { RegisterConfiguration } from "./cash-registers/RegisterConfiguration";
import { MappingConfiguration } from "./terminal-mappings/MappingConfiguration";
import { SafeConfiguration } from "./safe-drop/SafeConfiguration";
import { PrinterSettings } from "./printer-settings/PrinterSettings";
import { CustomerDisplayPromotionalImages } from "./customer-display-promotional-images/promotional_images";
import { KioskImages } from "./kiosk-promotional-images/kioskimages";
import { LoyaltySettings } from "./loyalty/LoyaltySettings";
import { FunctionalitySettings } from "./pos/functionality-settings/FunctionalitySettings";
import EmailSettings from "./email-settings/EmailSettings";
import { Notifications } from "./notifications/Notifications";
import { PayLaterSettings } from "./pay-later/PayLaterSettings";
import { isGroceryStore } from "../../utils/storeType";
 
const configurationCards = [
    {
        id: "shift-management",
        icon: "clock-history",
        iconClass: "purple",
        title: "Shift Management",
        description: "View and manage restaurant shifts.",
        component: "shift-management",
        enabled: true,
        restaurantOnly: true,
    },
    {
        id: "currency-tax",
        icon: "gear",
        iconClass: "blue",
        title: "Currency & Taxes",
        description: "Set your store currency and tax configuration.",
        component: "tax",
        enabled: true,
    },
    {
        id: "service",
        icon: "bell",
        iconClass: "purple",
        title: "Service Charges",
        description: "Configure dine-in, delivery and large party service charges.",
        component: "service",
        enabled: true,
    },
    {
        id: "cashback",
        icon: "gift",
        iconClass: "pink",
        title: "Cashback Settings",
        description: "Set cashback rules and denominations.",
        component: "cashback",
        enabled: true,
    },
    {
        id: "opening-balance",
        icon: "cash-stack",
        iconClass: "green",
        title: "Opening Balance",
        description: "Configure opening balance rules and shift settings.",
        component: "opening-balance",
        enabled: true,
    },
    {
        id: "cash-denominations",
        icon: "cash-stack",
        iconClass: "yellow",
        title: "Cash Denominations",
        description: "Manage denominations for cash counting.",
        component: "cash-denominations",
        enabled: true,
    },
    {
        id: "cash-register",
        icon: "cash-register",
        iconClass: "blue",
        title: "Cash Register Settings",
        description: "Configure registers, cash in/out and limits.",
        component: "cash-register",
        enabled: true,
    },
    {
        id: "safe-drop",
        icon: "shield-check",
        iconClass: "purple",
        title: "Safe & Safe Drop",
        description: "Configure safe and drop rules.",
        component: "safe-drop",
        enabled: true,
    },
    {
        id: "card-payments",
        icon: "credit-card",
        iconClass: "pink",
        title: "Card Payment Settings",
        description: "Manage card payment terminals and processor settings.",
        component: "payments",
        enabled: true,
    },
    {
        id: "terminal-mapping",
        icon: "display",
        iconClass: "green",
        title: "Terminal and Register Mapping",
        description: "Map devices to registers and locations.",
        component: "terminal-mapping",
        enabled: true,
    },
        {
        id: "device-mapping",
        icon: "pc-display",
        iconClass: "green",
        title: "Store Device Mapping",
        description: "Assign merchant devices to this store.",
        component: "device-mapping",
        enabled: true,
    },
    {
        id: "printer-settings",
        icon: "printer",
        iconClass: "blue",
        title: "Printer Settings",
        description: "Add a receipt logo, header, and footer for this store.",
        component: "printer-settings",
        enabled: true,
    },
    {
        id: "customer-display-promotional-images",
        icon: "images",
        iconClass: "pink",
        title: "Customer Display Promotional Images",
        description: "Manage promotional images shown on customer displays.",
        component: "customer-display-promotional-images",
        enabled: true,
    },
    {
        id: "kiosk-promotional-images",
        icon: "images",
        iconClass: "purple",
        title: "Kiosk Promotional Images",
        description: "Manage portrait, full-screen, and banner promotions for restaurant kiosks.",
        component: "kiosk-promotional-images",
        enabled: true,
    },
    {
        id: "loyalty-settings",
        icon: "award",
        iconClass: "purple",
        title: "Loyalty Settings",
        description: "Manage customer loyalty points, earning rules, and redemption settings.",
        component: "loyalty-settings",
        enabled: true,
    },
    {
        id: "functionality-settings",
        icon: "sliders",
        iconClass: "blue",
        title: "Functionality Settings",
        description: "Enable or disable POS functions for this store.",
        component: "functionality-settings",
        enabled: true,
    },
    {
        id: "pay-later",
        icon: "clock-history",
        iconClass: "purple",
        title: "Pay Later",
        description: "Enable or disable Pay Later payments for this store.",
        component: "pay-later",
        enabled: true,
    },
    {
        id: "email-settings",
        icon: "envelope",
        iconClass: "purple",
        title: "Email Settings",
        description: "Manage email notifications sent from this store.",
        component: "email-settings",
        enabled: true,
    },
    {
        id: "notifications",
        icon: "bell",
        iconClass: "blue",
        title: "Notifications",
        description: "Manage text message and WhatsApp notifications for this store.",
        component: "notifications",
        enabled: true,
    },
];

const restaurantHiddenComponents = new Set([
    "cashback",
    "safe-drop",
    "customer-display-promotional-images",
    "loyalty-settings",
]);
 
const initialRegisters = [
    { id: "reg-1", name: "REG-01", pos: "SUNMI-D3-001", maxCash: "500", safeDrop: true, status: "Active" },
    { id: "reg-2", name: "REG-02", pos: "SUNMI-D3-002", maxCash: "500", safeDrop: true, status: "Active" },
    { id: "reg-3", name: "REG-03", pos: "SUNMI-D3-003", maxCash: "300", safeDrop: false, status: "Inactive" },
];
const initialMappings = initialRegisters.map((register, index) => ({
    id: `mapping-${index + 1}`, registerId: register.id,
    terminal: index < 2 ? `LANE3000-00${index + 1}` : "",
    printer: `STAR-0${index + 1}`, drawer: `DRAWER-0${index + 1}`,
    status: index < 2 ? "Active" : "Setup",
}));
const initialSafeSettings = {
    enabled: true, primarySafe: "SAFE-01", dropEnabled: true,
    threshold: "400", minimum: "100", maximum: "1000", managerApproval: true,
    cashierInitiated: true, reasonRequired: true, tubeSize: "", tubes: [], drops: [],
};
 
export default function PosConfiguration({ merchantId, storeId, store, onCurrencyChange, embedded = false } = {}) {
    const [registers, setRegisters] = useState(() => (storeId ? [] : initialRegisters));
    const [mappings, setMappings] = useState(() => (storeId ? [] : initialMappings));
    const [safeSettings, setSafeSettings] = useState(initialSafeSettings);
    const [selectedConfig, setSelectedConfig] = useState(null);
    const [searchQuery, setSearchQuery] = useState("");
 
    const [storeCurrency, setStoreCurrency] = useState(store?.currency || "USD");
    useEffect(() => {
        if (store?.currency) setStoreCurrency(store.currency);
    }, [store?.currency]);
    const savedScreens = useRef({});
    const [pendingLeave, setPendingLeave] = useState(null);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState("");
    const saveLock = useRef(false);
    useEffect(() => {
        if (!notice) return undefined;
        const timeout = window.setTimeout(() => setNotice(""), 1800);
        return () => window.clearTimeout(timeout);
    }, [notice]);
    const screenKey = `${storeId || "global"}:${selectedConfig || "overview"}`;
    const session = useMemo(() => ({ saved: savedScreens.current[screenKey] || {}, baseline: {}, draft: {}, resets: {}, save: null, editorDirty: null, resetEditor: null }), [screenKey]);
    const isDirty = () => snapshotKey(session.draft) !== snapshotKey(session.baseline) || !!session.editorDirty?.();
    const leave = (target) => { setPendingLeave(null); setNotice(""); setSelectedConfig(target); };
    const discardChanges = () => {
        const target = pendingLeave?.target ?? null;
        session.draft = { ...session.baseline };
        Object.values(session.resets).forEach((reset) => reset());
        session.resetEditor?.();
        leave(target);
    };
    const requestLeave = (target = null) => {
        if (saveLock.current) return;
        if (isDirty()) setPendingLeave({ target });
        else leave(target);
    };
    const saveChanges = async () => {
        if (saveLock.current || !session.save) return;
        const leaveAfterSave = pendingLeave !== null;
        const target = pendingLeave?.target ?? null;
        saveLock.current = true; setBusy(true);
        try {
            if (await session.save() !== true) { setPendingLeave(null); return; }
            // Newer screens already save through their existing parent setters.
            if (!["cash-register", "terminal-mapping", "safe-drop"].includes(selectedConfig)) savedScreens.current[screenKey] = { ...session.draft };
            if (selectedConfig === "tax") {
                setStoreCurrency(session.draft.currency);
                onCurrencyChange?.(session.draft.currency);
            }
            session.baseline = { ...session.draft };
            if (leaveAfterSave) leave(target);
            else {
                setPendingLeave(null);
                setNotice("Changes are updated.");
            }
        } catch (error) {
            setPendingLeave(null);
            alert(error?.message || "Unable to save changes. Please try again.");
        } finally { saveLock.current = false; setBusy(false); }
    };
    useEffect(() => {
        const preventLoss = (event) => { if (isDirty() || saveLock.current) { event.preventDefault(); event.returnValue = ""; } };
        window.addEventListener("beforeunload", preventLoss);
        return () => window.removeEventListener("beforeunload", preventLoss);
    }, [session]);
    const currencySymbol = getCurrencySymbol(storeCurrency);
    const settings = useMemo(() => ({ session, currency: storeCurrency, currencySymbol, merchantId, storeId, store, requestLeave, saveChanges, clearNotice: () => setNotice(""), card: configurationCards.find((card) => card.component === selectedConfig) }), [session, storeCurrency, currencySymbol, merchantId, storeId, store, selectedConfig, requestLeave, saveChanges]);
 
    const typeCandidates = [store?.storeTypeName, store?.store_type_name, store?.storeTypeCode, store?.store_type_code,
        store?.type?.name, store?.type?.code, store?.type?.title, store?.type?.label, store?.storeType?.name, store?.storeType?.code, store?.storeType?.title, store?.storeType?.label,
        store?.store_type?.name, store?.store_type?.code, store?.store_type?.title, store?.store_type?.label,
        typeof store?.storeType === "string" ? store.storeType : "", typeof store?.store_type === "string" ? store.store_type : "", typeof store?.type === "string" ? store.type : ""];
    const isRestaurant = typeCandidates.some((value) => /\brestaurants?\b/i.test(String(value || "").replace(/[_-]+/g, " ")));
    const kioskFeatureLists = [store?.features, store?.enabledFeatures, store?.enabled_features, store?.onboardingSetup?.features, store?.onboarding_setup?.features].filter(Array.isArray);
    const kioskEnabled = kioskFeatureLists.flat().some((feature) => {
        const name = typeof feature === "string" ? feature : feature?.name || feature?.featureName || feature?.feature_name || feature?.featureLabel || feature?.feature_label || feature?.featureKey || feature?.feature_key || feature?.code || "";
        const disabled = feature && typeof feature === "object" && (feature.enabled === false || feature.isEnabled === false || feature.is_enabled === false || feature.active === false || feature.selected === false || feature.isSelected === false || feature.is_selected === false);
        return !disabled && /\bkiosk\b/i.test(String(name));
    });
    const groceryStore = isGroceryStore(store);
    const filteredCards = configurationCards.filter((card) => {
        if (card.restaurantOnly && !isRestaurant) return false;
        if (card.component === "kiosk-promotional-images" && (!isRestaurant || !kioskEnabled)) return false;
        if (isRestaurant && restaurantHiddenComponents.has(card.component)) return false;
        if (card.component === "pay-later" && !groceryStore) return false;
        if (card.component === "device-mapping" && !embedded) return false;
        const search = searchQuery.trim().toLowerCase();
 
        if (!search) {
            return true;
        }
 
        return (
            card.title.toLowerCase().includes(search) ||
            card.description.toLowerCase().includes(search)
        );
    });

    useEffect(() => {
        if (isRestaurant && restaurantHiddenComponents.has(selectedConfig)) setSelectedConfig(null);
        if (selectedConfig === "pay-later" && !groceryStore) setSelectedConfig(null);
        if (selectedConfig === "kiosk-promotional-images" && (!isRestaurant || !kioskEnabled)) setSelectedConfig(null);
    }, [groceryStore, isRestaurant, kioskEnabled, selectedConfig]);
 
    const renderSelectedContent = () => {
        switch (selectedConfig) {
            case "shift-management":
                return <ShiftSettings key={storeId} storeId={storeId} onBack={() => requestLeave(null)} />;
            case "tax":
                return <TaxConfiguration />;
 
            case "service":
                return <ServiceChargeSettings />;
 
            case "cashback":
                return <CashbackSettings />;
 
            case "opening-balance":
                return <OpeningBalanceSettings />;
 
            case "cash-denominations":
                return <DenominationSettings key="cash" section="cash" />;
 
            case "safe-drop":
                return <SafeConfiguration value={safeSettings} onSave={setSafeSettings} onBack={() => requestLeave(null)} />;
 
            case "payments":
                return <PaymentSettings />;
 
            case "cash-register":
                return <RegisterConfiguration value={registers} mappings={mappings} onSave={setRegisters} onBack={() => requestLeave(null)} />;
 
            case "terminal-mapping":
                return <MappingConfiguration value={mappings} registers={registers} onSave={setMappings} onBack={() => requestLeave(null)} onManageRegisters={() => requestLeave("cash-register")} />;
 
            case "device-mapping":
                return <DeviceMapping onBack={() => requestLeave(null)} />;
 
            case "printer-settings":
                return <PrinterSettings onBack={() => requestLeave(null)} />;
 
            case "customer-display-promotional-images":
                return <CustomerDisplayPromotionalImages onBack={() => requestLeave(null)} />;

            case "kiosk-promotional-images":
                return <KioskImages onBack={() => requestLeave(null)} />;
 
            case "loyalty-settings":
                return <LoyaltySettings />;
 
            case "functionality-settings":
                return <FunctionalitySettings />;

            case "pay-later":
                return <PayLaterSettings />;

            case "email-settings":
                return <EmailSettings />;

            case "notifications":
                return <Notifications />;

            default:
                return null;
        }
    };
 
    if (selectedConfig) {
    return (
        <PosSettingsContext.Provider value={settings}>
        <div className="page-content pos-page-content">
 
            <div className="pos-config-detail-card">
                <fieldset className="pos-screen-lock" disabled={busy} aria-busy={busy}>{renderSelectedContent()}</fieldset>
            </div>
            {notice && <div className="pos-update-notice" role="status">{notice}</div>}
 
        </div>
        {pendingLeave && <SettingsChangeDialog busy={busy} onSave={saveChanges} onDiscard={discardChanges} onStay={() => setPendingLeave(null)} />}
        </PosSettingsContext.Provider>
    );
}

    return (
        <div className="page-content pos-page-content">
            <div className="page-header pos-config-page-header">
                <div>
                    <h1>POS Configuration</h1>
                    <p>
                        Configure point-of-sale settings for your merchant stores.
                    </p>
                </div>
 
                <div className="pos-config-search">
                    <i className="bi bi-search" />
 
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(event) =>
                            setSearchQuery(event.target.value)
                        }
                        placeholder="Search configuration..."
                        aria-label="Search configuration"
                    />
                </div>
            </div>
 
            <div className="pos-config-card pos-config-cards-container">
                <div className="pos-config-cards-grid">
                    {filteredCards.map((card) => (
                        <button
                            key={card.id}
                            type="button"
                            disabled={!card.enabled}
                            className={`pos-config-option-card ${
                                card.enabled ? "" : "disabled"
                            }`}
                            onClick={() => {
                                if (card.enabled) {
                                    setSelectedConfig(card.component);
                                }
                            }}
                        >
                            <div
                                className={`pos-config-option-icon ${card.iconClass}`}
                            >
                                {card.icon === "cash-register" ? <CashRegisterIcon /> : <i className={`bi bi-${card.icon}`} />}
                            </div>
 
                            <div className="pos-config-option-content">
                                <h3>{card.title}</h3>
                                <p>{card.description}</p>
                            </div>
 
                            <i className="bi bi-chevron-right pos-config-option-arrow" />
                        </button>
                    ))}
                </div>
 
                {filteredCards.length === 0 && (
                    <div className="pos-config-no-results">
                        <i className="bi bi-search" />
                        <h3>No configuration found</h3>
                        <p>
                            Try searching with a different configuration name.
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}
