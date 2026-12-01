import { pendingStoreRead } from "../api/http";
import FiltersBar from "../components/FiltersBar";
import { Fragment, useEffect, useMemo, useState } from "react";
import Pagination from "../components/Pagination";
import ListActions from "../components/ListActions";
import BentoDetailModal from "../components/BentoDetailModal";
import StatusBadge from "../components/StatusBadge";
import ProductManager from "./ProductManager";
import {
    productsApi,
    normalizeCatalog,
    normalizeProduct,
} from "../api/products";
import { getStoreCatalogTaxonomies, syncWordpressProducts } from "../api/storeConnector";
import { formatCurrency } from "../utils/currency";
import "../styles/products.css";

export const normalizeStock = (val) =>
    String(val ?? "")
        .toLowerCase()
        .replace(/[\s_-]+/g, "");

export const getProductStockStatus = (product) => {
    if (!product) return "";

    const rawStatus = normalizeStock(
        product.stockStatus ?? product.stock_status
    );

    const rawQty =
        product.quantity ??
        product.stockQuantity ??
        product.stock_quantity;

    const hasNumericQty =
        rawQty !== undefined &&
        rawQty !== null &&
        rawQty !== "" &&
        !isNaN(Number(rawQty));

    const numericQty = hasNumericQty ? Number(rawQty) : null;

    if (rawStatus === "outofstock" || rawStatus === "outstock") {
        return "outofstock";
    }

    if (rawStatus === "instock") {
        return "instock";
    }

    if (hasNumericQty) {
        return numericQty > 0 ? "instock" : "outofstock";
    }

    return rawStatus;
};

function getMenuDietType(product = {}) {
    const values = [
        product.dietType, product.diet_type, product.foodType, product.food_type,
        product.vegetarianType, product.vegetarian_type,
        ...(Array.isArray(product.tags) ? product.tags : []),
        ...(Array.isArray(product.attributes) ? product.attributes.flatMap((attribute) => [attribute?.name, attribute?.option, attribute?.value]) : []),
    ];
    const text = values.filter(Boolean).join(" ").toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
    if (product.isVegetarian === false || product.is_vegetarian === false || /\bnon\s*(?:veg|vegetarian)\b/.test(text)) return "nonveg";
    if (product.isVegetarian === true || product.is_vegetarian === true || /\bveg(?:etarian)?\b/.test(text)) return "veg";
    return "";
}

function isRestaurantStore(store = {}) {
    const candidates = [store.storeTypeName, store.store_type_name, store.storeTypeCode, store.store_type_code,
        store.type?.name, store.type?.code, store.storeType?.name, store.storeType?.code, store.storeType?.title, store.storeType?.label,
        store.store_type?.name, store.store_type?.code, store.store_type?.title, store.store_type?.label,
        typeof store.storeType === "string" ? store.storeType : "",
        typeof store.store_type === "string" ? store.store_type : "", typeof store.type === "string" ? store.type : ""];
    return candidates.some((value) => /\brestaurants?\b/i.test(String(value || "").replace(/[_-]+/g, " ")));
}

function getTaxonomyPath(rows, categoryId) {
    const getId = (item) => item?.id ?? item?.wordpressId ?? item?.wordpress_id ?? item?.slug ?? item?.name;
    const path = [];
    const seen = new Set();
    let current = rows.find((item) => String(getId(item)) === String(categoryId));
    while (current && !seen.has(String(getId(current)))) {
        seen.add(String(getId(current)));
        path.unshift(current);
        const rawParent = current.parentId ?? current.parent_id ?? current.parentCategoryId ?? current.parent_category_id ?? current.parent;
        const parentId = rawParent && typeof rawParent === "object" ? getId(rawParent) : rawParent;
        if (parentId == null || parentId === 0 || parentId === "0" || parentId === "") break;
        current = rows.find((item) => String(getId(item)) === String(parentId));
    }
    return path;
}

function getMenuIcon(name = "") {
    const value = name.toLowerCase();
    if (/breakfast|brunch/.test(value)) return "bi-egg-fried";
    if (/lunch/.test(value)) return "bi-sun";
    if (/dinner|supper|night/.test(value)) return "bi-moon-stars";
    if (/drink|beverage|bar|cocktail|juice/.test(value)) return "bi-cup-straw";
    if (/dessert|sweet|bakery|cake/.test(value)) return "bi-cake2";
    if (/kids|children/.test(value)) return "bi-balloon";
    if (/special|featured|popular/.test(value)) return "bi-stars";
    return "bi-card-list";
}

const restaurantMenuChannels = [
    { id: "dinein", label: "Dine-in", icon: "bi-shop", priceLabel: "Dine-in Price" },
    { id: "takeaway", label: "Take Away", icon: "bi-bag", priceLabel: "Take Away Price" },
    { id: "online", label: "Online Orders", icon: "bi-globe2", priceLabel: "Online Price", digital: true },
];

const menuTargetOptions = [
    { id: "pos", label: "POS" },
    { id: "kiosk", label: "Kiosk" },
    { id: "website", label: "Website" },
    { id: "uber-eats", label: "Uber Eats" },
    { id: "zomato", label: "Zomato" },
    { id: "swiggy", label: "Swiggy" },
    { id: "other-platforms", label: "Other online platforms" },
];

const sampleMenuProducts = [
    { id: "sample-paneer-tikka", name: "Paneer Tikka", sku: "SAMPLE-001", type: "simple", category: "Starters", categoryId: "sample-veg-tandoori", tags: ["Vegetarian", "Tandoor"], price: "12.50", quantity: 30, stockStatus: "instock" },
    { id: "sample-chicken-65", name: "Chicken 65", sku: "SAMPLE-002", type: "simple", category: "Starters", categoryId: "sample-nonveg-starters", tags: ["Non-Veg", "Spicy"], price: "11.00", quantity: 18, stockStatus: "instock" },
    { id: "sample-veg-biryani", name: "Vegetable Biryani", sku: "SAMPLE-003", type: "simple", category: "Main Course", categoryId: "sample-veg-rice", tags: ["Vegetarian", "Rice"], price: "14.50", quantity: 24, stockStatus: "instock" },
    { id: "sample-butter-chicken", name: "Butter Chicken", sku: "SAMPLE-004", type: "simple", category: "Main Course", categoryId: "sample-nonveg-curries", tags: ["Non-Veg", "Curry"], price: "16.00", quantity: 12, stockStatus: "instock" },
    { id: "sample-mango-lassi", name: "Mango Lassi", sku: "SAMPLE-005", type: "simple", category: "Beverages", categoryId: "sample-lassi", tags: ["Vegetarian", "Cold"], price: "4.50", quantity: 40, stockStatus: "instock" },
    { id: "sample-garlic-naan", name: "Garlic Naan", sku: "SAMPLE-006", type: "simple", category: "Breads", categoryId: "sample-naan", tags: ["Vegetarian", "Freshly baked"], price: "3.50", quantity: 35, stockStatus: "instock" },
    { id: "sample-gulab-jamun", name: "Gulab Jamun", sku: "SAMPLE-007", type: "simple", category: "Desserts", categoryId: "sample-indian-sweets", tags: ["Vegetarian", "Sweet"], price: "5.00", quantity: 20, stockStatus: "instock" },
    { id: "sample-masala-papad", name: "Masala Papad", sku: "SAMPLE-008", type: "simple", category: "Sides", categoryId: "sample-papad", tags: ["Vegetarian", "Crispy"], price: "3.00", quantity: 28, stockStatus: "instock" },
];
const sampleMenuTaxonomies = [
    { id: "sample-starters", name: "Starters" },
    { id: "sample-tandoori", name: "Tandoori", parentId: "sample-starters" },
    { id: "sample-veg-tandoori", name: "Vegetarian Tandoori", parentId: "sample-tandoori" },
    { id: "sample-nonveg-starters", name: "Non-Vegetarian Starters", parentId: "sample-starters" },
    { id: "sample-main-course", name: "Main Course" },
    { id: "sample-rice", name: "Rice", parentId: "sample-main-course" },
    { id: "sample-veg-rice", name: "Vegetarian Rice", parentId: "sample-rice" },
    { id: "sample-curries", name: "Curries", parentId: "sample-main-course" },
    { id: "sample-nonveg-curries", name: "Non-Vegetarian Curries", parentId: "sample-curries" },
    { id: "sample-breads", name: "Breads" },
    { id: "sample-naan", name: "Naan", parentId: "sample-breads" },
    { id: "sample-sides", name: "Sides" },
    { id: "sample-papad", name: "Papad", parentId: "sample-sides" },
    { id: "sample-desserts", name: "Desserts" },
    { id: "sample-indian-sweets", name: "Indian Sweets", parentId: "sample-desserts" },
    { id: "sample-beverages", name: "Beverages" },
    { id: "sample-lassi", name: "Lassi", parentId: "sample-beverages" },
];
const sampleMenuCategories = ["Starters", "Main Course", "Breads", "Sides", "Desserts", "Beverages"];

