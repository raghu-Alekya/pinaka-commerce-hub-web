import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/http";
import { normalizeCatalog, normalizeProduct, productsApi } from "../api/products";
import { getStoreCategories, readCategoryPayload } from "../api/categories";
import { formatCurrency } from "../utils/currency";
import ListActions from "../components/ListActions";
import StatusBadge from "../components/StatusBadge";
import DeleteConfirmationDialog from "../components/DeleteConfirmationDialog";
import BentoDetailModal from "../components/BentoDetailModal";
import { BackButton, PrimaryButton, SecondaryButton } from "../components/Buttons";
import FiltersBar from "../components/FiltersBar";
import Pagination from "../components/Pagination";
import FilterDropdown from "../components/FilterDropdown";
import MoneyInput from "../components/MoneyInput";
import { CalendarField } from "../components/CustomDateRange";
import "../styles/dynamic-pricing.css";

const blank = () => ({ targetType: "product", targetId: "", scheduleType: "", typeRules: [], dateRules: [] });
const newTypeRule = () => ({ day: "Monday", startTime: "09:00", endTime: "17:00", priceType: "fixed", changeDirection: "increase", dynamicPrice: "", enabled: true });
const newDateRule = () => ({ startDay: "", endDay: "", startTime: "09:00", endTime: "17:00", priceType: "fixed", changeDirection: "increase", dynamicPrice: "", enabled: true });
const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const ruleHours = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, "0"));
const ruleMinutes = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, "0"));
const pricingPath = (storeId) => `/api/v1/store/${encodeURIComponent(storeId)}/dynamic-pricing`;
const isVariable = (product) => String(product?.type || "").toLowerCase() === "variable";
const variationLabel = (variation) => {
  const name = String(variation.name || "").trim();
  if (name && name !== String(variation.sku || "")) return name;
  const attributes = (Array.isArray(variation.attributes) ? variation.attributes : [])
    .map((attribute) => typeof attribute === "object" ? [attribute.name, attribute.option ?? attribute.value].filter(Boolean).join(": ") : attribute)
    .filter(Boolean).join(" / ");
  return attributes || `Variation ${variation.id}`;
};
const variationRows = (response) => {
  if (Array.isArray(response)) return response;
  for (const key of ["variations", "products", "items", "records", "results", "data", "result", "payload"]) {
    if (response?.[key] && typeof response[key] === "object") {
      const rows = variationRows(response[key]);
      if (rows.length) return rows;
    }
  }
  return [];
};
const catalogVariations = (parent, products) => {
  if (!parent?.id) return [];
  const parentId = String(parent.id);
  const children = products.filter((item) => item.parentId && String(item.parentId) === parentId);
  const embedded = (Array.isArray(parent.variations) ? parent.variations : [])
    .filter((item) => item && typeof item === "object").map((item) => normalizeProduct(item));
  return mergeVariations([...children, ...embedded]);
};
const mergeVariations = (rows) => {
  const byId = new Map();
  rows.forEach((row) => {
    if (!row || typeof row !== "object") return;
    const item = normalizeProduct(row);
    if (!item.id) return;
    const key = String(item.id);
    const price = item.salePrice || item.price || "";
    if (!byId.has(key)) byId.set(key, { ...item, price });
    else {
      const existing = byId.get(key);
      byId.set(key, { ...existing, name: existing.name || item.name,
        attributes: existing.attributes?.length ? existing.attributes : item.attributes,
        price: existing.price === "" ? price : existing.price });
    }
  });
  return [...byId.values()];
};
const productDisplayNames = (products) => {
  const names = new Map();
  const parents = new Map();
  const ids = (item) => [item.id, item.productId, item.product_id, item.productUuid, item.product_uuid, item.wordpressId, item.wordpress_id]
    .filter((id) => id != null && id !== "").map(String);
  const add = (item, name) => {
    if (name) ids(item).forEach((id) => names.set(id, name));
  };
  products.forEach((item) => ids(item).forEach((id) => parents.set(id, item)));
  const childName = (parent, child) => {
    const name = String(child.name || "").trim();
    const attributes = (Array.isArray(child.attributes) ? child.attributes : [])
      .map((attribute) => typeof attribute === "string" ? attribute : attribute?.option ?? attribute?.value)
      .filter(Boolean).join(" / ");
    const label = name && name !== String(child.sku || "") ? name : attributes;
    if (!label) return "";
    const parentName = String(parent?.name || "").trim();
    return parentName && !label.toLowerCase().startsWith(parentName.toLowerCase()) ? `${parentName} — ${label}` : label;
  };
  products.forEach((item) => {
    const parent = item.parentId && parents.get(String(item.parentId));
    if (parent && parent !== item) add(item, childName(parent, item));
    else if (item.name && String(item.name) !== String(item.sku || "")) add(item, item.name);
    (Array.isArray(item.variations) ? item.variations : []).forEach((raw) => {
      if (!raw || typeof raw !== "object") return;
      const child = normalizeProduct(raw);
      add(child, childName(item, child));
    });
  });
  return names;
};
const fromApi = (record, catalog) => {
  const targetType = record.product_id ? "product" : "category";
  const targetId = String(record.product_id || record.category_id || "");
  const target = (targetType === "category" ? flattenCategories(catalog.categories) : []).find((item) => String(item.id) === targetId);
  const scheduleType = record.json_data?.schedule_type || "type";
  const rows = (record.json_data?.rules || []).filter((rule) => !rule.is_deleted).map((rule) => ({
    rowId: rule.row_id, day: rule.type || "Monday", startDay: rule.start_day || "", endDay: rule.end_day || "",
    startTime: rule.start || "09:00", endTime: rule.end || "17:00", priceType: rule.price_type || "fixed",
    changeDirection: rule.price_type === "percentage" && (rule.calculation !== "adjustment" || Number(rule.value) < 0) ? "decrease" : "increase",
    dynamicPrice: rule.price_type === "percentage" ? String(Math.abs(Number(rule.value ?? 0))) : rule.value ?? "", enabled: rule.status === "active",
  }));
  return { id: record.id, isDeleted: Boolean(record.is_deleted), targetType, targetId, targetName: record.target_name || target?.name || targetId, targetPrice: record.target_price ?? "", scheduleType,
    typeRules: scheduleType === "type" ? rows : [], dateRules: scheduleType === "date" ? rows : [], createdAt: record.created_at, updatedAt: record.updated_at };
};
const pricingStatus = (item) => item.isDeleted ? "Inactive" : "Active";
const PricingTimestamp = ({ value }) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return <span className="dynamic-pricing-timestamp"><strong>{date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</strong><small>{date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })}</small></span>;
};
const toApi = (form) => ({
  ...(form.targetType === "product" ? { product_id: String(form.targetId) } : { category_id: String(form.targetId) }),
  json_data: { schedule_type: form.scheduleType,
    rules: (form.scheduleType === "date" ? form.dateRules : form.typeRules).map((row) => ({
      row_id: row.rowId || crypto.randomUUID(),
      ...(form.scheduleType === "date" ? { start_day: row.startDay, end_day: row.endDay } : { type: row.day }),
      start: row.startTime, end: row.endTime,
      price_type: form.targetType === "category" ? "percentage" : row.priceType || "fixed",
      value: String((form.targetType === "category" || row.priceType === "percentage") && row.changeDirection === "decrease" ? -Number(row.dynamicPrice) : row.dynamicPrice), ...(form.targetType === "category" || row.priceType === "percentage" ? { calculation: "adjustment" } : {}), status: row.enabled ? "active" : "inactive",
    })),
  },
});
const price = (value, currency, symbol) => value === "" || value == null ? "—" : formatCurrency(value, currency, symbol);
const priceError = (existingPrice, row, targetType) => {
  if (row.dynamicPrice === "" || row.dynamicPrice == null) return "";
  const value = Number(row.dynamicPrice);
  if (!Number.isFinite(value)) return "Enter a valid value.";
  if (targetType === "category" || row.priceType === "percentage") return value < 0 || (row.changeDirection === "decrease" && value > 100) ? "Enter a positive percentage; decreases cannot exceed 100%." : "";
  return value < 0 ? "New price cannot be negative." : "";
};
const calculatedRulePrice = (existingPrice, row) => {
  if (existingPrice === "" || existingPrice == null || row.dynamicPrice === "" || row.dynamicPrice == null) return null;
  const base = Number(existingPrice), value = Number(row.dynamicPrice);
  if (!Number.isFinite(base) || !Number.isFinite(value)) return null;
  const result = (row.priceType || "fixed") === "percentage" ? base * (1 + (row.changeDirection === "decrease" ? -value : value) / 100) : value;
  return Number.isFinite(result) && result >= 0 ? Number(result.toFixed(2)) : null;
};
const effectiveRulePrice = (existingPrice, row, currency, symbol) => {
  const value = calculatedRulePrice(existingPrice, row);
  return value == null ? "—" : formatCurrency(value, currency, symbol);
};
const changedRuleAmount = (existingPrice, row, currency, symbol) => {
  const value = calculatedRulePrice(existingPrice, row);
  if (value == null) return "—";
  const difference = Number((value - Number(existingPrice)).toFixed(2));
  return (difference > 0 ? "+" : "") + formatCurrency(difference, currency, symbol);
};
const categoryKey = (category) => category?.id ?? category?.wordpressId ?? category?.wordpress_id ?? category?.slug ?? category?.name;
const categoryParentKey = (category) => {
  const parent = category?.parentId ?? category?.parent_id ?? category?.parentCategoryId ?? category?.parent_category_id ?? category?.parent;
  return parent && typeof parent === "object" ? (parent.id ?? parent.wordpressId ?? parent.wordpress_id) : parent;
};

