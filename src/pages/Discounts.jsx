import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { api, pendingStoreRead } from "../api/http";
import { useAuth } from "../auth/AuthContext";
import FilterDropdown from "../components/FilterDropdown";
import Pagination from "../components/Pagination";
import DeleteConfirmationDialog from "../components/DeleteConfirmationDialog";
import ListActions from "../components/ListActions";
import { BackButton, PrimaryButton, SecondaryButton } from "../components/Buttons";
import StatusBadge from "../components/StatusBadge";
import { CalendarField } from "../components/CustomDateRange";
import MoneyInput from "../components/MoneyInput";
import { formatMoneyInputValue } from "../utils/moneyInput";
import { buildDiscountPayload, catalogProductId, catalogProductIds, catalogProductNames, storedProductId, validateDiscountForm } from "./discountForm";
import { normalizeCatalog, normalizeProduct, productsApi } from "../api/products";
import { formatCurrency } from "../utils/currency";
import "../styles/coupons.css";
import "../styles/discounts.css";

const TYPES = [
  { id: "all", label: "All discounts", icon: "bi-grid" },
  { id: "auto", label: "Auto Discount", icon: "bi-lightning-charge" },
  { id: "mix_match", label: "Mix 'n Match", icon: "bi-intersect" },
  { id: "multipack", label: "Multipack", icon: "bi-boxes" },
];

const emptyForm = (type = "auto") => ({
  type,
  code: "",
  discount_type: type === "mix_match" ? "percent" : type === "multipack" ? "price" : "percent",
  amount: "",
  product: "",
  discounted_products: "",
  auto_apply: false,
  qty: "",
  usage_limit: "",
  minimum_amount: "",
  maximum_amount: "",
  min_qty: "",
  max_qty: "",
  date_starts: "",
  date_expires: "",
});

const typeOptions = {
  auto: [
    ["percent", "Percentage discount"],
    ["fixed_cart", "Fixed cart discount"],
  ],
  mix_match: [
    ["percent", "Percentage discount"],
    ["fixed_item", "Fixed item discount"],
  ],
  multipack: [
    ["percent", "Percentage discount"],
    ["price", "Fixed discount"],
  ],
};
const orderLevelDiscountOptions = [
  ["percent", "Percentage discount"],
  ["fixed_cart", "Fixed order discount"],
];

function isRestaurantStore(store = {}) {
  const candidates = [store.storeTypeName, store.store_type_name, store.storeTypeCode, store.store_type_code,
    store.type?.name, store.type?.code, store.storeType?.name, store.storeType?.code,
    typeof store.storeType === "string" ? store.storeType : "", typeof store.type === "string" ? store.type : ""];
  return candidates.some((value) => /\brestaurants?\b/i.test(String(value || "").replace(/[_-]+/g, " ")));
}

const typeLabel = (value) => TYPES.find((type) => type.id === value)?.label || "Discount";
const discountStatus = (discount) => {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  if (discount.date_starts && discount.date_starts > today) return "Scheduled";
  if (discount.date_expires && discount.date_expires < today) return "Expired";
  return "Active";
};
const amountLabel = (discount, currency, currencySymbol) => {
  if (discount.discount_type === "percent") return `${discount.amount}%`;
  return formatCurrency(discount.amount, currency, currencySymbol);
};
const inputDate = value => {
  const text = String(value ?? "").slice(0, 10);
  const match = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : text;
};
const todayIso = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};
const formatSystemDate = (value) => {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
};
// Read and manage PCH's saved discount records through the app API. WooCommerce
// changes are imported only by the explicit connector sync action below.
const storeDiscountsPath = (storeId, merchantSession) =>
  `/api/v1/stores/${encodeURIComponent(storeId)}/${merchantSession ? "merchant/" : ""}discounts`;

