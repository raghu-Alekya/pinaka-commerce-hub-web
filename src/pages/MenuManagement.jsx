import { api, pendingStoreRead } from "../api/http";
import { isUuid } from "../api/storeDetails";
import FiltersBar from "../components/FiltersBar";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Pagination from "../components/Pagination";
import ListActions from "../components/ListActions";
import DeleteConfirmationDialog from "../components/DeleteConfirmationDialog";
import BentoDetailModal from "../components/BentoDetailModal";
import { BackButton, PrimaryButton, SecondaryButton } from "../components/Buttons";
import StatusBadge from "../components/StatusBadge";
import MoneyInput from "../components/MoneyInput";
import ProductManager from "./ProductManager";
import MenuProductPicker from "./MenuProductPicker";
import {
    productsApi,
    normalizeCatalog,
    normalizeProduct,
} from "../api/products";
import { getStoreCategories } from "../api/categories";
import { getStoreTags } from "../api/tags";
import { menusApi, modifierGroupsApi, modifiersApi, productCategoryIds } from "../api/storeModifiers";
import { formatCurrency } from "../utils/currency";
import "../styles/products.css";
import "../styles/employee-view.css";
import "../styles/menu-management.css";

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

const restaurantMenuChannels = [
    { id: "dinein", label: "Dine-in", icon: "bi-shop", priceLabel: "Dine-in Price" },
    { id: "takeaway", label: "Take Away", icon: "bi-bag", priceLabel: "Take Away Price" },
    { id: "online", label: "Online Orders", icon: "bi-globe2", priceLabel: "Online Price", digital: true },
];

const fallbackMenuTargetOptions = [
    { id: "dine-in", label: "DINE-IN" },
    { id: "takeaway", label: "TAKEAWAY" },
    { id: "kiosk", label: "Kiosk" },
    { id: "orderout", label: "OrderOut" },
    { id: "website", label: "Website" },
    { id: "mobile", label: "Mobile" },
];

const granularMenuTargetOptions = [
    { id: "pos-dine-in", label: "POS Dine-in" },
    { id: "pos-takeaway", label: "POS Takeaway" },
    { id: "kiosk-dine-in", label: "Kiosk Dine-in" },
    { id: "kiosk-takeaway", label: "Kiosk Takeaway" },
    { id: "website-dine-in", label: "Website Dine-in" },
    { id: "website-takeaway", label: "Website Takeaway" },
    { id: "mobile-dine-in", label: "Mobile Dine-in" },
    { id: "dine-in", label: "Dine-in" },
    { id: "takeaway", label: "Takeaway" },
    { id: "kiosk", label: "Kiosk" },
    { id: "orderout", label: "OrderOut" },
    { id: "website", label: "Website" },
    { id: "mobile", label: "Mobile" },
];

const menuTargetLabel = (platform, options = granularMenuTargetOptions) => {
    const key = platform === "ONLINE" ? "website" : String(platform || "").toLowerCase();
    return options.find((option) => option.id === key)?.label
        || granularMenuTargetOptions.find((option) => option.id === key)?.label
        || fallbackMenuTargetOptions.find((option) => option.id === key)?.label
        || platform
        || "Not provided";
};

function getSavedMenuStatus(menu = {}) {
  const metadata = menu.meta_data || menu.metaData || {};
  const isPublished = menu.is_published ?? menu.isPublished;
  if (menu.is_deleted ?? menu.isDeleted) return "Inactive";
  if (isPublished) return "Active";
  if (menu.platform !== "ORDEROUT") return "Draft";
  if (metadata.orderout_upload_error) return "Upload failed";
  if (metadata.orderout_menu_id) return "Uploaded draft";
  return "Upload pending";
}

function parseModifierOption(option) {
    const text = String(option || "").trim();
        const priced = text.match(/^(.*?)\s*\(\+\s*[\p{Sc}]?\s*(\d+(?:\.\d{1,2})?)\s*\)$/u);
    return { name: priced ? priced[1].trim() : text, price: priced ? Number(priced[2]).toFixed(2) : "0.00" };
}