function flattenCategories(categories = []) {
  const rows = [];
  const seen = new Set();
  const collectNested = (items, inheritedParent = "") => {
    items.forEach((category) => {
      const id = categoryKey(category);
      if (id == null || seen.has(String(id))) return;
      seen.add(String(id));
      const parentId = categoryParentKey(category) || inheritedParent;
      rows.push({ ...category, id, name: category.name || category.title || "Unnamed category", parentId: parentId ? String(parentId) : "" });
      const children = category.children || category.subcategories || category.sub_categories || [];
      if (Array.isArray(children)) collectNested(children, id);
    });
  };
  collectNested(categories);

  const byId = new Map(rows.map((category) => [String(category.id), category]));
  const childrenByParent = new Map();
  rows.forEach((category) => {
    if (!category.parentId || !byId.has(category.parentId)) return;
    const children = childrenByParent.get(category.parentId) || [];
    children.push(category);
    childrenByParent.set(category.parentId, children);
  });
  const ordered = [];
  const visited = new Set();
  const append = (category, depth) => {
    const key = String(category.id);
    if (visited.has(key)) return;
    visited.add(key);
    ordered.push({ ...category, depth });
    (childrenByParent.get(key) || []).forEach((child) => append(child, depth + 1));
  };
  rows.filter((category) => !category.parentId || !byId.has(category.parentId)).forEach((category) => append(category, 0));
  rows.forEach((category) => append(category, 0));
  return ordered;
}