function DiscountProductPicker({ products, storeId, value, onChange, onProductFound, multiple = false, clearable = false, disabled }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const root = useRef(null);
  const ids = String(value || "").split(",").map(id => id.trim()).filter(Boolean);
  const productId = product => catalogProductId(product);
  const productName = product => String(product?.name || "Unnamed product");
  const selected = products.filter(product => ids.some(id => catalogProductIds(product).includes(id)));
  const selectedNames = ids.map(id => productName(selected.find(product => catalogProductIds(product).includes(id)) || { name: id })).join(", ");
  const available = query.trim() ? matches : products;
  useEffect(() => { setMatches([]); setSearchError(""); }, [storeId]);
  useEffect(() => {
    if (!open || !storeId || !query.trim()) { setLoading(false); setSearchError(""); return undefined; }
    let active = true;
    setLoading(true);
    setSearchError("");
    const timer = setTimeout(() => {
      api.get(`/api/v1/store/${encodeURIComponent(storeId)}/dynamic-pricing/products?search=${encodeURIComponent(query.trim())}`)
        .then(result => { if (active) setMatches(Array.isArray(result) ? result : []); })
        .catch(error => { if (active) setSearchError(error.message || "Unable to search products."); })
        .finally(() => { if (active) setLoading(false); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [open, query, storeId]);
  useEffect(() => {
    const dismiss = event => { if (!root.current?.contains(event.target)) { setOpen(false); setQuery(""); } };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);
  return <div className={`discount-product-picker${clearable ? " is-clearable" : ""}`} ref={root}>
    <div className="discount-product-search">
      <i className="bi bi-search" aria-hidden="true" />
      <input aria-label={multiple ? "Search discounted products" : "Search products"} role="combobox" aria-expanded={open} autoComplete="off" disabled={disabled}
        placeholder={ids.length ? selectedNames : "Search products..."}
        value={open ? query : selectedNames}
        onFocus={() => { setOpen(true); setQuery(""); }} onChange={event => { setQuery(event.target.value); setOpen(true); }}
        onKeyDown={event => { if (event.key === "Escape") { setOpen(false); setQuery(""); } }} />
      {clearable && ids.length > 0 && <button type="button" className="discount-product-clear" aria-label="Remove selected discounted product" title="Remove selected product" disabled={disabled}
        onClick={event => { event.stopPropagation(); onChange(""); setOpen(false); setQuery(""); }}>
        <i className="bi bi-x-lg" aria-hidden="true" />
      </button>}
    </div>
    {open && !disabled && <div className="discount-product-menu">
      {available.filter(product => productId(product)).map(product => {
        const id = productId(product);
        const productIds = catalogProductIds(product);
        const isSelected = ids.some(selectedId => productIds.includes(selectedId));
        return <button type="button" key={id} aria-pressed={isSelected} onClick={() => {
          onProductFound?.(product);
          onChange(multiple ? (isSelected ? ids.filter(item => !productIds.includes(item)) : [...ids, id]).join(",") : id);
          if (!multiple) { setOpen(false); setQuery(""); }
        }}><span>{productName(product)}</span>{ids.includes(id) && <i className="bi bi-check2" aria-hidden="true" />}</button>;
      })}
      {loading ? <p>Searching products...</p> : searchError ? <p>{searchError}</p> : !available.some(product => productId(product)) && <p>No products found.</p>}
    </div>}
  </div>;
}
export default function Discounts({ embedded = false, storeId: storeIdProp, store }) {
  const { user } = useAuth();
  const merchantSession = user?.accountType === "merchant" || user?.accountType === "employee";
  const { storeId: routeStoreId } = useParams();
  const storeId = storeIdProp || routeStoreId;
  const orderLevel = isRestaurantStore(store);
  const [discounts, setDiscounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const [retry, setRetry] = useState(0);
  const [pagination, setPagination] = useState({});
  const catalogCache = useRef({});
  const recentlyCreated = useRef({});
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState("");
  const [form, setForm] = useState(emptyForm());
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [viewTarget, setViewTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const deleteLock = useRef(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [knownTotals, setKnownTotals] = useState({});
  const [summaryDiscounts, setSummaryDiscounts] = useState({});

  useEffect(() => {
    let active = true;
    if (!mode || !storeId || orderLevel) return undefined;
    if (catalogCache.current[storeId]) {
      catalogCache.current[storeId].then(products => { if (active) setCatalogProducts(products); })
        .catch(error => { if (active) setCatalogError(error.message || "Unable to load store products."); });
      return () => { active = false; };
    }
    catalogCache.current[storeId] = pendingStoreRead(`store-products:${storeId}`, () =>
      productsApi.getCatalog(storeId).then(result => normalizeCatalog(result).products))
      .catch(error => { delete catalogCache.current[storeId]; throw error; });
    catalogCache.current[storeId].then(products => { if (active) setCatalogProducts(products); })
      .catch(error => { if (active) setCatalogError(error.message || "Unable to load store products."); });
    return () => { active = false; };
  }, [mode, orderLevel, storeId]);

  useEffect(() => {
    if (mode !== "edit" || !form.product || !storeId || orderLevel) return undefined;
    let active = true;
    const loadProduct = async () => {
      try {
        const catalog = await catalogCache.current[storeId];
        if (!active || catalog.some(product => catalogProductIds(product).includes(String(form.product)))) return;
        let record;
        try {
          const response = await productsApi.getProduct(storeId, form.product);
          record = response?.product ?? response?.data?.product ?? response?.result?.product
            ?? response?.data ?? response?.result ?? response;
        } catch {
          // Discount records may contain a connector UUID that the catalog
          // detail route does not accept. Search the store catalog by that ID.
          const response = await api.get(`/api/v1/store/${encodeURIComponent(storeId)}/dynamic-pricing/products?search=${encodeURIComponent(form.product)}`);
          const rows = Array.isArray(response) ? response
            : response?.products ?? response?.data?.products ?? response?.data?.items ?? response?.items ?? [];
          record = rows.find(item => catalogProductIds(normalizeProduct(item)).includes(String(form.product)))
            ?? (rows.length === 1 ? rows[0] : null);
          if (!record) throw new Error("The selected product could not be found in this store's catalog.");
        }
        const product = normalizeProduct(record);
        if (!product.name && !product.price) throw new Error("The selected product has no name or price.");
        setCatalogProducts(current => current.some(item => catalogProductIds(item).includes(String(form.product)))
          ? current : [...current, { ...product, id: String(form.product) }]);
      } catch (error) {
        if (active) setCatalogError(error.message || "Unable to load the selected product.");
      }
    };
    loadProduct();
    return () => { active = false; };
  }, [form.product, mode, orderLevel, storeId]);

  useEffect(() => {
    let active = true;
    if (!storeId) {
      setLoading(false);
      setLoadError("Select a store before managing discounts.");
      return undefined;
    }
    setLoading(true);
    setLoadError("");
    setCatalogError("");
    const apiPageSize = 100;
    const path = `${storeDiscountsPath(storeId, merchantSession)}?page=1&per_page=${apiPageSize}`;
    pendingStoreRead(`discounts:${path}`, () => api.get(path, { headers: { Accept: "application/json" } }))
      .then(async response => {
        if (!active) return;
        if (response?.success === false || response?.status === "error") throw new Error(response.message || "Unable to load discounts.");
        const data = response?.data ?? response;
        const rowsFrom = value => {
          const pageData = value?.data ?? value;
          return Array.isArray(pageData) ? pageData : ["auto", "mix_match", "multipack"].flatMap(type =>
            (Array.isArray(pageData?.[type]) ? pageData[type] : []).map(item => ({ ...item, type }))
          );
        };
        const paginationFrom = value => {
          const pageData = value?.data ?? value;
          return value?.pagination || pageData?.pagination || value?.meta || pageData?.meta || {};
        };
        let rows = rowsFrom(response);
        const responsePagination = paginationFrom(response);
        const pageCount = meta => Number(meta.total_pages ?? meta.totalPages ?? meta.last_page ?? meta.lastPage);
        const recordCount = (value, pageData, meta) => Number(
          meta.total_items ?? meta.totalItems ?? meta.total ?? meta.total_count ?? meta.totalCount ??
          meta.total_records ?? meta.totalRecords ?? value?.total_records ?? value?.totalRecords ??
          pageData?.total_records ?? pageData?.totalRecords
        );
        let lastPage = pageCount(responsePagination);
        const reportedRecordCount = recordCount(response, data, responsePagination);
        if (!(Number.isFinite(lastPage) && lastPage > 0) && Number.isFinite(reportedRecordCount) && reportedRecordCount > apiPageSize) {
          lastPage = Math.ceil(reportedRecordCount / apiPageSize);
        }
        let hasMore = responsePagination.has_more ?? responsePagination.hasMore;
        for (let page = 2; page <= 1000; page += 1) {
          const shouldLoadPage = Number.isFinite(lastPage) && lastPage > 0
            ? page <= lastPage
            : hasMore === true || (hasMore == null && rows.length >= (page - 1) * apiPageSize);
          if (!shouldLoadPage) break;
          const nextPath = `${storeDiscountsPath(storeId, merchantSession)}?page=${page}&per_page=${apiPageSize}`;
          const nextResponse = await pendingStoreRead(`discounts:${nextPath}`, () => api.get(nextPath, { headers: { Accept: "application/json" } }));
          if (nextResponse?.success === false || nextResponse?.status === "error") throw new Error(nextResponse.message || "Unable to load discounts.");
          const nextRows = rowsFrom(nextResponse);
          if (!nextRows.length) break;
          rows = [...rows, ...nextRows];
          const nextPagination = paginationFrom(nextResponse);
          const nextPageCount = pageCount(nextPagination);
          if (Number.isFinite(nextPageCount) && nextPageCount > 0) lastPage = nextPageCount;
          hasMore = nextPagination.has_more ?? nextPagination.hasMore;
          if (!(Number.isFinite(lastPage) && lastPage > 0) && hasMore !== true && nextRows.length < apiPageSize) break;
        }
        let catalog = [];
        if (!orderLevel) {
          if (!catalogCache.current[storeId]) {
            catalogCache.current[storeId] = pendingStoreRead(`store-products:${storeId}`, () =>
              productsApi.getCatalog(storeId).then(result => normalizeCatalog(result).products))
              .catch(error => { delete catalogCache.current[storeId]; throw error; });
          }
          try {
            catalog = await catalogCache.current[storeId];
          } catch (error) {
            if (active) setCatalogError(error.message || "Unable to load store products.");
          }
        }
        if (!active) return;
        setCatalogProducts(catalog);
        const productNames = catalogProductNames(catalog);
        const names = value => {
          const values = Array.isArray(value) ? value : String(value ?? "").split(",").map(item => item.trim()).filter(Boolean);
          return values.map(item => {
            if (item && typeof item === "object") return item.name || item.product_name || item.productName || item.title
              || productNames.get(String(item.product_id ?? item.productId ?? item.id)) || "Product unavailable";
            return productNames.get(String(item)) || (/^\d+$/.test(String(item)) ? "Product unavailable" : String(item));
          }).join(", ");
        };
        const normalizedDiscounts = rows.map(item => ({
          ...item,
          id: item.id ?? item.discount_id,
          type: item.type || "auto",
          code: item.code || item.name || "—",
          amount: item.coupon_amount ?? item.amount ?? "",
          product_id: item.product_id ?? item.main_product_id,
          product: orderLevel ? "Entire order" : item.type === "mix_match" ? names(item.product_label || item.product_id) : names(item.product_label ?? item.product ?? item.product_name ?? item.products ?? item.product_ids ?? item.product_id),
          discounted_products: names(item.discounted_products ?? item.discount_products ?? item.discount_product_ids),
          date_starts: inputDate(item.date_starts ?? item.start_date),
          date_expires: inputDate(item.date_expires ?? item.expiry_date),
        }));
        const pending = recentlyCreated.current[storeId] || [];
        const loadedIds = new Set(normalizedDiscounts.map(item => String(item.id)));
        recentlyCreated.current[storeId] = pending.filter(item => !loadedIds.has(String(item.id)));
        const visibleRows = [...recentlyCreated.current[storeId], ...normalizedDiscounts];
        setDiscounts(visibleRows);
        setSummaryDiscounts(previous => {
          const discountKey = item => `${item.type}-${item.id ?? item.code}`;
          const byId = new Map((previous[storeId] || []).map(item => [discountKey(item), item]));
          visibleRows.forEach(item => byId.set(discountKey(item), item));
          return { ...previous, [storeId]: [...byId.values()] };
        });
        const responseTotal = Number(
          responsePagination.total_items
            ?? responsePagination.totalItems
            ?? responsePagination.total
            ?? responsePagination.total_count
            ?? responsePagination.totalCount
            ?? responsePagination.total_records
            ?? responsePagination.totalRecords
            ?? response?.total_records
            ?? response?.totalRecords
            ?? data?.total_records
            ?? data?.totalRecords
        );
        setKnownTotals(previous => ({
          ...previous,
          [storeId]: Math.max(
            previous[storeId] || 0,
            visibleRows.length,
            Number.isFinite(responseTotal) && responseTotal >= 0 ? responseTotal : 0
          ),
        }));
        setPagination({
          ...responsePagination,
          total_records: responsePagination.total_records
            ?? responsePagination.totalRecords
            ?? response?.total_records
            ?? response?.totalRecords
            ?? data?.total_records
            ?? data?.totalRecords,
        });
      })
      .catch(error => { if (active) setLoadError(error.message || "Unable to load discounts."); })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, [storeId, retry]);
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return discounts.filter((item) => {
      const matchesType = !typeFilter || item.type === typeFilter;
      const matchesStatus = !statusFilter || discountStatus(item) === statusFilter;
      const matchesSearch = !query || [item.code, item.product, item.discounted_products, typeLabel(item.type), item.discount_type]
        .join(" ").toLowerCase().includes(query);
      return matchesType && matchesStatus && matchesSearch;
    });
  }, [discounts, search, typeFilter, statusFilter]);
  const reportedTotalItems = Number(
    pagination.total_items
      ?? pagination.totalItems
      ?? pagination.total
      ?? pagination.total_count
      ?? pagination.totalCount
      ?? pagination.total_records
      ?? pagination.totalRecords
  );
  const totalItems = Math.max(
    filtered.length,
    knownTotals[storeId] || 0,
    Number.isFinite(reportedTotalItems) && reportedTotalItems >= 0
      ? reportedTotalItems
      : 0
  );
  const hasActiveFilters = Boolean(search.trim() || typeFilter || statusFilter);
  const paginationTotalItems = hasActiveFilters ? filtered.length : totalItems;
  const totalPages = Math.max(1, Math.ceil(paginationTotalItems / pageSize));
  const visibleDiscounts = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const resetFilters = () => {
    setSearch("");
    setTypeFilter("");
    setStatusFilter("");
    setCurrentPage(1);
  };

  const openCreate = () => {
    setForm({ ...emptyForm("auto"), type: "", date_starts: todayIso(), date_expires: todayIso(), ...(orderLevel ? { discount_type: "fixed_cart" } : {}) });
    setFormError("");
    setMode("create");
  };

  const changeProgramType = (type) => {
    const nextForm = emptyForm(type);
    setForm((current) => ({
      ...nextForm,
      ...(orderLevel ? { discount_type: "fixed_cart" } : {}),
      code: current.code,
      amount: current.amount,
      product: current.product,
      date_starts: current.date_starts,
      date_expires: current.date_expires,
      usage_limit: current.usage_limit,
    }));
    setFormError("");
  };

  const openEdit = (discount) => {
    setForm({
      ...emptyForm(discount.type),
      ...discount,
      product: orderLevel ? "" : storedProductId(discount),
      discounted_products: (Array.isArray(discount.discount_product_ids)
        ? discount.discount_product_ids
        : String(discount.discount_product_ids || "").split(",").filter(Boolean)).slice(0, 1).map(String).join(","),
      auto_apply: [true, 1, "1", "yes", "true"].includes(discount.pinaka_discount_auto_apply),
    });
    setFormError("");
    setMode("edit");
  };

  const closeEditor = () => {
    if (saveLock.current) return;
    setMode("");
    setFormError("");
  };

  const saveDiscount = async (event) => {
    event.preventDefault();
    if (saveLock.current) return;
    setFormError("");
    const validation = validateDiscountForm(form, { orderLevel, mode });
    if (!validation.ok) {
      setFormError(validation.message);
      return;
    }
    if (!orderLevel && form.discount_type !== "percent") {
      const productPrice = Number.parseFloat(String(selectedProductPrice).replace(/[^\d.-]/g, ""));
      if (!Number.isFinite(productPrice) || productPrice <= 0) {
        setFormError(form.type === "mix_match"
          ? "A discounted product price is unavailable, so the discount cannot be validated."
          : "The selected product price is unavailable, so the discount cannot be validated.");
        return;
      }
      if (Number(form.amount) >= productPrice) {
        setFormError(form.type === "mix_match"
          ? "The discount amount must be less than the price of every discounted product."
          : "The discount amount must be less than the selected product price.");
        return;
      }
    }
    {
      const payload = buildDiscountPayload(form, { orderLevel });
      saveLock.current = true;
      setSaving(true);
      try {
        const basePath = storeDiscountsPath(storeId, merchantSession);
        const response = mode === "edit"
          ? await api.put(`${basePath}/${encodeURIComponent(form.type)}/${encodeURIComponent(form.id)}`, payload)
          : await api.post(basePath, payload);
        if (response?.success === false || ["error", "failed"].includes(response?.status)) throw new Error(response.message || "Unable to save discount.");
        if (mode === "create") {
          const created = { ...payload, id: response?.id ?? response?.discount_id, product: orderLevel ? "Entire order" : selectedProduct?.name || form.product };
          if (created.id) recentlyCreated.current[storeId] = [...(recentlyCreated.current[storeId] || []), created];
        }
        setNotice(response?.message || (mode === "edit" ? "Discount updated successfully." : "Discount created successfully."));
        setMode("");
        setCurrentPage(1);
        setSummaryDiscounts(previous => ({ ...previous, [storeId]: [] }));
        setKnownTotals(previous => ({ ...previous, [storeId]: 0 }));
        setRetry(value => value + 1);
      } catch (error) {
        setFormError(error.message || "Unable to save discount.");
      } finally {
        saveLock.current = false;
        setSaving(false);
      }
      return;
    }
  };

  const deleteDiscount = async () => {
    if (!deleteTarget || deleteLock.current) return;
    deleteLock.current = true;
    setDeleting(true);
    setDeleteError("");
    try {
      const response = await api.delete(`${storeDiscountsPath(storeId, merchantSession)}/${encodeURIComponent(deleteTarget.type)}/${encodeURIComponent(deleteTarget.id)}`);
      if (response?.success === false || ["error", "failed"].includes(response?.status)) throw new Error(response.message || "Unable to delete discount.");
      setNotice(response?.message || "Discount deleted successfully.");
      setDeleteTarget(null);
      setSummaryDiscounts(previous => ({
        ...previous,
        [storeId]: (previous[storeId] || []).filter(item => !(item.type === deleteTarget.type && String(item.id) === String(deleteTarget.id))),
      }));
      setKnownTotals(previous => ({ ...previous, [storeId]: 0 }));
      if (discounts.length === 1 && currentPage > 1) setCurrentPage(page => page - 1);
      else setRetry(value => value + 1);
    } catch (error) {
      setDeleteError(error.message || "Unable to delete discount.");
    } finally {
      deleteLock.current = false;
      setDeleting(false);
    }
  };
  const updateForm = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const rememberProduct = product => setCatalogProducts(current => current.some(item =>
    catalogProductIds(item).some(id => catalogProductIds(product).includes(id))) ? current : [...current, product]);
  const selectedProduct = catalogProducts.find(product => catalogProductIds(product).includes(String(form.product)));
  const selectedProductPrice = selectedProduct?.price ?? selectedProduct?.salePrice ?? selectedProduct?.payload?.price ?? selectedProduct?.payload?.sale_price ?? "";
  const selectedDiscountedProducts = form.type === "mix_match"
    ? String(form.discounted_products || "").split(",").filter(Boolean)
      .map(id => catalogProducts.find(product => catalogProductId(product) === id)).filter(Boolean)
    : [];
  const discountPriceProducts = form.type === "mix_match" ? selectedDiscountedProducts : [selectedProduct].filter(Boolean);
  const discountProductPrices = discountPriceProducts.map(product => {
    const rawPrice = product?.price ?? product?.salePrice ?? product?.payload?.price ?? product?.payload?.sale_price ?? "";
    const price = Number.parseFloat(String(rawPrice).replace(/[^\d.-]/g, ""));
    return { product, rawPrice, price };
  });
  const discountedProductPriceDisplay = discountProductPrices
    .map(({ rawPrice }) => rawPrice === "" ? "Price unavailable" : rawPrice)
    .join(", ");
  const numericDiscountProductPrice = discountProductPrices.length
    && discountProductPrices.every(({ price }) => Number.isFinite(price) && price > 0)
    ? Math.min(...discountProductPrices.map(({ price }) => price))
    : Number.NaN;
  const amountExceedsProductPrice = form.discount_type !== "percent"
    && form.amount !== ""
    && Number.isFinite(numericDiscountProductPrice)
    && Number(form.amount) >= numericDiscountProductPrice;
  const amountPriceUnavailable = form.type === "mix_match" && form.discount_type !== "percent"
    && form.amount !== "" && selectedDiscountedProducts.length > 0 && !Number.isFinite(numericDiscountProductPrice);
  const discountViewSections = viewTarget ? [
    {
      title: "Discount details",
      fields: [
        { key: "code", label: "Discount code" },
        { key: "type", label: "Category", render: value => typeLabel(value) },
        { key: "discount_type", label: "Discount type", render: (value, discount) => typeOptions[discount.type]?.find(([id]) => id === value)?.[1] || value || "—" },
        { key: "amount", label: "Discount amount", render: (_value, discount) => amountLabel(discount, store?.currency, store?.currencySymbol) },
        { key: "status", label: "Status", status: true },
      ],
    },
    {
      title: "Applies to",
      fields: [
        { key: "product", label: orderLevel ? "Discount scope" : "Trigger product", render: value => orderLevel ? "Entire order" : value },
        ...(!orderLevel && viewTarget.type === "mix_match" ? [{ key: "discounted_products", label: "Discounted products" }] : []),
        ...(viewTarget.type === "multipack" ? [{ key: "qty", label: "Pack quantity" }] : []),
        ...(!orderLevel ? [
          { key: "minimum_amount", label: "Minimum order amount", render: value => value ? formatCurrency(value, store?.currency, store?.currencySymbol) : "—" },
          { key: "maximum_amount", label: "Maximum order amount", render: value => value ? formatCurrency(value, store?.currency, store?.currencySymbol) : "—" },
          { key: "min_qty", label: "Minimum quantity" },
          { key: "max_qty", label: "Maximum quantity" },
          { key: "pinaka_discount_auto_apply", label: "Automatic application", render: (_value, discount) => [true, 1, "1", "yes", "true"].includes(discount.pinaka_discount_auto_apply ?? discount.auto_apply) ? "Yes" : "No" },
        ] : []),
      ],
    },
    {
      title: "Usage and schedule",
      fields: [
        { key: "usage_count", label: "Times used", render: (_value, discount) => discount.usage_count ?? discount.usageCount ?? 0 },
        { key: "usage_limit", label: "Usage limit", render: value => Number(value) > 0 ? value : "Unlimited" },
        { key: "date_starts", label: "Start date", render: formatSystemDate },
        { key: "date_expires", label: "Expiry date", render: formatSystemDate },
      ],
    },
  ] : [];

  if (viewTarget) {
    const viewData = { ...viewTarget, status: discountStatus(viewTarget) };
    return (
      <div className={`device-view-page read-only-details-page discount-view-page ${embedded ? "discounts-embedded" : ""}`}>
        <header className="device-view-header discount-view-heading">
          <div>
            <h1>{viewTarget.code}</h1>
            <p>{typeLabel(viewTarget.type)}</p>
          </div>
          <div className="discount-view-heading-actions">
            <span className={`discount-view-status ${viewData.status.toLowerCase()}`}><i className="bi bi-circle-fill" aria-hidden="true" />{viewData.status}</span>
            <BackButton type="button" className="order-detail-back-button" onClick={() => setViewTarget(null)}>Back</BackButton>
          </div>
        </header>
        {discountViewSections.map(section => (
          <section className="device-view-card discount-view-section-card" key={section.title}>
            <header className="discount-view-section-header">
              <span className="discount-view-section-icon"><i className={`bi ${section.title === "Discount details" ? "bi-card-list" : section.title === "Applies to" ? "bi-box-seam" : "bi-calendar-week"}`} aria-hidden="true" /></span>
              <h2>{section.title}</h2>
            </header>
            <div className="discount-view-grid">
              {section.fields.map(field => {
                const value = field.render ? field.render(viewData[field.key], viewData) : viewData[field.key];
                const display = value == null || value === "" ? "—" : Array.isArray(value) ? (value.length ? value.join(", ") : "—") : typeof value === "boolean" ? (value ? "Yes" : "No") : typeof value === "object" ? JSON.stringify(value) : String(value);
                return <div className="discount-view-field" key={field.key}>
                  <label>{field.label}</label>
                  <div className="discount-view-value">{display}</div>
                </div>;
              })}
            </div>
          </section>
        ))}
      </div>
    );
  }

  if (mode) {
    return (
      <div className={`coupons-page discounts-page ${embedded ? "discounts-embedded" : ""}`}>
        <div className="coupons-header coupon-editor-heading">
          <div className="discount-editor-title">
            <h1>{mode === "edit" ? "Edit discount" : "Create discount"}</h1>
            <p>{orderLevel ? "Order-level discount settings" : `${typeLabel(form.type)} settings`}</p>
          </div>
        </div>
        <form className="discount-editor-layout" onSubmit={saveDiscount} autoComplete="off">
          <div className="discount-editor-main">
            <div className="discount-editor-body">
                <h2>Discount details</h2>
                <div className="coupon-editor-grid">
                  {mode === "create" ? <label className="coupon-form-field"><span className="discount-field-label">Select discount <span className="discount-required" data-tooltip="Required" aria-label="Required">*</span></span>
                    <FilterDropdown aria-label="Select discount" value={form.type} onChange={(event) => changeProgramType(event.target.value)} required>
                      <option value="" disabled>Select a discount</option>
                      {TYPES.filter((type) => type.id !== "all" && (!orderLevel || type.id === "auto")).map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}
                    </FilterDropdown>
                  </label> : <div className="coupon-form-field"><span>Select discount</span><div className="discount-program-readonly">{typeLabel(form.type)}</div></div>}
                  {form.type ? <>
                  <label className="coupon-form-field"><span className="discount-field-label">Discount name <span className="discount-required" data-tooltip="Required" aria-label="Required">*</span></span>
                    <input autoFocus value={form.code} onChange={(event) => updateForm("code", event.target.value)} placeholder="e.g. Weekend special" required />
                  </label>
                  {!orderLevel && <div className="coupon-form-field discount-full-width"><span className="discount-field-label">{form.type === "mix_match" ? "Main product (trigger)" : "Product"} <span className="discount-required" data-tooltip="Required" aria-label="Required">*</span></span>
                    <DiscountProductPicker products={catalogProducts} storeId={storeId} value={form.product} onChange={value => { updateForm("product", value); setFormError(""); }} onProductFound={rememberProduct} disabled={saving} />
                    <small>{catalogError || "Search products in this store to see their prices and configure a discount."}</small>
                  </div>}
                  {form.product && <label className="coupon-form-field"><span>Product price</span>
                    <input value={selectedProductPrice === "" ? "Price unavailable" : (formatMoneyInputValue(selectedProductPrice, false) || selectedProductPrice)} disabled readOnly aria-label="Product price" />
                  </label>}
                  {(orderLevel || form.product) && <>
                  <label className="coupon-form-field"><span className="discount-field-label">Discount type <span className="discount-required text-red-500" data-tooltip="Required" aria-label="Required">*</span></span>
                    <FilterDropdown aria-label="Discount type" value={form.discount_type} onChange={(event) => updateForm("discount_type", event.target.value)} required>
                      {(orderLevel ? orderLevelDiscountOptions : typeOptions[form.type]).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </FilterDropdown>
                  </label>
                  <label className="coupon-form-field"><span className="discount-field-label">{form.discount_type === "percent" ? "Discount percentage" : "Discount amount"} <span className="discount-required text-red-500" data-tooltip="Required" aria-label="Required">*</span></span>
                    <div className="discount-money-input-wrap">
                      <MoneyInput name={`discount_pricing_${storeId || "store"}_amount`} autoComplete="off" min="0.01" max={form.discount_type === "percent" ? 100 : undefined} step="0.01" value={form.amount} aria-invalid={amountExceedsProductPrice || amountPriceUnavailable} onChange={(event) => { updateForm("amount", event.target.value); setFormError(""); }} placeholder="0.00" required />
                      {form.discount_type === "percent" && <span className="discount-money-suffix" aria-label="percent">%</span>}
                    </div>
                    <small>{form.discount_type === "percent" ? "Enter a percentage from 0 to 100." : "Enter the fixed discount amount."}</small>
                    {amountExceedsProductPrice && <small className="discount-amount-error" role="alert">The discount amount must be less than the selected product price.</small>}
                  </label>
                  {orderLevel && <>
                    <label className="coupon-form-field">Minimum order amount
                      <MoneyInput name={`discount_pricing_${storeId || "store"}_minimum`} autoComplete="off" min="0" step="0.01" value={form.minimum_amount} onChange={(event) => updateForm("minimum_amount", event.target.value)} />
                    </label>
                    <label className="coupon-form-field">Maximum order amount
                      <MoneyInput name={`discount_pricing_${storeId || "store"}_maximum`} autoComplete="off" min="0" step="0.01" value={form.maximum_amount} onChange={(event) => updateForm("maximum_amount", event.target.value)} />
                    </label>
                  </>}
                  {form.type === "auto" && <label className="coupon-form-toggle discount-auto-toggle">
                    <input type="checkbox" checked={Boolean(form.auto_apply)} onChange={(event) => updateForm("auto_apply", event.target.checked)} />
                    <span>Apply automatically when conditions match</span>
                  </label>}
                  </>}
                  </> : <p className="discount-select-hint">Choose a discount type to show its name and product settings.</p>}
                  {form.type && <>
                  {form.type === "mix_match" && <div className="coupon-form-field discount-full-width"><span className="discount-field-label">Discounted products <span className="discount-required text-red-500">*</span></span>
                    <DiscountProductPicker products={catalogProducts} storeId={storeId} value={form.discounted_products} onChange={value => updateForm("discounted_products", value)} onProductFound={rememberProduct} clearable disabled={saving} />
                    <small>These products receive the discount when the trigger product is present.</small>
                  </div>}
                  {form.type === "multipack" && <label className="coupon-form-field"><span className="discount-field-label">Pack quantity <span className="discount-required text-red-500" data-tooltip="Required" aria-label="Required">*</span></span>
                    <input type="number" min="1" step="1" value={form.qty} onChange={(event) => updateForm("qty", event.target.value)} placeholder="e.g. 3" required />
                  </label>}
                  <div className="coupon-form-field"><span>Start date</span>
                    <CalendarField label="Start date" value={form.date_starts} min={mode === "create" ? todayIso() : undefined} showLabel={false} allowManualEntry openBeside="right" onChange={(value) => updateForm("date_starts", value)} />
                  </div>
                  <div className="coupon-form-field"><span>Expiry date</span>
                    <CalendarField label="Expiry date" value={form.date_expires} min={mode === "create" ? (form.date_starts && form.date_starts >= todayIso() ? form.date_starts : todayIso()) : (form.date_starts || undefined)} showLabel={false} allowManualEntry openBeside="left" onChange={(value) => updateForm("date_expires", value)} />
                  </div>
                  <label className="coupon-form-field">Usage limit
                    <input type="number" min="0" step="1" value={form.usage_limit} onChange={(event) => updateForm("usage_limit", event.target.value)} placeholder="Unlimited" />
                    <small>{form.type === "multipack" ? "Maximum number of orders allowed for this pack." : "Maximum total uses for this discount."}</small>
                  </label>
                  </>}
                </div>
              {formError && <p className="coupon-form-error" role="alert">{formError}</p>}
            </div>
            <div className="coupon-editor-actions">
              <SecondaryButton className="coupon-form-cancel" onClick={closeEditor}>Cancel</SecondaryButton>
              <PrimaryButton type="submit" className="coupon-form-save" disabled={saving || (mode === "create" && !form.type)}>{saving ? "Saving..." : mode === "edit" ? "Save changes" : "Create discount"}</PrimaryButton>
            </div>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className={`coupons-page discounts-page ${embedded ? "discounts-embedded" : ""}`}>
      <div className="coupons-header">
        <div className="coupons-title-area">
          <div><h1>Discounts</h1><p>{orderLevel ? "Create and manage discounts applied to the entire order." : "Create and manage automatic, mix 'n match, and multipack discounts for this store."}</p></div>
        </div>
        <div className="coupons-header-actions">
          <PrimaryButton onClick={openCreate}><i className="bi bi-plus-lg" /> Create discount</PrimaryButton>
        </div>
      </div>

      {notice && <div className="discount-notice" role="status"><i className="bi bi-info-circle" />{notice}<button type="button" onClick={() => setNotice("")} aria-label="Dismiss"><i className="bi bi-x" /></button></div>}
      {catalogError && <div className="discount-notice" role="alert"><i className="bi bi-exclamation-circle" />{catalogError}</div>}

      <div className="coupons-summary discounts-summary">
        {[
          { label: "All Discounts", count: totalItems, icon: "bi-percent", tone: "purple" },
          { label: "Auto Discount", count: (summaryDiscounts[storeId] || discounts).filter((item) => item.type === "auto").length, icon: "bi-lightning-charge", tone: "green" },
          ...(!orderLevel ? [
            { label: "Mix 'n Match", count: (summaryDiscounts[storeId] || discounts).filter((item) => item.type === "mix_match").length, icon: "bi-intersect", tone: "orange" },
            { label: "Multipack", count: (summaryDiscounts[storeId] || discounts).filter((item) => item.type === "multipack").length, icon: "bi-boxes", tone: "red" },
          ] : []),
        ].map((card) => <div className="coupon-summary-card" key={card.label}>
          <div className={`coupon-summary-icon ${card.tone}`}><i className={`bi ${card.icon}`} /></div>
          <div><span>{card.label}</span><strong>{card.count}</strong></div>
        </div>)}
      </div>

      <div className="coupons-card discounts-card">
        <div className="coupons-toolbar">
          <label className="coupons-search"><i className="bi bi-search" /><input value={search} onChange={(event) => { setSearch(event.target.value); setCurrentPage(1); }} placeholder={orderLevel ? "Search order discounts..." : "Search discount name or product..."} /></label>
          <FilterDropdown aria-label="Discount type" value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value); setCurrentPage(1); }}>
            <option value="">All Types</option>
            {TYPES.filter((type) => type.id !== "all" && (!orderLevel || type.id === "auto")).map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}
          </FilterDropdown>
          <FilterDropdown aria-label="Discount status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setCurrentPage(1); }}>
            <option value="">All Status</option>
            <option value="Active">Active</option>
            <option value="Scheduled">Scheduled</option>
            <option value="Expired">Expired</option>
          </FilterDropdown>
          <button type="button" className="coupons-clear-btn" onClick={resetFilters}><i className="bi bi-arrow-counterclockwise" />Reset</button>
        </div>
        <div className="coupons-table-wrapper">
          <table className="coupons-table discounts-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Discount type</th>
                <th>Amount</th>
                <th>{orderLevel ? "Applies to" : "Product"}</th>
                <th>Usage / Limit</th>
                <th>Start date</th>
                <th>Expiry date</th>
                <th className="discounts-actions-heading">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td className="discount-table-empty" colSpan="8">Loading discounts…</td></tr>
              ) : loadError ? (
                <tr><td className="discount-table-empty" colSpan="8"><div className="products-table-empty-state"><span>Unable to load discounts</span></div></td></tr>
              ) : visibleDiscounts.length ? visibleDiscounts.map((discount) => (
                <tr
                  key={`${discount.type}-${discount.id}`}
                  style={{ cursor: "pointer" }}
                  onClick={(event) => {
                    if (event.target.closest('button, a, input, select, textarea, label, [role="button"], [contenteditable="true"]')) return;
                    setViewTarget(discount);
                  }}
                >
                  <td><div className="discount-name-cell"><span>{discount.code}</span><small>{typeLabel(discount.type)}</small></div></td>
                  <td><StatusBadge status="active" className="discount-type-pill">{discount.type || "—"}</StatusBadge></td>
                  <td><strong className="discount-amount">{amountLabel(discount, store?.currency, store?.currencySymbol)}</strong></td>
                  <td><span className="discount-product-cell">{orderLevel ? "Entire order" : `${discount.product}${discount.type === "mix_match" && discount.discounted_products ? ` → ${discount.discounted_products}` : ""}${discount.type === "multipack" ? ` · ${discount.qty} items` : ""}`}</span></td>
                  <td>{(() => {
                    const limit = Number(discount.usage_limit ?? discount.usageLimit);
                    const used = Number(discount.usage_count ?? discount.usageCount ?? 0);
                    const usageCount = Number.isFinite(used) ? Math.max(0, used) : 0;
                    const usageLimit = Number.isFinite(limit) && limit > 0 ? limit : "∞";
                    return `${usageCount} / ${usageLimit}`;
                  })()}</td>
                  <td>{formatSystemDate(discount.date_starts)}</td>
                  <td>{formatSystemDate(discount.date_expires)}</td>
                  <td className="coupon-row-actions">
                    <ListActions
                      onView={() => setViewTarget(discount)}
                      onEdit={() => openEdit(discount)}
                      onDelete={() => { setDeleteError(""); setDeleteTarget(discount); }}
                      editDisabled={orderLevel && discount.type !== "auto"}
                      viewLabel={`View ${discount.code}`}
                      editLabel={`Edit ${discount.code}`}
                      deleteLabel={`Delete ${discount.code}`}
                    />
                  </td>
                </tr>
              )) : (
                <tr>
                  <td className="discount-table-empty" colSpan="8">
                    <div className="products-table-empty-state">
                      <strong>{search || typeFilter || statusFilter ? "No discounts found" : "No discounts yet"}</strong>
                      <span>{search || typeFilter || statusFilter ? "Try changing your search or filters." : "Create a discount to see it listed here."}</span>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination currentPage={currentPage} totalPages={totalPages} totalItems={paginationTotalItems} pageSize={pageSize} onPageChange={setCurrentPage} onPageSizeChange={(size) => { setPageSize(size); setCurrentPage(1); }} itemLabel="Discounts" showWhenEmpty />
      </div>

      <DeleteConfirmationDialog isOpen={Boolean(deleteTarget)} title="Delete discount?" message={deleteTarget ? `Delete “${deleteTarget.code}”?` : ""} busy={deleting} busyLabel="Deleting…" error={deleteError} onCancel={() => { if (deleteLock.current) return; setDeleteTarget(null); setDeleteError(""); }} onConfirm={deleteDiscount} />
    </div>
  );
}
