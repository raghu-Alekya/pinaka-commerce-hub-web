import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pendingStoreRead } from "../api/http";
import { productsApi } from "../api/products";
import { getStoreCategories, readCategoryPayload } from "../api/categories";
import { getStoreTags, readTagPayload } from "../api/tags";
import { listProductAttributeTerms, listProductAttributes } from "../api/productAttributes";
import { uploadStoreImage } from "../api/storeImages";
import { storeMediaApi } from "../api/media";
import FilterDropdown from "../components/FilterDropdown";
import DeleteConfirmationDialog from "../components/DeleteConfirmationDialog";
import { BackButton, PrimaryButton, SecondaryButton } from "../components/Buttons";
import MoneyInput from "../components/MoneyInput";
import { getPosCurrencyTax } from "./pos/pos/currency-tax/api";
import "../styles/product-manager.css";

const blankProduct = () => ({
  name: "", type: "simple", status: "active", sku: "", price: "", salePrice: "", description: "",
  category: "", categoryId: "", categoryIds: [], brand: "", image: "", quantity: "", stockStatus: "instock",
  manageStock: true, lowStockAmount: "", isCombo: "No", discountAutoApply: "no",
  mixMatchDiscountType: "", mixMatchDiscountAmount: "0", metaData: [], tags: [], attributes: [], variations: [], taxStatus: "taxable", taxClass: "",
});
const MEDIA_PAGE_SIZE = 10;