export default function Products({
    embedded = false,
    merchantId,
    storeId,
    store,
    menuManagement = false,
    menuManagementView = "items",
}) {
    const [search, setSearch] = useState("");
    const [category, setCategory] = useState("");
    const [type, setType] = useState("");
    const [stockStatus, setStockStatus] = useState("");

    // =========================================================
    // PAGINATION
    // =========================================================

    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(5);

    // =========================================================
    // PRODUCT API STATES
    // =========================================================

    const [products, setProducts] = useState([]);
    const [loading, setLoading] = useState(false);
    const [showProductManager, setShowProductManager] = useState(false);
    const [productManagerMode, setProductManagerMode] = useState("form");
    const [actionProduct, setActionProduct] = useState(null);
    const [productAction, setProductAction] = useState("edit");
    const [expandedProductIds, setExpandedProductIds] = useState(() => new Set());
    const [menuChannel, setMenuChannel] = useState("dinein");
    const [menuDiet, setMenuDiet] = useState("");
    const [menuTypes, setMenuTypes] = useState([]);
    const [selectedMenuType, setSelectedMenuType] = useState("");
    const [showMenuTypeForm, setShowMenuTypeForm] = useState(false);
    const [editingMenuName, setEditingMenuName] = useState("");
    const [editingChannelId, setEditingChannelId] = useState("");
    const [menuTypeName, setMenuTypeName] = useState("");
    const [menuFormError, setMenuFormError] = useState("");
    const [menuFormProductIds, setMenuFormProductIds] = useState([]);
    const [expandedMenuGroups, setExpandedMenuGroups] = useState({});
    const [menuDescription, setMenuDescription] = useState("");
    const [menuDetailsByName, setMenuDetailsByName] = useState({});
    const [menuCategoryNames, setMenuCategoryNames] = useState([]);
    const [menuCategoryOptions, setMenuCategoryOptions] = useState([]);
    const [menuTaxonomyRows, setMenuTaxonomyRows] = useState([]);
    const [menuCategoriesLoading, setMenuCategoriesLoading] = useState(false);
    const [menuTargetChannels, setMenuTargetChannels] = useState(["pos"]);
    const [menuAssignments, setMenuAssignments] = useState({});
    const [menuCategoryAssignments, setMenuCategoryAssignments] = useState({});
    const [channelMenuDetails, setChannelMenuDetails] = useState({});
    const [menuListChannel, setMenuListChannel] = useState("dinein");
    const [sampleMenuMode, setSampleMenuMode] = useState(false);
    const menuTypesStorageKey = `restaurant-menu-types:${store?.uuid || store?.id || storeId || "default"}`;
    const menuItemsStorageKey = `restaurant-menu-items:${store?.uuid || store?.id || storeId || "default"}`;
    const channelMenusStorageKey = `restaurant-channel-menus:${store?.uuid || store?.id || storeId || "default"}`;
    const [menuView, setMenuView] = useState(menuManagementView);
    const [menuItemEdits, setMenuItemEdits] = useState({});
    const [menuItemSelections, setMenuItemSelections] = useState({});
    const [menuEditMode, setMenuEditMode] = useState(false);
    const [menuEditSnapshot, setMenuEditSnapshot] = useState(null);
    const [modifierGroups, setModifierGroups] = useState(null);
    const [modifierDraftGroups, setModifierDraftGroups] = useState(null);
    const [editingModifierId, setEditingModifierId] = useState(null);
    const [modifierSearch, setModifierSearch] = useState("");
    const [modifierType, setModifierType] = useState("");
    const [modifierPage, setModifierPage] = useState(1);
    const [modifierPageSize, setModifierPageSize] = useState(5);

    // =========================================================
    // PRODUCT SYNC STATES
    // =========================================================

    const [syncing, setSyncing] = useState("");
    const [syncMessage, setSyncMessage] = useState("");
    const [syncError, setSyncError] = useState("");

    // =========================================================
    // VIEW PRODUCT MODAL
    // =========================================================

    const [selectedProduct, setSelectedProduct] = useState(null);
    const restaurantStore = isRestaurantStore(store);
    const showMenuManagement = menuManagement && restaurantStore;
    const menuFormCategories = menuCategoryOptions.length
        ? menuCategoryOptions
        : sampleMenuCategories.map((name) => ({ id: `sample-${name.toLowerCase().replaceAll(" ", "-")}`, name }));
    const menuEditScope = `${menuChannel}:${menuChannel === "menu" ? selectedMenuType : ""}`;
    const activeMenuChannel = restaurantMenuChannels.find((channel) => channel.id === menuChannel);
    const activeMenuLabel = (activeMenuChannel && channelMenuDetails[activeMenuChannel.id]?.name) || activeMenuChannel?.label || selectedMenuType || "Menu";
    const isDigitalMenuChannel = Boolean(activeMenuChannel?.digital || (menuChannel === "menu" && menuAssignments[selectedMenuType]?.some((channel) => !["pos", "kiosk"].includes(channel))));
    const currentMenuEdits = menuItemEdits[menuEditScope] || {};
    const currentMenuSelections = menuItemSelections[menuEditScope] || {};
    useEffect(() => setMenuView(menuManagementView), [menuManagementView]);
    useEffect(() => {
        if (!showMenuManagement) return;
        try {
            const saved = JSON.parse(window.localStorage.getItem(menuTypesStorageKey) || "null");
            if (Array.isArray(saved)) {
                const customMenus = saved.filter((name) => !["breakfast", "lunch", "dinner", "dine-in favorites", "kiosk quick bites", "online specials"].includes(String(name).toLowerCase()));
                setMenuTypes(customMenus);
                const detailsByName = Object.fromEntries(customMenus.map((name) => {
                    try { return [name, JSON.parse(window.localStorage.getItem(`${menuTypesStorageKey}:details:${name}`) || "{}")] ; }
                    catch { return [name, {}]; }
                }));
                setMenuDetailsByName(detailsByName);
                const assignments = Object.fromEntries(customMenus.map((name) => {
                    try {
                        const details = JSON.parse(window.localStorage.getItem(`${menuTypesStorageKey}:details:${name}`) || "null");
                        if (Array.isArray(details?.channels)) return [name, details.channels];
                        if (details?.channel === "dinein") return [name, ["pos"]];
                        if (details?.channel === "takeaway") return [name, ["kiosk"]];
                        if (details?.channel === "online") return [name, ["website", "uber-eats", "zomato", "swiggy", "other-platforms"]];
                        const oldChannels = Array.isArray(details?.channels) ? details.channels : [];
                        return [name, oldChannels.length ? oldChannels : ["pos"]];
                    } catch { return [name, ["pos"]]; }
                }));
                setMenuAssignments(assignments);
                const categoryAssignments = Object.fromEntries(customMenus.map((name) => {
                    try {
                        const details = JSON.parse(window.localStorage.getItem(`${menuTypesStorageKey}:details:${name}`) || "null");
                        const categories = Array.isArray(details?.categoryNames) ? details.categoryNames : details?.categoryName ? [details.categoryName] : [];
                        return [name, categories];
                    } catch { return [name, []]; }
                }));
                setMenuCategoryAssignments(categoryAssignments);
                setSelectedMenuType((current) => customMenus.includes(current) ? current : customMenus[0] || "");
                if (customMenus.length) setMenuChannel("menu");
            }
        } catch { /* Keep the default menu types when browser storage is unavailable. */ }
    }, [menuTypesStorageKey, showMenuManagement]);
    useEffect(() => {
        if (!showMenuManagement) return;
        try {
            const saved = JSON.parse(window.localStorage.getItem(channelMenusStorageKey) || "{}");
            if (saved && typeof saved === "object") setChannelMenuDetails(saved);
        } catch { /* Built-in menu tabs keep their default labels when no saved details exist. */ }
    }, [channelMenusStorageKey, showMenuManagement]);
    useEffect(() => {
        if (!showMenuManagement) return;
        try {
            const saved = JSON.parse(window.localStorage.getItem(menuItemsStorageKey) || "null");
            if (saved && typeof saved === "object") {
                setMenuItemEdits(saved.edits && typeof saved.edits === "object" ? saved.edits : {});
                setMenuItemSelections(saved.selections && typeof saved.selections === "object" ? saved.selections : {});
            }
        } catch { /* Saved menu values remain available for this session. */ }
    }, [menuItemsStorageKey, showMenuManagement]);
    useEffect(() => {
        if (!showMenuManagement || !storeId) {
            setMenuCategoryOptions([]);
            return undefined;
        }
        let active = true;
        setMenuCategoriesLoading(true);
        getStoreCatalogTaxonomies(storeId)
            .then((response) => {
                const data = response?.taxonomies || response?.data?.taxonomies || response?.data || response || {};
                const rows = Array.isArray(data.categories) ? data.categories : [];
                if (active) {
                    setMenuTaxonomyRows(rows);
                    const options = rows.map((item) => ({ id: item.id ?? item.wordpressId ?? item.wordpress_id ?? item.slug ?? item.name, name: item.name || item.title || "" })).filter((item) => item.name);
                    setMenuCategoryOptions(options);
                    setMenuCategoryNames((current) => current.filter((name) => options.some((item) => item.name === name)));
                }
            })
            .catch(() => { if (active) setMenuCategoryOptions([]); })
            .finally(() => { if (active) setMenuCategoriesLoading(false); });
        return () => { active = false; };
    }, [showMenuManagement, storeId]);
    const saveMenuTypes = (next) => {
        setMenuTypes(next);
        try { window.localStorage.setItem(menuTypesStorageKey, JSON.stringify(next)); } catch { /* The current session still works without storage. */ }
    };
    const closeMenuForm = () => {
        setShowMenuTypeForm(false);
        setEditingMenuName("");
        setEditingChannelId("");
        setMenuTypeName("");
        setMenuCategoryNames([]);
        setMenuTargetChannels(["pos"]);
        setMenuFormProductIds([]);
        setMenuDescription("");
    };
    const beginEditMenuForm = (name) => {
        let details = {};
        try { details = JSON.parse(window.localStorage.getItem(`${menuTypesStorageKey}:details:${name}`) || "{}"); } catch { /* Use the menu's current values if saved details are unavailable. */ }
        setMenuEditMode(false);
        setMenuEditSnapshot(null);
        setEditingMenuName(name);
        setMenuTypeName(name);
        setMenuDescription(details.description || "");
        setMenuCategoryNames(Array.isArray(details.categoryNames) ? details.categoryNames : details.categoryName ? [details.categoryName] : []);
        setMenuTargetChannels(menuAssignments[name] || details.channels || ["pos"]);
        const savedSelections = menuItemSelections[`menu:${name}`] || {};
        setMenuFormProductIds(Object.keys(savedSelections).filter((id) => savedSelections[id]));
        setExpandedMenuGroups({});
        setShowMenuTypeForm(true);
    };
    const beginEditChannelForm = (channelId) => {
        const channel = restaurantMenuChannels.find((item) => item.id === channelId);
        if (!channel) return;
        const details = channelMenuDetails[channelId] || {};
        const defaultTargets = channelId === "dinein"
            ? ["pos"]
            : channelId === "takeaway"
                ? ["kiosk"]
                : ["website", "uber-eats", "zomato", "swiggy", "other-platforms"];
        setMenuEditMode(false);
        setMenuEditSnapshot(null);
        setEditingMenuName("");
        setEditingChannelId(channelId);
        setMenuTypeName(details.name || channel.label);
        setMenuCategoryNames(Array.isArray(details.categoryNames) ? details.categoryNames : details.categoryName ? [details.categoryName] : []);
        setMenuTargetChannels(details.channels || defaultTargets);
        setShowMenuTypeForm(true);
    };
    const removeMenu = (name) => {
        const nextMenus = menuTypes.filter((item) => item !== name);
        if (sampleMenuMode) setMenuTypes(nextMenus);
        else saveMenuTypes(nextMenus);
        try { window.localStorage.removeItem(`${menuTypesStorageKey}:details:${name}`); } catch { /* The menu tab is removed for this session. */ }
        setMenuAssignments((current) => { const next = { ...current }; delete next[name]; return next; });
        setMenuCategoryAssignments((current) => { const next = { ...current }; delete next[name]; return next; });
        setMenuDetailsByName((current) => { const next = { ...current }; delete next[name]; return next; });
        setMenuItemEdits((current) => { const next = { ...current }; delete next[`menu:${name}`]; return next; });
        setMenuItemSelections((current) => { const next = { ...current }; delete next[`menu:${name}`]; return next; });
        if (selectedMenuType === name) {
            setSelectedMenuType("");
            setMenuChannel(menuListChannel);
        }
    };
    const saveMenuType = (event) => {
        event.preventDefault();
        const name = menuTypeName.trim();
        const categoryNames = menuCategoryNames;
        const duplicateName = !editingChannelId && menuTypes.some((item) => item.toLowerCase() === name.toLowerCase() && item !== editingMenuName);
        if (!name || !categoryNames.length || categoryNames.some((category) => !menuFormCategories.some((item) => item.name === category)) || !menuTargetChannels.length || menuCategoriesLoading) return;
        if (duplicateName) {
            setMenuFormError("A menu with this name already exists. Choose a different name.");
            return;
        }
        setMenuFormError("");

        if (editingChannelId) {
            const next = { ...channelMenuDetails, [editingChannelId]: { name, categoryNames, channels: [...menuTargetChannels] } };
            setChannelMenuDetails(next);
            try { window.localStorage.setItem(channelMenusStorageKey, JSON.stringify(next)); } catch { /* Channel details remain available for this session. */ }
            setMenuChannel(editingChannelId);
            setMenuListChannel(editingChannelId);
            setSelectedMenuType("");
            closeMenuForm();
            return;
        }

        const oldName = editingMenuName;
        const menuDetails = { ...(menuDetailsByName[oldName] || {}), description: menuDescription.trim(), categoryNames, channels: [...menuTargetChannels], status: menuDetailsByName[oldName]?.status || "Draft", updatedAt: new Date().toISOString() };
        const nextMenus = oldName
            ? menuTypes.map((item) => item === oldName ? name : item)
            : sampleMenuMode ? [name] : [...menuTypes, name];
        saveMenuTypes(nextMenus);
        try {
            if (oldName && oldName !== name) window.localStorage.removeItem(`${menuTypesStorageKey}:details:${oldName}`);
            window.localStorage.setItem(`${menuTypesStorageKey}:details:${name}`, JSON.stringify(menuDetails));
        } catch { /* Menu name remains available for this session. */ }
        setMenuAssignments((current) => {
            const next = { ...current };
            if (oldName && oldName !== name) delete next[oldName];
            next[name] = [...menuTargetChannels];
            return next;
        });
        setMenuCategoryAssignments((current) => {
            const next = { ...current };
            if (oldName && oldName !== name) delete next[oldName];
            next[name] = [...categoryNames];
            return next;
        });
        setMenuDetailsByName((current) => {
            const next = { ...current };
            if (oldName && oldName !== name) delete next[oldName];
            next[name] = menuDetails;
            return next;
        });
        const productSelection = Object.fromEntries(menuFormProductIds.map((id) => [String(id), true]));
        setMenuItemSelections((current) => {
            const next = { ...current };
            if (oldName && oldName !== name) delete next[`menu:${oldName}`];
            next[`menu:${name}`] = productSelection;
            return next;
        });
        try {
            const savedItems = JSON.parse(window.localStorage.getItem(menuItemsStorageKey) || "{}");
            const selections = { ...(savedItems.selections || {}) };
            if (oldName && oldName !== name) delete selections[`menu:${oldName}`];
            selections[`menu:${name}`] = productSelection;
            window.localStorage.setItem(menuItemsStorageKey, JSON.stringify({ ...savedItems, selections }));
        } catch { /* The form selection remains active for this session. */ }
        if (oldName && oldName !== name) {
            setMenuItemEdits((current) => {
                const next = { ...current };
                if (next[`menu:${oldName}`]) { next[`menu:${name}`] = next[`menu:${oldName}`]; delete next[`menu:${oldName}`]; }
                return next;
            });
        }
        setSelectedMenuType(name);
        setMenuChannel("menu");
        closeMenuForm();
    };
    const updateMenuItem = (product, field, value) => setMenuItemEdits((current) => ({
        ...current,
        [menuEditScope]: {
            ...(current[menuEditScope] || {}),
            [String(product.id)]: { ...(current[menuEditScope]?.[String(product.id)] || {}), [field]: value },
        },
    }));
    const updateMenuSelection = (product, checked) => setMenuItemSelections((current) => ({
        ...current,
        [menuEditScope]: { ...(current[menuEditScope] || {}), [String(product.id)]: checked },
    }));
    const beginMenuEdit = () => {
        if (!menuEditMode) setMenuEditSnapshot({ edits: menuItemEdits, selections: menuItemSelections });
        setMenuEditMode(true);
    };
    const cancelMenuEdit = () => {
        if (menuEditSnapshot) {
            setMenuItemEdits(menuEditSnapshot.edits);
            setMenuItemSelections(menuEditSnapshot.selections);
        }
        setMenuEditSnapshot(null);
        setMenuEditMode(false);
    };
    const saveMenuEdit = () => {
        if (!sampleMenuMode) {
            try {
                window.localStorage.setItem(menuItemsStorageKey, JSON.stringify({ edits: menuItemEdits, selections: menuItemSelections }));
            } catch { /* Keep the saved values for this session if storage is unavailable. */ }
        }
        setMenuEditSnapshot(null);
        setMenuEditMode(false);
    };
    const beginModifierEdit = (id) => {
        setModifierDraftGroups((modifierGroups || []).map((group) => ({ ...group, options: [...group.options], assignedItemIds: [...group.assignedItemIds] })));
        setEditingModifierId(id);
    };
    const createModifierGroup = () => {
        const id = `modifier-${Date.now()}`;
        const nextGroups = (modifierGroups || []).map((group) => ({ ...group, options: [...group.options], assignedItemIds: [...group.assignedItemIds] }));
        nextGroups.push({ id, name: "New add-on / modifier", kind: "Add-on", selection: "Select multiple", options: [], assignedItemIds: [] });
        setModifierDraftGroups(nextGroups);
        setEditingModifierId(id);
        setModifierSearch("");
        setModifierType("");
        setModifierPage(Math.max(1, Math.ceil(nextGroups.length / modifierPageSize)));
    };
    const updateModifierDraft = (id, updates) => setModifierDraftGroups((groups) => groups.map((group) => group.id === id ? { ...group, ...updates } : group));
    const cancelModifierEdit = () => { setModifierDraftGroups(null); setEditingModifierId(null); };
    const saveModifierEdit = () => { setModifierGroups(modifierDraftGroups || modifierGroups); cancelModifierEdit(); };

    const showMenuSamplePreview = showMenuManagement && !loading && products.length === 0;
    const menuCatalogProducts = showMenuSamplePreview ? sampleMenuProducts : products;
    const activeMenuTaxonomyRows = showMenuSamplePreview ? sampleMenuTaxonomies : menuTaxonomyRows;
    const productGroups = useMemo(() => groupProductVariants(menuCatalogProducts), [menuCatalogProducts]);
    const menuProductGroups = useMemo(() => {
        const grouped = new Map();
        productGroups.forEach(({ product }) => {
            const path = getTaxonomyPath(activeMenuTaxonomyRows, product.categoryId ?? product.category_id ?? product.wordpressCategoryId);
            const pathNames = path.map((item) => item.name || item.title).filter(Boolean);
            const rootCategory = pathNames[0] || product.category || "Uncategorized";
            const key = path.map((item) => String(item.id ?? item.wordpressId ?? item.wordpress_id ?? item.slug ?? item.name)).join("/") || rootCategory;
            if (!grouped.has(key)) grouped.set(key, { key, pathNames: pathNames.length ? pathNames : [rootCategory], rootCategory, products: [] });
            grouped.get(key).products.push(product);
        });
        return [...grouped.values()].sort((a, b) => a.pathNames.join(" ").localeCompare(b.pathNames.join(" ")));
    }, [productGroups, activeMenuTaxonomyRows]);
    const setMenuProductGroupSelected = (group, checked, productId = null) => {
        const ids = productId == null ? group.products.map((product) => String(product.id)) : [String(productId)];
        const nextIds = checked ? [...new Set([...menuFormProductIds, ...ids])] : menuFormProductIds.filter((id) => !ids.includes(id));
        setMenuFormProductIds(nextIds);
        if (checked) setExpandedMenuGroups((current) => ({ ...current, [group.key]: true }));
        const hasProductsForCategory = menuProductGroups.some((item) => item.rootCategory === group.rootCategory && item.products.some((product) => nextIds.includes(String(product.id))));
        setMenuCategoryNames((current) => hasProductsForCategory
            ? [...new Set([...current, group.rootCategory])]
            : current.filter((name) => name !== group.rootCategory));
    };
    const currentModifierGroups = modifierDraftGroups || modifierGroups;
    const filteredModifierGroups = useMemo(() => {
        const query = modifierSearch.trim().toLowerCase();
        return (currentModifierGroups || []).filter((group) => {
            const matchesSearch = !query || [group.name, ...group.options].some((value) => value.toLowerCase().includes(query));
            const matchesType = !modifierType || group.kind.toLowerCase() === modifierType.toLowerCase();
            return matchesSearch && matchesType;
        });
    }, [currentModifierGroups, modifierSearch, modifierType]);
    const clearModifierFilters = () => {
        setModifierSearch("");
        setModifierType("");
        setModifierPage(1);
    };

    useEffect(() => {
        if (showMenuManagement && !modifierGroups) setModifierGroups([]);
    }, [showMenuManagement, modifierGroups]);

    // =========================================================
    // LOAD PRODUCTS FROM API
    // =========================================================

    const loadProducts = async ({
        showMessage = false,
        syncWebsite = false,
    } = {}) => {
        if (!storeId) {
            setProducts([]);
            setSyncError("Store ID is required to load products.");
            return;
        }

        try {
            setLoading(true);

            if (showMessage) {
                setSyncing("latest");
                setSyncMessage("");
                setSyncError("");
            }

            if (syncWebsite) await syncWordpressProducts(storeId);

            const response = syncWebsite
                ? await productsApi.getCatalog(storeId)
                : await pendingStoreRead(`store-products:${storeId}`, () => productsApi.getCatalog(storeId));

            const catalog =
                normalizeCatalog(response);

            const loadedProducts = catalog.products || [];
            setProducts(loadedProducts);

            if (showMessage) {
                setSyncMessage(
                    syncWebsite
                        ? "Latest product updates synced successfully."
                        : "Latest product updates completed successfully."
                );
            }
        } catch (error) {
            console.error(
                "Failed to load products:",
                error
            );

            setProducts([]);

            setSyncError(
                error?.message ||
                "Failed to load products."
            );
        } finally {
            setLoading(false);

            if (showMessage) {
                setSyncing("");
            }
        }
    };

    // =========================================================
    // INITIAL PRODUCT LOAD
    // =========================================================

    useEffect(() => {
        loadProducts();
    }, [storeId]);

    // =========================================================
    // CATEGORIES
    // =========================================================

    const categories = useMemo(() => {
        return [
            ...new Set(
                products
                    .map(
                        (product) =>
                            product.category
                    )
                    .filter(Boolean)
            ),
        ];
    }, [products]);

    // =========================================================
    // TYPES
    // =========================================================

    const types = useMemo(() => {
        return [
            ...new Set(
                products
                    .map(
                        (product) =>
                            product.type
                    )
                    .filter(Boolean)
            ),
        ];
    }, [products]);

    // =========================================================
    // FILTER PRODUCTS
    // =========================================================

    const filteredProducts = useMemo(() => {
        const hasSelectedMenuItems = Object.values(currentMenuSelections).some(Boolean);
        return productGroups.filter(({ product, variants }) => {
            const searchableProducts = [product, ...variants];
            const text = searchableProducts.map((item) => `
                ${item.name || ""}
                ${item.sku || ""}
                ${item.category || ""}
                ${Array.isArray(item.tags) ? item.tags.join(" ") : ""}
                ${item.brand || ""}
                ${formatVariantAttributes(item.attributes)}
            `).join(" ").toLowerCase();

            const matchesSearch =
                !search ||
                text.includes(
                    search.toLowerCase()
                );

            const matchesCategory =
                !category || searchableProducts.some((item) => item.category === category);

            const matchesDiet =
                !menuDiet || searchableProducts.some((item) => getMenuDietType(item) === menuDiet);

            const matchesType =
                !type ||
                searchableProducts.some((item) => item.type === type);

            const selectedStock =
                normalizeStock(stockStatus);

            const matchesStock =
                !stockStatus ||
                getGroupStockStatus(product, variants) === stockStatus;

            return (
                matchesSearch &&
                matchesCategory &&
                matchesDiet &&
                matchesType &&
                matchesStock &&
                (!showMenuManagement || menuEditMode || !hasSelectedMenuItems || currentMenuSelections[String(product.id)] === true)
            );
        });
    }, [
        productGroups,
        search,
        category,
        menuDiet,
        type,
        stockStatus,
        currentMenuSelections,
        menuEditMode,
        showMenuManagement,
    ]);

    // =========================================================
    // PAGINATION CALCULATIONS
    // =========================================================

    const totalItems =
        filteredProducts.length;

    const totalPages =
        Math.ceil(
            totalItems / pageSize
        );

    const paginatedProducts = useMemo(() => {
        const startIndex =
            (currentPage - 1) *
            pageSize;

        const endIndex =
            startIndex + pageSize;

        const pageProducts = filteredProducts.slice(
            startIndex,
            endIndex
        );
        if (!showMenuManagement) return pageProducts;
        const taxonomyName = (product) => {
            const id = product.categoryId ?? product.category_id ?? product.wordpressCategoryId;
            const path = getTaxonomyPath(activeMenuTaxonomyRows, id);
            return `${path.map((item) => item.name || item.title || "").join("\u0000") || product.category || ""}\u0000${product.name || ""}`;
        };
        return pageProducts.sort((a, b) => taxonomyName(a.product).localeCompare(taxonomyName(b.product)));
    }, [
        filteredProducts,
        currentPage,
        pageSize,
        showMenuManagement,
        activeMenuTaxonomyRows,
    ]);

    // =========================================================
    // RESET PAGE WHEN FILTERS CHANGE
    // =========================================================

    useEffect(() => {
        setCurrentPage(1);
    }, [
        search,
        category,
        type,
        stockStatus,
    ]);

    // =========================================================
    // KEEP CURRENT PAGE VALID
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
    // CLEAR FILTERS
    // =========================================================

    const clearFilters = () => {
        setSearch("");
        setCategory("");
        setMenuDiet("");
        setType("");
        setStockStatus("");
        setCurrentPage(1);
    };

    // =========================================================
    // LATEST PRODUCT UPDATES
    // =========================================================

    const handleLatestProductUpdates =
        async () => {
            if (syncing) return;

            await loadProducts({
                showMessage: true,
                syncWebsite: true,
            });
        };

    // =========================================================
    // PRODUCT DETAILS FIELDS
    // =========================================================

    const productDetailsFields = [
        {
            key: "name",
            label: "Product Name",
            fullWidth: true,
        },
        {
            key: "sku",
            label: "SKU",
        },
        {
            key: "type",
            label: "Product Type",
        },
        {
            key: "category",
            label: "Category",
        },
        {
            key: "brand",
            label: "Brand",
        },
        {
            key: "price",
            label: "Price",
        },
        {
            key: "quantity",
            label: "Quantity",
            format: (value) =>
                value === undefined ||
                value === null ||
                value === ""
                    ? "—"
                    : `${value} units`,
        },
        {
            key: "stockStatus",
            label: "Stock Status",
            render: (value) => {
                const status = normalizeStock(value);

                let className =
                    "detail-status";

                if (
                    status === "instock"
                ) {
                    className += " active";
                } else if (
                    status === "outofstock" ||
                    status === "outstock"
                ) {
                    className +=
                        " inactive";
                } else if (
                    status === "lowstock"
                ) {
                    className +=
                        " pending";
                }

                return (
                    <span
                        className={className}
                    >
                        {value || "—"}
                    </span>
                );
            },
        },
        {
            key: "tags",
            label: "Tags",
            fullWidth: true,
            render: (value) => {
                if (
                    !Array.isArray(value) ||
                    value.length === 0
                ) {
                    return "—";
                }

                return (
                    <div className="view-details-list">
                        {value.map(
                            (tag) => (
                                <span
                                    key={tag}
                                    className="view-details-list-item"
                                >
                                    {tag}
                                </span>
                            )
                        )}
                    </div>
                );
            },
        },
        {
            key: "taxStatus",
            label: "Tax Status",
        },
        {
            key: "taxClass",
            label: "Tax Class",
        },
        {
            key: "updatedAt",
            label: "Last Updated",
        },
    ];

    // =========================================================
    // RENDER
    // =========================================================

    if (showProductManager) return <ProductManager
        key={storeId || "no-store"}
        storeId={storeId}
        products={products}
        startMode={productManagerMode}
        onSaved={loadProducts}
        onClose={() => setShowProductManager(false)}
    />;

    if (actionProduct) return <ProductManager
        key={`${storeId || "no-store"}-${actionProduct.id}-${productAction}`}
        storeId={storeId}
        products={products}
        initialProduct={actionProduct}
        initialAction={productAction}
        onSaved={loadProducts}
        onClose={() => setActionProduct(null)}
    />;

    if (showMenuManagement && showMenuTypeForm) {
        return <div className="products-page restaurant-menu-create-page">
            <div className="restaurant-menu-create-card">
                <header className="restaurant-menu-create-heading">
                    <div className="restaurant-menu-create-title"><div><h1>{editingChannelId ? `Edit ${restaurantMenuChannels.find((channel) => channel.id === editingChannelId)?.label || "Menu"} Menu` : editingMenuName ? "Edit Menu" : "Create Menu"}</h1><p>Configure details, select categories and items.</p></div></div>
                    <button type="button" className="restaurant-menu-back-button" onClick={closeMenuForm}><i className="bi bi-arrow-left" /> Back to Menus</button>
                </header>
                <form onSubmit={saveMenuType}>
                    <section className="restaurant-menu-information">
                        <div className="restaurant-menu-information-heading"><div><h2>Menu Details</h2><p>Configure the basic information for this menu.</p></div></div>
                        <div className="restaurant-menu-create-fields">
                            <label>Menu name <b>*</b><input autoFocus required value={menuTypeName} onChange={(event) => { setMenuTypeName(event.target.value); setMenuFormError(""); }} placeholder="Enter menu name" maxLength={60} />{menuFormError && <small role="alert" className="restaurant-menu-form-error">{menuFormError}</small>}</label>
                            <label className="restaurant-menu-description-field">Description<textarea value={menuDescription} onChange={(event) => setMenuDescription(event.target.value)} placeholder="Add a short description" maxLength={240} /></label>
                            <div className="restaurant-menu-target-field"><span className="restaurant-menu-field-label">Show this menu on <b>*</b></span><details className="restaurant-menu-target-picker"><summary>{menuTargetChannels.length ? `${menuTargetChannels.length} destination${menuTargetChannels.length === 1 ? "" : "s"} selected` : "Select destinations"}</summary><div>{menuTargetOptions.map((option) => <label key={option.id}><input type="checkbox" checked={menuTargetChannels.includes(option.id)} onChange={(event) => setMenuTargetChannels((current) => event.target.checked ? [...current, option.id] : current.filter((item) => item !== option.id))} /><span>{option.label}</span></label>)}</div></details></div>
                        </div>
                    </section>
                    <section className="restaurant-menu-create-products" aria-label="Choose menu categories and products">
                            <header className="restaurant-menu-items-heading"><div><div><h3>Categories &amp; Items</h3><p>Choose categories and products to include in this menu.</p></div></div><div><button type="button" onClick={() => { setMenuCategoryNames(menuFormCategories.map((item) => item.name)); setMenuFormProductIds(productGroups.map(({ product }) => String(product.id))); }}>Select All</button><button type="button" onClick={() => { setMenuCategoryNames([]); setMenuFormProductIds([]); }}>Clear All</button></div></header>
                            {menuProductGroups.length ? <div className="restaurant-menu-create-product-groups">{menuProductGroups.map((group) => {
                                const ids = group.products.map((product) => String(product.id));
                                const checked = ids.length > 0 && ids.every((id) => menuFormProductIds.includes(id));
                                const isOpen = Boolean(expandedMenuGroups[group.key]);
                                return <section className="restaurant-menu-create-product-group" key={group.key}><header><label><input type="checkbox" checked={checked} onChange={(event) => setMenuProductGroupSelected(group, event.target.checked)} /><strong>{group.pathNames.join(" → ")}</strong></label><button type="button" className="restaurant-menu-create-group-toggle" aria-expanded={isOpen} aria-label={`${isOpen ? "Collapse" : "Expand"} ${group.pathNames.join(" ")}`} onClick={() => setExpandedMenuGroups((current) => ({ ...current, [group.key]: !isOpen }))}><i className={`bi bi-chevron-${isOpen ? "up" : "down"}`} /></button></header>{isOpen && <div>{group.products.map((product) => {
                                    const id = String(product.id);
                                    return <label className="restaurant-menu-create-product-row" key={id}><input type="checkbox" checked={menuFormProductIds.includes(id)} onChange={(event) => setMenuProductGroupSelected(group, event.target.checked, id)} /><span>{product.name}<small>{formatCurrency(product.price, store?.currency, store?.currencySymbol)}</small></span></label>;
                                })}</div>}</section>;
                            })}</div> : <div className="restaurant-menu-create-products-empty">No products are available to add.</div>}
                    </section>
                    <div className="restaurant-menu-create-footer"><div className="restaurant-menu-create-summary"><strong>Status: Draft</strong><span>·</span><strong>{menuCategoryNames.length} / {menuFormCategories.length} categories</strong><span>·</span><strong>{menuFormProductIds.length} / {productGroups.length} items</strong><span>·</span><strong>{modifierGroups?.length || 0} modifiers</strong></div><div className="restaurant-menu-create-actions">{editingMenuName && !editingChannelId && <button type="button" className="restaurant-menu-delete-button" onClick={() => { removeMenu(editingMenuName); closeMenuForm(); }}><i className="bi bi-trash3" /> Delete Menu</button>}<button type="button" onClick={closeMenuForm}>Cancel</button><button type="submit" disabled={!menuTypeName.trim() || !menuCategoryNames.length || !menuTargetChannels.length || menuCategoriesLoading}>{editingChannelId || editingMenuName ? "Save Changes" : "Create Menu"}</button></div></div>
                </form>
            </div>
        </div>;
    }

    return (
        <div className={`products-page${showMenuManagement && menuView === "modifiers" ? " restaurant-modifier-management" : showMenuManagement ? " restaurant-menu-management" : ""}`}>

            {/* =================================================
                HEADER
            ================================================= */}

            <div className="products-header">

                <div className="products-title-row">
                    <div>
                        <h1>{showMenuManagement ? menuView === "modifiers" ? "Add-ons & Modifiers" : "Menu Management" : "Products"}</h1>
                        <p>
                            {showMenuManagement ? menuView === "modifiers" ? "Configure item options and choose which menu items can use them." : "Manage menu items for dine-in and online orders." : "Create and manage this store’s products and inventory."}
                        </p>
                    </div>
                </div>

                <div className="products-header-actions">
                    {showMenuManagement && menuView === "items" && <button type="button" className="restaurant-menu-create-button" onClick={() => { setEditingMenuName(""); setEditingChannelId(""); setMenuTypeName(""); setMenuDescription(""); setMenuCategoryNames([]); setMenuTargetChannels(["pos"]); setMenuFormProductIds([]); setExpandedMenuGroups({}); setShowMenuTypeForm(true); }}><i className="bi bi-plus-lg" /> Create Menu</button>}
                    {!showMenuManagement && <button type="button" className="product-manage-btn secondary" onClick={() => { setProductManagerMode("import"); setShowProductManager(true); }}><i className="bi bi-upload" aria-hidden="true" /> Import</button>}
                    {!showMenuManagement && <button type="button" className="product-manage-btn primary" onClick={() => { setProductManagerMode("form"); setShowProductManager(true); }}><i className="bi bi-plus-lg" /> Add product</button>}
                    {showMenuManagement && menuView === "modifiers" && <button type="button" className="restaurant-modifier-create primary" onClick={createModifierGroup} disabled={Boolean(editingModifierId)}><i className="bi bi-plus-lg" /> Create Add-on/Modifier</button>}
                </div>
            </div>

            {/* =================================================
                API / SYNC MESSAGE
            ================================================= */}

            {(syncMessage ||
                syncError) && (
                <div
                    className={
                        syncError
                            ? "products-sync-message error"
                            : "products-sync-message success"
                    }
                >

                    <i
                        className={
                            syncError
                                ? "bi bi-exclamation-circle"
                                : "bi bi-check-circle"
                        }
                    />

                    <span>
                        {syncError ||
                            syncMessage}
                    </span>

                    <button
                        type="button"
                        onClick={() => {
                            setSyncMessage("");
                            setSyncError("");
                        }}
                        aria-label="Close"
                    >
                        <i className="bi bi-x" />
                    </button>

                </div>
            )}

            {showMenuSamplePreview && <div className="products-sample-note" role="status"><i className="bi bi-info-circle" /> Sample menu items are preview data and are not saved to the store catalog.</div>}

            {showMenuManagement && menuView === "items" && (
                <section className="restaurant-menu-panel" aria-label="Restaurant menu channel">
                    {menuTypes.length > 0 ? <div className="restaurant-menu-list-wrap"><table className="restaurant-menu-list-table"><thead><tr><th>Menu Name</th><th>Description</th><th>Categories</th><th>Products</th><th>Show Menu On</th><th>Last Updated</th><th>Status</th><th>Actions</th></tr></thead><tbody>{menuTypes.map((name) => {
                        const details = menuDetailsByName[name] || {};
                        const assignedCategories = menuCategoryAssignments[name] || [];
                        const selectedItemIds = Object.entries(menuItemSelections[`menu:${name}`] || {}).filter(([, selected]) => selected).map(([id]) => id);
                        const destinations = (menuAssignments[name] || []).map((id) => menuTargetOptions.find((option) => option.id === id)?.label || id);
                        const updatedAt = details.updatedAt ? new Date(details.updatedAt) : null;
                        const hasValidUpdatedAt = updatedAt && !Number.isNaN(updatedAt.getTime());
                        const dateLabel = hasValidUpdatedAt ? updatedAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—";
                        const timeLabel = hasValidUpdatedAt ? updatedAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";
                        return <tr key={name}><td><i className={`bi ${getMenuIcon(name)}`} aria-hidden="true" /> <strong>{name}</strong></td><td>{details.description || "—"}</td><td>{assignedCategories.length}</td><td>{selectedItemIds.length}</td><td><div className="restaurant-menu-list-destinations">{destinations.length > 0 ? <><span>{destinations[0]}</span>{destinations.length > 1 && <span className="restaurant-menu-count-badge">+{destinations.length - 1}</span>}</> : <span className="restaurant-menu-list-none">—</span>}</div></td><td className="restaurant-menu-last-updated"><span>{dateLabel}</span>{timeLabel && <small>{timeLabel}</small>}</td><td><span className={`restaurant-menu-list-status ${String(details.status || "Draft").toLowerCase()}`}>{details.status || "Draft"}</span></td><td><ListActions onEdit={() => beginEditMenuForm(name)} onDelete={() => removeMenu(name)} editLabel={`Edit ${name} menu`} deleteLabel={`Delete ${name} menu`} /></td></tr>;
                    })}</tbody></table></div> : <div className="restaurant-menu-list-empty"><i className="bi bi-journal-plus" /><h2>No menus created yet</h2><p>Create a menu to choose its categories, products, and destinations.</p></div>}
                </section>
            )}

            {showMenuManagement && menuView === "modifiers" && (
                <section className="restaurant-modifier-screen">
                    {!currentModifierGroups ? <div className="restaurant-modifier-loading">Loading menu items…</div> : <>
                        <FiltersBar
                            className="restaurant-modifier-filters"
                            searchValue={modifierSearch}
                            onSearchChange={(value) => { setModifierSearch(value); setModifierPage(1); }}
                            searchPlaceholder="Search add-ons and modifiers..."
                            searchAriaLabel="Search add-ons and modifiers"
                            filters={[{
                                key: "type",
                                label: "Filter by type",
                                value: modifierType,
                                onChange: (value) => { setModifierType(value); setModifierPage(1); },
                                options: [
                                    { label: "All Types", value: "" },
                                    ...[...new Set(currentModifierGroups.map((group) => group.kind))].map((kind) => ({ label: kind, value: kind })),
                                ],
                            }]}
                            onClear={clearModifierFilters}
                            clearLabel="Reset"
                        />
                        {filteredModifierGroups.length === 0 ? <div className="restaurant-modifier-empty">{currentModifierGroups.length === 0 ? "No option groups yet. Add a group to let customers customize menu items." : "No matching add-ons or modifiers. Try changing your search or filters."}</div> : <div className="restaurant-modifier-table-wrap"><table className="restaurant-modifier-table">
                            <thead><tr><th>Group Name</th><th>Type</th><th>Selection</th><th>Options</th><th>Menu Items</th><th>Actions</th></tr></thead>
                            <tbody>{filteredModifierGroups.slice((modifierPage - 1) * modifierPageSize, modifierPage * modifierPageSize).map((group) => (
                                <tr key={group.id}>
                                    {editingModifierId === group.id ? <>
                                        <td><input aria-label="Group name" value={group.name} onChange={(event) => updateModifierDraft(group.id, { name: event.target.value })} /></td>
                                        <td><select aria-label="Group type" value={group.kind} onChange={(event) => updateModifierDraft(group.id, { kind: event.target.value })}><option>Add-on</option><option>Add-ons</option><option>Modifier</option></select></td>
                                        <td><select aria-label="Customer selection" value={group.selection} onChange={(event) => updateModifierDraft(group.id, { selection: event.target.value })}><option>Select one</option><option>Select multiple</option></select></td>
                                        <td><input aria-label="Options, separated by commas" value={group.options.join(", ")} placeholder="Option (+₹2.00), Option" onChange={(event) => updateModifierDraft(group.id, { options: event.target.value.split(",").map((option) => option.trim()).filter(Boolean) })} /></td>
                                        <td><details className="restaurant-modifier-assignment"><summary>{group.assignedItemIds.length} assigned</summary><div className="restaurant-modifier-item-list">{productGroups.map(({ product }) => { const id = String(product.id); const checked = group.assignedItemIds.includes(id); return <label key={id}><input type="checkbox" checked={checked} onChange={() => updateModifierDraft(group.id, { assignedItemIds: checked ? group.assignedItemIds.filter((itemId) => itemId !== id) : [...group.assignedItemIds, id] })} /><span>{product.name}</span><small>{product.category || "Uncategorized"}</small></label>; })}</div></details></td>
                                    </> : <>
                                        <td>{group.name}</td><td>{group.kind}</td><td>{group.selection}</td><td>{group.options.join(", ") || "—"}</td>
                                        <td>{group.assignedItemIds.map((id) => productGroups.find(({ product }) => String(product.id) === id)?.product.name).filter(Boolean).join(", ") || "None"}</td>
                                    </>}
                                    <td><ListActions
                                        onEdit={editingModifierId === group.id ? undefined : () => beginModifierEdit(group.id)}
                                        onDelete={() => { setModifierGroups((groups) => groups.filter((item) => item.id !== group.id)); setModifierPage((page) => Math.min(page, Math.max(1, Math.ceil((filteredModifierGroups.length - 1) / modifierPageSize)))); }}
                                        editDisabled={Boolean(editingModifierId)}
                                        deleteDisabled={Boolean(editingModifierId)}
                                        editLabel={`Edit ${group.name}`}
                                        deleteLabel={`Delete ${group.name}`}
                                        deleteButtonClassName="restaurant-modifier-delete-action"
                                    /></td>
                                </tr>
                            ))}</tbody>
                        </table></div>}
                        <div className="restaurant-modifier-pagination">
                            <Pagination
                                currentPage={modifierPage}
                                totalPages={Math.max(1, Math.ceil(filteredModifierGroups.length / modifierPageSize))}
                                totalItems={filteredModifierGroups.length}
                                pageSize={modifierPageSize}
                                itemLabel="option groups"
                                showWhenEmpty
                                onPageChange={setModifierPage}
                                onPageSizeChange={(size) => { setModifierPageSize(size); setModifierPage(1); }}
                            />
                        </div>
                        {editingModifierId && <div className="restaurant-modifier-bottom-actions"><button type="button" className="restaurant-menu-header-cancel" onClick={cancelModifierEdit}>Cancel</button><button type="button" className="restaurant-menu-header-save" onClick={saveModifierEdit}><i className="bi bi-check2" /> Save</button></div>}
                        {false && <div className="restaurant-modifier-list">
                            {modifierGroups.map((group) => (
                                <article className="restaurant-modifier-card" key={group.id}>
                                    <div className="restaurant-modifier-fields">
                                        <label>Group name<input value={group.name} onChange={(event) => setModifierGroups((groups) => groups.map((item) => item.id === group.id ? { ...item, name: event.target.value } : item))} /></label>
                                        <label>Type<select value={group.kind} onChange={(event) => setModifierGroups((groups) => groups.map((item) => item.id === group.id ? { ...item, kind: event.target.value } : item))}><option>Add-ons</option><option>Modifier</option></select></label>
                                        <label>Customer selection<select value={group.selection} onChange={(event) => setModifierGroups((groups) => groups.map((item) => item.id === group.id ? { ...item, selection: event.target.value } : item))}><option>Select one</option><option>Select multiple</option></select></label>
                                    </div>
                                    <label className="restaurant-modifier-options">Options <span>Separate options with commas. Include a price for paid add-ons.</span>
                                        <input value={group.options.join(", ")} placeholder="For example: Extra cheese (+₹2.00), Olives (+₹1.00)" onChange={(event) => setModifierGroups((groups) => groups.map((item) => item.id === group.id ? { ...item, options: event.target.value.split(",").map((option) => option.trim()).filter(Boolean) } : item))} />
                                    </label>
                                    <details className="restaurant-modifier-assignment">
                                        <summary>Menu items <span>{group.assignedItemIds.length} assigned</span></summary>
                                        <div className="restaurant-modifier-item-list">
                                            {productGroups.map(({ product }) => {
                                                const id = String(product.id);
                                                const checked = group.assignedItemIds.includes(id);
                                                return <label key={id}><input type="checkbox" checked={checked} onChange={() => setModifierGroups((groups) => groups.map((item) => item.id === group.id ? { ...item, assignedItemIds: checked ? item.assignedItemIds.filter((itemId) => itemId !== id) : [...item.assignedItemIds, id] } : item))} /><span>{product.name}</span><small>{product.category || "Uncategorized"}</small></label>;
                                            })}
                                        </div>
                                    </details>
                                </article>
                            ))}
                        </div>}
                    </>}
                </section>
            )}

            {/* =================================================
                SUMMARY
            ================================================= */}

            {(!showMenuManagement || menuView === "items") && <>

            <div className="products-summary">

                {/* TOTAL PRODUCTS */}

                <div className="product-summary-card">

                    <div className="summary-card-icon purple">
                        <i className="bi bi-box-seam" />
                    </div>

                    <div>
                        <span>
                            Total Products
                        </span>

                        <strong>
                            {productGroups.length}
                        </strong>
                    </div>

                </div>

                {/* IN STOCK */}

                <div className="product-summary-card">

                    <div className="summary-card-icon green">
                        <i className="bi bi-check-circle" />
                    </div>

                    <div>
                        <span>
                            In Stock
                        </span>

                        <strong>
                            {
                                productGroups.filter(({ product, variants }) =>
                                    getGroupStockStatus(product, variants) === "instock"
                                ).length
                            }
                        </strong>
                    </div>

                </div>

                {/* OUT OF STOCK */}

                <div className="product-summary-card">

                    <div className="summary-card-icon red">
                        <i className="bi bi-x-circle" />
                    </div>

                    <div>
                        <span>
                            Out of Stock
                        </span>

                        <strong>
                            {
                                productGroups.filter(({ product, variants }) =>
                                    getGroupStockStatus(product, variants) === "outofstock"
                                ).length
                            }
                        </strong>
                    </div>

                </div>

            </div>

            {/* =================================================
                PRODUCTS CARD
            ================================================= */}

            {/* =================================================
                TOOLBAR
            ================================================= */}

            {!showMenuManagement && <>
            <FiltersBar
                className="products-toolbar"
                searchValue={search}
                onSearchChange={(value) => {
                    setSearch(value);
                    setCurrentPage(1);
                }}
                searchPlaceholder={showMenuManagement ? "Search menu items, category..." : "Search products, SKU, category..."}
                searchAriaLabel={showMenuManagement ? "Search menu items or category" : "Search products, SKU, or category"}
                filters={[
                    ...(showMenuManagement ? [{
                        key: "diet",
                        label: "Filter by dietary type",
                        value: menuDiet,
                        onChange: (value) => {
                            setMenuDiet(value);
                            setCurrentPage(1);
                        },
                        options: [
                            { label: "All", value: "" },
                            { label: "Veg", value: "veg" },
                            { label: "Non-Veg", value: "nonveg" },
                        ],
                    }] : []),
                    {
                        key: "category",
                        label: "Filter products by category",
                        value: category,
                        onChange: (value) => {
                            setCategory(value);
                            setCurrentPage(1);
                        },
                        options: [
                            { label: "All Categories", value: "" },
                            ...categories.map((item) => ({ label: item, value: item })),
                        ],
                    },
                    {
                        key: "type",
                        label: "Filter products by type",
                        value: type,
                        onChange: (value) => {
                            setType(value);
                            setCurrentPage(1);
                        },
                        options: [
                            { label: "All Types", value: "" },
                            ...types.map((item) => ({ label: item, value: item })),
                        ],
                    },
                    {
                        key: "stock",
                        label: "Filter products by stock",
                        value: stockStatus,
                        onChange: (value) => {
                            setStockStatus(value);
                            setCurrentPage(1);
                        },
                        options: [
                            { label: "All Stock", value: "" },
                            { label: "In Stock", value: "instock" },
                            { label: "Out of Stock", value: "outofstock" },
                        ],
                    },
                ]}
                onClear={clearFilters}
                clearLabel="Reset"
                clearAfterFilters={showMenuManagement}
            />

            <div className="products-card">

                {/* =================================================
                    LOADING
                ================================================= */}

                {loading && (
                    <div className="products-loading">
                        <span className="sync-spinner" />
                        Loading products...
                    </div>
                )}

                {/* =================================================
                    TABLE
                ================================================= */}

                {!loading && (
                    <div className="products-table-wrapper">

                        <table className={`products-table${showMenuManagement ? ` products-restaurant-table restaurant-menu-table ${menuChannel}${menuEditMode ? " editing" : ""}` : ""}`}>

                            {showMenuManagement ? <colgroup>{menuEditMode && <col className="restaurant-menu-col-select" />}<col className="restaurant-menu-col-item" /><col className="restaurant-menu-col-price" /><col className="restaurant-menu-col-quantity" /><col className="restaurant-menu-col-status" />{isDigitalMenuChannel && menuEditMode && <col className="restaurant-menu-col-actions" />}</colgroup> : <colgroup>
                                <col className="products-col-product" />
                                <col className="products-col-sku" />
                                <col className="products-col-stock" />
                                <col className="products-col-price" />
                                <col className="products-col-category" />
                                <col className="products-col-tags" />
                                <col className="products-col-actions" />
                            </colgroup>}

                            <thead>

                                <tr>

                                    {showMenuManagement ? <>{menuEditMode && <th className="restaurant-menu-select-cell"><span className="visually-hidden">Select</span></th>}<th>Category / Menu Item</th><th>{activeMenuChannel?.priceLabel || `${activeMenuLabel} Price`}</th><th>Quantity</th><th>{isDigitalMenuChannel && menuEditMode ? "Availability" : "Status"}</th>{isDigitalMenuChannel && menuEditMode && <th>Toggle</th>}</> : <><th>Product</th>
                                    <th>SKU</th>
                                    <th>Stock</th>
                                    <th>Price</th>
                                    <th>Category</th>
                                    <th>Tags</th>
                                    <th>Actions</th></>}

                                </tr>

                            </thead>

                            <tbody>

                                {paginatedProducts.length ? paginatedProducts.map(
                                    ({ product, variants }, rowIndex) => showMenuManagement ? (() => {
                                        const edit = currentMenuEdits[String(product.id)] || {};
                                        const quantity = edit.quantity ?? product.quantity ?? 0;
                                        const channelPrice = product.channelPrices?.[menuChannel]
                                            ?? product.channel_prices?.[menuChannel]
                                            ?? product.platformPrices?.[menuChannel]
                                            ?? product.platform_prices?.[menuChannel];
                                        const channelPriceKey = `${menuChannel.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())}Price`;
                                        const sourcePrice = menuChannel === "menu"
                                            ? product.menuPrices?.[selectedMenuType] ?? product.menu_prices?.[selectedMenuType] ?? product.price
                                            : channelPrice
                                                ?? product[channelPriceKey]
                                                ?? product[`${menuChannel.replaceAll("-", "_")}_price`]
                                                ?? (isDigitalMenuChannel ? product.onlinePrice ?? product.online_price : null)
                                                ?? (menuChannel === "takeaway" ? product.takeawayPrice ?? product.takeaway_price : null)
                                                ?? (menuChannel === "dinein" ? product.dineInPrice ?? product.dine_in_price : null)
                                                ?? product.price;
                                        const price = edit.price ?? sourcePrice ?? "";
                                        const available = edit.available ?? (getProductStockStatus(product) === "instock");
                                        const categoryName = product.category || product.categoryName || product.category_name || "—";
                                        const subcategoryName = product.subcategory || product.subCategory || product.sub_category || product.subcategoryName || product.subcategory_name || "—";
                                        const taxonomyId = product.categoryId ?? product.category_id ?? product.wordpressCategoryId;
                                        const categoryPath = getTaxonomyPath(activeMenuTaxonomyRows, taxonomyId);
                                        if (!categoryPath.length && categoryName !== "—") categoryPath.push({ id: categoryName, name: categoryName });
                                        if (categoryPath.length && subcategoryName !== "—" && categoryPath[categoryPath.length - 1]?.name !== subcategoryName) categoryPath.push({ id: subcategoryName, name: subcategoryName });
                                        const previousProduct = rowIndex > 0 ? paginatedProducts[rowIndex - 1]?.product : null;
                                        const previousId = previousProduct?.categoryId ?? previousProduct?.category_id ?? previousProduct?.wordpressCategoryId;
                                        const previousPath = getTaxonomyPath(activeMenuTaxonomyRows, previousId);
                                        if (!previousPath.length && previousProduct?.category) previousPath.push({ id: previousProduct.category, name: previousProduct.category });
                                        const currentIds = categoryPath.map((item) => String(item.id ?? item.wordpressId ?? item.wordpress_id ?? item.slug ?? item.name));
                                        const previousIds = previousPath.map((item) => String(item.id ?? item.wordpressId ?? item.wordpress_id ?? item.slug ?? item.name));
                                        const newPathRows = categoryPath.filter((item, depth) => previousIds[depth] !== currentIds[depth]);
                                        return <Fragment key={product.id}>{newPathRows.map((item) => { const depth = categoryPath.indexOf(item); return <tr key={`tree-${item.id ?? item.name}`} className={`restaurant-menu-tree-category depth-${depth}`}><td colSpan={menuEditMode ? 2 : 1}><span className="restaurant-menu-tree-marker">{"—".repeat(depth)}</span>{item.name || item.title}</td><td colSpan={menuEditMode ? (isDigitalMenuChannel ? 4 : 3) : 3} /></tr>; })}<tr className={`restaurant-menu-tree-product depth-${categoryPath.length}`}>
                                            {menuEditMode && <td className="restaurant-menu-select-cell"><input type="checkbox" checked={Boolean(currentMenuSelections[String(product.id)])} onChange={(event) => updateMenuSelection(product, event.target.checked)} aria-label={`Include ${product.name} in ${menuChannel === "menu" ? selectedMenuType : menuChannel} menu`} /></td>}
                                            <td><div className="restaurant-menu-item"><strong>{product.name}</strong>{product.tags?.some((tag) => getMenuDietType({ tags: [tag] })) && <small>{product.tags.filter((tag) => getMenuDietType({ tags: [tag] })).map((tag, index) => {
                                                const dietType = getMenuDietType({ tags: [tag] });
                                                return <span key={`${tag}-${index}`}>{index > 0 && " · "}<span className={dietType ? `restaurant-menu-diet-tag ${dietType}` : undefined}>{tag}</span></span>;
                                            })}</small>}</div></td>
                                            <td>{menuEditMode ? <div className="restaurant-menu-price-editor"><small className="restaurant-menu-original-price">Original price: {formatCurrency(sourcePrice, store?.currency, store?.currencySymbol)}</small><label className="restaurant-menu-input"><span>{store?.currencySymbol || "₹"}</span><input aria-label={`Edited ${activeMenuLabel} price for ${product.name}`} type="number" min="0" step="0.01" value={price} onChange={(event) => updateMenuItem(product, "price", event.target.value)} /></label></div> : formatCurrency(price, store?.currency, store?.currencySymbol)}</td>
                                            <td>{menuEditMode ? <input className="restaurant-menu-quantity" aria-label={`${activeMenuLabel} quantity for ${product.name}`} type="number" min="0" value={quantity} onChange={(event) => updateMenuItem(product, "quantity", event.target.value)} /> : quantity}</td>
                                            <td><StatusBadge status={available ? "Available" : "Unavailable"} /></td>
                                            {isDigitalMenuChannel && menuEditMode && <td><button type="button" className={`restaurant-menu-toggle ${available ? "on" : "off"}`} role="switch" aria-checked={available} aria-label={`${available ? "Disable" : "Enable"} ${activeMenuLabel} availability for ${product.name}`} onClick={() => updateMenuItem(product, "available", !available)}><span /></button></td>}
                                        </tr></Fragment>;
                                    })() : (
                                        <ProductGroupRows
                                            key={product.id}
                                            product={product}
                                            variants={variants}
                                            currency={store?.currency}
                                            currencySymbol={store?.currencySymbol}
                                            showSku
                                            expanded={expandedProductIds.has(String(product.id))}
                                            onToggleVariants={() => setExpandedProductIds((current) => {
                                                const next = new Set(current);
                                                const key = String(product.id);
                                                if (next.has(key)) next.delete(key);
                                                else next.add(key);
                                                return next;
                                            })}
                                            onSelect={setSelectedProduct}
                                            onEdit={(item) => { setActionProduct(item); setProductAction("edit"); }}
                                            onDelete={(item) => { setActionProduct(item); setProductAction("delete"); }}
                                        />
                                    )
                                ) : (
                                    <tr>
                                        <td className="products-table-empty-cell" colSpan={showMenuManagement ? (menuEditMode ? 1 : 0) + (isDigitalMenuChannel && menuEditMode ? 5 : 4) : 7}>
                                            <div className="products-table-empty-state">
                                                {showMenuManagement && products.length === 0 ? <><strong>No menu items yet</strong><span>Start by creating a menu. Products can be added to it from your store catalog.</span></> : <span>{products.length === 0 ? "No products are available for this store." : "Try changing your search or filters."}</span>}
                                               
                                            </div>
                                        </td>
                                    </tr>
                                )}

                            </tbody>

                        </table>

                    </div>
                )}

                {/* =================================================
                    PAGINATION
                ================================================= */}

                {!loading && (
                        <div className="products-pagination">
                            <Pagination
                                currentPage={currentPage}
                                totalPages={totalPages}
                                totalItems={totalItems}
                                pageSize={pageSize}
                                itemLabel="products"
                                showWhenEmpty
                                onPageChange={setCurrentPage}
                                onPageSizeChange={(size) => {
                                    setPageSize(size);
                                    setCurrentPage(1);
                                }}
                                
                            />
                        </div>
                    )}

                {/* =================================================
                    FOOTER
                ================================================= */}

               

            </div>
            </>}

            {showMenuManagement && menuView === "items" && menuEditMode && <div className="restaurant-menu-bottom-actions">
                <button type="button" className="restaurant-menu-header-cancel" onClick={cancelMenuEdit}>Cancel</button>
                <button type="button" className="restaurant-menu-header-save" onClick={saveMenuEdit}>Save</button>
            </div>}

            {/* =================================================
                UNIFIED MODERN PRODUCT MODAL
            ================================================= */}

            <BentoDetailModal
                open={Boolean(selectedProduct)}
                onClose={() => setSelectedProduct(null)}
                headerIcon="bi-box-seam"
                title="Product Details"
                code={
                    selectedProduct?.sku
                        ? `SKU: ${selectedProduct.sku}`
                        : selectedProduct?.id
                        ? `ID: ${selectedProduct.id}`
                        : ""
                }
                size="compact"
                hero={
                    selectedProduct
                        ? {
                              icon: "bi-box-seam",
                              image: selectedProduct.image,
                              title: selectedProduct.name || "Product",
                              status: selectedProduct.stockStatus || "In Stock",
                              metricLabel: "PRICE",
                              metricValue:
                                  selectedProduct.priceRangeLabel || (selectedProduct.price !== undefined &&
                                  selectedProduct.price !== null &&
                                  selectedProduct.price !== ""
                                       ? formatCurrency(String(selectedProduct.price).replace(/^[^\d-]+/, ""), store?.currency, store?.currencySymbol)
                                      : "—"),
                          }
                        : null
                }
                fields={
                    selectedProduct
                        ? [
                              {
                                  label: "CATEGORY",
                                  value: selectedProduct.category || "Uncategorized",
                              },
                              {
                                  label: "BRAND",
                                  value: selectedProduct.brand || "—",
                              },
                              {
                                  label: "PRODUCT TYPE",
                                  value: selectedProduct.type || "Simple Product",
                              },
                              {
                                  label: "QUANTITY / UNITS",
                                  value:
                                      selectedProduct.quantity !== undefined &&
                                      selectedProduct.quantity !== null &&
                                      selectedProduct.quantity !== ""
                                          ? `${selectedProduct.quantity} units`
                                          : "—",
                              },
                              {
                                  label: "TAGS",
                                  value: selectedProduct.tags,
                                  fullWidth: true,
                                  render: (tags) => {
                                      if (Array.isArray(tags) && tags.length > 0) {
                                          return (
                                              <div className="bento-chips-wrap">
                                                  {tags.map((tag) => (
                                                      <span key={tag} className="bento-chip">
                                                          {tag}
                                                      </span>
                                                  ))}
                                              </div>
                                          );
                                      }
                                      if (typeof tags === "string" && tags.trim()) {
                                          return <span className="bento-field-value">{tags}</span>;
                                      }
                                      return (
                                          <span className="bento-field-value empty-state">
                                              No tags assigned
                                          </span>
                                      );
                                  },
                              },
                          ]
                        : []
                }
            />

            </>}

        </div>
    );
}