function DynamicPricing({ storeId: storeIdProp, store, embedded = false }) {
  const storeId = storeIdProp || store?.uuid || store?.id;
  const [rules, setRules] = useState([]);
  const [form, setForm] = useState(blank);
  const [editingId, setEditingId] = useState(null);
  const [catalog, setCatalog] = useState({ categories: [] });
  const [productOptions, setProductOptions] = useState([]);
  const [nameCatalog, setNameCatalog] = useState([]);
  const [targetSearch, setTargetSearch] = useState("");
  const [productLoading, setProductLoading] = useState(false);
  const [variations, setVariations] = useState([]);
  const [variationLoading, setVariationLoading] = useState(false);
  const [variationError, setVariationError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [scheduleFilter, setScheduleFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [catalogError, setCatalogError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [deactivationTarget, setDeactivationTarget] = useState(null);
  const [deactivationError, setDeactivationError] = useState("");
  const [viewingRule, setViewingRule] = useState(null);
  const editorOpen = Boolean(form._creating || editingId || form.targetId || form.typeRules.length || form.dateRules.length);

  useEffect(() => {
    if (!notice) return undefined;
    const timeoutId = window.setTimeout(() => setNotice(""), 2000);
    return () => window.clearTimeout(timeoutId);
  }, [notice]);

  useEffect(() => {
    if (!storeId) return;
    let active = true;
    setNameCatalog([]);
    productsApi.getAllCatalog(storeId).then((response) => {
      if (active) setNameCatalog(normalizeCatalog(response).products);
    }).catch(() => { /* Saved target names remain available if the catalog cannot be loaded. */ });
    return () => { active = false; };
  }, [storeId]);

  useEffect(() => {
    if (!storeId) return;
    setRules([]);
    let active = true;
    api.get(pricingPath(storeId)).then((pricingRecords) => {
      if (!active) return;
      setRules(pricingRecords.map((record) => fromApi(record, catalog)));
      setCatalogError("");
    }).catch((error) => { if (active) setCatalogError(error.message || "Unable to load dynamic prices and categories."); });
    return () => { active = false; };
  }, [storeId]);

  useEffect(() => {
    if (!editorOpen || !storeId || form.targetType !== "product") return;
    let active = true;
    setProductLoading(true);
    const timer = setTimeout(() => {
      productsApi.getAllCatalog(storeId, { search: targetSearch })
        .then((response) => { if (active) { setProductOptions(normalizeCatalog(response).products); setCatalogError(""); } })
        .catch((error) => { if (active) setCatalogError(error.message || "Unable to search products."); })
        .finally(() => { if (active) setProductLoading(false); });
    }, targetSearch ? 250 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [editorOpen, storeId, form.targetType, targetSearch]);

  useEffect(() => {
    if (!editorOpen || !storeId || form.targetType !== "category") return;
    let active = true;
    getStoreCategories(storeId).then((categories) => {
      if (!active) return;
      setCatalog({ categories: (Array.isArray(categories) ? categories : []).map((category) => {
        const payload = readCategoryPayload(category);
        return { ...category, id: category.id ?? category.slug ?? category.category_name ?? category.name,
          name: category.name || category.category_name || category.categoryName || payload.category_name || payload.categoryName || payload.name || category.title || "Unnamed category",
          parentId: category.parentId ?? category.parent_id ?? category.parent_category_id ?? payload.parent_category_id ?? "" };
      }) });
      setCatalogError("");
    }).catch((error) => { if (active) setCatalogError(error.message || "Unable to load categories."); });
    return () => { active = false; };
  }, [editorOpen, storeId, form.targetType]);

  const targets = useMemo(() => form.targetType === "product" ? productOptions : flattenCategories(catalog.categories), [catalog, form.targetType, productOptions]);
  const visibleTargets = useMemo(() => form.targetType === "product" ? targets : targets.filter((item) => item.name?.toLowerCase().includes(targetSearch.toLowerCase())).slice(0, 10), [form.targetType, targets, targetSearch]);
  const selectedTarget = targets.find((item) => String(item.id) === String(form.targetId)) || (form.targetId && form.targetName ? { id: form.targetId, name: form.targetName, price: form.targetPrice } : null);
  const productId = form.productId || "";
  const variableProduct = form.targetType === "product" && form.variableProduct;
  const selectedProduct = productOptions.find((item) => String(item.id) === String(productId)) ||
    (productId ? { id: productId, name: form.productName, price: form.productPrice } : selectedTarget);
  const productChoices = useMemo(() => {
    const ids = new Set(productOptions.map((item) => String(item.id)));
    const options = productOptions.filter((item) => !item.parentId || String(item.parentId) === "0" || !ids.has(String(item.parentId)));
    return selectedProduct && !options.some((item) => String(item.id) === String(selectedProduct.id)) ? [selectedProduct, ...options] : options;
  }, [productOptions, selectedProduct]);
  const variableIds = useMemo(() => new Set(productOptions.filter((item) => item.parentId && String(item.parentId) !== "0").map((item) => String(item.parentId))), [productOptions]);
  const catalogOptions = useMemo(() => catalogVariations(
    productOptions.find((item) => String(item.id) === String(productId)), productOptions
  ), [productOptions, productId]);
  const selectedVariation = variations.find((item) => String(item.id) === String(form.targetId));
  useEffect(() => {
    setVariations(catalogOptions);
    setVariationError("");
    setVariationLoading(false);
    if (!editorOpen || !storeId || !variableProduct || !productId) return;
    let active = true;
    setVariationLoading(true);
    productsApi.getVariations(storeId, productId).then((response) => {
      if (!active) return;
      setVariations(mergeVariations([...catalogOptions, ...variationRows(response)]));
    }).catch((error) => {
      if (active && !catalogOptions.length) setVariationError(error.message || "Unable to load product variations.");
    }).finally(() => { if (active) setVariationLoading(false); });
    return () => { active = false; };
  }, [editorOpen, storeId, variableProduct, productId, catalogOptions]);

  useEffect(() => {
    if (!editingId || form.targetType !== "product" || !form.targetId) return;
    let active = true;
    const targetId = form.targetId;
    productsApi.getProduct(storeId, targetId).then((response) => {
      if (!active) return;
      const raw = response?.product ?? response?.data?.product ?? response?.data ?? response;
      if (!raw || typeof raw !== "object") return;
      const product = normalizeProduct(raw);
      const parentId = product.parentId;
      if (parentId && String(parentId) !== String(targetId)) {
        setForm((previous) => String(previous.targetId) !== String(targetId) ? previous : {
          ...previous, productId: String(parentId), productName: raw.parent_name || previous.targetName,
          variableProduct: true, targetPrice: product.salePrice || product.price || previous.targetPrice,
        });
        productsApi.getProduct(storeId, parentId).then((parentResponse) => {
          if (!active) return;
          const parent = parentResponse?.product ?? parentResponse?.data?.product ?? parentResponse?.data ?? parentResponse;
          const name = normalizeProduct(parent).name;
          if (name) setForm((previous) => String(previous.productId) === String(parentId) ? { ...previous, productName: name } : previous);
        }).catch(() => {});
      } else if (isVariable(product)) {
        setForm((previous) => ({ ...previous, productId: String(product.id), productName: product.name, variableProduct: true, targetId: "", targetName: "", targetPrice: "" }));
      }
    }).catch(() => { /* Keep the saved target available if product details cannot be loaded. */ });
    return () => { active = false; };
  }, [editingId, storeId, form.targetType]);
  const selectProduct = (item) => {
    const variable = isVariable(item) || catalogVariations(item, productOptions).length > 0;
    setForm((previous) => ({ ...previous, productId: String(item.id), productName: item.name, productPrice: item.price,
      variableProduct: variable, targetId: variable ? "" : String(item.id), targetName: variable ? "" : item.name,
      targetPrice: variable ? "" : item.salePrice || item.price || "" }));
    setTargetSearch("");
  };
  const startCreate = () => { setEditingId(null); setForm(blank()); setSearch(""); setTargetSearch(""); setNotice(""); };
  const startEdit = (item) => {
    const scheduleType = item.scheduleType || (item.dateRules?.length ? "date" : "type");
    setEditingId(item.id);
    setForm({ ...item, ...(item.targetType === "product" ? { productId: item.targetId, productName: item.targetName, productPrice: item.targetPrice } : {}), scheduleType, typeRules: (item.typeRules?.length ? item.typeRules : scheduleType === "type" ? [newTypeRule()] : []).map((rule) => item.targetType === "category" ? { ...rule, priceType: "percentage", dynamicPrice: rule.priceType === "fixed" ? "" : rule.dynamicPrice } : rule), dateRules: (item.dateRules?.length ? item.dateRules : scheduleType === "date" ? [newDateRule()] : []).map((rule) => item.targetType === "category" ? { ...rule, priceType: "percentage", dynamicPrice: rule.priceType === "fixed" ? "" : rule.dynamicPrice } : rule) });
    setSearch(""); setTargetSearch(""); setNotice("");
  };
  const update = (key, value) => setForm((previous) => ({ ...previous, [key]: value }));
  const updateRule = (key, index, field, value) => update(key, form[key].map((row, rowIndex) => rowIndex === index ? { ...row, [field]: value } : row));
  const selectSchedule = (scheduleType) => setForm((previous) => ({
    ...previous,
    scheduleType,
    typeRules: scheduleType === "type" ? (previous.typeRules.length ? previous.typeRules : [{ ...newTypeRule(), priceType: previous.targetType === "category" ? "percentage" : "fixed" }]) : previous.typeRules,
    dateRules: scheduleType === "date" ? (previous.dateRules.length ? previous.dateRules : [{ ...newDateRule(), priceType: previous.targetType === "category" ? "percentage" : "fixed" }]) : previous.dateRules,
  }));
  const save = async (event) => {
    event.preventDefault();
    if (!storeId || !selectedTarget || busy) return;
    if (form.scheduleType === "date" && form.dateRules.some((row) => !row.startDay || !row.endDay)) {
      setNotice("Start Day and End Day are required for every rule.");
      return;
    }
    const invalidPrice = (form.scheduleType === "date" ? form.dateRules : form.typeRules)
      .map((row) => priceError(selectedTarget.price, row, form.targetType)).find(Boolean);
    if (invalidPrice) { setNotice(invalidPrice); return; }
    if ((form.scheduleType === "date" ? form.dateRules : form.typeRules).some((row) => row.startTime === row.endTime)) { setNotice("Start Time and End Time must be different for every rule."); return; }
    const scheduleRows = form.scheduleType === "date" ? form.dateRules : form.typeRules;
    const keys = scheduleRows.map((row) => JSON.stringify(form.scheduleType === "date" ? [row.startDay, row.endDay, row.startTime, row.endTime] : [row.day, row.startTime, row.endTime]));
    if (new Set(keys).size !== keys.length) { setNotice(form.scheduleType === "date" ? "A rule with the same Start Day, End Day, Start Time, and End Time already exists." : "A rule with the same day, Start Time, and End Time already exists."); return; }
    setBusy(true); setNotice("");
    try {
      const url = pricingPath(storeId);
      if (editingId) await api.put(`${url}/${encodeURIComponent(editingId)}`, toApi(form));
      else await api.post(url, toApi(form));
      const records = await api.get(url);
      setRules(records.map((record) => fromApi(record, catalog)));
      setForm(blank()); setEditingId(null); setNotice("Dynamic price saved.");
    } catch (error) { setNotice(error.message || "Unable to save dynamic price."); }
    finally { setBusy(false); }
  };
  const setStatus = async (id, active) => {
    if (busy) return;
    setBusy(true); setNotice("");
    if (!active) setDeactivationError("");
    try {
      await api.patch(`${pricingPath(storeId)}/${encodeURIComponent(id)}/status`, { active });
      setRules((previous) => previous.map((item) => item.id === id ? { ...item, isDeleted: !active, updatedAt: new Date().toISOString() } : item));
      setNotice(active ? "Dynamic price activated." : "Dynamic price deactivated.");
      if (!active) setDeactivationTarget(null);
    } catch (error) {
      const message = error.message || "Unable to change dynamic price status.";
      if (active) setNotice(message);
      else setDeactivationError(message);
    }
    finally { setBusy(false); }
  };
  const requestDeactivation = (item) => {
    setDeactivationError("");
    setDeactivationTarget(item);
  };
  const displayNames = useMemo(() => productDisplayNames(nameCatalog), [nameCatalog]);
  const displayRules = useMemo(() => rules.map((item) => item.targetType === "product" && displayNames.has(item.targetId)
    ? { ...item, targetName: displayNames.get(item.targetId) } : item), [rules, displayNames]);
  const filteredRules = displayRules.filter((item) => {
    const matchesSearch = `${item.targetName || ""} ${item.targetType || ""} ${item.scheduleType || ""}`.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "all" || pricingStatus(item).toLowerCase() === statusFilter;
    const matchesSchedule = scheduleFilter === "all" || (item.scheduleType || "type") === scheduleFilter;
    return matchesSearch && matchesStatus && matchesSchedule;
  });
  const totalPages = Math.max(1, Math.ceil(filteredRules.length / pageSize));
  const paginatedRules = filteredRules.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  useEffect(() => setCurrentPage(1), [search, statusFilter, scheduleFilter, pageSize]);
  const currency = store?.currency || "USD";
  const currencySymbol = store?.currencySymbol;
  const viewingRuleFields = viewingRule
    ? (viewingRule.scheduleType === "date" ? viewingRule.dateRules : viewingRule.typeRules).map((rule, index) => {
      const isPercentage = viewingRule.targetType === "category" || rule.priceType === "percentage";
      const change = isPercentage
        ? `${rule.changeDirection === "decrease" ? "Decrease" : "Increase"} ${rule.dynamicPrice}%`
        : `New price ${price(rule.dynamicPrice, currency, currencySymbol)}`;
      const label = viewingRule.scheduleType === "date"
        ? `Date rule ${index + 1}`
        : rule.day || `Rule ${index + 1}`;
      const dateRange = viewingRule.scheduleType === "date"
        ? `${rule.startDay || "—"} to ${rule.endDay || "—"} - `
        : "";
      return {
        label,
        value: `${dateRange}${rule.startTime || "—"}-${rule.endTime || "—"} - ${change} - ${rule.enabled ? "Enabled" : "Disabled"}`,
      };
    })
    : [];
  const viewingSections = viewingRule ? [
    {
      title: "Configuration",
      className: "dynamic-pricing-configuration",
      fields: [
        { label: "Target type", value: viewingRule.targetType === "category" ? "Category" : "Product" },
        { label: "Schedule", value: viewingRule.scheduleType === "date" ? "Date range based" : "Day wise" },
        { label: "Created at", value: viewingRule.createdAt, render: value => <PricingTimestamp value={value} /> },
        { label: "Updated at", value: viewingRule.updatedAt, render: value => <PricingTimestamp value={value} /> },
        { label: "Status", value: pricingStatus(viewingRule), render: value => value },
      ],
    },
    {
      title: "Pricing rules",
      fields: viewingRuleFields.length ? viewingRuleFields : [{ label: "Rules", value: "No pricing rules" }],
    },
  ] : [];

  if (editorOpen) {
    return <div className={`dynamic-pricing-page${embedded ? " is-embedded" : ""}`}>
      <div className="dynamic-pricing-header is-editor"><div><h1>{editingId ? "Edit dynamic price" : "Create dynamic price"}</h1><p>Configure time based pricing rules for a product or category.</p></div>
        <BackButton onClick={startCreate}> Back to Dynamic Pricing</BackButton></div>
      {notice && <div className="dynamic-pricing-popup-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setNotice(""); }}>
        <div className="dynamic-pricing-popup" role="alertdialog" aria-modal="true" aria-labelledby="dynamic-pricing-popup-title" aria-describedby="dynamic-pricing-popup-message" onKeyDown={(event) => { if (event.key === "Escape") setNotice(""); }}>
          <div className="dynamic-pricing-popup-icon"><i className="bi bi-exclamation-circle" aria-hidden="true" /></div>
          <h2 id="dynamic-pricing-popup-title">Unable to save dynamic price</h2>
          <p id="dynamic-pricing-popup-message">{notice}</p>
          <button type="button" autoFocus onClick={() => setNotice("")}>OK</button>
        </div>
      </div>}
      <form className="dynamic-pricing-form" onSubmit={save} autoComplete="off"><section className="dynamic-pricing-form-card dynamic-price-form">
           <div className="dynamic-pricing-field-grid">
        
          <div className="dynamic-target-row"><label className="dynamic-pricing-field"><span>Dynamic price for <b>*</b></span><FilterDropdown aria-label="Dynamic price for" value={form.targetType} onChange={(e) => { const targetType = e.target.value; setForm((previous) => ({ ...previous, targetType, targetId: "", targetName: "", targetPrice: "", productId: "", productName: "", productPrice: "", variableProduct: false, typeRules: previous.typeRules.map((rule) => targetType === "category" ? { ...rule, priceType: "percentage", dynamicPrice: rule.priceType === "fixed" ? "" : rule.dynamicPrice } : rule), dateRules: previous.dateRules.map((rule) => targetType === "category" ? { ...rule, priceType: "percentage", dynamicPrice: rule.priceType === "fixed" ? "" : rule.dynamicPrice } : rule) })); setTargetSearch(""); }}><option value="product">Product</option><option value="category">Category</option></FilterDropdown></label>
          <div className="dynamic-pricing-field"><span>{form.targetType === "product" ? "Select product" : "Select category"} <b>*</b></span>
            {form.targetType === "product" ? <FilterDropdown
              aria-label="Select product"
              value={productId || form.targetId}
              placeholder="Select product"
              searchable
              placement="below"
              maxMenuHeight={400}
              searchPlaceholder="Search products..."
              emptyMessage={productLoading ? "Loading products..." : "No products found."}
              onSearch={setTargetSearch}
              onChange={(event) => {
                const item = targets.find((option) => String(option.id) === event.target.value);
                if (item) selectProduct(item);
              }}
            >
              {productChoices.map((item) => <option key={item.id} value={String(item.id)}>{`${item.name || "Product"}${isVariable(item) || item.variations?.length || variableIds.has(String(item.id)) ? " (Variable)" : item.price !== "" && item.price != null ? ` — ${price(item.price, currency, currencySymbol)}` : ""}`}</option>)}
            </FilterDropdown> : <TargetPicker type="category" selected={selectedTarget} options={visibleTargets} search={targetSearch} onSearch={setTargetSearch}
              onSelect={(item) => setForm((previous) => ({ ...previous, targetId: String(item.id), targetName: item.name, targetPrice: item.price ?? "" }))}
              currency={currency} symbol={currencySymbol} />}
            <small>{catalogError || (form.targetType === "product" ? "" : "Search categories. Showing up to 10 results.")}</small>
          </div>
          {variableProduct && <div className="dynamic-pricing-field"><span>Select variation <b>*</b></span>
            <FilterDropdown aria-label="Select variation" required value={form.targetId} placeholder="Select variation"
              disabled={variationLoading || !variations.length}
              onChange={(event) => {
                const item = variations.find((variation) => String(variation.id) === event.target.value);
                if (item) setForm((previous) => ({ ...previous, targetId: String(item.id), targetName: `${previous.productName || "Product"} — ${variationLabel(item)}`, targetPrice: item.price ?? "" }));
              }}>
              {variations.map((item) => <option key={item.id} value={String(item.id)}>{`${variationLabel(item)}${item.price !== "" && item.price != null ? ` — ${price(item.price, currency, currencySymbol)}` : ""}`}</option>)}
            </FilterDropdown>
              <small>{variationError || (variationLoading && !variations.length ? "Loading variations..." : !variations.length ? "No variations found for this product." : `${variations.length} variations available.`)}</small>
          </div>}
          <label className="dynamic-pricing-field"><span>Pricing schedule <b>*</b></span><FilterDropdown aria-label="Pricing schedule" required value={form.scheduleType} onChange={(e) => selectSchedule(e.target.value)} placeholder="Choose a schedule type"><option value="type">Day wise (day of week)</option><option value="date">Date range based</option></FilterDropdown></label></div>
        </div>
        {form.scheduleType === "type" && <RuleSection rows={form.typeRules} kind="typeRules" onChange={updateRule} onAdd={() => update("typeRules", [...form.typeRules, { ...newTypeRule(), priceType: form.targetType === "category" ? "percentage" : "fixed" }])} onRemove={(index) => update("typeRules", form.typeRules.filter((_, rowIndex) => index !== rowIndex))} currency={currency} symbol={currencySymbol} existingPrice={form.targetType === "product" ? form.targetPrice : undefined} targetType={form.targetType} />}
        {form.scheduleType === "date" && <RuleSection rows={form.dateRules} kind="dateRules" onChange={updateRule} onAdd={() => update("dateRules", [...form.dateRules, { ...newDateRule(), priceType: form.targetType === "category" ? "percentage" : "fixed" }])} onRemove={(index) => update("dateRules", form.dateRules.filter((_, rowIndex) => index !== rowIndex))} currency={currency} symbol={currencySymbol} existingPrice={form.targetType === "product" ? form.targetPrice : undefined} targetType={form.targetType} />}
      </section>
      <div className="dynamic-pricing-form-actions"><SecondaryButton className="dynamic-pricing-cancel" onClick={startCreate}>Cancel</SecondaryButton><PrimaryButton className="dynamic-pricing-save" type="submit" disabled={!selectedTarget || (variableProduct && (variationLoading || !selectedVariation)) || busy}>{busy ? "Saving..." : "Save dynamic price"}</PrimaryButton></div>
      </form>
    </div>;
  }

  return <div className={`dynamic-pricing-page${embedded ? " is-embedded" : ""}`}>
    <div className="dynamic-pricing-header"><div><h1>Dynamic Pricing</h1><p>Create and manage time based prices for products and categories in this store.</p></div><PrimaryButton className="dynamic-pricing-create" onClick={() => update("_creating", true)}><i className="bi bi-plus-lg" />Create dynamic price</PrimaryButton></div>
    {(notice || catalogError) && <div className={`dynamic-pricing-notice${catalogError ? " error" : ""}`} role={catalogError ? "alert" : "status"}><i className="bi bi-info-circle" />{notice || catalogError}</div>}
    <div className="dynamic-pricing-card dynamic-pricing-list-card"><FiltersBar
      className="dynamic-pricing-toolbar"
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder="Search dynamic prices..."
      filters={[{ key: "status", label: "Status", value: statusFilter, options: [
        { label: "All", value: "all" }, { label: "Active", value: "active" }, { label: "Inactive", value: "inactive" },
      ], onChange: setStatusFilter }, { key: "schedule", label: "Schedule", value: scheduleFilter, options: [
        { label: "All schedules", value: "all" }, { label: "Day wise", value: "type" }, { label: "Date range based", value: "date" },
      ], onChange: setScheduleFilter }]}
      onClear={() => { setSearch(""); setStatusFilter("all"); setScheduleFilter("all"); setCurrentPage(1); }}
    />
      <div className="dynamic-pricing-table-wrapper"><table className="dynamic-pricing-table"><thead><tr><th>Applies to</th><th>Schedule</th><th>Rules</th><th>Status</th><th>Created At</th><th>Updated At</th><th>Actions</th></tr></thead><tbody>
        {paginatedRules.map((item) => <tr key={item.id} style={{ cursor: "pointer" }} onClick={(event) => { if (event.target.closest('button, a, input, select, textarea, label, [role="button"], [contenteditable="true"]')) return; setViewingRule(item); }}><td> {item.targetName}</td><td>{item.scheduleType === "date" ? "Date range based" : "Day wise"}</td><td>{item.scheduleType === "date" ? item.dateRules?.length || 0 : item.typeRules?.length || 0}</td><td><StatusBadge status={pricingStatus(item)} /></td><td><PricingTimestamp value={item.createdAt} /></td><td><PricingTimestamp value={item.updatedAt} /></td><td className="dynamic-row-actions"><ListActions onView={() => setViewingRule(item)} onEdit={item.isDeleted ? undefined : () => startEdit(item)} onActivate={item.isDeleted ? () => setStatus(item.id, true) : undefined} onDelete={item.isDeleted ? undefined : () => requestDeactivation(item)} viewLabel={`View ${item.targetName || "dynamic price"}`} editLabel="Edit dynamic price" activateLabel="Activate dynamic price" deleteLabel="Deactivate dynamic price" /></td></tr>)}
        {!filteredRules.length && <tr><td className="dynamic-pricing-empty" colSpan="7"><strong>{rules.length ? "No matching dynamic prices" : "No dynamic prices yet"}</strong><p>{rules.length ? "Try another status or search term." : "Create a dynamic price to configure product or category schedules."}</p></td></tr>}
      </tbody></table></div>
      <Pagination currentPage={currentPage} totalPages={totalPages} totalItems={filteredRules.length} pageSize={pageSize}
        onPageChange={setCurrentPage} onPageSizeChange={(size) => { setPageSize(size); setCurrentPage(1); }} itemLabel="dynamic prices" showWhenEmpty />
    </div>
    <DeleteConfirmationDialog
      isOpen={Boolean(deactivationTarget)}
      title="Deactivate dynamic price?"
      message={deactivationTarget ? `"${deactivationTarget.targetName}" will become inactive. You can reactivate it later.` : ""}
      cancelLabel="Cancel"
      confirmLabel="Deactivate"
      busyLabel="Deactivating..."
      busy={busy}
      error={deactivationError}
      iconClassName="bi bi-slash-circle"
      onCancel={() => {
        if (!busy) {
          setDeactivationTarget(null);
          setDeactivationError("");
        }
      }}
      onConfirm={() => deactivationTarget && setStatus(deactivationTarget.id, false)}
    />
    <BentoDetailModal
      open={Boolean(viewingRule)}
      onClose={() => setViewingRule(null)}
      headerIcon="bi-graph-up-arrow"
      title="Dynamic price details"
      code={viewingRule?.id}
      hero={viewingRule ? {
        title: viewingRule.targetName || "Dynamic price",
        subtitle: viewingRule.targetType === "category" ? "Category pricing" : "Product pricing",
        icon: "bi-graph-up-arrow",
      } : null}
      layout="bento-2"
      containerClassName="dynamic-pricing-details-modal"
      sections={viewingSections}
    />
  </div>;
}

function RuleSection({ rows, kind, onChange, onAdd, onRemove, currency, symbol, existingPrice, targetType }) {
  return <div className="dynamic-inline-rule-list">{rows.map((row, index) => <div className="dynamic-inline-rule" key={index}>
      {index > 0 && <button className="dynamic-remove-rule" type="button" onClick={() => onRemove(index)}><i className="bi bi-trash" /> Remove rule</button>}
      <div className="dynamic-pricing-rule-fields">
        {kind === "typeRules" ? <label className="dynamic-pricing-field"><span>Type (day) <b>*</b></span><FilterDropdown aria-label="Type (day)" required value={row.day} onChange={(e) => onChange(kind, index, "day", e.target.value)}>{days.map((day) => <option key={day} value={day}>{day}</option>)}</FilterDropdown></label> : <>
          <div className="dynamic-pricing-field"><span>Start Day <b>*</b></span><CalendarField label="Start Day" value={row.startDay} showLabel={false} onChange={(value) => onChange(kind, index, "startDay", value)} /></div>
          <div className="dynamic-pricing-field"><span>End Day <b>*</b></span><CalendarField label="End Day" value={row.endDay} showLabel={false} onChange={(value) => onChange(kind, index, "endDay", value)} /></div>
        </>}
        <label className="dynamic-pricing-field"><span>Start Time <b>*</b></span><PricingTimePicker value={row.startTime} onChange={(value) => onChange(kind, index, "startTime", value)} label="Start Time" /></label>
        <label className="dynamic-pricing-field"><span>End Time <b>*</b></span><PricingTimePicker value={row.endTime} onChange={(value) => onChange(kind, index, "endTime", value)} label="End Time" /></label>
        {targetType === "product" && <label className="dynamic-pricing-field"><span>Price (Existing)</span><input value={price(existingPrice, currency, symbol)} disabled readOnly /></label>}
        {targetType === "product" && <label className="dynamic-pricing-field"><span>Dynamic price type <b>*</b></span><FilterDropdown aria-label="Dynamic price type" required value={row.priceType || "fixed"} onChange={(e) => onChange(kind, index, "priceType", e.target.value)}><option value="fixed">Fixed</option><option value="percentage">Percentage</option></FilterDropdown></label>}
        {(targetType === "category" || (row.priceType || "fixed") === "percentage") && <label className="dynamic-pricing-field"><span>Change direction <b>*</b></span><select value={row.changeDirection || "increase"} onChange={(e) => onChange(kind, index, "changeDirection", e.target.value)}><option value="increase">Increase</option><option value="decrease">Decrease</option></select></label>}
        <label className="dynamic-pricing-field"><span>{targetType === "category" || (row.priceType || "fixed") === "percentage" ? "Change (%)" : "New price"} <b>*</b></span><MoneyInput min="0" max={(targetType === "category" || (row.priceType || "fixed") === "percentage") && row.changeDirection === "decrease" ? "100" : undefined} step="0.01" required value={row.dynamicPrice} onChange={(e) => onChange(kind, index, "dynamicPrice", e.target.value)} placeholder="0.00" />{priceError(existingPrice, row, targetType) && <small className="dynamic-price-error" role="alert">{priceError(existingPrice, row, targetType)}</small>}</label>
        {targetType === "product" && (row.priceType || "fixed") === "percentage" && <label className="dynamic-pricing-field"><span>New price</span><input value={effectiveRulePrice(existingPrice, row, currency, symbol)} disabled readOnly /></label>}
        {targetType === "product" && <label className="dynamic-pricing-field"><span>Changed amount</span><input value={changedRuleAmount(existingPrice, row, currency, symbol)} disabled readOnly /></label>}
      </div>
      <label className="dynamic-pricing-toggle dynamic-status-toggle"><input type="checkbox" checked={row.enabled} onChange={(e) => onChange(kind, index, "enabled", e.target.checked)} /><span>{row.enabled ? "Active" : "Inactive"}</span></label>
    </div>)}<SecondaryButton className="dynamic-add-rule" onClick={onAdd}><i className="bi bi-plus-lg" /> Add another rule</SecondaryButton></div>;
}

function PricingTimePicker({ value, onChange, label }) {
  const [storedHour, minute = "00"] = (value || "09:00").split(":");
  const hourNumber = Number(storedHour);
  const parts = {
    hour: String(hourNumber % 12 || 12).padStart(2, "0"),
    minute,
    period: hourNumber >= 12 ? "PM" : "AM",
  };
  const update = (key, nextValue) => {
    const updated = { ...parts, [key]: nextValue };
    const hour = Number(updated.hour) % 12 + (updated.period === "PM" ? 12 : 0);
    onChange(`${String(hour).padStart(2, "0")}:${updated.minute}`);
  };

  return <div className="dynamic-pricing-time-picker">
    <FilterDropdown aria-label={`${label} hour`} required value={parts.hour} onChange={(event) => update("hour", event.target.value)}>
      {ruleHours.map((hour) => <option key={hour} value={hour}>{hour}</option>)}
    </FilterDropdown>
    <FilterDropdown aria-label={`${label} minute`} value={parts.minute} onChange={(event) => update("minute", event.target.value)}>
      {ruleMinutes.map((minuteOption) => <option key={minuteOption} value={minuteOption}>{minuteOption}</option>)}
    </FilterDropdown>
    <FilterDropdown aria-label={`${label} AM or PM`} value={parts.period} onChange={(event) => update("period", event.target.value)}>
      <option value="AM">AM</option>
      <option value="PM">PM</option>
    </FilterDropdown>
  </div>;
}

function TargetPicker({ type, selected, options, search, onSearch, onSelect, loading, currency, symbol }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const outside = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  const label = (item) => type === "category" ? item.name : `${item.name}${item.price !== "" && item.price != null ? ` — ${price(item.price, currency, symbol)}` : ""}`;
  return <div className="dynamic-target-picker" ref={rootRef}>
    <button type="button" className="dynamic-target-trigger" role="combobox" aria-expanded={open} aria-label={`Select ${type}`}
      onClick={() => setOpen((value) => !value)}><span>{selected ? label(selected) : `Select ${type}`}</span><i className="bi bi-chevron-down" /></button>
    {open && <div className="dynamic-target-menu">
      <input ref={inputRef} type="search" value={search} onChange={(event) => onSearch(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }} placeholder={`Search ${type}s...`} aria-label={`Search ${type}s`} />
      <div className="dynamic-target-options" role="listbox">
        {options.map((item) => <button type="button" role="option" aria-selected={String(selected?.id) === String(item.id)} key={item.id}
          onClick={() => { onSelect(item); setOpen(false); onSearch(""); }}>{label(item)}</button>)}
        {!options.length && <p>{loading ? "Loading products..." : "No matches found."}</p>}
      </div>
    </div>}
  </div>;
}

export default DynamicPricing;