function generateSlug(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function mediaDisplayUrl(value) {
  const url = String(value || "").trim();
  if (!url || /^(?:https?:)?\/\//i.test(url) || /^(?:data|blob):/i.test(url) || url.startsWith("/")) return url;
  return `/uploads/${url.replace(/^\/+/, "")}`;
}

const valueOf = (product, ...keys) => keys.map((key) => product?.[key]).find((value) => value !== undefined && value !== null) ?? "";

function csvCell(value) {
  const text = Array.isArray(value) ? JSON.stringify(value) : String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function tagDisplayName(value) {
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  if (!value || typeof value !== "object") return "";
  return tagDisplayName(value.name ?? value.tag_name ?? value.tagName ?? value.label ?? value.value);
}

function readProductForm(product) {
  if (!product) return blankProduct();
  const metadata = product.meta_data ?? product.metaData ?? [];
  const metadataValue = (key, fallback) => {
    if (Array.isArray(metadata)) return metadata.find((item) => item?.key === key)?.value ?? fallback;
    return metadata?.[key] ?? fallback;
  };
 return {
    ...blankProduct(), ...product,
    status: product.status || "active",
   isCombo: String(product.is_combo ?? product.isCombo ?? "No").toLowerCase() === "yes" || product.is_combo === true || product.isCombo === true ? "Yes" : "No",
    discountAutoApply: String(metadataValue("_pinaka_discount_auto_apply", "no")),
    mixMatchDiscountType: String(metadataValue("_mix_match_discount_type", "")),
    mixMatchDiscountAmount: String(metadataValue("_mix_match_discount_amount", "0")),
    metaData: Array.isArray(metadata) ? metadata : Object.entries(metadata || {}).map(([key, value]) => ({ key, value })),
    type: String(product.type || "simple").toLowerCase() === "variable" ? "variable" : "simple",
    tags: (Array.isArray(product.tags) ? product.tags : String(product.tags || "").split(","))
      .map(tagDisplayName).filter(Boolean),
    categoryIds: Array.isArray(product.categoryIds) && product.categoryIds.length ? product.categoryIds.map(String)
      : product.categoryId ? [String(product.categoryId)]
      : Array.isArray(product.categories) ? product.categories.map((item) => String(item?.id ?? item?.name ?? item ?? "")).filter(Boolean) : [],
    attributes: Array.isArray(product.attributes) ? product.attributes.map((a) => ({
      id: a.id ?? a.attributeId ?? a.attribute_id ?? a.slug ?? a.name,
      name: a.name || a.title || "",
      options: normalizeAttributeOptions(a.options ?? a.terms ?? a.values),
      variation: true,
    })) : [],
    variations: Array.isArray(product.variations) ? product.variations.map((v) => ({ ...v, attributes: Array.isArray(v.attributes) ? v.attributes : [], sku: v.sku || "", price: v.regular_price ?? v.regularPrice ?? v.price ?? "", salePrice: v.salePrice ?? v.sale_price ?? "", manageStock: v.manageStock ?? v.manage_stock ?? (v.quantity != null), quantity: v.quantity ?? v.stock_quantity ?? "", stockStatus: v.stockStatus ?? v.stock_status ?? "instock", useParentSku: Boolean(v.useParentSku), useParentTax: v.useParentTax ?? v.use_parent_tax ?? true, taxStatus: v.taxStatus ?? v.tax_status ?? product.taxStatus ?? product.tax_status ?? "taxable", taxClass: v.taxClass ?? v.tax_class ?? product.taxClass ?? product.tax_class ?? "", useParentImage: v.useParentImage ?? !v.image })) : [],
  };
}

function normalizeAttributeOptions(value) {
  const values = Array.isArray(value) ? value : Array.isArray(value?.data) ? value.data : typeof value === "string" ? value.split(",") : [];
  return values.map((item) => typeof item === "string" || typeof item === "number" ? String(item) : item?.name ?? item?.value ?? item?.slug ?? "").map((item) => item.trim()).filter(Boolean);
}

function normalizeAttributeCatalog(item) {
  return {
    id: item.id ?? item.attributeId ?? item.attribute_id ?? item.slug ?? item.name,
    name: item.name || item.title || "Unnamed attribute",
    terms: normalizeAttributeOptions(item.terms ?? item.options ?? item.values),
  };
}

function attributeRows(response) {
  const candidates = [response, response?.data, response?.result, response?.attributes, response?.product_attributes,
    response?.data?.data, response?.data?.attributes, response?.data?.product_attributes,
    response?.result?.data, response?.result?.attributes, response?.result?.product_attributes];
  return candidates.find(Array.isArray) || [];
}

function attributeTerms(response) {
  const candidates = [response, response?.data, response?.terms, response?.items, response?.result,
    response?.data?.data, response?.data?.terms, response?.data?.items,
    response?.result?.data, response?.result?.terms, response?.result?.items];
  const values = candidates.find(Array.isArray) || [];
  return normalizeAttributeOptions(values);
}

function extractTaxClasses(response) {
  let current = response;
  for (let depth = 0; depth < 6 && current; depth += 1) {
    if (typeof current === "string") {
      try { current = JSON.parse(current); } catch { return []; }
    }
    if (!current || typeof current !== "object" || Array.isArray(current)) return [];
    const rows = current.taxClasses ?? current.tax_classes ?? current.taxclasses;
    if (Array.isArray(rows)) return rows.map((item) => {
      const name = item?.name ?? item?.class_name ?? item?.tax_class ?? item?.taxClass ?? item?.slug;
      return name ? { id: item.id ?? item.tax_class_id ?? item.taxClassId ?? item.slug ?? name, name, rate: item.rate ?? item.tax_rate ?? item.taxRate } : null;
    }).filter(Boolean);
    current = current.configurationValue ?? current.configuration_value ?? current.currencyTax ?? current.currency_tax ?? current.data ?? current.result;
  }
  return [];
}

async function fetchAttributeCatalog(merchantId, storeId, selectedAttributeIds = []) {
  if (!merchantId || !storeId) return [];
  const first = await listProductAttributes(merchantId, storeId, { page: 1, limit: 100 });
  const rows = attributeRows(first);
  const pagination = first?.data?.pagination || first?.pagination || first?.result?.pagination || {};
  const totalPages = Math.max(1, Number(pagination.total_pages ?? pagination.totalPages ?? 1));
  const remaining = await Promise.all(Array.from({ length: Math.min(totalPages - 1, 99) }, (_, index) =>
    listProductAttributes(merchantId, storeId, { page: index + 2, limit: 100 })
  ));
  const allRows = [...rows, ...remaining.flatMap(attributeRows)];
  const selectedIds = new Set(selectedAttributeIds.map(String));
  return Promise.all(allRows.map(async (attribute) => {
    const normalized = normalizeAttributeCatalog(attribute);
    if (normalized.terms.length || !selectedIds.has(String(normalized.id))) return normalized;
    try {
      const response = await listProductAttributeTerms(merchantId, storeId, normalized.id, { page: 1, limit: 100 });
      return { ...normalized, terms: attributeTerms(response) };
    } catch (error) {
      if (error?.name === "AbortError") throw error;
      return normalized;
    }
  }));
}

function buildVariationCombinations(attributes) {
  return attributes.reduce((combinations, attribute) => combinations.flatMap((combination) =>
    attribute.options.map((option) => [...combination, { id: attribute.id, name: attribute.name, option }])
  ), [[]]);
}

function variationKey(attributes = []) {
  return attributes.map((item) => [item.name, item.option ?? item.value ?? ""].join("=")).sort().join("|");
}

function TaxDropdown({ label, value, onChange, onOpen, searchable = false, children }) {
  return <FilterDropdown aria-label={label} value={value} searchable={searchable} onOpen={onOpen} onChange={(event) => onChange(event.target.value)}>{children}</FilterDropdown>;
}

function makeVariations(attributes, previousVariations = []) {
  const previous = new Map(previousVariations.map((variation) => [variationKey(variation.attributes), variation]));
  return buildVariationCombinations(attributes).map((variationAttributes) => {
    const existing = previous.get(variationKey(variationAttributes));
    const name = variationAttributes.map((attribute) => `${attribute.name}: ${attribute.option}`).join(" / ");
    return { ...existing, name, attributes: variationAttributes, sku: existing?.sku || "", useParentSku: Boolean(existing?.useParentSku), useParentTax: existing?.useParentTax !== false, useParentImage: existing?.useParentImage ?? !existing?.image, price: existing?.price ?? "", salePrice: existing?.salePrice ?? "", manageStock: Boolean(existing?.manageStock), quantity: existing?.quantity ?? "", stockStatus: existing?.stockStatus || "instock" };
  });
}

export default function ProductManager({ merchantId, storeId, products, onSaved, onClose, initialProduct = null, initialAction = "edit", startMode = "form", initialCategories, initialTags }) {
  const [mode, setMode] = useState(initialProduct ? "edit" : startMode);
  const [editingProduct, setEditingProduct] = useState(initialProduct);
  const [draft, setDraft] = useState(() => readProductForm(initialProduct));
  const [categoriesTouched, setCategoriesTouched] = useState(false);
  const [tagsTouched, setTagsTouched] = useState(false);
  const [error, setError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(initialAction === "delete" ? initialProduct : null);
  const [variationDeleteTarget, setVariationDeleteTarget] = useState(null);
  const [categories, setCategories] = useState(() => Array.isArray(initialCategories) ? initialCategories : []);
  const [tags, setTags] = useState(() => Array.isArray(initialTags) ? initialTags : []);
  const [availableAttributes, setAvailableAttributes] = useState([]);
  const loadedAttributeTerms = useRef(new Set());
  const [taxClasses, setTaxClasses] = useState([]);
  const [taxClassesLoading, setTaxClassesLoading] = useState(false);
  const taxClassesLoaded = useRef(false);
  const [taxonomyLoading, setTaxonomyLoading] = useState(true);
  const [attributesLoading, setAttributesLoading] = useState(false);
  const [taxonomiesError, setTaxonomiesError] = useState("");
  const [categoriesLoadFailed, setCategoriesLoadFailed] = useState(false);
  const [attributeOptionsUnavailable, setAttributeOptionsUnavailable] = useState(false);
  const [tagSearch, setTagSearch] = useState("");
  const [tagDropdownOpen, setTagDropdownOpen] = useState(false);
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [categorySearch, setCategorySearch] = useState("");
  const [attributeSearch, setAttributeSearch] = useState("");
  const [showAllAttributes, setShowAllAttributes] = useState(false);
  const [productImageFile, setProductImageFile] = useState(null);
  const [imageSourceOpen, setImageSourceOpen] = useState(false);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [mediaItems, setMediaItems] = useState([]);
  const [mediaSearch, setMediaSearch] = useState("");
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaError, setMediaError] = useState("");
  const [mediaPage, setMediaPage] = useState(1);
  const [mediaTotal, setMediaTotal] = useState(0);
  const [mediaTotalPages, setMediaTotalPages] = useState(1);
  const fileInput = useRef(null);
  const imageInputRef = useRef(null);
  const categoryDropdownRef = useRef(null);
  const tagDropdownRef = useRef(null);
  const initialTaxonomyOptions = useRef({ categories: initialCategories, tags: initialTags });
  const loadedAttributeCatalog = useRef("");

  useEffect(() => {
    if (!categoryDropdownOpen && !tagDropdownOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (categoryDropdownOpen && !categoryDropdownRef.current?.contains(event.target)) setCategoryDropdownOpen(false);
      if (tagDropdownOpen && !tagDropdownRef.current?.contains(event.target)) setTagDropdownOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") {
        setCategoryDropdownOpen(false);
        setTagDropdownOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [categoryDropdownOpen, tagDropdownOpen]);

  useEffect(() => {
    if (!storeId) { setCategories([]); setTags([]); setAvailableAttributes([]); setTaxClasses([]); setTaxonomyLoading(false); return undefined; }
    const controller = new AbortController();
    setTaxonomyLoading(true); setTaxonomiesError(""); setCategoriesLoadFailed(false); setAttributeOptionsUnavailable(false);
    const options = initialTaxonomyOptions.current;
    Promise.allSettled([
      Array.isArray(options.categories) ? Promise.resolve(options.categories) : getStoreCategories(storeId),
      Array.isArray(options.tags) ? Promise.resolve(options.tags) : getStoreTags(storeId),
    ]).then(([categoriesResult, tagsResult]) => {
      if (controller.signal.aborted) return;
      if (categoriesResult.status === "fulfilled") {
        setCategories((Array.isArray(categoriesResult.value) ? categoriesResult.value : []).map((item) => {
          const payload = readCategoryPayload(item);
          return { ...item, id: item.id ?? item.slug ?? item.category_name ?? item.name, name: item.name || item.category_name || item.categoryName || payload.category_name || payload.categoryName || payload.name || item.title || "Unnamed category", parentId: item.parentId ?? item.parentCategoryId ?? item.parent_id ?? item.parent_category_id ?? item.parent ?? payload.parent_category_id ?? payload.parent ?? "" };
        }));
      } else if (categoriesResult.reason?.name !== "AbortError") {
        setCategoriesLoadFailed(true);
      }
      if (tagsResult.status === "fulfilled") {
        setTags((Array.isArray(tagsResult.value) ? tagsResult.value : []).map((item, index) => {
          const row = item && typeof item === "object" ? item : {};
          const payload = readTagPayload(row);
          const name = [row.name, row.tag_name, row.tagName, payload.tag_name, payload.tagName, payload.name, row.title, item]
            .map(tagDisplayName).find(Boolean);
          return { ...row, id: row.id ?? row.tag_id ?? row.slug ?? name ?? `tag-${index}`, name: name || "Unnamed tag" };
        }).filter((item) => item.name !== "Unnamed tag"));
      }
      const failedOptions = [["Categories", categoriesResult], ["Tags", tagsResult]]
        .filter(([, result]) => result.status === "rejected" && result.reason?.name !== "AbortError")
        .map(([name, result]) => `${name}: ${result.reason?.message || "request failed"}`);
      if (failedOptions.length) setTaxonomiesError(`Store catalog options could not be loaded. ${failedOptions.join("; ")}`);
    }).finally(() => { if (!controller.signal.aborted) setTaxonomyLoading(false); });
    return () => controller.abort();
  }, [merchantId, storeId]);

  const loadTaxClasses = useCallback(() => {
    if (!storeId || taxClassesLoaded.current || taxClassesLoading) return;
    taxClassesLoaded.current = true;
    setTaxClassesLoading(true);
    getPosCurrencyTax(storeId)
      .then((response) => setTaxClasses(extractTaxClasses(response)))
      .catch(() => { taxClassesLoaded.current = false; setTaxClasses([]); })
      .finally(() => setTaxClassesLoading(false));
  }, [storeId, taxClassesLoading]);

  useEffect(() => {
    taxClassesLoaded.current = false;
    setTaxClasses([]);
  }, [storeId]);

  useEffect(() => {
    if (mode === "form") loadTaxClasses();
  }, [mode, loadTaxClasses]);

  useEffect(() => {
    if (draft.type !== "variable" || !merchantId || !storeId) return undefined;
    const scope = `${merchantId}:${storeId}`;
    if (loadedAttributeCatalog.current === scope) return undefined;
    let active = true;
    loadedAttributeTerms.current = new Set();
    setAttributesLoading(true);
    setAttributeOptionsUnavailable(false);
    const selectedAttributeIds = draft.attributes.map((attribute) => attribute.id).filter((id) => id != null);
    pendingStoreRead(`product-attribute-options:${scope}:${selectedAttributeIds.join(",")}`, () => fetchAttributeCatalog(merchantId, storeId, selectedAttributeIds))
      .then((rows) => {
        if (!active) return;
        loadedAttributeCatalog.current = scope;
        selectedAttributeIds.forEach((id) => loadedAttributeTerms.current.add(String(id)));
        setAvailableAttributes((Array.isArray(rows) ? rows : []).map(normalizeAttributeCatalog));
      })
      .catch(() => {
        if (active) setAttributeOptionsUnavailable(true);
      })
      .finally(() => {
        if (active) setAttributesLoading(false);
      });
    return () => { active = false; };
  }, [draft.type, merchantId, storeId]);

  const loadAttributeTerms = (attribute) => {
    if (!attribute?.id || loadedAttributeTerms.current.has(String(attribute.id)) || !merchantId || !storeId) return;
    const key = String(attribute.id);
    loadedAttributeTerms.current.add(key);
    pendingStoreRead(`product-attribute-terms:${merchantId}:${storeId}:${key}`, () =>
      listProductAttributeTerms(merchantId, storeId, attribute.id, { page: 1, limit: 100 }),
    ).then((response) => {
      const terms = attributeTerms(response);
      setAvailableAttributes((current) => current.map((item) => String(item.id) === key ? { ...item, terms } : item));
    }).catch(() => { loadedAttributeTerms.current.delete(key); });
  };

  useEffect(() => {
    if (draft.type !== "variable") return;
    if (!draft.attributes.length || draft.attributes.some((attribute) => !attribute.options?.length)) {
      setDraft((current) => current.variations.length ? { ...current, variations: [] } : current);
      return;
    }
    const combinations = buildVariationCombinations(draft.attributes);
    if (combinations.length > 500) {
      setError("This selection creates more than 500 variations. Reduce the selected options and try again.");
      setDraft((current) => current.variations.length ? { ...current, variations: [] } : current);
      return;
    }
    setError("");
    setDraft((current) => ({ ...current, variations: makeVariations(current.attributes, current.variations) }));
  }, [draft.type, draft.attributes]);

  const categoryOptions = useMemo(() => {
    const list = [...categories];
    products.forEach((product) => {
      if (product.category && !list.some((item) => String(item.id) === String(product.categoryId || product.category))) list.push({ id: product.categoryId || product.category, name: product.category });
      (Array.isArray(product.categories) ? product.categories : []).forEach((category) => {
        const name = typeof category === "object" ? category?.name : category;
        const id = typeof category === "object" ? category?.id ?? name : name;
        if (name && !list.some((item) => String(item.id) === String(id))) list.push({ id, name, parentId: category?.parentId ?? category?.parentCategoryId ?? category?.parent_id ?? category?.parent_category_id ?? category?.parent ?? "" });
      });
    });
    return list;
  }, [categories, products]);
  const categoryPath = (category) => {
    const names = [];
    const visited = new Set();
    let current = category;
    while (current && !visited.has(String(current.id))) {
      visited.add(String(current.id));
      names.unshift(current.name);
      const parent = current.parentId;
      current = parent ? categoryOptions.find((item) => String(item.id) === String(parent) || String(item.name).toLowerCase() === String(parent).toLowerCase()) : null;
    }
    return names.join(" › ");
  };
  const tagOptions = useMemo(() => {
    const list = tags.map((tag, index) => ({
      ...tag,
      id: tag.id ?? tag.tag_id ?? tag.slug ?? index,
      name: tagDisplayName(tag.name ?? tag.tag_name ?? tag.tagName),
    })).filter((tag) => tag.name);
    products.flatMap((product) => Array.isArray(product.tags)
      ? product.tags
      : typeof product.tags === "string" ? product.tags.split(",") : product.tags ? [product.tags] : [])
      .forEach((tag) => {
      const name = tagDisplayName(tag);
      if (name && !list.some((item) => item.name.toLowerCase() === name.toLowerCase())) list.push({ id: name, name });
    });
    return list;
  }, [tags, products]);

  const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    if (!mediaPickerOpen || !storeId) return undefined;
    let active = true;
    setMediaLoading(true); setMediaError("");
    const timer = window.setTimeout(async () => {
      try {
        const response = await storeMediaApi.list(storeId, { page: mediaPage, limit: MEDIA_PAGE_SIZE, search: mediaSearch, media_type: "image", status: "active" });
        if (!active) return;
        const rows = response?.items || response?.data?.items || [];
        setMediaItems(rows.filter((item) => item?.mime_type?.startsWith("image/") || item?.media_type === "image"));
        const pagination = response?.pagination || response?.data?.pagination || response?.meta || response?.data?.meta || {};
        const total = Number(response?.total ?? response?.data?.total ?? pagination.total ?? pagination.total_records ?? pagination.totalRecords ?? 0);
        const totalPages = Number(pagination.total_pages ?? pagination.totalPages ?? pagination.pages ?? 0) || Math.max(1, Math.ceil(total / MEDIA_PAGE_SIZE));
        setMediaTotal(total); setMediaTotalPages(totalPages);
      } catch (failure) {
        if (active) setMediaError(failure?.message || "Unable to load store images.");
      } finally { if (active) setMediaLoading(false); }
    }, 180);
    return () => { active = false; window.clearTimeout(timer); };
  }, [mediaPickerOpen, mediaPage, mediaSearch, storeId]);

  const chooseLibraryImage = (item) => {
    const url = mediaDisplayUrl(item?.url);
    if (!url) return;
    setProductImageFile(null);
    set("image", { id: item.id, name: item.title || item.file_name || "Product image", url, src: url });
    setMediaPickerOpen(false); setError("");
  };
  const close = () => { setError(""); setNotice(""); onClose?.(); };

  function generateVariations() {
    if (!draft.attributes.length) { setError("Select at least one existing attribute."); return; }
    const missingOptions = draft.attributes.find((attribute) => !attribute.options?.length);
    if (missingOptions) { setError(`Select one or more options for ${missingOptions.name}.`); return; }
    const combinations = buildVariationCombinations(draft.attributes);
    if (combinations.length > 500) { setError("This selection creates more than 500 variations. Reduce the selected options and try again."); return; }
    set("variations", makeVariations(draft.attributes, draft.variations));
    setError("");
  }

  async function saveProduct(event) {
    event.preventDefault();
    if (!storeId) { setError("Choose a store before saving products."); return; }
    if (categoriesLoadFailed && categoriesTouched) { setError("Categories could not be loaded. Reload and retry before changing this product's categories."); return; }
    if (!draft.name.trim()) { setError("Product name is required."); return; }
    if (draft.type === "variable" && !draft.variations.length) { setError("Add an attribute and its options, then generate at least one variation before saving."); return; }
    const attributes = draft.attributes.filter((item) => item.name.trim()).map((item) => ({
      ...(item.id ? { id: item.id } : {}), name: item.name.trim(), options: item.options, variation: true,
    }));
    const selectedTagNames = draft.tags.map(tagDisplayName).map((name) => name.trim().toLowerCase());
    const vegTags = selectedTagNames.filter((name) => ["veg", "vegetarian", "non-veg", "non veg", "nonvegetarian", "non-vegetarian"].includes(name));
    if (vegTags.some((name) => ["veg", "vegetarian"].includes(name)) && vegTags.some((name) => !["veg", "vegetarian"].includes(name))) {
      setError("Choose either a Veg or Non-veg tag, not both.");
      return;
    }
    const payload = {
      name: draft.name.trim(), slug: generateSlug(draft.name), type: draft.type, status: draft.status, sku: draft.sku.trim(), price: draft.type === "simple" ? draft.price : "",
      salePrice: draft.salePrice || "", description: draft.description, brand: draft.brand,
      image: draft.image, quantity: draft.manageStock && draft.type === "simple" ? Number(draft.quantity || 0) : null,
      stockStatus: draft.stockStatus, manageStock: Boolean(draft.manageStock), lowStockAmount: draft.lowStockAmount === "" ? null : Number(draft.lowStockAmount),
      is_combo: draft.isCombo,
      meta_data: [
        ...(Array.isArray(draft.metaData) ? draft.metaData : []).filter((item) => !["_pinaka_discount_auto_apply", "_mix_match_discount_type", "_mix_match_discount_amount"].includes(item?.key)),
        { key: "_pinaka_discount_auto_apply", value: draft.discountAutoApply },
        { key: "_mix_match_discount_type", value: draft.mixMatchDiscountType },
        { key: "_mix_match_discount_amount", value: draft.mixMatchDiscountAmount === "" ? "0" : String(draft.mixMatchDiscountAmount) },
      ],
      taxStatus: draft.taxStatus, taxClass: draft.taxClass, attributes,
      variations: draft.type === "variable" ? draft.variations.map((variant) => ({
        ...(variant.id ? { id: variant.id } : {}), name: variant.name || "", slug: generateSlug(`${draft.name}-${(variant.attributes || []).map((attribute) => attribute.option ?? attribute.value ?? "").join("-")}`), sku: variant.useParentSku ? draft.sku.trim() : variant.sku || "", useParentSku: Boolean(variant.useParentSku), regular_price: variant.price ?? "", salePrice: variant.salePrice || "", image: variant.useParentImage ? draft.image : variant.image || null,
        manageStock: Boolean(variant.manageStock), quantity: variant.manageStock && variant.quantity !== "" ? Number(variant.quantity) : null, stockStatus: variant.stockStatus || "instock", attributes: variant.attributes || [],
        useParentTax: variant.useParentTax !== false, tax_status: variant.useParentTax === false ? (variant.taxStatus ?? draft.taxStatus) : draft.taxStatus, tax_class: variant.useParentTax === false ? (variant.taxClass ?? draft.taxClass) : draft.taxClass,
      })) : [],
    };
    if (!editingProduct || categoriesTouched) {
      payload.category = draft.category;
      payload.categoryId = selectedCategoryIds[0] || "";
      payload.categoryIds = selectedCategoryIds;
    }
    if (!editingProduct || tagsTouched) {
      payload.tags = draft.tags.map((tag) => tagOptions.find((option) => option.name.toLowerCase() === String(tag).toLowerCase() || String(option.id) === String(tag))?.id ?? tag);
      payload.is_veg = vegTags.length ? ["veg", "vegetarian"].includes(vegTags[0]) : null;
    }
    setBusy(true); setError("");
    try {
      if (productImageFile) payload.image = await uploadStoreImage(storeId, productImageFile, "product");
      payload.variations = await Promise.all(payload.variations.map(async (variation, index) => {
        const source = draft.variations[index];
        if (source?.useParentImage) variation.image = payload.image || null;
        if (source?._imageFile && !source.useParentImage) variation.image = await uploadStoreImage(storeId, source._imageFile, "product");
        return variation;
      }));
      if (editingProduct?.id) await productsApi.updateProduct(storeId, editingProduct.id, payload);
      else await productsApi.createProduct(storeId, payload);
      setProductImageFile(null);
      await onSaved?.();
      close();
    } catch (cause) { setError(cause?.message || "Unable to save this product."); }
    finally { setBusy(false); }
  }

  async function deleteProduct(product) {
    if (!storeId || !product?.id) { setDeleteError("Store and product IDs are required to delete a product."); return; }
    setBusy(true); setDeleteError("");
    try {
      await productsApi.deleteProduct(storeId, product.id);
      await onSaved?.(); setDeleteTarget(null);
      if (editingProduct) close();
      else setNotice(`${product.name || "Product"} was deleted.`);
    } catch (cause) { setDeleteError(cause?.message || "Unable to delete this product."); }
    finally { setBusy(false); }
  }

  async function removeVariation(variation, index) {
    if (!variation?.id || !editingProduct?.id) {
      set("variations", draft.variations.filter((_, itemIndex) => itemIndex !== index));
      return;
    }
    setBusy(true); setDeleteError("");
    try {
      await productsApi.deleteVariation(storeId, editingProduct.id, variation.id);
      set("variations", draft.variations.filter((_, itemIndex) => itemIndex !== index));
      await onSaved?.();
      setVariationDeleteTarget(null);
    } catch (cause) {
      setDeleteError(cause?.message || "Unable to delete this variation.");
    } finally {
      setBusy(false);
    }
  }

  function requestRemoveVariation(variation, index) {
    if (!variation?.id || !editingProduct?.id) {
      removeVariation(variation, index);
      return;
    }
    setDeleteError("");
    setVariationDeleteTarget({ variation, index });
  }

  function exportProducts() {
    const headers = ["id", "name", "slug", "type", "sku", "price", "sale_price", "description", "category", "category_id", "category_ids", "brand", "image", "quantity", "low_stock_amount", "stock_status", "manage_stock", "tags", "attributes", "variations", "tax_status", "tax_class"];
    const csv = [headers, ...products.map((product) => headers.map((header) => {
      const aliases = { sale_price: ["salePrice", "sale_price"], category_id: ["categoryId", "category_id"], category_ids: ["categoryIds", "category_ids"], low_stock_amount: ["lowStockAmount", "low_stock_amount"], stock_status: ["stockStatus", "stock_status"], manage_stock: ["manageStock", "manage_stock"], tax_status: ["taxStatus", "tax_status"], tax_class: ["taxClass", "tax_class"] };
      if (header === "tags") return Array.isArray(product.tags) ? product.tags.join("|") : product.tags;
      if (header === "category_ids") return Array.isArray(product.categoryIds) ? product.categoryIds.join("|") : product.categoryIds;
      return valueOf(product, ...(aliases[header] || [header.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase())]));
    }))].map((row) => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "products.csv"; anchor.click(); URL.revokeObjectURL(url);
  }

  async function importProducts(event) {
    const file = event.target.files?.[0]; event.target.value = ""; if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv") && file.type !== "text/csv") { setError("Choose a CSV file."); return; }
    if (!storeId) { setError("Choose a store before importing products."); return; }
    setBusy(true); setError(""); setNotice("");
    let imported = false;
    try {
      const response = await productsApi.importCsv(storeId, file);
      imported = true;
      const result = response?.data?.data ?? response?.data ?? response?.result ?? response ?? {};
      const summary = result?.summary ?? {};
      const succeeded = Number(summary.success_count ?? 0);
      const failed = Number(summary.failed_count ?? 0);
      const warningCount = Number(summary.warning_count ?? 0);
      const total = Number(summary.total_rows ?? succeeded + failed);
      const warningMessage = [...new Set((result?.warnings ?? []).map((item) => item.message).filter(Boolean))][0];
      const savedCounts = summary.created_count !== undefined
        ? `${Number(summary.created_count)} created, ${Number(summary.updated_count ?? 0)} updated`
        : `${succeeded} imported`;
      setNotice(`CSV processed: ${savedCounts}${failed ? `, ${failed} failed` : ""}${warningCount ? `, ${warningCount} warning(s): ${warningMessage || "review image values"}` : ""} (${total} rows).`);
      if (failed) {
        const details = (result?.errors ?? []).slice(0, 5).map((item) => `Row ${item.row}${item.sku ? `, SKU ${item.sku}` : ""}${item.field ? `, ${item.field}` : ""}: ${item.message}`).join("\n");
        setError(`${details || `${failed} row(s) could not be imported.`}${summary.errors_truncated ? "\nMore errors were omitted by the server." : ""}`);
      }
    } catch (cause) { setError(cause?.message || "Unable to import products."); }
    finally { if (imported) await onSaved?.(); setBusy(false); }
  }

  const modalTitle = mode === "edit" ? (editingProduct ? "Edit product" : "Add product") : mode === "import" || mode === "form" ? "Add product" : "Manage products";
  const categoryReferences = draft.categoryIds.length ? draft.categoryIds : draft.categoryId ? [draft.categoryId] : [draft.category];
  const selectedCategoryIds = [...new Set(categoryReferences.flatMap((reference) => {
    const byId = categoryOptions.find((item) => String(item.id) === String(reference));
    if (byId) return [String(byId.id)];
    const byName = categoryOptions.filter((item) => String(item.name).toLowerCase() === String(reference).toLowerCase());
    return byName.length === 1 ? [String(byName[0].id)] : [];
  }))];
  const selectedCategoryNames = categoryOptions.filter((item) => selectedCategoryIds.includes(String(item.id))).map(categoryPath).filter(Boolean);
  const selectedTags = draft.tags.map(tagDisplayName).filter(Boolean);
  const filteredAttributes = availableAttributes.filter((attribute) => attribute.name.toLowerCase().includes(attributeSearch.trim().toLowerCase()));
  const visibleAttributes = attributeSearch.trim() || showAllAttributes ? filteredAttributes : filteredAttributes.slice(0, 6);

  return (
    <main className="pm-page">
      <section className="pm-modal pm-page-content" aria-labelledby="pm-title">
        <header className="pm-header">
          <div> <h2 id="pm-title">{modalTitle}</h2><p>Create and manage products for this store.</p></div>
          <BackButton onClick={close}>Back to products</BackButton>
        </header>

        {!initialProduct && <nav className="pm-tabs" aria-label="Product management">
          <button className={mode === "form" ? "active" : ""} onClick={() => { setEditingProduct(null); setProductImageFile(null); setMode("form"); setDraft(blankProduct()); }}>Create product</button>
          <button className={mode === "import" ? "active" : ""} onClick={() => setMode("import")}>Import</button>
        </nav>}

        {error && <div className="pm-alert error" role="alert">{error}</div>}
        {(taxonomiesError || (draft.type === "variable" && attributeOptionsUnavailable && "Product attributes could not be loaded. Variable products need attributes to create variations.")) && <div className="pm-alert warning" role="status">{taxonomiesError || "Product attributes could not be loaded. Variable products need attributes to create variations."}</div>}
        {notice && <div className="pm-alert success" role="status">{notice}</div>}

        <DeleteConfirmationDialog
          isOpen={Boolean(deleteTarget)}
          title="Delete product?"
          message={deleteTarget ? `Delete “${deleteTarget.name || "this product"}” from this store catalog?` : ""}
          busy={busy}
          busyLabel="Deleting…"
          error={deleteError}
          onCancel={() => {
            if (busy) return;
            setDeleteTarget(null);
            setDeleteError("");
          }}
          onConfirm={() => deleteProduct(deleteTarget)}
        />
        <DeleteConfirmationDialog
          isOpen={Boolean(variationDeleteTarget)}
          title="Delete product variation?"
          message={variationDeleteTarget
            ? `Delete the saved variation “${variationDeleteTarget.variation.name || "this variation"}”?`
            : ""}
          busy={busy}
          busyLabel="Deleting…"
          error={deleteError}
          onCancel={() => {
            if (busy) return;
            setVariationDeleteTarget(null);
            setDeleteError("");
          }}
          onConfirm={() => {
            if (variationDeleteTarget) {
              removeVariation(variationDeleteTarget.variation, variationDeleteTarget.index);
            }
          }}
        />

        {(mode === "form" || mode === "edit") && <form className="pm-form" onSubmit={saveProduct}>
          <div className="pm-type-picker"><label>Product type</label><div className="pm-type-options">
            {["simple", "variable"].map((type) => <button type="button" key={type} className={draft.type === type ? "selected" : ""} onClick={() => set("type", type)}><strong>{type === "simple" ? "Simple product" : "Variant product"}</strong><span>{type === "simple" ? "One product with one price and stock level." : "A product with selectable options and per-option stock."}</span></button>)}
          </div></div>
          <div className="pm-section"><h3>Product details</h3><div className="pm-grid">
            <label>Product ID<input value={editingProduct?.id ?? ""} readOnly placeholder={editingProduct ? "" : "Generated after saving"} /></label>
            <label>Product name *<input required value={draft.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g., Organic Whole Milk" /></label>
            <label>Slug<input value={generateSlug(draft.name)} readOnly placeholder="Generated from product name" /></label>
            <label>SKU<input value={draft.sku} onChange={(e) => set("sku", e.target.value)} placeholder="e.g., MILK-001" /></label>
                            <div className="pm-category-picker"><label>Categories</label><div className="pm-category-dropdown" ref={categoryDropdownRef}><button type="button" className={`pm-tag-trigger${categoryDropdownOpen ? " open" : ""}`} aria-expanded={categoryDropdownOpen} onClick={() => { setCategoryDropdownOpen((open) => !open); setTagDropdownOpen(false); }}><span className={selectedCategoryNames.length ? "pm-selected-values" : "placeholder"}>{selectedCategoryNames.length ? selectedCategoryNames.join(", ") : "Select category"}</span><i className={`bi ${categoryDropdownOpen ? "bi-chevron-up" : "bi-chevron-down"}`} aria-hidden="true" /></button>{categoryDropdownOpen && <div className="pm-tag-menu pm-category-menu"><input aria-label="Search categories" placeholder="Search categories" value={categorySearch} onChange={(e) => setCategorySearch(e.target.value)} autoFocus /><div className="pm-tag-menu-list">{categoryOptions.slice().sort((a, b) => categoryPath(a).localeCompare(categoryPath(b))).filter((item) => categoryPath(item).toLowerCase().includes(categorySearch.toLowerCase())).map((item) => { const id = String(item.id); const checked = selectedCategoryIds.includes(id); return <label key={id} className={`pm-tag-menu-option ${item.parentId ? "pm-category-child" : "pm-category-parent"}`}><input type="checkbox" checked={checked} onChange={(e) => { setCategoriesTouched(true); const ids = e.target.checked ? [...new Set([...selectedCategoryIds, id])] : selectedCategoryIds.filter((value) => value !== id); const names = categoryOptions.filter((option) => ids.includes(String(option.id))).map((option) => option.name); setDraft((current) => ({ ...current, categoryIds: ids, categoryId: ids[0] || "", category: names.join(", ") })); }} />{item.name}</label>; })}{!categoryOptions.length && <small>No categories are configured for this store.</small>}</div><div className="pm-dropdown-footer"><button type="button" className="pm-reset-selection" onClick={() => { setCategoriesTouched(true); setDraft((current) => ({ ...current, categoryIds: [], categoryId: "", category: "" })); setCategorySearch(""); }}>Reset</button><button type="button" className="pm-tag-done" onClick={() => setCategoryDropdownOpen(false)}>Done</button></div></div>}</div>{taxonomyLoading && <small>Loading store categories…</small>}</div>
            <label>Brand<input value={draft.brand} onChange={(e) => set("brand", e.target.value)} placeholder="e.g., Fresh Farms" /></label>
            <label>Description<input type="text" placeholder="Enter product description" value={draft.description} onChange={(e) => set("description", e.target.value)} /></label>
            <div className="pm-image-picker"><label>Product image</label><input ref={imageInputRef} id="product-image-file" type="file" accept="image/*" hidden onChange={(e) => { const file = e.target.files?.[0]; if (!file) return; if (!file.type.startsWith("image/")) { setError("Choose an image file."); return; } if (file.size > 5 * 1024 * 1024) { setError("Image must be 5 MB or smaller."); return; } setProductImageFile(file); set("image", URL.createObjectURL(file)); setError(""); }} /><button type="button" className="pm-image-source-trigger" onClick={() => setImageSourceOpen(true)}><span className="pm-file-chooser-face"><span>Choose File</span><span>{productImageFile?.name || (draft.image ? draft.image?.name || "Selected image" : "No file chosen")}</span></span></button>{draft.image && <div className="pm-image-preview"><img src={mediaDisplayUrl(typeof draft.image === "string" ? draft.image : draft.image?.src || draft.image?.url)} alt="Product preview" /><span className="pm-image-preview-name">{productImageFile?.name || draft.image?.name || "Product image selected"}</span><button type="button" className="pm-reset-selection" onClick={() => { setProductImageFile(null); set("image", ""); }}>Remove</button></div>}</div>
            <div className="pm-tag-picker"><label>Tags</label><div className="pm-tag-dropdown" ref={tagDropdownRef}><button type="button" className={`pm-tag-trigger${tagDropdownOpen ? " open" : ""}`} aria-expanded={tagDropdownOpen} onClick={() => { setTagDropdownOpen((open) => !open); setCategoryDropdownOpen(false); }}><span className={selectedTags.length ? "pm-selected-values" : "placeholder"}>{selectedTags.length ? selectedTags.join(", ") : "Select tag"}</span><i className={`bi ${tagDropdownOpen ? "bi-chevron-up" : "bi-chevron-down"}`} aria-hidden="true" /></button>{tagDropdownOpen && <div className="pm-tag-menu"><input aria-label="Search existing tags" placeholder="Search existing tags" value={tagSearch} onChange={(e) => setTagSearch(e.target.value)} autoFocus />{taxonomyLoading ? <small>Loading store tags…</small> : <div className="pm-tag-menu-list">{tagOptions.filter((item) => item.name.toLowerCase().includes(tagSearch.toLowerCase())).map((item) => <label key={item.id} className="pm-tag-menu-option"><input type="checkbox" checked={selectedTags.includes(item.name)} onChange={(e) => { setTagsTouched(true); set("tags", e.target.checked ? [...selectedTags, item.name] : selectedTags.filter((tag) => tag !== item.name)); }} />{item.name}</label>)}{!tagOptions.length && <small>No existing tags are configured for this store.</small>}{tagOptions.length > 0 && !tagOptions.some((item) => item.name.toLowerCase().includes(tagSearch.toLowerCase())) && <small>No matching tags.</small>}</div>}<div className="pm-dropdown-footer"><button type="button" className="pm-reset-selection" onClick={() => { setTagsTouched(true); set("tags", []); setTagSearch(""); }}>Reset</button><button type="button" className="pm-tag-done" onClick={() => setTagDropdownOpen(false)}>Done</button></div></div>}</div></div>
          </div></div>
          {draft.type === "variable" && <div className="pm-section"><h3>Tax</h3><div className="pm-grid"><label>Tax status<TaxDropdown label="Tax status" value={draft.taxStatus} onChange={(value) => set("taxStatus", value)}><option value="taxable">Taxable</option><option value="shipping">Shipping only</option><option value="none">None</option></TaxDropdown></label><label>Tax class<TaxDropdown label="Tax class" value={draft.taxClass} onChange={(value) => set("taxClass", value)} searchable onOpen={loadTaxClasses}><option value="">Use store default rate</option>{draft.taxClass && !taxClasses.some((item) => item.name === draft.taxClass) && <option value={draft.taxClass}>{draft.taxClass} (current)</option>}{taxClasses.map((item) => <option key={item.id ?? item.name} value={item.name}>{item.name}{item.rate !== undefined ? ` (${item.rate}%)` : ""}</option>)}</TaxDropdown>{mode === "form" && !taxClassesLoading && !taxClasses.length && <small>No tax classes are configured for this store.</small>}</label></div></div>}
          {draft.type === "simple" ? <div className="pm-section"><h3>Pricing and inventory</h3><div className="pm-grid">
            <label>Regular price<MoneyInput min="0" step="0.01" value={draft.price} onChange={(e) => set("price", e.target.value)} /></label>
            <label>Sale price<MoneyInput min="0" step="0.01" value={draft.salePrice} onChange={(e) => set("salePrice", e.target.value)} /></label>
          </div><div className="pm-stock-card"><div className="pm-stock-heading"><div><strong>Track inventory</strong></div><button type="button" className={`pm-stock-toggle ${draft.manageStock ? "enabled" : "disabled"}`} aria-pressed={draft.manageStock} onClick={() => set("manageStock", !draft.manageStock)}><i className={`bi ${draft.manageStock ? "bi-toggle-on" : "bi-toggle-off"}`} aria-hidden="true" />{draft.manageStock ? "Enabled" : "Disabled"}</button></div>{draft.manageStock && <div className="pm-stock-fields"><label>Stock quantity<input type="number" min="0" value={draft.quantity} onChange={(e) => set("quantity", e.target.value)} placeholder="e.g., 25" /></label><label>Low stock threshold<input type="number" min="0" value={draft.lowStockAmount} onChange={(e) => set("lowStockAmount", e.target.value)} placeholder="Optional" /></label></div>}<div className="pm-stock-status"><strong>Availability</strong>{[ ["instock", "In stock"], ["outofstock", "Out of stock"], ["onbackorder", "On backorder"] ].map(([value, label]) => <label key={value}><input type="radio" name="product-stock-status" checked={draft.stockStatus === value} onChange={() => set("stockStatus", value)} />{label}</label>)}</div></div></div> : <div className="pm-section"><h3>Attributes and variations</h3><p className="pm-help">Select existing attributes and their values to create variations.</p>
            <label className="pm-attribute-search-wrap"><i className="bi bi-search" aria-hidden="true" /><input className="pm-attribute-search" type="search" aria-label="Search attributes" placeholder="Search existing attributes" value={attributeSearch} onChange={(event) => { setAttributeSearch(event.target.value); setShowAllAttributes(false); }} /></label>
            <div className="pm-attribute-library">{visibleAttributes.map((attribute) => { const checked = draft.attributes.some((item) => String(item.id) === String(attribute.id)); return <label className="pm-attribute-choice" key={attribute.id}><input type="checkbox" checked={checked} onChange={(event) => { if (event.target.checked) { loadAttributeTerms(attribute); set("attributes", [...draft.attributes, { id: attribute.id, name: attribute.name, options: [], variation: true }]); } else set("attributes", draft.attributes.filter((item) => String(item.id) !== String(attribute.id))); }} /><span><strong>{attribute.name}</strong><small>{attribute.terms.length} existing options</small></span></label>; })}{attributesLoading && <p className="pm-help">Loading product attributes…</p>}{!attributesLoading && !attributeOptionsUnavailable && !availableAttributes.length && <p className="pm-help">No existing product attributes are configured for this store.</p>}{filteredAttributes.length === 0 && availableAttributes.length > 0 && <p className="pm-help">No matching attributes.</p>}</div>{!attributeSearch.trim() && filteredAttributes.length > 6 && <button type="button" className="pm-attribute-more" onClick={() => setShowAllAttributes((visible) => !visible)}>{showAllAttributes ? "Show fewer" : `+${filteredAttributes.length - 6} more`}</button>}
            {draft.attributes.map((attribute, index) => { const catalogAttribute = attribute.id == null ? null : availableAttributes.find((item) => String(item.id) === String(attribute.id)); const terms = catalogAttribute?.terms?.length ? catalogAttribute.terms : attribute.options; return <div className="pm-attribute-block" key={attribute.id || attribute.name}><div className="pm-attribute-block-heading"><h4>{attribute.name}</h4><button type="button" className="pm-link danger" onClick={() => set("attributes", draft.attributes.filter((_, i) => i !== index))}>Remove attribute</button></div><div className="pm-attribute-values">{terms.map((option) => <label className="pm-attribute-value" key={option}><input type="checkbox" checked={attribute.options.includes(option)} onChange={(event) => set("attributes", draft.attributes.map((item, i) => i === index ? { ...item, options: event.target.checked ? [...new Set([...item.options, option])] : item.options.filter((value) => value !== option) } : item))} />{option}</label>)}{!terms.length && <small>No existing values are available for this attribute.</small>}</div></div>; })}
            <div className="pm-generate-row"><PrimaryButton onClick={generateVariations} disabled={!draft.attributes.length || draft.attributes.some((attribute) => !attribute.options.length)}>Generate variations</PrimaryButton><span>{draft.variations.length} variation{draft.variations.length === 1 ? "" : "s"}</span></div>
            {draft.variations.map((variant, index) => <div className="pm-variation" key={variant.id || variationKey(variant.attributes) || `variation-${index}`}>
              <div className="pm-variation-title"><span>Variation {index + 1}: {variant.attributes?.map((attribute) => `${attribute.name}: ${attribute.option ?? attribute.value ?? ""}`).join(" / ") || variant.name}</span><button type="button" className="pm-link danger" disabled={busy} onClick={() => requestRemoveVariation(variant, index)}>Remove</button></div>
              <div className="pm-variation-parent-choice"><label><input type="checkbox" checked={Boolean(variant.useParentSku)} onChange={(e) => set("variations", draft.variations.map((item, i) => i === index ? { ...item, useParentSku: e.target.checked, sku: e.target.checked ? item.sku : item._ownSku ?? "", _ownSku: e.target.checked ? item.sku : item._ownSku } : item))} /> Use parent SKU</label><label><input type="checkbox" checked={variant.useParentTax !== false} onChange={(e) => set("variations", draft.variations.map((item, i) => i === index ? { ...item, useParentTax: e.target.checked } : item))} /> Use parent tax settings</label><label><input type="checkbox" checked={variant.useParentImage !== false} onChange={(e) => set("variations", draft.variations.map((item, i) => i === index ? { ...item, useParentImage: e.target.checked, image: e.target.checked ? item.image : item._ownImage ?? null, _ownImage: e.target.checked ? item.image : item._ownImage } : item))} /> Use parent image</label><label><input type="checkbox" checked={Boolean(variant.manageStock)} onChange={(e) => set("variations", draft.variations.map((item, i) => i === index ? { ...item, manageStock: e.target.checked } : item))} /> Manage stock</label></div>
              {variant.useParentImage === false && <div className="pm-image-picker"><label htmlFor={`variation-image-${index}`}>Variation image</label><input id={`variation-image-${index}`} type="file" accept="image/*" disabled={busy} onChange={(e) => { const file = e.target.files?.[0]; if (!file) return; if (!file.type.startsWith("image/")) { setError("Choose an image file."); return; } if (file.size > 5 * 1024 * 1024) { setError("Image must be 5 MB or smaller."); return; } const preview = URL.createObjectURL(file); set("variations", draft.variations.map((item, i) => i === index ? { ...item, image: preview, _imageFile: file } : item)); setError(""); }} />{(typeof variant.image === "string" ? variant.image : variant.image?.src || variant.image?.url) && <div className="pm-image-preview"><img src={typeof variant.image === "string" ? variant.image : variant.image?.src || variant.image?.url} alt={`Variation ${index + 1} preview`} /><button type="button" className="pm-reset-selection" onClick={() => set("variations", draft.variations.map((item, i) => i === index ? { ...item, image: "", _imageFile: null } : item))}>Remove image</button></div>}</div>}
              <div className="pm-grid"><label>SKU<input value={variant.useParentSku ? draft.sku : variant.sku} disabled={Boolean(variant.useParentSku)} placeholder={variant.useParentSku ? "Using parent SKU" : "Enter a variation SKU"} onChange={(e) => set("variations", draft.variations.map((item, i) => i === index ? { ...item, sku: e.target.value } : item))} /></label><label>Regular price<MoneyInput showZeroWhenEmpty min="0" step="0.01" value={variant.price} onChange={(e) => set("variations", draft.variations.map((item, i) => i === index ? { ...item, price: e.target.value } : item))} /></label><label>Sale price<MoneyInput showZeroWhenEmpty min="0" step="0.01" value={variant.salePrice || ""} onChange={(e) => set("variations", draft.variations.map((item, i) => i === index ? { ...item, salePrice: e.target.value } : item))} /></label>{variant.manageStock && <label>Stock quantity<input type="number" min="0" value={variant.quantity} onChange={(e) => set("variations", draft.variations.map((item, i) => i === index ? { ...item, quantity: e.target.value } : item))} /></label>}<label>Stock status<select value={variant.stockStatus} onChange={(e) => set("variations", draft.variations.map((item, i) => i === index ? { ...item, stockStatus: e.target.value } : item))}><option value="instock">In stock</option><option value="outofstock">Out of stock</option><option value="onbackorder">On backorder</option></select></label>{variant.useParentTax === false && <><label>Tax status<TaxDropdown label={`Tax status for variation ${index + 1}`} value={variant.taxStatus || "taxable"} onChange={(value) => set("variations", draft.variations.map((item, i) => i === index ? { ...item, taxStatus: value } : item))}><option value="taxable">Taxable</option><option value="shipping">Shipping only</option><option value="none">None</option></TaxDropdown></label><label>Tax class<TaxDropdown label={`Tax class for variation ${index + 1}`} value={variant.taxClass ?? draft.taxClass} onChange={(value) => set("variations", draft.variations.map((item, i) => i === index ? { ...item, taxClass: value } : item))} searchable onOpen={loadTaxClasses}><option value="">Use store default rate</option>{(variant.taxClass || draft.taxClass) && !taxClasses.some((item) => item.name === (variant.taxClass || draft.taxClass)) && <option value={variant.taxClass || draft.taxClass}>{variant.taxClass || draft.taxClass} (current)</option>}{taxClasses.map((item) => <option key={item.id ?? item.name} value={item.name}>{item.name}{item.rate !== undefined ? ` (${item.rate}%)` : ""}</option>)}</TaxDropdown></label></>}</div>
            </div>)}
          </div>}
          {draft.type === "simple" && <div className="pm-section"><h3>Tax</h3><div className="pm-grid"><label>Tax status<TaxDropdown label="Tax status" value={draft.taxStatus} onChange={(value) => set("taxStatus", value)}><option value="taxable">Taxable</option><option value="shipping">Shipping only</option><option value="none">None</option></TaxDropdown></label><label>Tax class<TaxDropdown label="Tax class" value={draft.taxClass} onChange={(value) => set("taxClass", value)} searchable onOpen={loadTaxClasses}><option value="">Use store default rate</option>{draft.taxClass && !taxClasses.some((item) => item.name === draft.taxClass) && <option value={draft.taxClass}>{draft.taxClass} (current)</option>}{taxClasses.map((item) => <option key={item.id ?? item.name} value={item.name}>{item.name}{item.rate !== undefined ? ` (${item.rate}%)` : ""}</option>)}</TaxDropdown>{mode === "form" && !taxClassesLoading && !taxClasses.length && <small>No tax classes are configured for this store.</small>}</label></div></div>}
          <footer className="pm-footer">{editingProduct && <button type="button" className="pm-danger pm-form-delete" onClick={() => { setDeleteError(""); setDeleteTarget(editingProduct); }}>Delete product</button>}<SecondaryButton onClick={close}>Cancel</SecondaryButton><PrimaryButton type="submit" disabled={busy}>{busy ? "Saving…" : editingProduct ? "Save changes" : "Create product"}</PrimaryButton></footer>
        </form>}

        {mode === "import" && <div className="pm-import"><div className="pm-import-source"><h3>Import products from CSV</h3><p>Choose a CSV file to upload and import products for this store. The server processes the file and reports any import errors.</p>
          <input ref={fileInput} type="file" accept=".csv,text/csv" onChange={importProducts} disabled={busy} />
        </div>
          <footer className="pm-footer"><SecondaryButton className="pch-export-button" onClick={exportProducts}>Export current products</SecondaryButton><PrimaryButton onClick={() => fileInput.current?.click()} disabled={busy}>{busy ? "Importing…" : "Choose CSV file"}</PrimaryButton></footer>
        </div>}

      </section>
      {imageSourceOpen && <div className="pm-overlay pm-source-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setImageSourceOpen(false); }}><section className="pm-modal pm-source-modal" role="dialog" aria-modal="true" aria-labelledby="pm-source-title"><header className="pm-media-heading"><div><h2 id="pm-source-title">Choose image source</h2><p>Where would you like to choose the product image from?</p></div><button type="button" className="pm-media-close" aria-label="Close image source chooser" onClick={() => setImageSourceOpen(false)}>×</button></header><div className="pm-source-options"><button type="button" className="pm-source-option" onClick={() => { setImageSourceOpen(false); imageInputRef.current?.click(); }}><i className="bi bi-laptop" aria-hidden="true"/><span><strong>Local computer</strong><small>Choose an image from your device</small></span><i className="bi bi-chevron-right" aria-hidden="true"/></button><button type="button" className="pm-source-option" onClick={() => { setImageSourceOpen(false); setMediaPage(1); setMediaPickerOpen(true); }}><i className="bi bi-images" aria-hidden="true"/><span><strong>Media library</strong><small>Choose an image already uploaded to this store</small></span><i className="bi bi-chevron-right" aria-hidden="true"/></button></div></section></div>}
      {mediaPickerOpen && <div className="pm-overlay pm-media-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setMediaPickerOpen(false); }}><section className="pm-modal pm-media-modal" role="dialog" aria-modal="true" aria-labelledby="pm-media-title"><header className="pm-media-heading"><div><h2 id="pm-media-title">Choose an image</h2><p>Select an image already stored in this store’s media library.</p></div><button type="button" className="pm-media-close" aria-label="Close media picker" onClick={() => setMediaPickerOpen(false)}>×</button></header><div className="pm-media-content"><input type="search" aria-label="Search media library" placeholder="Search images" value={mediaSearch} onChange={(event) => { setMediaPage(1); setMediaSearch(event.target.value); }} />{mediaError && <p className="pm-media-error" role="alert">{mediaError}</p>}{mediaLoading ? <p className="pm-media-empty" role="status">Loading images…</p> : mediaItems.length ? <div className="pm-media-grid">{mediaItems.map((item) => <button type="button" className="pm-media-choice" key={item.id} onClick={() => chooseLibraryImage(item)}><img src={mediaDisplayUrl(item.url)} alt={item.alt_text || item.title || item.file_name || ""} loading="lazy" /><span>{item.title || item.file_name || "Untitled image"}</span></button>)}</div> : !mediaError && <p className="pm-media-empty">No images found in this store’s media library.</p>}<footer className="pm-media-pagination"><button type="button" className="pm-secondary" onClick={() => setMediaPage((page) => Math.max(1, page - 1))} disabled={mediaLoading || mediaPage <= 1}>Previous</button><span>Page {mediaPage} of {mediaTotalPages} · {mediaTotal} images</span><button type="button" className="pm-secondary" onClick={() => setMediaPage((page) => Math.min(mediaTotalPages, page + 1))} disabled={mediaLoading || mediaPage >= mediaTotalPages}>Next</button></footer></div></section></div>}
    </main>
  );
}