// =========================================================
// PRODUCT ROW
// =========================================================

function formatVariantAttributes(attributes) {
    if (!Array.isArray(attributes)) return "";
    return attributes.map((attribute) => {
        if (typeof attribute === "string") return attribute;
        const name = attribute?.name ?? attribute?.key ?? "";
        let value = attribute?.option ?? attribute?.value ?? attribute?.options?.join?.(", ") ?? "";
        if (name && typeof value === "string" && value.toLowerCase().startsWith(`${name.toLowerCase()} `)) {
            value = value.slice(name.length).trim();
        }
        return [name, value].filter(Boolean).join(": ");
    }).filter(Boolean).join(" · ");
}

function getProductImageSource(image) {
    if (typeof image === "string") return image;
    if (image && typeof image === "object") {
        return image.url || image.src || image.thumbnail || image.thumbnailUrl || "";
    }
    return "";
}

function formatUpdatedAt(value) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return { date: value, time: "" };
    return {
        date: date.toLocaleDateString(undefined, {
            year: "numeric",
            month: "short",
            day: "numeric",
        }),
        time: date.toLocaleTimeString(undefined, {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
        }),
    };
}

function hasVariantDetails(variant) {
    return Boolean(
        variant.name ||
        variant.sku ||
        formatVariantAttributes(variant.attributes)
    );
}