export default function MenuManagement({
    embedded = true,
    merchantId,
    storeId: requestedStoreId,
    store,
    menuManagement = true,
    menuManagementView = "items",
}) {
    const storeId = [store?.uuid, store?.id, requestedStoreId].find(isUuid) || requestedStoreId;
    const [search, setSearch] = useState("");
    const [submittedSearch, setSubmittedSearch] = useState("");
    const [category, setCategory] = useState("");
    const [tag, setTag] = useState("");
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
    const [editingSavedMenuId, setEditingSavedMenuId] = useState("");
    const [editingChannelId, setEditingChannelId] = useState("");
    const [menuTypeName, setMenuTypeName] = useState("");
    const [menuFormError, setMenuFormError] = useState("");
    const [menuSaveNotice, setMenuSaveNotice] = useState("");
    const [savingMenu, setSavingMenu] = useState(false);
    const [menuFormProductIds, setMenuFormProductIds] = useState([]);
    const [menuFormCategoryProducts, setMenuFormCategoryProducts] = useState({});
    const [menuProductPrices, setMenuProductPrices] = useState({});
    const [menuModifierPrices, setMenuModifierPrices] = useState({});
    const [expandedMenuGroups, setExpandedMenuGroups] = useState({});
    const [menuDescription, setMenuDescription] = useState("");
    const [menuDetailsByName, setMenuDetailsByName] = useState({});
    const [menuCategoryNames, setMenuCategoryNames] = useState([]);
    const [menuFormCategoryIds, setMenuFormCategoryIds] = useState([]);
    const [menuCategoryOptions, setMenuCategoryOptions] = useState([]);
    const [menuTaxonomyRows, setMenuTaxonomyRows] = useState([]);
    const [menuFullCategoryRows, setMenuFullCategoryRows] = useState([]);
    const [menuCategoriesLoading, setMenuCategoriesLoading] = useState(false);
    const [menuTargetChannels, setMenuTargetChannels] = useState([]);
    const [menuAssignments, setMenuAssignments] = useState({});
    const [menuCategoryAssignments, setMenuCategoryAssignments] = useState({});
    const [channelMenuDetails, setChannelMenuDetails] = useState({});
    const [menuListChannel, setMenuListChannel] = useState("dinein");
    const menuTypesStorageKey = `restaurant-menu-types:${store?.uuid || store?.id || storeId || "default"}`;
    const menuItemsStorageKey = `restaurant-menu-items:${store?.uuid || store?.id || storeId || "default"}`;
    const channelMenusStorageKey = `restaurant-channel-menus:${store?.uuid || store?.id || storeId || "default"}`;
    const [menuView, setMenuView] = useState(menuManagementView);
    const [savedMenuRecords, setSavedMenuRecords] = useState([]);
    const [mappedDeviceTypes, setMappedDeviceTypes] = useState([]);
    const [deviceTypesLoaded, setDeviceTypesLoaded] = useState(false);
    const menuTargetOptions = deviceTypesLoaded ? granularMenuTargetOptions : fallbackMenuTargetOptions;
    const [savedMenuDeleteTarget, setSavedMenuDeleteTarget] = useState(null);
    const [savedMenuDeleteError, setSavedMenuDeleteError] = useState("");
    const [deletingSavedMenu, setDeletingSavedMenu] = useState(false);
    const [viewingSavedMenu, setViewingSavedMenu] = useState(null);
    const [savedMenuSearch, setSavedMenuSearch] = useState("");
    const [savedMenuPlatform, setSavedMenuPlatform] = useState("");
    const [savedMenuStatus, setSavedMenuStatus] = useState("");
    const [savedMenuPage, setSavedMenuPage] = useState(1);
    const [savedMenuPageSize, setSavedMenuPageSize] = useState(5);
    const [publishingMenuId, setPublishingMenuId] = useState("");
    const [reactivatingMenuId, setReactivatingMenuId] = useState("");
    const [menuItemEdits, setMenuItemEdits] = useState({});
    const [menuItemSelections, setMenuItemSelections] = useState({});
    const [menuEditMode, setMenuEditMode] = useState(false);
    const [menuEditSnapshot, setMenuEditSnapshot] = useState(null);
    const [modifierGroups, setModifierGroups] = useState(null);
    const [menuModifiers, setMenuModifiers] = useState([]);
    const [modifierDraftGroups, setModifierDraftGroups] = useState(null);
    const [editingModifierId, setEditingModifierId] = useState(null);
    const [modifierSearch, setModifierSearch] = useState("");
    const [modifierType, setModifierType] = useState("");
    const [modifierPage, setModifierPage] = useState(1);
    const [modifierPageSize, setModifierPageSize] = useState(5);

    const beginCreateSavedMenu = async () => {
        try {
            const catalog = await menusApi.menuCatalog(storeId);
            const configured = catalog?.currency_taxes_configured === true;
            if (!configured) {
                window.alert("Configure Currency & Taxes for this store before creating a menu.");
                return;
            }
        } catch (error) {
            window.alert(error?.message || "Could not check Currency & Taxes for this store.");
            return;
        }
        setEditingMenuName("");
        setEditingChannelId("");
        setMenuTypeName("");
        setMenuDescription("");
        setMenuCategoryNames([]);
        setMenuTargetChannels([]);
        setEditingSavedMenuId("");
        setMenuFormProductIds([]);
        setExpandedMenuGroups({});
        setMenuFormError("");
        setShowMenuTypeForm(true);
    };

    // =========================================================
    // PRODUCT LOAD ERROR
    // =========================================================

    const [loadError, setLoadError] = useState("");
    const catalogRequestId = useRef(0);
    const baseCatalogProducts = useRef([]);

    // =========================================================
    // VIEW PRODUCT MODAL
    // =========================================================

    const [selectedProduct, setSelectedProduct] = useState(null);
    const restaurantStore = isRestaurantStore(store);
    const showMenuManagement = menuManagement && restaurantStore;
    const menuFormCategories = menuCategoryOptions;
    const menuEditScope = `${menuChannel}:${menuChannel === "menu" ? selectedMenuType : ""}`;
    const activeMenuChannel = restaurantMenuChannels.find((channel) => channel.id === menuChannel);
    const activeMenuLabel = (activeMenuChannel && channelMenuDetails[activeMenuChannel.id]?.name) || activeMenuChannel?.label || selectedMenuType || "Menu";
    const isDigitalMenuChannel = Boolean(activeMenuChannel?.digital || (menuChannel === "menu" && menuAssignments[selectedMenuType]?.some((channel) => !["pos", "kiosk"].includes(channel))));
    const currentMenuEdits = menuItemEdits[menuEditScope] || {};
    const currentMenuSelections = menuItemSelections[menuEditScope] || {};
    useEffect(() => setMenuView(menuManagementView), [menuManagementView]);
    useEffect(() => {
        if (!showMenuManagement || !storeId) return;
        let active = true;
        setMappedDeviceTypes([]);
        setDeviceTypesLoaded(false);
        menusApi.list(store?.uuid || storeId)
            .then((rows) => { if (active) setSavedMenuRecords(Array.isArray(rows) ? rows : rows?.menus || []); })
            .catch((error) => { if (active) setLoadError(error.message || "Could not load saved menus."); });
        menusApi.deviceTypes(store?.uuid || storeId)
            .then((result) => {
                if (!active) return;
                setMappedDeviceTypes(Array.isArray(result?.device_types) ? result.device_types : []);
                setDeviceTypesLoaded(true);
            })
            .catch(() => {
                if (!active) return;
                setMappedDeviceTypes([]);
                setDeviceTypesLoaded(false);
            });
        return () => { active = false; };
    }, [showMenuManagement, storeId, store?.uuid]);
    const publishSavedMenu = async (menuId) => {
        setPublishingMenuId(menuId);
        try {
            const menu = savedMenuRecords.find((row) => String(row.id) === String(menuId));
            if (menu?.platform === "ORDEROUT") {
                const published = await api.post(`/connector/api/v1/orderout/stores/${encodeURIComponent(store?.uuid || storeId)}/menus/${encodeURIComponent(menuId)}/publish`);
                setSavedMenuRecords((current) => current.map((row) => String(row.id) === String(menuId) ? {
                    ...row,
                    is_published: true,
                    isPublished: true,
                    meta_data: { ...(row.meta_data || row.metaData || {}), orderout_menu_id: published.orderout_menu_id, orderout_restaurant_id: published.orderout_restaurant_id, orderout_publish_status: "UPLOADED" },
                    metaData: { ...(row.metaData || row.meta_data || {}), orderout_menu_id: published.orderout_menu_id, orderout_restaurant_id: published.orderout_restaurant_id, orderout_publish_status: "UPLOADED" },
                } : row));
                setMenuSaveNotice("Menu published to the OrderOut store.");
            } else {
                await menusApi.publish(store?.uuid || storeId, menuId);
                const rows = await menusApi.list(store?.uuid || storeId);
                setSavedMenuRecords(Array.isArray(rows) ? rows : rows?.menus || []);
            }
        } catch (error) { setLoadError(error.message || "Could not publish menu."); }
        finally { setPublishingMenuId(""); }
    };
    const reactivateSavedMenu = async (menuId) => {
        setReactivatingMenuId(menuId);
        try {
            await menusApi.reactivate(store?.uuid || storeId, menuId);
            const rows = await menusApi.list(store?.uuid || storeId);
            setSavedMenuRecords(Array.isArray(rows) ? rows : rows?.menus || []);
        } catch (error) { setLoadError(error.message || "Could not reactivate menu."); }
        finally { setReactivatingMenuId(""); }
    };
    const beginEditSavedMenu = (menu) => {
        const data = menu.menu_data || menu.menuData || {};
        const metaData = menu.meta_data || menu.metaData || {};
        const platform = menu.platform;
        const selection = platform === "ORDEROUT" ? data : metaData.selection || data;
        const categoryIds = (platform === "ORDEROUT" ? data.categories?.map((category) => category.id) : selection.category_ids || []).map(String);
        const productIds = platform === "ORDEROUT"
            ? (data.categories || []).flatMap((category) => (category.entities || []).filter((entity) => entity.type === "ITEM").map((entity) => String(entity.id)))
            : (selection.product_ids || []).map(String);
        const assignments = platform === "ORDEROUT"
            ? Object.fromEntries((data.categories || []).map((category) => [String(category.id), (category.entities || []).filter((entity) => entity.type === "ITEM").map((entity) => String(entity.id))]))
            : selection.category_product_ids || Object.fromEntries(categoryIds.map((id) => [id, (selection.items || []).filter((item) => productCategoryIds(item).includes(id)).map((item) => String(item.id))]));
        const catalogById = new Map(productGroups.flatMap(({ product, variants }) => [product, ...variants])
            .map((product) => [String(product.id), product]));
        const currentCategoryIds = new Set(menuFormCategories.map((category) => String(category.id)));
        const canReconcile = catalogById.size > 0 && currentCategoryIds.size > 0;
        const currentAssignments = canReconcile
            ? Object.fromEntries(Object.entries(assignments).filter(([id]) => currentCategoryIds.has(String(id))).map(([id, ids]) => [String(id), ids.map(String).filter((productId) => {
                return catalogById.has(productId);
            })]).filter(([, ids]) => ids.length))
            : assignments;
        const assignmentsChanged = canReconcile && JSON.stringify(currentAssignments) !== JSON.stringify(assignments);
        const currentSelectedCategoryIds = canReconcile ? categoryIds.filter((id) => currentCategoryIds.has(id)) : categoryIds;
        const currentProductIds = canReconcile ? [...new Set(Object.values(currentAssignments).flat())] : productIds;
        setEditingSavedMenuId(menu.id);
        setEditingMenuName(menu.menu_name || menu.menuName || "");
        setEditingChannelId("");
        setMenuTypeName(menu.menu_name || menu.menuName);
        setMenuDescription(menu.menu_description || menu.menuDescription || "");
        setMenuTargetChannels([platform === "ONLINE" ? "website" : platform.toLowerCase()]);
        setMenuCategoryNames(menuFormCategories.filter((category) => currentSelectedCategoryIds.includes(String(category.id))).map((category) => category.name));
        setMenuFormCategoryIds(currentSelectedCategoryIds);
        setMenuFormProductIds(currentProductIds);
        setMenuFormCategoryProducts(currentAssignments);
        setMenuProductPrices(metaData.price_overrides?.product_prices || {});
        setMenuModifierPrices(metaData.price_overrides?.modifier_prices || {});
        setExpandedMenuGroups({});
        setMenuFormError(assignmentsChanged ? "Some saved menu categories or products are no longer in this store catalog. Review the selection before saving." : "");
        setShowMenuTypeForm(true);
    };
    const requestRemoveSavedMenu = (menu) => {
        setSavedMenuDeleteError("");
        setSavedMenuDeleteTarget(menu);
    };
    const removeSavedMenu = async () => {
        if (!savedMenuDeleteTarget || deletingSavedMenu) return;
        if (savedMenuDeleteTarget.id == null || savedMenuDeleteTarget.id === "") {
            setSavedMenuDeleteError("Menu ID is missing. Could not delete menu.");
            return;
        }
        setDeletingSavedMenu(true);
        setSavedMenuDeleteError("");
        try {
            await menusApi.remove(store?.uuid || storeId, savedMenuDeleteTarget.id);
            const rows = await menusApi.list(store?.uuid || storeId);
            setSavedMenuRecords(Array.isArray(rows) ? rows : rows?.menus || []);
            setSavedMenuDeleteTarget(null);
        } catch (error) {
            setSavedMenuDeleteError(error.message || "Could not delete menu.");
        } finally {
            setDeletingSavedMenu(false);
        }
    };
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
        pendingStoreRead(`menu-catalog:${store?.uuid || storeId}`, () => menusApi.menuCatalog(store?.uuid || storeId))
            .then((response) => {
                const rows = Array.isArray(response?.categories) ? response.categories : [];
                if (active) {
                    setMenuTaxonomyRows(rows);
                    const options = rows.map((item) => ({ id: item.id ?? item.wordpressId ?? item.wordpress_id, name: item.name || item.title || "" })).filter((item) => item.id != null && item.name);
                    setMenuCategoryOptions(options);
                    setMenuCategoryNames((current) => current.filter((name) => options.some((item) => item.name === name)));
                }
            })
            .catch((error) => { if (active) { setMenuCategoryOptions([]); setMenuTaxonomyRows([]); setLoadError(error.message || "Could not load menu categories."); } })
            .finally(() => { if (active) setMenuCategoriesLoading(false); });
        return () => { active = false; };
    }, [showMenuManagement, storeId, store?.uuid]);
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
        setMenuFormCategoryIds([]);
        setMenuTargetChannels([]);
        setEditingSavedMenuId("");
        setMenuFormProductIds([]);
        setMenuFormCategoryProducts({});
        setMenuProductPrices({});
        setMenuModifierPrices({});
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
        setMenuTargetChannels((menuAssignments[name] || details.channels || []).filter((channel) => menuTargetOptions.some((option) => option.id === channel)));
        const savedSelections = menuItemSelections[`menu:${name}`] || {};
        setMenuFormProductIds(Object.keys(savedSelections).filter((id) => savedSelections[id]));
        setMenuFormPriceEdits(Object.fromEntries(Object.entries(menuItemEdits[`menu:${name}`] || {})
            .filter(([, edit]) => edit?.price !== undefined && edit?.price !== null)
            .map(([id, edit]) => [id, String(edit.price)])));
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
                : ["website"];
        setMenuEditMode(false);
        setMenuEditSnapshot(null);
        setEditingMenuName("");
        setEditingChannelId(channelId);
        setMenuTypeName(details.name || channel.label);
        setMenuCategoryNames(Array.isArray(details.categoryNames) ? details.categoryNames : details.categoryName ? [details.categoryName] : []);
        setMenuTargetChannels((details.channels || defaultTargets).filter((target) => menuTargetOptions.some((option) => option.id === target)));
        setShowMenuTypeForm(true);
    };
    const removeMenu = (name) => {
        const nextMenus = menuTypes.filter((item) => item !== name);
        saveMenuTypes(nextMenus);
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
    const saveMenuType = async (event, publishAfterSave = false) => {
    event.preventDefault();

    setMenuFormError("");
    setMenuSaveNotice("");

    const name = menuTypeName.trim();
    const resolvedStoreId = store?.uuid || storeId;

    if (!resolvedStoreId) {
        setMenuFormError("Store ID is missing.");
        return;
    }

    if (!name) {
        setMenuFormError("Please enter the menu name.");
        return;
    }

    if (menuCategoriesLoading) {
        setMenuFormError("Categories are still loading.");
        return;
    }

    if (!menuFormProductIds.length) {
        setMenuFormError("Please select at least one product.");
        return;
    }

    if (!menuTargetChannels.length) {
        setMenuFormError("Please select at least one platform.");
        return;
    }

    const platforms = [
        ...new Set(
            menuTargetChannels
                .map((channel) =>
                    channel === "website" ? "online" : channel
                )
                .filter((channel) =>
                    [
                        "pos",
                        "dine-in",
                        "takeaway",
                        "kiosk",
                        "orderout",
                        "online",
                        "mobile",
                        "pos-dine-in",
                        "pos-takeaway",
                        "kiosk-dine-in",
                        "kiosk-takeaway",
                        "website-dine-in",
                        "website-takeaway",
                        "mobile-dine-in"
                    ].includes(channel)
                )
        )
    ];

    if (!platforms.length) {
        setMenuFormError("Please select a supported platform.");
        return;
    }

    const validCategoryIds = new Set(menuFormCategories.map((category) => String(category.id)));
    const categoryIds = [...new Set(menuFormCategoryIds.map(String))];
    if (categoryIds.some((id) => !validCategoryIds.has(id))) {
        setMenuFormError("A selected category is missing from the loaded catalog. Reload this page to refresh the menu categories before saving.");
        return;
    }
    const categoryProductIds = Object.fromEntries(categoryIds.map((id) => [id, [...new Set((menuFormCategoryProducts[id] || []).map(String))]]));
    const assignedProductIds = [...new Set(Object.values(categoryProductIds).flat())];
    if (!categoryIds.length) {
        setMenuFormError("Selected products must belong to a category in this store catalog.");
        return;
    }
    if (platforms.includes("orderout") && categoryIds.some((id) => !categoryProductIds[id].length)) {
        setMenuFormError("Each selected OrderOut category must contain a catalog product.");
        return;
    }

    const payload = {
        menu_name: name,
        menu_description: menuDescription.trim(),
        platforms,
        category_ids: categoryIds,
        product_ids: assignedProductIds,
        category_product_ids: categoryProductIds,
        product_prices: Object.fromEntries(Object.entries(menuProductPrices).filter(([id, price]) => assignedProductIds.includes(id) && price !== "")),
        modifier_prices: Object.fromEntries(Object.entries(menuModifierPrices).filter(([, price]) => price !== "")),
        // Include the full catalog category objects so menu-service can retain
        // WooCommerce fields even when its local category projection is sparse.
        category_data: menuFullCategoryRows.length ? menuFullCategoryRows : menuTaxonomyRows
    };

    setSavingMenu(true);
    try {
        const wasEditing = Boolean(editingSavedMenuId);
        editingSavedMenuId
            ? await menusApi.update(resolvedStoreId, editingSavedMenuId, payload)
            : await menusApi.save(resolvedStoreId, payload);

        if (publishAfterSave && editingSavedMenuId) {
            await menusApi.publish(resolvedStoreId, editingSavedMenuId);
        }

        closeMenuForm();
        setViewingSavedMenu(null);
        setMenuView("items");
        setMenuSaveNotice(publishAfterSave ? "Menu published successfully." : wasEditing ? "Menu changes saved successfully." : "Menu created successfully.");
        try {
            const rows = await menusApi.list(resolvedStoreId);
            setSavedMenuRecords(Array.isArray(rows) ? rows : rows?.menus || []);
        } catch (error) {
            setLoadError(`Menu saved, but the list could not refresh: ${error?.message || "Please reload the page."}`);
        }

    } catch (error) {
        const message = error?.message || "Could not save menu.";
        const taxClassMatch = message.match(/Tax class ["']?([^"']+)["']? is not configured for this store/i);
        const taxMessage = taxClassMatch
            ? `Tax class "${taxClassMatch[1]}" is not configured for this store. Add this class and its rate in Currency & Taxes, then save the menu again.`
            : /Configure Currency & Taxes/i.test(message)
                ? "Configure the store currency and tax rates in Currency & Taxes before saving this menu."
                : null;
        setMenuFormError(taxMessage || message);
        if (taxMessage) window.alert(taxMessage);
        try {
            const rows = await menusApi.list(resolvedStoreId);
            setSavedMenuRecords(Array.isArray(rows) ? rows : rows?.menus || []);
        } catch { /* Keep the upload error visible. */ }
        return;
    } finally {
        setSavingMenu(false);
    }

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
        try {
            window.localStorage.setItem(menuItemsStorageKey, JSON.stringify({ edits: menuItemEdits, selections: menuItemSelections }));
        } catch { /* Keep the saved values for this session if storage is unavailable. */ }
        setMenuEditSnapshot(null);
        setMenuEditMode(false);
    };
    const beginModifierEdit = (id) => {
        setModifierDraftGroups((modifierGroups || []).map((group) => ({ ...group, options: [...group.options], assignedItemIds: [...group.assignedItemIds], categoryIds: [...(group.categoryIds || [])] })));
        setEditingModifierId(id);
    };
    const createModifierGroup = () => {
        const id = `modifier-${Date.now()}`;
        const nextGroups = (modifierGroups || []).map((group) => ({ ...group, options: [...group.options], assignedItemIds: [...group.assignedItemIds], categoryIds: [...(group.categoryIds || [])] }));
        nextGroups.push({ id, name: "New add-on / modifier", kind: "Add-on", selection: "Select multiple", options: [], assignedItemIds: [], categoryIds: [], isAvailable: true });
        setModifierDraftGroups(nextGroups);
        setEditingModifierId(id);
        setModifierSearch("");
        setModifierType("");
        setModifierPage(Math.max(1, Math.ceil(nextGroups.length / modifierPageSize)));
    };
    const updateModifierDraft = (id, updates) => setModifierDraftGroups((groups) => groups.map((group) => group.id === id ? { ...group, ...updates } : group));
    const cancelModifierEdit = () => { setModifierDraftGroups(null); setEditingModifierId(null); };
    const syncSavedMenus = async () => {
        const result = await menusApi.sync(store?.uuid || storeId);
        const rows = await menusApi.list(store?.uuid || storeId);
        setSavedMenuRecords(Array.isArray(rows) ? rows : rows?.menus || []);
        if (result.failures?.length) throw new Error(`${result.failures.length} saved menu(s) could not sync: ${result.failures[0].message}`);
    };
    const saveModifierEdit = async () => {
        const draft = (modifierDraftGroups || modifierGroups || []).find((group) => group.id === editingModifierId);
        if (!draft) return;
        setLoadError("");
        const categoryIds = (draft.categoryIds || []).map(String);
        const data = { name: draft.name, kind: draft.kind, selection: draft.selection, options: draft.options, product_ids: draft.assignedItemIds, category_ids: categoryIds, is_available: draft.isAvailable !== false };
        try {
            const saved = String(draft.id).startsWith("modifier-") ? await modifierGroupsApi.create(store?.uuid || storeId, data) : await modifierGroupsApi.update(store?.uuid || storeId, draft.id, data);
            const groupId = String(saved.id);
            const existing = menuModifiers.filter((modifier) => {
                const value = modifier.jsonData ?? modifier.json_data ?? {};
                return value.managed_from_group_options === true && (value.modifier_group_ids || []).map(String).includes(groupId);
            });
            const nextNames = new Set();
            for (const option of draft.options) {
                const parsed = parseModifierOption(option);
                if (!parsed.name) continue;
                const key = parsed.name.toLowerCase();
                if (nextNames.has(key)) continue;
                nextNames.add(key);
                const previous = existing.find((modifier) => String(modifier.jsonData?.name ?? modifier.json_data?.name ?? "").toLowerCase() === key);
                const modifierData = { name: parsed.name, price: parsed.price, is_available: previous?.jsonData?.is_available ?? previous?.json_data?.is_available ?? true, modifier_group_ids: [groupId], managed_from_group_options: true };
                if (previous) await modifiersApi.update(store?.uuid || storeId, previous.id, modifierData);
                else await modifiersApi.create(store?.uuid || storeId, modifierData);
            }
            for (const previous of existing) {
                const name = String(previous.jsonData?.name ?? previous.json_data?.name ?? "").toLowerCase();
                if (!nextNames.has(name)) await modifiersApi.remove(store?.uuid || storeId, previous.id);
            }
            const refreshedModifiers = await modifiersApi.list(store?.uuid || storeId);
            setMenuModifiers(Array.isArray(refreshedModifiers) ? refreshedModifiers : []);
            setModifierGroups((groups) => [...(groups || []).filter((group) => group.id !== draft.id), { ...draft, id: saved.id, categoryIds }]);
            cancelModifierEdit();
        } catch (error) { setLoadError(error.message || "Could not save modifier group."); return; }
        try { await syncSavedMenus(); }
        catch (error) { setLoadError(`Modifier group saved, but menu sync failed: ${error.message}`); }
    };

    const showMenuSamplePreview = false;
    const menuCatalogProducts = products;
    const activeMenuTaxonomyRows = menuTaxonomyRows;
    const productGroups = useMemo(() => groupProductVariants(menuCatalogProducts), [menuCatalogProducts]);
    const availableTags = useMemo(() => [...new Set(productGroups.flatMap(({ product, variants }) =>
        [product, ...variants].flatMap((item) => Array.isArray(item.tags) ? item.tags : [])
            .map((itemTag) => String(itemTag || "").trim()).filter(Boolean),
    ))].sort((a, b) => a.localeCompare(b)), [productGroups]);
    const menuProductGroups = useMemo(() => {
        const grouped = new Map();
        productGroups.forEach(({ product, variants }) => {
            const categoryIds = productCategoryIds(product);
            if (!categoryIds.length) categoryIds.push(String(product.wordpressCategoryId ?? ""));
            categoryIds.filter(Boolean).forEach((categoryId) => {
                const path = getTaxonomyPath(activeMenuTaxonomyRows, categoryId);
                const pathNames = path.map((item) => item.name || item.title).filter(Boolean);
                const root = path[0];
                const rootCategory = pathNames[0] || product.category || "Uncategorized";
                const rootId = root ? String(root.id ?? root.wordpressId ?? root.wordpress_id ?? root.slug ?? rootCategory) : rootCategory.toLowerCase();
                if (!grouped.has(rootId)) grouped.set(rootId, { key: rootId, rootCategory, pathNames: [rootCategory], subCategoryNames: [], categoryIds: [], categoryPaths: {}, productCategoryIds: {}, productModifierCategoryIds: {}, products: [] });
                const group = grouped.get(rootId);
                if (!group.categoryIds.includes(String(categoryId))) group.categoryIds.push(String(categoryId));
                group.categoryPaths[String(categoryId)] = path.length
                    ? path.map((item) => ({ id: String(item.id ?? item.wordpressId ?? item.wordpress_id ?? item.slug), name: item.name || item.title || "Category" }))
                    : [{ id: String(categoryId), name: product.category || "Uncategorized" }];
                pathNames.slice(1).forEach((name) => { if (!group.subCategoryNames.includes(name)) group.subCategoryNames.push(name); });
                [product, ...variants.filter((variant) => String(variant.id) !== String(product.id))].forEach((entry) => {
                    const id = String(entry.id);
                    if (!group.products.some((item) => String(item.id) === id)) group.products.push(entry);
                    group.productCategoryIds[id] = [...new Set([...(group.productCategoryIds[id] || []), String(categoryId)])];
                    group.productModifierCategoryIds[id] = [...new Set([...(group.productModifierCategoryIds[id] || []), ...path.map((item) => String(item.id ?? item.wordpressId ?? item.wordpress_id ?? item.slug ?? "" )).filter(Boolean)])];
                });
            });
        });
        return [...grouped.values()].filter((group) => group.products.length > 0).sort((a, b) => a.rootCategory.localeCompare(b.rootCategory));
    }, [productGroups, activeMenuTaxonomyRows]);
    const selectedMenuProductIds = [...new Set(Object.values(menuFormCategoryProducts).flat().map(String))];
    const totalMenuProductCount = new Set(menuProductGroups.flatMap((group) => group.products.map((product) => String(product.id)))).size;
    const selectedMenuCategoryCount = new Set(Object.entries(menuFormCategoryProducts)
        .filter(([, ids]) => ids?.length)
        .flatMap(([id]) => {
            const path = getTaxonomyPath(activeMenuTaxonomyRows, id);
            return path.length ? path.map((item) => String(item.id ?? item.wordpressId ?? item.wordpress_id)) : [String(id)];
        })).size;
    const availableModifierGroupsForProduct = (productId, categoryIds = []) => {
        const assignedCategoryIds = (Array.isArray(categoryIds) ? categoryIds : [categoryIds]).map(String);
        return [...new Map((modifierGroups || []).filter((group) => group.isAvailable !== false && (
            (group.assignedItemIds || []).map(String).includes(String(productId))
            || (group.categoryIds || []).map(String).some((id) => assignedCategoryIds.includes(id))
        )).map((group) => [String(group.id), group])).values()].map((group) => {
            const linkedModifiers = [...new Map(menuModifiers.filter((modifier) => {
                const data = modifier.jsonData ?? modifier.json_data ?? {};
                return data.is_available !== false && (data.modifier_group_ids || []).map(String).includes(String(group.id));
            }).map((modifier) => [String(modifier.id), modifier])).values()];
            const modifiers = linkedModifiers.length ? linkedModifiers : (group.options || []).map((option, index) => {
                const data = typeof option === "string" ? parseModifierOption(option) : option;
                return { id: String(data.id ?? data.modifierId ?? data.modifier_id ?? String(group.id) + "-option-" + index), jsonData: { name: data.name ?? data.label ?? String(option), price: data.price ?? data.amount ?? "0", is_available: data.is_available ?? data.isAvailable ?? true } };
            }).filter((modifier) => (modifier.jsonData.name || "").trim());
            return { ...group, modifiers };
        });
    };
    const setMenuProductGroupSelected = (group, checked, productId = null, productIds = null) => {
        const productIdSet = productIds ? new Set(productIds.map(String)) : null;
        const targetProducts = group.products.filter((product) => productId != null
            ? String(product.id) === String(productId)
            : !productIdSet || productIdSet.has(String(product.id)));
        const nextAssignments = { ...menuFormCategoryProducts };
        targetProducts.forEach((product) => {
            const id = String(product.id);
            const categoryIds = group.productCategoryIds[id] || group.categoryIds;
            categoryIds.forEach((categoryId) => {
                const categoryKey = String(categoryId);
                const currentIds = nextAssignments[categoryKey] || [];
                const nextIds = checked ? [...new Set([...currentIds, id])] : currentIds.filter((selectedId) => selectedId !== id);
                if (nextIds.length) nextAssignments[categoryKey] = nextIds; else delete nextAssignments[categoryKey];
            });
        });
        const nextCategoryIds = Object.keys(nextAssignments).filter((id) => nextAssignments[id]?.length);
        setMenuFormCategoryProducts(nextAssignments);
        setMenuFormProductIds([...new Set(Object.values(nextAssignments).flat())]);
        setMenuFormCategoryIds(nextCategoryIds);
        setMenuCategoryNames([...new Set(menuProductGroups.filter((item) => item.categoryIds.some((id) => nextAssignments[String(id)]?.length)).map((item) => item.rootCategory))]);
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
        if (!showMenuManagement || !storeId) return;
        Promise.all([modifierGroupsApi.list(store?.uuid || storeId), modifiersApi.list(store?.uuid || storeId)])
            .then(([rows, modifiers]) => {
                setModifierGroups((Array.isArray(rows) ? rows : []).map((row) => ({ id: row.id, name: row.jsonData?.name || "", kind: row.jsonData?.kind || "Modifier", selection: row.jsonData?.selection || "Select multiple", options: row.jsonData?.options || [], assignedItemIds: row.jsonData?.product_ids || [], categoryIds: row.jsonData?.category_ids || [], isAvailable: row.jsonData?.is_available !== false, inactive: Boolean(row.isDeleted ?? row.is_deleted) })));
                setMenuModifiers(Array.isArray(modifiers) ? modifiers : []);
            })
            .catch((error) => setLoadError(error.message || "Could not load modifier groups and modifiers."));
    }, [showMenuManagement, storeId, store?.uuid]);

    // =========================================================
    // LOAD PRODUCTS FROM API
    // =========================================================

    const loadProducts = async () => {
        const requestId = ++catalogRequestId.current;
        if (showMenuManagement) setMenuFullCategoryRows([]);
        if (!storeId) {
            setProducts([]);
            setLoadError("Store ID is required to load products.");
            return;
        }

        try {
            setLoading(true);

            setLoadError("");
            const [response, categoryRows, tagRows] = await Promise.all([
                pendingStoreRead(`store-products:${storeId}:${showMenuManagement ? "menu" : "all"}`, () => showMenuManagement
                    ? pendingStoreRead(`menu-catalog:${storeId}`, () => menusApi.menuCatalog(storeId)).catch(() => productsApi.getCatalog(storeId))
                    : productsApi.getAllCatalog(storeId)),
                showMenuManagement ? Promise.resolve([]) : getStoreCategories(storeId).catch(() => []),
                showMenuManagement ? Promise.resolve([]) : getStoreTags(storeId).catch(() => []),
            ]);

            const catalog = normalizeCatalog(
                response,
                showMenuManagement ? response?.categories : categoryRows,
                showMenuManagement ? response?.tags : tagRows,
            );

            let loadedProducts = catalog.products || [];
            if (showMenuManagement && loadedProducts.length === 0) {
                for (const lookup of [() => productsApi.getCatalog(storeId), () => menusApi.menuTemplate(storeId)]) {
                    const fallbackCatalog = await lookup().catch(() => null);
                    if (!fallbackCatalog) continue;
                    loadedProducts = normalizeCatalog(fallbackCatalog).products;
                    if (loadedProducts.length) break;
                }
            }
            if (showMenuManagement && loadedProducts.length === 0) {
                throw new Error(`No products are available for this store. Add a product in Products, then reopen the menu.`);
            }
            if (!showMenuManagement) baseCatalogProducts.current = loadedProducts;
            if (requestId !== catalogRequestId.current) return;
            if (showMenuManagement) setMenuFullCategoryRows(catalog.categories || []);
            setProducts(loadedProducts);

        } catch (error) {
            console.error(
                "Failed to load products:",
                error
            );

            if (requestId !== catalogRequestId.current) return;
            setProducts([]);

            setLoadError(
                error?.message ||
                "Failed to load products."
            );
        } finally {
            if (requestId === catalogRequestId.current) setLoading(false);
        }
    };

    // =========================================================
    // INITIAL PRODUCT LOAD
    // =========================================================

    useEffect(() => {
        loadProducts();
    }, [storeId, showMenuManagement]);

    useEffect(() => {
        const term = submittedSearch.trim();
        if (!storeId || showMenuManagement) return undefined;
        if (!term) {
            setProducts(baseCatalogProducts.current);
            return undefined;
        }

        let active = true;
        const controller = new AbortController();
        const requestId = ++catalogRequestId.current;
        const runSearch = async () => {
            setLoading(true);
            setLoadError("");
            try {
                const response = await productsApi.getAllCatalog(storeId, { search: term, signal: controller.signal });
                if (!active || requestId !== catalogRequestId.current) return;
                setProducts(normalizeCatalog(response).products);
            } catch (error) {
                if (active && error?.name !== "AbortError") {
                    setLoadError(error?.message || "Unable to search products.");
                }
            } finally {
                if (active && requestId === catalogRequestId.current) setLoading(false);
            }
        };
        runSearch();

        return () => {
            active = false;
            controller.abort();
        };
    }, [submittedSearch, storeId, showMenuManagement]);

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

            const matchesTag =
                !tag || searchableProducts.some((item) => Array.isArray(item.tags) && item.tags.includes(tag));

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
                matchesTag &&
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
        tag,
        menuDiet,
        type,
        stockStatus,
        currentMenuSelections,
        menuEditMode,
        showMenuManagement,
    ]);

    const savedMenuPlatforms = useMemo(() => [...new Set(
        savedMenuRecords.map((menu) => String(menu.platform || "").trim()).filter(Boolean)
    )].sort((a, b) => a.localeCompare(b)), [savedMenuRecords]);
    const savedMenuStatuses = useMemo(() => [...new Set(
        savedMenuRecords.map(getSavedMenuStatus)
    )].sort((a, b) => a.localeCompare(b)), [savedMenuRecords]);

    const filteredSavedMenus = useMemo(() => {
        const query = savedMenuSearch.trim().toLowerCase();
        return savedMenuRecords.filter((menu) => {
            const name = menu.menu_name || menu.menuName || "";
            const description = menu.menu_description ?? menu.menuDescription ?? "";
            const platform = menu.platform || "";
            const matchesSearch = !query || `${name} ${description} ${platform}`.toLowerCase().includes(query);
            return matchesSearch && (!savedMenuPlatform || platform === savedMenuPlatform)
                && (!savedMenuStatus || getSavedMenuStatus(menu) === savedMenuStatus);
        });
    }, [savedMenuRecords, savedMenuSearch, savedMenuPlatform, savedMenuStatus]);

    const savedMenuTotalPages = Math.ceil(filteredSavedMenus.length / savedMenuPageSize);
    const paginatedSavedMenus = useMemo(() => {
        const start = (savedMenuPage - 1) * savedMenuPageSize;
        return filteredSavedMenus.slice(start, start + savedMenuPageSize);
    }, [filteredSavedMenus, savedMenuPage, savedMenuPageSize]);

    useEffect(() => {
        setSavedMenuPage((page) => Math.min(page, Math.max(1, savedMenuTotalPages)));
    }, [savedMenuTotalPages]);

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
        setSubmittedSearch("");
        setCategory("");
        setTag("");
        setMenuDiet("");
        setType("");
        setStockStatus("");
        setCurrentPage(1);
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
                    ? "-"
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
                        {value || "-"}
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
                    return "-";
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
        merchantId={merchantId || store?.merchantId || store?.merchant_id || store?.merchant?.id}
        storeId={storeId}
        products={products}
        startMode={productManagerMode}
        onSaved={loadProducts}
        onClose={() => setShowProductManager(false)}
    />;

    if (actionProduct) return <ProductManager
        key={`${storeId || "no-store"}-${actionProduct.id}-${productAction}`}
        merchantId={merchantId || store?.merchantId || store?.merchant_id || store?.merchant?.id}
        storeId={storeId}
        products={products}
        initialProduct={actionProduct}
        initialAction={productAction}
        onSaved={loadProducts}
        onClose={() => setActionProduct(null)}
    />;

    if (showMenuManagement && showMenuTypeForm) {
        return <div className="products-page restaurant-menu-create-page">
            {loadError && <div className="products-sync-message error" role="alert">{loadError}</div>}
            <div className="restaurant-menu-create-card">
                <header className="restaurant-menu-create-heading">
                    <div className="restaurant-menu-create-title"><div><h1>{editingChannelId ? `Edit ${restaurantMenuChannels.find((channel) => channel.id === editingChannelId)?.label || "Menu"} Menu` : editingSavedMenuId || editingMenuName ? "Edit Menu" : "Create Menu"}</h1><p>Configure details, select categories and items.</p></div></div>
                    <BackButton onClick={closeMenuForm}>Back to Menus</BackButton>
                </header>
                <form onSubmit={saveMenuType}>
                    {menuFormError && <p className="restaurant-menu-form-error" role="alert">{menuFormError}</p>}
                    <section className="restaurant-menu-information">
                        <div className="restaurant-menu-create-fields">
                            <label>Menu name <b>*</b><input autoFocus required value={menuTypeName} onChange={(event) => { setMenuTypeName(event.target.value); setMenuFormError(""); }} placeholder="Enter menu name" maxLength={60} /></label>
                            <label className="restaurant-menu-description-field">Description<textarea value={menuDescription} onChange={(event) => setMenuDescription(event.target.value)} placeholder="Add a short description" maxLength={240} /></label>
                            <div className="restaurant-menu-target-field"><span className="restaurant-menu-field-label">Show this menu on <b>*</b></span><details className="restaurant-menu-target-picker"><summary>{menuTargetChannels.length ? `${menuTargetChannels.length} destination${menuTargetChannels.length === 1 ? "" : "s"} selected` : "Select destinations"}</summary><div>{menuTargetOptions.map((option) => <label key={option.id}><input type="checkbox" checked={menuTargetChannels.includes(option.id)} disabled={Boolean(editingSavedMenuId)} onChange={(event) => setMenuTargetChannels((current) => event.target.checked ? [...current, option.id] : current.filter((item) => item !== option.id))} /><span>{option.label}</span></label>)}</div></details>{mappedDeviceTypes.length > 0 && <small>Mapped device types: {mappedDeviceTypes.join(", ")}</small>}</div>
                        </div>
                    </section>
                    <section className="restaurant-menu-create-products" aria-label="Choose menu categories and products">
                            <header className="restaurant-menu-items-heading"><div><div><h3>Categories &amp; Items</h3><p>Choose categories and products to include in this menu.</p></div></div><div><button type="button" onClick={() => { const available = menuProductGroups.filter((group) => group.products.length); const assignments = Object.fromEntries(available.flatMap((group) => group.categoryIds.map((categoryId) => [String(categoryId), group.products.filter((product) => (group.productCategoryIds[String(product.id)] || []).includes(String(categoryId))).map((product) => String(product.id))]))); setMenuCategoryNames([...new Set(available.map((group) => group.rootCategory))]); setMenuFormCategoryIds(available.flatMap((group) => group.categoryIds.map(String))); setMenuFormCategoryProducts(assignments); setMenuFormProductIds([...new Set(Object.values(assignments).flat())]); }}>Select All</button><button type="button" className="restaurant-menu-clear-all" onClick={() => { setMenuCategoryNames([]); setMenuFormCategoryIds([]); setMenuFormCategoryProducts({}); setMenuFormProductIds([]); }}>Clear All</button></div></header>
                            {menuProductGroups.length ? <MenuProductPicker groups={menuProductGroups} selectedCategoryIds={menuFormCategoryIds} categoryProducts={menuFormCategoryProducts} onToggleProduct={setMenuProductGroupSelected} onToggleGroup={(key) => setExpandedMenuGroups((current) => ({ ...current, [key]: !(current[key] ?? false) }))} expandedGroups={expandedMenuGroups} availableModifierGroupsForProduct={availableModifierGroupsForProduct} productPrices={menuProductPrices} modifierPrices={menuModifierPrices} onProductPriceChange={(id, value) => setMenuProductPrices((current) => ({ ...current, [id]: value }))} onModifierPriceChange={(id, value) => setMenuModifierPrices((current) => ({ ...current, [id]: value }))} store={store} /> : <div className="restaurant-menu-create-products-empty" role="alert">{loading ? "Loading catalog products..." : loadError ? `Catalog error: ${loadError}` : `No products returned by /connector/api/v1/stores/${storeId}/catalog. Try reloading the page.`}</div>}
                    </section>
                    <div className="restaurant-menu-create-footer"><div className="restaurant-menu-create-summary"><strong>Status: {editingSavedMenuId && (savedMenuRecords.find((menu) => String(menu.id) === String(editingSavedMenuId))?.is_published ?? savedMenuRecords.find((menu) => String(menu.id) === String(editingSavedMenuId))?.isPublished) ? "Published" : "Draft"}</strong><span aria-hidden="true">{"\u00b7"}</span><strong>{selectedMenuCategoryCount} / {menuFormCategories.length} categories</strong><span aria-hidden="true">{"\u00b7"}</span><strong>{selectedMenuProductIds.length} / {totalMenuProductCount} items</strong><span aria-hidden="true">{"\u00b7"}</span><strong>{modifierGroups?.length || 0} modifiers</strong></div><div className="restaurant-menu-create-actions"><SecondaryButton onClick={closeMenuForm}>Cancel</SecondaryButton>{editingSavedMenuId && savedMenuRecords.find((menu) => String(menu.id) === String(editingSavedMenuId))?.platform !== "ORDEROUT" && <PrimaryButton onClick={(event) => saveMenuType(event, true)} disabled={savingMenu || !menuTypeName.trim() || !menuTargetChannels.length || menuCategoriesLoading}>{savingMenu ? "Publishing..." : "Publish"}</PrimaryButton>}<PrimaryButton type="submit" disabled={savingMenu || !menuTypeName.trim() || !menuTargetChannels.length || menuCategoriesLoading}>{savingMenu ? "Saving..." : editingSavedMenuId || editingChannelId || editingMenuName ? "Save Changes" : "Create Menu"}</PrimaryButton></div></div>
                </form>
            </div>
        </div>;
    }

    if (showMenuManagement && viewingSavedMenu) {
        const menu = viewingSavedMenu;
        const data = menu.menu_data || menu.menuData || {};
        const metaData = menu.meta_data || menu.metaData || {};
        const platform = menu.platform;
        const menuName = menu.menu_name || menu.menuName || "Menu";
        const selection = metaData.selection || data;
        const categories = Array.isArray(data.categories) ? data.categories : [];
        const isOrderOut = platform === "ORDEROUT";
        const itemRows = isOrderOut
            ? categories.flatMap((category) => (category.entities || []).filter((entity) => entity.type === "ITEM").map((item) => ({ item, category: category.name || category.title || "Not provided" })))
            : (Array.isArray(selection.items) ? selection.items : (selection.product_ids || []).map((id) => ({ id }))).map((item) => {
                const id = String(item.id ?? item.product_id ?? item.productId ?? item);
                const categoryNames = (selection.category_product_ids || {});
                const assignedCategories = Object.entries(categoryNames).filter(([, ids]) => Array.isArray(ids) && ids.map(String).includes(id)).map(([categoryId]) => menuFormCategories.find((category) => String(category.id) === String(categoryId))?.name).filter(Boolean);
                const catalogProduct = productGroups.flatMap(({ product, variants }) => [product, ...variants])
                    .find((product) => String(product.id) === id);
                return { item: typeof item === "object" ? item : { id }, category: assignedCategories.join(" / ") || catalogProduct?.category?.name || catalogProduct?.category || "Not provided", catalogProduct };
            });
        const destination = menuTargetLabel(platform, menuTargetOptions);
        const status = isOrderOut ? metaData.orderout_upload_error ? "Upload failed" : (menu.is_published ?? menu.isPublished) ? "Published" : metaData.orderout_menu_id ? "Uploaded draft" : "Upload pending" : (menu.is_published ?? menu.isPublished) ? "Published" : "Draft";
        const updatedAt = menu.updated_at || menu.updatedAt;
        return <div className="products-page employee-view-page order-detail-page restaurant-menu-view-page">
            <header className="employee-view-header order-detail-heading-row restaurant-menu-view-heading"><div><h1>{menuName}</h1><p>Menu details and included products.</p></div><div className="restaurant-menu-view-heading-actions"><span className={"restaurant-menu-list-status " + (status === "Published" ? "published" : "draft")}>{status}</span><BackButton onClick={() => setViewingSavedMenu(null)} /></div></header>
            <section className="employee-view-card order-detail-block restaurant-menu-view-card"><div className="employee-view-card-header"><span><i className="bi bi-journal-text" /></span><h2>Menu</h2></div><dl className="employee-view-grid"><div className="employee-view-field"><dt>Menu name</dt><dd>{menuName}</dd></div><div className="employee-view-field"><dt>Status</dt><dd>{status}</dd></div><div className="employee-view-field"><dt>Categories</dt><dd>{categories.length || (selection.category_ids || []).length}</dd></div><div className="employee-view-field"><dt>Show menu on</dt><dd>{destination}</dd></div><div className="employee-view-field"><dt>Last updated</dt><dd>{updatedAt ? new Date(updatedAt).toLocaleString() : "Not provided"}</dd></div><div className="employee-view-field"><dt>Description</dt><dd>{menu.menu_description || menu.menuDescription || "Not provided"}</dd></div></dl></section>
            <section className="restaurant-menu-view-card"><h2><i className="bi bi-box-seam" /> Products</h2><div className="restaurant-menu-view-table-wrap"><table className="restaurant-menu-view-table"><thead><tr><th>Product</th><th>Categories</th><th>Original price</th><th>Changed price</th></tr></thead><tbody>{itemRows.map(({ item, category, catalogProduct }) => { const id = String(item.id ?? item.product_id ?? item.productId ?? ""); const product = catalogProduct || productGroups.flatMap(({ product: entry, variants }) => [entry, ...variants]).find((entry) => String(entry.id) === id); const originalPrice = Number(product?.price ?? item.original_price ?? item.originalPrice ?? item.price) || 0; const changedPrice = Number(item.changed_price ?? item.changedPrice ?? item.menu_price ?? menuItemEdits["menu:" + menuName]?.[id]?.price ?? item.price ?? originalPrice) || 0; const currency = product?.currency || store?.currency; const currencySymbol = product?.currency_symbol || product?.currencySymbol || store?.currencySymbol; return <tr key={id}><td>{item.name || item.title || product?.name || "Product " + id}</td><td>{category}</td><td>{formatCurrency(originalPrice, currency, currencySymbol)}</td><td>{formatCurrency(changedPrice, currency, currencySymbol)}</td></tr>; })}{!itemRows.length && <tr><td colSpan="4" className="restaurant-menu-view-empty">No products in this menu.</td></tr>}</tbody></table></div></section>
            <div className="restaurant-menu-view-footer"><button type="button" className="restaurant-menu-header-save" onClick={() => { setViewingSavedMenu(null); beginEditSavedMenu(menu); }}>Edit Menu</button></div>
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
                            {showMenuManagement ? menuView === "modifiers" ? "Configure item options and choose which menu items can use them." : "Manage menu items for dine-in and online orders." : "Create and manage this store's products and inventory."}
                        </p>
                    </div>
                </div>
                <div className="products-header-actions">
                    {showMenuManagement && menuView === "items" && (
                        <PrimaryButton
                            onClick={beginCreateSavedMenu}
                        >
                            <i className="bi bi-plus-lg" />
                            Create Menu
                        </PrimaryButton>
                    )}
                    {!showMenuManagement && <PrimaryButton onClick={() => { setProductManagerMode("form"); setShowProductManager(true); }}><i className="bi bi-plus-lg" /> Add product</PrimaryButton>}
                    {showMenuManagement && menuView === "modifiers" && <PrimaryButton onClick={createModifierGroup} disabled={Boolean(editingModifierId)}><i className="bi bi-plus-lg" /> Create Add-on/Modifier</PrimaryButton>}
                </div>
            </div>

            {menuSaveNotice && (
                <div className="products-sync-message success" role="status">
                    <i className="bi bi-check-circle" />
                    <span>{menuSaveNotice}</span>
                    <button type="button" onClick={() => setMenuSaveNotice("")} aria-label="Close success message"><i className="bi bi-x" /></button>
                </div>
            )}
            {loadError && (
                <div className="products-sync-message error" role="alert">
                    <i className="bi bi-exclamation-circle" />
                    <span>{loadError}</span>
                    <button type="button" onClick={() => setLoadError("")} aria-label="Close">
                        <i className="bi bi-x" />
                    </button>
                </div>
            )}


            {showMenuManagement && menuView === "items" && (
                <section className="restaurant-menu-panel" aria-label="Restaurant menu channel">
                    {savedMenuRecords.length > 0 ? <>
                      <FiltersBar
                        className="products-toolbar restaurant-menu-list-filters"
                        searchValue={savedMenuSearch}
                        onSearchChange={(value) => { setSavedMenuSearch(value); setSavedMenuPage(1); }}
                        searchPlaceholder="Search menus, descriptions..."
                        searchAriaLabel="Search menus and descriptions"
                        filters={[{
                          key: "platform",
                          label: "Filter by destination",
                          value: savedMenuPlatform,
                          onChange: (value) => { setSavedMenuPlatform(value); setSavedMenuPage(1); },
                          options: [
                            { label: "All Destinations", value: "" },
                            ...savedMenuPlatforms.map((platform) => ({
                              label: menuTargetLabel(platform, menuTargetOptions),
                              value: platform,
                            })),
                          ],
                        }, {
                          key: "status",
                          label: "Filter by status",
                          value: savedMenuStatus,
                          onChange: (value) => { setSavedMenuStatus(value); setSavedMenuPage(1); },
                          options: [
                            { label: "All Statuses", value: "" },
                            ...savedMenuStatuses.map((status) => ({ label: status, value: status })),
                          ],
                        }]}
                        onClear={() => { setSavedMenuSearch(""); setSavedMenuPlatform(""); setSavedMenuStatus(""); setSavedMenuPage(1); }}
                        clearLabel="Reset"
                      />
                      {filteredSavedMenus.length > 0 ? <>
                      <div className="restaurant-menu-list-wrap"><table className="restaurant-menu-list-table"><colgroup><col /><col /><col /><col /><col /><col /><col /><col /><col /></colgroup><thead><tr><th>Menu Name</th><th>Description</th><th>Categories</th><th>Products</th><th>Modifiers</th><th>Show Menu On</th><th>Last Updated</th><th>Status</th><th>Actions</th></tr></thead><tbody>{paginatedSavedMenus.map((menu) => {
                        const data = menu.menu_data || menu.menuData || {};
                        const metaData = menu.meta_data || menu.metaData || {};
                        const platform = menu.platform;
                        const menuName = menu.menu_name || menu.menuName;
                        const menuDescription = menu.menu_description ?? menu.menuDescription;
                        const isPublished = menu.is_published ?? menu.isPublished;
                        const menuId = menu.id;
                        const selection = metaData.selection || data;
                        const categoryCount = platform === "ORDEROUT" ? (data.categories || []).length : (selection.category_ids || []).length;
                        const productCount = platform === "ORDEROUT" ? (data.categories || []).reduce((count, category) => count + (category.entities || []).length, 0) : (selection.product_ids || []).length;
                        const modifierCount = platform === "ORDEROUT" ? (data.items || []).filter((item) => String(item.id).startsWith("modifier-")).length : (selection.modifiers || []).length;
                        const destination = menuTargetLabel(platform, menuTargetOptions);

                        const isInactive = menu.is_deleted ?? menu.isDeleted;
                        const status = getSavedMenuStatus(menu);
                        const updatedAt = menu.updated_at || menu.updatedAt ? new Date(menu.updated_at || menu.updatedAt) : null;
                        return <tr key={menuId} className="restaurant-menu-list-row">
                            <td><span>{menuName}</span></td>
                            <td>{menuDescription || "-"}</td><td>{categoryCount}</td><td>{productCount}</td><td>{modifierCount}</td>
                            <td><div className="restaurant-menu-list-destinations"><span>{destination}</span></div></td>
                            <td className="restaurant-menu-last-updated">{updatedAt && !Number.isNaN(updatedAt.getTime()) ? <><span>{updatedAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span><small>{updatedAt.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })}</small></> : "-"}</td>
                            <td><StatusBadge status={isPublished && !isInactive ? "Active" : "Inactive"} className={`restaurant-menu-list-status ${isInactive ? "archived" : isPublished ? "published" : "draft"}`} >{status}</StatusBadge></td>
                            <td><div className="restaurant-menu-row-actions">
                                {isInactive ? <button type="button" disabled={Boolean(reactivatingMenuId)} onClick={() => reactivateSavedMenu(menuId)} aria-label={"Reactivate " + menuName + " " + destination + " menu"}>
                                    <i className="bi bi-arrow-counterclockwise" aria-hidden="true" /> {reactivatingMenuId === menuId ? "Reactivating..." : "Reactivate"}
                                </button> : <>
                                    <ListActions onEdit={() => beginEditSavedMenu(menu)} onDelete={() => requestRemoveSavedMenu(menu)} editLabel={"Edit " + menuName + " " + destination + " menu"} deleteLabel={"Deactivate " + menuName + " " + destination + " menu"} />
                                    <button type="button" disabled={Boolean(publishingMenuId) || isPublished} onClick={() => publishSavedMenu(menuId)}>
                                        {publishingMenuId === menuId ? "Publishing..." : isPublished ? "Active" : "Publish"}
                                    </button>
                                </>}
                            </div></td>
                        </tr>;
                    })}</tbody></table></div>
                      <div className="products-pagination restaurant-menu-list-pagination">
                        <Pagination
                          currentPage={savedMenuPage}
                          totalPages={savedMenuTotalPages}
                          totalItems={filteredSavedMenus.length}
                          pageSize={savedMenuPageSize}
                          itemLabel="menus"
                          showWhenEmpty
                          onPageChange={setSavedMenuPage}
                          onPageSizeChange={(size) => { setSavedMenuPageSize(size); setSavedMenuPage(1); }}
                        />
                      </div>
                      </> : <div className="restaurant-menu-list-empty restaurant-menu-filter-empty"><i className="bi bi-search" /><h2>No matching menus</h2><p>Try changing the search or destination filter.</p></div>}
                    </> : <div className="restaurant-menu-list-empty"><i className="bi bi-journal-plus" /><h2>No menus created yet</h2><p>Create a menu to choose its categories, products, and destinations.</p></div>}

                </section>
            )}

            {showMenuManagement && menuView === "modifiers" && (
                <section className="restaurant-modifier-screen">
                    {!currentModifierGroups ? <div className="restaurant-modifier-loading">Loading menu items...</div> : <>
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
                            <thead><tr><th>Group Name</th><th>Type</th><th>Selection</th><th>Options</th><th>Categories</th><th>Menu Items</th><th>Available</th><th>Actions</th></tr></thead>
                            <tbody>{filteredModifierGroups.slice((modifierPage - 1) * modifierPageSize, modifierPage * modifierPageSize).map((group) => (
                                <tr key={group.id}>
                                    {editingModifierId === group.id ? <>
                                        <td><input aria-label="Group name" value={group.name} onChange={(event) => updateModifierDraft(group.id, { name: event.target.value })} /></td>
                                        <td><select aria-label="Group type" value={group.kind} onChange={(event) => updateModifierDraft(group.id, { kind: event.target.value })}><option>Add-on</option><option>Add-ons</option><option>Modifier</option></select></td>
                                        <td><select aria-label="Customer selection" value={group.selection} onChange={(event) => updateModifierDraft(group.id, { selection: event.target.value })}><option>Select one</option><option>Select multiple</option></select></td>
                                        <td><input aria-label="Options, separated by commas" value={group.options.join(", ")} placeholder="Option (+?2.00), Option" onChange={(event) => updateModifierDraft(group.id, { options: event.target.value.split(",").map((option) => option.trim()).filter(Boolean) })} /></td>
                                        <td><details className="restaurant-modifier-assignment"><summary>{(group.categoryIds || []).length} categories</summary><div className="restaurant-modifier-item-list">{menuFormCategories.map((category) => { const id = String(category.id); const selected = (group.categoryIds || []).map(String).includes(id); return <label key={id}><input type="checkbox" checked={selected} onChange={() => updateModifierDraft(group.id, { categoryIds: selected ? group.categoryIds.filter((value) => String(value) !== id) : [...(group.categoryIds || []), id] })} /><span>{category.name}</span></label>; })}</div></details></td>
                                        <td><details className="restaurant-modifier-assignment"><summary>{group.assignedItemIds.length} assigned</summary><div className="restaurant-modifier-item-list">{productGroups.map(({ product }) => { const id = String(product.id); const checked = group.assignedItemIds.includes(id); return <label key={id}><input type="checkbox" checked={checked} onChange={() => updateModifierDraft(group.id, { assignedItemIds: checked ? group.assignedItemIds.filter((itemId) => itemId !== id) : [...group.assignedItemIds, id] })} /><span>{product.name}</span><small>{product.category || "Uncategorized"}</small></label>; })}</div></details></td>
                                        <td><input type="checkbox" aria-label={`${group.name} available`} checked={group.isAvailable !== false} onChange={(event) => updateModifierDraft(group.id, { isAvailable: event.target.checked })} /></td>
                                    </> : <>
                                        <td>{group.name}</td><td>{group.kind}</td><td>{group.selection}</td><td>{group.options.join(", ") || "-"}</td>
                                        <td>{(group.categoryIds || []).map((id) => menuFormCategories.find((category) => String(category.id) === String(id))?.name).filter(Boolean).join(", ") || "None"}</td>
                                        <td>{group.assignedItemIds.map((id) => productGroups.find(({ product }) => String(product.id) === id)?.product.name).filter(Boolean).join(", ") || "None"}</td>
                                        <td>{group.inactive ? "Inactive" : group.isAvailable === false ? "No" : "Yes"}</td>
                                    </>}
                                    <td><ListActions
                                        onEdit={editingModifierId === group.id || group.inactive ? undefined : () => beginModifierEdit(group.id)}
                                        onDelete={group.inactive ? undefined : async () => { try { await modifierGroupsApi.remove(store?.uuid || storeId, group.id); setModifierGroups((groups) => groups.map((item) => item.id === group.id ? { ...item, inactive: true } : item)); } catch (error) { setLoadError(error.message || "Could not deactivate modifier group."); return; } try { await syncSavedMenus(); } catch (error) { setLoadError(`Modifier group deactivated, but menu sync failed: ${error.message}`); } }}
                                        onActivate={group.inactive ? async () => { try { await modifierGroupsApi.reactivate(store?.uuid || storeId, group.id); setModifierGroups((groups) => groups.map((item) => item.id === group.id ? { ...item, inactive: false } : item)); } catch (error) { setLoadError(error.message || "Could not reactivate modifier group."); } } : undefined}
                                        activateLabel={`Reactivate ${group.name}`}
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
                        {editingModifierId && <div className="restaurant-modifier-bottom-actions"><SecondaryButton onClick={cancelModifierEdit}>Cancel</SecondaryButton><PrimaryButton onClick={saveModifierEdit}><i className="bi bi-check2" /> Save</PrimaryButton></div>}
                        {false && <div className="restaurant-modifier-list">
                            {modifierGroups.map((group) => (
                                <article className="restaurant-modifier-card" key={group.id}>
                                    <div className="restaurant-modifier-fields">
                                        <label>Group name<input value={group.name} onChange={(event) => setModifierGroups((groups) => groups.map((item) => item.id === group.id ? { ...item, name: event.target.value } : item))} /></label>
                                        <label>Type<select value={group.kind} onChange={(event) => setModifierGroups((groups) => groups.map((item) => item.id === group.id ? { ...item, kind: event.target.value } : item))}><option>Add-ons</option><option>Modifier</option></select></label>
                                        <label>Customer selection<select value={group.selection} onChange={(event) => setModifierGroups((groups) => groups.map((item) => item.id === group.id ? { ...item, selection: event.target.value } : item))}><option>Select one</option><option>Select multiple</option></select></label>
                                    </div>
                                    <label className="restaurant-modifier-options">Options <span>Separate options with commas. Include a price for paid add-ons.</span>
                                        <input value={group.options.join(", ")} placeholder="For example: Extra cheese (+?2.00), Olives (+?1.00)" onChange={(event) => setModifierGroups((groups) => groups.map((item) => item.id === group.id ? { ...item, options: event.target.value.split(",").map((option) => option.trim()).filter(Boolean) } : item))} />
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
                onSearchSubmit={(value) => {
                    setSubmittedSearch(String(value || "").trim());
                    setCurrentPage(1);
                }}
                searchPlaceholder={showMenuManagement ? "Search menu items, category..." : "Search products, SKU, category, then press Enter..."}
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
                        key: "tag",
                        label: "Filter products by tag",
                        value: tag,
                        onChange: (value) => {
                            setTag(value);
                            setCurrentPage(1);
                        },
                        options: [
                            { label: "All Tags", value: "" },
                            ...availableTags.map((item) => ({ label: item, value: item })),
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
                                        const categoryName = product.category || product.categoryName || product.category_name || "-";
                                        const subcategoryName = product.subcategory || product.subCategory || product.sub_category || product.subcategoryName || product.subcategory_name || "-";
                                        const taxonomyId = product.categoryId ?? product.category_id ?? product.wordpressCategoryId;
                                        const categoryPath = getTaxonomyPath(activeMenuTaxonomyRows, taxonomyId);
                                        if (!categoryPath.length && categoryName !== "-") categoryPath.push({ id: categoryName, name: categoryName });
                                        if (categoryPath.length && subcategoryName !== "-" && categoryPath[categoryPath.length - 1]?.name !== subcategoryName) categoryPath.push({ id: subcategoryName, name: subcategoryName });
                                        const previousProduct = rowIndex > 0 ? paginatedProducts[rowIndex - 1]?.product : null;
                                        const previousId = previousProduct?.categoryId ?? previousProduct?.category_id ?? previousProduct?.wordpressCategoryId;
                                        const previousPath = getTaxonomyPath(activeMenuTaxonomyRows, previousId);
                                        if (!previousPath.length && previousProduct?.category) previousPath.push({ id: previousProduct.category, name: previousProduct.category });
                                        const currentIds = categoryPath.map((item) => String(item.id ?? item.wordpressId ?? item.wordpress_id ?? item.slug ?? item.name));
                                        const previousIds = previousPath.map((item) => String(item.id ?? item.wordpressId ?? item.wordpress_id ?? item.slug ?? item.name));
                                        const newPathRows = categoryPath.filter((item, depth) => previousIds[depth] !== currentIds[depth]);
                                        return <Fragment key={product.id}>{newPathRows.map((item) => { const depth = categoryPath.indexOf(item); return <tr key={`tree-${item.id ?? item.name}`} className={`restaurant-menu-tree-category depth-${depth}`}><td colSpan={menuEditMode ? 2 : 1}><span className="restaurant-menu-tree-marker">{"-".repeat(depth)}</span>{item.name || item.title}</td><td colSpan={menuEditMode ? (isDigitalMenuChannel ? 4 : 3) : 3} /></tr>; })}<tr className={`restaurant-menu-tree-product depth-${categoryPath.length}`}>
                                            {menuEditMode && <td className="restaurant-menu-select-cell"><input type="checkbox" checked={Boolean(currentMenuSelections[String(product.id)])} onChange={(event) => updateMenuSelection(product, event.target.checked)} aria-label={`Include ${product.name} in ${menuChannel === "menu" ? selectedMenuType : menuChannel} menu`} /></td>}
                                            <td><div className="restaurant-menu-item"><strong>{product.name}</strong>{product.tags?.some((tag) => getMenuDietType({ tags: [tag] })) && <small>{product.tags.filter((tag) => getMenuDietType({ tags: [tag] })).map((tag, index) => {
                                                const dietType = getMenuDietType({ tags: [tag] });
                                                return <span key={`${tag}-${index}`}>{index > 0 && " / "}<span className={dietType ? `restaurant-menu-diet-tag ${dietType}` : undefined}>{tag}</span></span>;
                                            })}</small>}</div></td>
                                            <td>{menuEditMode ? <div className="restaurant-menu-price-editor"><small className="restaurant-menu-original-price">Original price: {formatCurrency(sourcePrice, product.currency || store?.currency, product.currency_symbol || product.currencySymbol || store?.currencySymbol)}</small><label className="restaurant-menu-input"><span>{product.currency_symbol || product.currencySymbol || store?.currencySymbol || "?"}</span><MoneyInput aria-label={`Edited ${activeMenuLabel} price for ${product.name}`} min="0" step="0.01" value={price} onChange={(event) => updateMenuItem(product, "price", event.target.value)} /></label></div> : formatCurrency(price, product.currency || store?.currency, product.currency_symbol || product.currencySymbol || store?.currencySymbol)}</td>
                                            <td>{menuEditMode ? <input className="restaurant-menu-quantity" aria-label={`${activeMenuLabel} quantity for ${product.name}`} type="number" min="0" value={quantity} onChange={(event) => updateMenuItem(product, "quantity", event.target.value)} /> : quantity}</td>
                                            <td><StatusBadge status={available ? "Available" : "Unavailable"} /></td>
                                            {isDigitalMenuChannel && menuEditMode && <td><button type="button" className={`restaurant-menu-toggle ${available ? "on" : "off"}`} role="switch" aria-checked={available} aria-label={`${available ? "Disable" : "Enable"} ${activeMenuLabel} availability for ${product.name}`} onClick={() => updateMenuItem(product, "available", !available)}><span /></button></td>}
                                        </tr></Fragment>;
                                    })() : (
                                        <ProductGroupRows
                                            key={product.id}
                                            product={product}
                                            variants={variants}
                                            currency={product.currency || store?.currency}
                                            currencySymbol={product.currency_symbol || product.currencySymbol || store?.currencySymbol}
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
                <SecondaryButton onClick={cancelMenuEdit}>Cancel</SecondaryButton>
                <PrimaryButton onClick={saveMenuEdit}>Save</PrimaryButton>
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
                        : ""
                }
                secondaryCode={(() => {
                    const productId = selectedProduct?.id ?? selectedProduct?.product_id ?? selectedProduct?.productId ?? "";
                    return String(productId).trim()
                        ? { label: "Product ID", value: productId }
                        : null;
                })()}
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
                                       ? formatCurrency(String(selectedProduct.price).replace(/^[^\d-]+/, ""), selectedProduct.currency || store?.currency, selectedProduct.currency_symbol || selectedProduct.currencySymbol || store?.currencySymbol)
                                      : "-"),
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
                                  value: selectedProduct.brand || "-",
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
                                          : "-",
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

            <DeleteConfirmationDialog
                isOpen={Boolean(savedMenuDeleteTarget)}
                title="Delete menu?"
                message={savedMenuDeleteTarget
                    ? `Delete “${savedMenuDeleteTarget.menu_name || savedMenuDeleteTarget.menuName || "this menu"}” from ${menuTargetLabel(savedMenuDeleteTarget.platform, menuTargetOptions)}?`
                    : ""}
                busy={deletingSavedMenu}
                busyLabel="Deleting…"
                error={savedMenuDeleteError}
                onCancel={() => {
                    if (deletingSavedMenu) return;
                    setSavedMenuDeleteTarget(null);
                    setSavedMenuDeleteError("");
                }}
                onConfirm={removeSavedMenu}
            />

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
    }).filter(Boolean).join(" / ");
}

function getProductImageSource(image) {
    if (typeof image === "string") return image;
    if (image && typeof image === "object") {
        return image.url || image.src || image.thumbnail || image.thumbnailUrl || "";
    }
    return "";
}

function formatUpdatedAt(value) {
    if (!value) return "-";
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
        formatVariantAttributes(variant.attributes) ||
        (variant.price !== "" && variant.price != null)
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
    const availableIds = new Set(products.map((product) => String(product.id)));
    const parents = products.filter((product) => product.id !== null && product.id !== undefined && String(product.id) !== "" && (!product.parentId || !availableIds.has(String(product.parentId))));
    const variantsByParent = new Map();
    const productsById = new Map();

    products.forEach((product) => {
        if (product.id) productsById.set(String(product.id), product);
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

    products.filter((product) => product.parentId && product.id !== null && product.id !== undefined).forEach((variant) => attach(variant.parentId, variant));
    parents.forEach((parent) => {
        (Array.isArray(parent.variations) ? parent.variations : []).forEach((variant) => {
            const normalized = normalizeProduct(variant);
            if (!hasVariantDetails(normalized)) return;
            const optionNames = (Array.isArray(variant?.attributes) ? variant.attributes : [])
                .map((attribute) => typeof attribute === "object" ? attribute?.option ?? attribute?.value : attribute)
                .filter(Boolean);
            if (!normalized.name) normalized.name = [parent.name, optionNames.join(" / ") || variant?.sku || "Variation"].filter(Boolean).join(" - ");
            if (normalized.price === "" || normalized.price == null) normalized.price = variant?.sale_price || variant?.regular_price || variant?.price || "";
            if (!normalized.id) return;
            attach(parent.id, normalized);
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
    return `${minimumLabel}-${formatCurrency(maximum, currency, currencySymbol)}`;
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
        const suffix = child.slice(parent.length).replace(/^\s*[-\p{Sc}:]?\s*/u, "").trim();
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
    const productImageSource = getProductImageSource(product.image);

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
                                "-"}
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
                        "-"}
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
                                    : "-")}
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
                        : "-")}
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
                            -
                        </span>
                    )}

                </div>

            </td>

            {onEdit && <td className="product-actions-cell">
                <ListActions
                    onView={() => onClick?.()}
                    onEdit={() => onEdit(product)}
                    onDelete={() => onDelete?.(product)}
                    viewLabel={`View ${product.name || "product"}`}
                    editLabel={`Edit ${product.name || "product"}`}
                    deleteLabel={`Delete ${product.name || "product"}`}
                />
            </td>}

        </tr>
    );
}