function normalizeStockStatus(value) {
    const status = String(value || "").toLowerCase().replace(/[\s_-]+/g, "");
    if (["instock", "available", "in-stock"].includes(status)) return "instock";
    if (["outofstock", "unavailable", "out-of-stock"].includes(status)) return "outofstock";
    return status;
}

function getGroupStockStatus(product, variants = []) {
    const productsInGroup = variants.length ? variants : [product];
    const statuses = productsInGroup.map((item) => normalizeStockStatus(item.stockStatus)).filter(Boolean);
    if (!statuses.length) return "";
    if (statuses.some((status) => status === "instock")) return "instock";
    if (statuses.every((status) => status === "outofstock")) return "outofstock";
    return "";
}

function groupProductVariants(products) {
    const parents = products.filter((product) => !product.parentId && hasVariantDetails(product));
    const variantsByParent = new Map();
    const productsById = new Map();

    products.forEach((product) => {
        [product.id, product.wordpressId].filter(Boolean).forEach((id) => productsById.set(String(id), product));
    });

    const attach = (parentId, variant) => {
        const parent = productsById.get(String(parentId));
        if (!parent) return false;
        const key = String(parent.id);
        const list = variantsByParent.get(key) || [];
        if (!list.some((item) => String(item.id) === String(variant.id))) list.push(variant);
        variantsByParent.set(key, list);
        return true;
    };

    products.filter((product) => product.parentId && hasVariantDetails(product)).forEach((variant) => attach(variant.parentId, variant));
    parents.forEach((parent) => {
        (Array.isArray(parent.variations) ? parent.variations : []).forEach((variant) => {
            const normalized = normalizeProduct(variant);
            if (!normalized.id) normalized.id = `${parent.id}-variant-${formatVariantAttributes(normalized.attributes)}`;
            if (hasVariantDetails(normalized)) attach(parent.id, normalized);
        });
    });

    return parents.map((product) => ({
        product,
        variants: (variantsByParent.get(String(product.id)) || []).map((variant) => inheritParentTaxonomy(product, variant)),
    }));
}

function inheritParentTaxonomy(parent, child) {
    const parentTags = Array.isArray(parent.tags) ? parent.tags : [];
    const childTags = Array.isArray(child.tags) ? child.tags : [];
    const seenTags = new Set();
    const tags = [...parentTags, ...childTags].filter((tag) => {
        const key = String(tag || "").trim().toLowerCase();
        if (!key || seenTags.has(key)) return false;
        seenTags.add(key);
        return true;
    });

    return {
        ...child,
        category: parent.category || child.category || "",
        categoryId: parent.categoryId || child.categoryId || "",
        tags,
    };
}

function getProductPriceValue(product) {
    const rawPrice = [
        product?.price,
        product?.regularPrice,
        product?.regular_price,
        product?.salePrice,
        product?.sale_price,
    ].find((value) => value !== undefined && value !== null && value !== "");
    if (typeof rawPrice === "number") return Number.isFinite(rawPrice) ? rawPrice : null;
    const numericPrice = Number.parseFloat(String(rawPrice ?? "").replace(/,/g, "").replace(/[^\d.-]/g, ""));
    return Number.isFinite(numericPrice) ? numericPrice : null;
}

function getVariantPriceRangeLabel(variants, currency, currencySymbol) {
    const prices = variants.map(getProductPriceValue).filter((price) => price !== null);
    if (!prices.length) return "";
    const minimum = Math.min(...prices);
    const maximum = Math.max(...prices);
    const minimumLabel = formatCurrency(minimum, currency, currencySymbol);
    if (minimum === maximum) return minimumLabel;
    return `${minimumLabel}–${formatCurrency(maximum, currency, currencySymbol)}`;
}

function ProductGroupRows({ product, variants, currency, currencySymbol, expanded, onToggleVariants, onSelect, onEdit, onDelete, showSku = true }) {
    const priceRangeLabel = variants.length
        ? getVariantPriceRangeLabel(variants, currency, currencySymbol)
        : "";
    const parentProduct = variants.length
        ? { ...product, price: "", priceRangeLabel }
        : product;
    return <>
        <ProductRow
            product={parentProduct}
            currency={currency}
            currencySymbol={currencySymbol}
            showSku={showSku}
            priceDisplay={priceRangeLabel}
            variantCount={variants.length}
            expanded={expanded}
            onToggleVariants={onToggleVariants}
            onClick={() => onSelect(parentProduct)}
            onEdit={onEdit}
            onDelete={onDelete}
        />
        {expanded && variants.map((variant) => {
            const childName = getChildProductName(product.name, variant.name);
            const childProduct = { ...variant, name: childName };
            return (
                <ProductRow
                    key={variant.id}
                    product={childProduct}
                    currency={currency}
                    currencySymbol={currencySymbol}
                    showSku={showSku}
                    variant
                    onClick={() => onSelect(childProduct)}
                    onEdit={onEdit}
                    onDelete={onDelete}
                />
            );
        })}
    </>;
}

function getChildProductName(parentName, variantName) {
    const parent = String(parentName || "").trim();
    const child = String(variantName || "").trim();
    if (!parent || !child) return child;
    if (!child.toLowerCase().startsWith(parent.toLowerCase())) return child;
    const suffix = child.slice(parent.length).replace(/^\s*[-–—:]?\s*/, "").trim();
    return suffix || child;
}

function ProductRow({
    product,
    currency,
    currencySymbol,
    priceDisplay,
    variantCount = 0,
    expanded = false,
    onToggleVariants,
    onClick,
    variant = false,
    showSku = true,
    onEdit,
    onDelete,
}) {
    const variantAttributes = variant ? formatVariantAttributes(product.attributes) : "";
    const normalizeLabel = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const childNameKey = normalizeLabel(product.name);
    const variantAttributesKey = normalizeLabel(variantAttributes);
    const showProductSubtitle = variant
        ? Boolean(variantAttributesKey && !childNameKey.includes(variantAttributesKey) && !variantAttributesKey.includes(childNameKey))
        : Boolean(product.type);

    const normalizedStockStatus =
        getProductStockStatus(product);

    const stockClass =
        normalizedStockStatus ===
        "instock"
            ? "in-stock"
            : normalizedStockStatus ===
              "lowstock"
            ? "low-stock"
            : normalizedStockStatus ===
              "outofstock"
            ? "out-stock"
            : "out-stock";
    const productImageSource = getProductImageSource(product.image);

    return (
        <tr
            className={`product-row-clickable${variant ? " product-variant-row" : ""}`}
            onClick={onClick}
        >

            {/* =================================================
                PRODUCT
            ================================================= */}

            <td>

                <div className="product-info">
                    <div className="product-image" aria-hidden={!productImageSource}>
                        {productImageSource ? <img src={productImageSource} alt={product.name ? `${product.name} product` : "Product"} loading="lazy" /> : <i className="bi bi-image" aria-hidden="true" />}
                    </div>
                    <div>

                        <strong>
                            {product.name ||
                                "—"}
                        </strong>

                        {showProductSubtitle && (
                            <small>
                                {variant ? variantAttributes : product.type}
                            </small>
                        )}

                        {variantCount > 0 && (
                            <button
                                type="button"
                                className="product-variants-toggle"
                                aria-expanded={expanded}
                                onClick={(event) => {
                                    event.stopPropagation();
                                    onToggleVariants?.();
                                }}
                            >
                                <i className={`bi ${expanded ? "bi-chevron-down" : "bi-chevron-right"}`} aria-hidden="true" />
                                {variantCount} {variantCount === 1 ? "variant" : "variants"}
                                <span>{expanded ? "Hide options" : "View options"}</span>
                            </button>
                        )}

                    </div>

                </div>

            </td>

            {/* =================================================
                SKU
            ================================================= */}

            {showSku && <td>

                <span className="product-sku">
                    {product.sku ||
                        "—"}
                </span>

            </td>}

            {/* =================================================
                STOCK
            ================================================= */}

            <td>

                <div className="stock-info">

                    <span
                        className={`stock-dot ${stockClass}`}
                    />

                    <div>

                        <strong
                            className={
                                stockClass
                            }
                        >
                            {product.stockStatus ||
                                (normalizedStockStatus === "instock"
                                    ? "In stock"
                                    : normalizedStockStatus === "outofstock"
                                    ? "Out of stock"
                                    : "—")}
                        </strong>

                        {product.quantity !==
                            undefined &&
                            product.quantity !==
                                null && (
                                <small>
                                    {
                                        product.quantity
                                    }{" "}
                                    units
                                </small>
                            )}

                    </div>

                </div>

            </td>

            {/* =================================================
                PRICE
            ================================================= */}

            <td>

                <strong className="product-price">
                    {priceDisplay || (product.price !==
                        undefined &&
                    product.price !==
                        null &&
                    product.price !==
                        ""
                        ? formatCurrency(String(product.price).replace(/^[^\d-]+/, ""), currency, currencySymbol)
                        : "—")}
                </strong>

            </td>

            {/* =================================================
                CATEGORY
            ================================================= */}

            <td>

                <span className="category-chip">
                    {product.category ||
                        "Uncategorized"}
                </span>

            </td>

            {/* =================================================
                TAGS
            ================================================= */}

            <td>

                <div className="product-tags">

                    {product.tags &&
                    product.tags.length >
                        0 ? (
                        product.tags.map(
                            (tag) => (
                                <span
                                    className="product-tag"
                                    key={tag}
                                >
                                    {tag}
                                </span>
                            )
                        )
                    ) : (
                        <span className="no-tags">
                            —
                        </span>
                    )}

                </div>

            </td>

            {onEdit && <td className="product-actions-cell">
                <div className="product-row-actions" onClick={(event) => event.stopPropagation()}>
                    <button type="button" title="View product" aria-label={`View ${product.name || "product"}`} onClick={onClick}><i className="bi bi-eye" /></button>
                    <button type="button" title="Edit product" aria-label={`Edit ${product.name || "product"}`} onClick={() => onEdit(product)}><i className="bi bi-pencil" /></button>
                    <button type="button" className="delete" title="Delete product" aria-label={`Delete ${product.name || "product"}`} onClick={() => onDelete?.(product)}><i className="bi bi-trash" /></button>
                </div>
            </td>}

        </tr>
    );
}
