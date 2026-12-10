import { useEffect, useMemo, useRef, useState } from "react";
import { getCategoryImageUrl, readCategoryPayload } from "../api/categories";
import { uploadStoreImage } from "../api/storeImages";
import { getPosCurrencyTax } from "./pos/currency-tax/api";
import { storeMediaApi } from "../api/media";
import FilterDropdown from "../components/FilterDropdown";
import { PrimaryButton, SecondaryButton } from "../components/Buttons";
import "../styles/create-store-category.css";

const slugify = (value) => value.toLowerCase().trim()
  .replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
const mediaUrl = (value) => { const url = String(value || "").trim(); return !url || /^(?:https?:)?\/\//i.test(url) || url.startsWith("/") ? url : `/uploads/${url}`; };
const MEDIA_PAGE_SIZE = 10;

function taxClassValueOf(value) {
  if (value && typeof value === "object") {
    return String(value.name ?? value.class_name ?? value.tax_class_name ?? value.taxClassName ?? value.tax_class ?? value.taxClass
      ?? value.slug ?? value.tax_class_id ?? value.taxClassId ?? value.class_id ?? value.id ?? value.value ?? "");
  }
  return String(value ?? "");
}

function categoryTaxClassOf(category, payload) {
  const seen = new Set();
  const find = (value, depth = 0) => {
    if (!value || typeof value !== "object" || depth > 8 || seen.has(value)) return null;
    seen.add(value);
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && /tax.?class/i.test(String(item.key ?? item.name ?? "")) && item.value != null) return item.value;
        const found = find(item, depth + 1);
        if (found != null) return found;
      }
      return null;
    }
    for (const [key, child] of Object.entries(value)) {
      if (/tax.?class/i.test(key) && child != null && child !== "") return child;
    }
    for (const child of Object.values(value)) {
      const found = find(child, depth + 1);
      if (found != null) return found;
    }
    return null;
  };
  return find(category) ?? find(payload);
}

function normalizeTaxClasses(record) {
  const getName = (item) => item?.name ?? item?.class_name ?? item?.className ?? item?.tax_class_name
    ?? item?.taxClassName ?? item?.tax_class ?? item?.taxClass ?? item?.slug
    ?? item?.label ?? item?.title;
  let current = record;
  for (let depth = 0; depth < 6 && current; depth += 1) {
    if (typeof current === "string") {
      try { current = JSON.parse(current); } catch { return []; }
    }
    if (!current || typeof current !== "object" || Array.isArray(current)) return [];
    const rows = [current.taxClasses, current.tax_classes, current.taxclasses]
      .filter(Array.isArray)
      .flat();
    if (rows.length) {
      const names = new Set();
      return rows.map((item) => {
        const name = getName(item);
        return name ? {
          ...item,
          id: item.id ?? item.tax_class_id ?? item.taxClassId ?? item.slug ?? name,
          name: String(name),
          rate: item.rate ?? item.tax_rate ?? item.taxRate,
        } : null;
      }).filter((item) => {
        if (!item) return false;
        const key = item.name.toLowerCase();
        if (names.has(key)) return false;
        names.add(key);
        return true;
      });
    }
    current = current.configurationValue ?? current.configuration_value ?? current.currencyTax
      ?? current.currency_tax ?? current.data ?? current.result;
  }
  return [];
}

export default function CreateStoreCategory({ categories = [], category, storeId, onClose, onSubmit }) {
  const categoryPayload = readCategoryPayload(category);
  const categoryName = category?.name || category?.category_name || category?.categoryName || categoryPayload.category_name || categoryPayload.categoryName || categoryPayload.name || "";
  const categorySlug = category?.slug || categoryPayload.slug || "";
  const [name, setName] = useState(categoryName);
  const [slug, setSlug] = useState(categorySlug && categorySlug !== "â€”" ? categorySlug : "");
  const [slugEdited, setSlugEdited] = useState(Boolean(categorySlug && categorySlug !== "â€”"));
  const initialParentId = category?.parentId ?? category?.parent_category_id ?? categoryPayload.parent_category_id;
  const [parentId, setParentId] = useState(initialParentId ? String(initialParentId) : "");
  const [description, setDescription] = useState(category?.description || categoryPayload.description || "");
  const categoryTaxClass = categoryTaxClassOf(category, categoryPayload);
  const initialTaxClassValue = taxClassValueOf(categoryTaxClass);
  const [taxClassValue, setTaxClassValue] = useState(initialTaxClassValue);
  const [taxClasses, setTaxClasses] = useState([]);
  const [taxClassesLoading, setTaxClassesLoading] = useState(Boolean(storeId));
  const [image, setImage] = useState(null);
  const [uploadedCategoryImage, setUploadedCategoryImage] = useState(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const initialImage = getCategoryImageUrl(category);
  const categoryImage = category?.category_image || category?.categoryImage || categoryPayload.category_image || categoryPayload.categoryImage || category?.image || category?.imageUrl || category?.image_url || initialImage;
  const [imagePreview, setImagePreview] = useState(initialImage);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [imageSourceOpen, setImageSourceOpen] = useState(false);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [mediaItems, setMediaItems] = useState([]);
  const [mediaSearch, setMediaSearch] = useState("");
  const [mediaPage, setMediaPage] = useState(1);
  const [mediaTotal, setMediaTotal] = useState(0);
  const [mediaTotalPages, setMediaTotalPages] = useState(1);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaError, setMediaError] = useState("");
  const imageInputRef = useRef(null);

  useEffect(() => {
    if (!mediaPickerOpen || !storeId) return undefined;
    let active = true;
    const timer = window.setTimeout(async () => {
      setMediaLoading(true); setMediaError("");
      try {
        const response = await storeMediaApi.list(storeId, { page: mediaPage, limit: MEDIA_PAGE_SIZE, search: mediaSearch, media_type: "image", status: "active" });
        if (!active) return;
        const rows = response?.items || response?.data?.items || [];
        setMediaItems(rows.filter((item) => item?.mime_type?.startsWith("image/") || item?.media_type === "image"));
        const pagination = response?.pagination || response?.data?.pagination || response?.meta || response?.data?.meta || {};
        const total = Number(response?.total ?? response?.data?.total ?? pagination.total ?? pagination.total_records ?? 0);
        setMediaTotal(total);
        setMediaTotalPages(Number(pagination.total_pages ?? pagination.totalPages ?? pagination.pages ?? 0) || Math.max(1, Math.ceil(total / MEDIA_PAGE_SIZE)));
      } catch (failure) { if (active) setMediaError(failure?.message || "Unable to load store images."); }
      finally { if (active) setMediaLoading(false); }
    }, 180);
    return () => { active = false; window.clearTimeout(timer); };
  }, [mediaPickerOpen, mediaPage, mediaSearch, storeId]);

  useEffect(() => {
    if (!storeId) {
      setTaxClasses([]);
      setTaxClassesLoading(false);
      return undefined;
    }
    let active = true;
    setTaxClassesLoading(true);
    getPosCurrencyTax(storeId)
      .then((record) => {
        if (!active) return;
        const classes = normalizeTaxClasses(record);
        setTaxClasses(classes);
        const selected = classes.find((item) =>
          [item.name, item.id, item.tax_class_id, item.taxClassId, item.slug]
            .some((value) => value != null && String(value).toLowerCase() === initialTaxClassValue.toLowerCase())
        );
        if (selected) setTaxClassValue(selected.name);
      })
      .catch((taxError) => {
        if (active) {
          setTaxClasses([]);
          setError(taxError?.message || "Could not load tax classes for this store.");
        }
      })
      .finally(() => { if (active) setTaxClassesLoading(false); });
    return () => { active = false; };
  }, [initialTaxClassValue, storeId]);

  const selectedTaxClass = taxClasses.find((item) =>
    [item.name, item.id, item.tax_class_id, item.taxClassId, item.slug]
      .some((value) => value != null && String(value).toLowerCase() === taxClassValue.toLowerCase())
  );
  const taxRate = selectedTaxClass?.rate;
  const displayedTaxRate = taxRate === "" || taxRate == null || !Number.isFinite(Number(taxRate)) ? "" : `${Number(taxRate)}%`;

  const parentOptions = useMemo(() => {
    const byId = new Map(categories.map((category) => [String(category.id), category]));
    const excludedIds = new Set(category?.id != null ? [String(category.id)] : []);
    let foundChild = true;
    while (foundChild) {
      foundChild = false;
      categories.forEach((item) => {
        if (item.parentId && excludedIds.has(String(item.parentId)) && !excludedIds.has(String(item.id))) {
          excludedIds.add(String(item.id));
          foundChild = true;
        }
      });
    }
    const children = new Map();
    categories.forEach((category) => {
      if (excludedIds.has(String(category.id))) return;
      const parent = String(category.parentId || "");
      if (parent && byId.has(parent)) children.set(parent, [...(children.get(parent) || []), category]);
    });
    const result = [];
    const visit = (category, depth) => {
      result.push({ ...category, depth });
      (children.get(String(category.id)) || []).forEach((child) => visit(child, depth + 1));
    };
    categories.filter((item) => !excludedIds.has(String(item.id)) && (!item.parentId || !byId.has(String(item.parentId))))
      .forEach((category) => visit(category, 0));
    return result;
  }, [categories, category?.id]);

  const handleImage = async (file) => {
    setError("");
    if (file && !["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Choose a PNG, JPG, or WEBP image.");
      return;
    }
    if (file && file.size > 2 * 1024 * 1024) {
      setError("The category image must be 2 MB or smaller.");
      return;
    }
    setImage(file || null);
    setImagePreview(file ? URL.createObjectURL(file) : "");
    setUploadedCategoryImage(null);
    if (!file) return;
    setUploadingImage(true);
    try {
      const uploaded = await uploadStoreImage(storeId, file, "category");
      setUploadedCategoryImage(uploaded);
    } catch (uploadError) {
      setError(uploadError?.message || "Could not upload the category image.");
    } finally {
      setUploadingImage(false);
    }
  };

  const chooseMediaImage = (item) => {
    if (!item?.url) return;
    const url = mediaUrl(item.url);
    setImage(null);
    setUploadedCategoryImage({ id: item.id, name: item.title || item.file_name || "Category image", url, src: url });
    setImagePreview(url); setMediaPickerOpen(false); setError("");
  };

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (!name.trim()) return setError("Enter a category name.");
    if (image && !uploadedCategoryImage) return setError("Wait for the category image to finish uploading, then save again.");
    setSaving(true);
    try {
      const taxClass = selectedTaxClass
        ? selectedTaxClass.name || selectedTaxClass.tax_class_name || selectedTaxClass.slug
        : taxClassValue === initialTaxClassValue ? categoryTaxClass ?? null : null;
      const selectedRate = selectedTaxClass?.rate;
      const posTaxPercent = selectedTaxClass
        ? selectedRate === "" || selectedRate == null || !Number.isFinite(Number(selectedRate)) ? null : String(selectedRate)
        : taxClassValue === initialTaxClassValue ? categoryPayload.pos_tax_percent ?? null : null;
      const {
        pos_tax_class: _savedTaxClass,
        pos_tax_percent: _savedTaxPercent,
        payload: _nestedPayload,
        ...posTaxClassPayload
      } = categoryPayload;
      const payload = {
        category_name: name.trim(),
        slug: (slug || slugify(name)).trim(),
        parent_category_id: parentId || null,
        description: description.trim(),
        pos_tax_class: taxClass,
        pos_tax_percent: posTaxPercent,
        payload: posTaxClassPayload,
        category_image: uploadedCategoryImage || categoryImage || null,
      };
      await onSubmit(payload);
    } catch (submitError) {
      setError(submitError?.message || "Could not create the category.");
      setSaving(false);
    }
  };

  return <main className="create-category-page">
      <header className="create-category-header">
        <div><div><h2 id="create-category-title">{category ? "Edit Category" : "Add Category"}</h2><p>Enter the details of the category.</p></div></div>
        <button type="button" className="create-category-back" onClick={onClose}><i className="bi bi-arrow-left" /> Back to Categories</button>
      </header>
      <form className="create-category-form" onSubmit={submit}>
        <section className="create-category-card">
          <div className="create-category-section-heading"></div>
        <div className="create-category-fields">
          <label><span className="create-category-field-label">Category name <b className="create-category-required">*</b></span><input autoFocus required value={name} onChange={(event) => { setName(event.target.value); if (!slugEdited) setSlug(slugify(event.target.value)); }} placeholder="Enter category name" /></label>
          <label><span className="create-category-field-label">Slug</span><input value={slug} onChange={(event) => { setSlugEdited(true); setSlug(slugify(event.target.value)); }} placeholder="Enter category slug" /></label>
          <label className="create-category-parent"><span className="create-category-field-label">Parent category</span><FilterDropdown aria-label="Parent category" value={parentId} onChange={(event) => setParentId(event.target.value)}><option value="">None</option>{parentOptions.map((categoryOption) => <option key={categoryOption.id} value={categoryOption.id}>{`${"— ".repeat(categoryOption.depth)}${categoryOption.name}`}</option>)}</FilterDropdown></label>
          <label className="create-category-description"><span className="create-category-field-label">Description</span><textarea rows={4} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Enter category description" /></label>
          <div className="create-category-tax">
            <label className="create-category-tax-label">Assigned Tax Class (POS)</label>
            <div className="create-category-tax-controls">
              <FilterDropdown id="category-tax-class" aria-label="Assigned Tax Class (POS)" value={taxClassValue} disabled={taxClassesLoading} onChange={(event) => setTaxClassValue(event.target.value)}>
                <option value="">Use store default</option>
                {taxClasses.map((taxClass) => <option key={taxClass.id ?? taxClass.name} value={taxClass.name}>{taxClass.name}{taxClass.rate !== undefined ? ` (${taxClass.rate}%)` : ""}</option>)}
              </FilterDropdown>
              <input type="text" aria-label="Selected tax rate" value={displayedTaxRate} placeholder="—" disabled readOnly />
            </div>
            <small>{taxClassesLoading ? "Loading tax classes…" : taxClasses.length ? "Select tax class for POS custom items/products." : "No tax classes are configured for this store."}</small>
          </div>
          <div className="create-category-image">
            <label className="create-category-image-input"><span>Category image</span><input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={uploadingImage || saving} onChange={(event) => handleImage(event.target.files?.[0])} /><button type="button" className="category-image-source-trigger" disabled={uploadingImage || saving} onClick={() => setImageSourceOpen(true)}><span className="category-file-face"><span>Choose File</span><span>{image?.name || (imagePreview ? uploadedCategoryImage?.name || "Selected image" : "No file chosen")}</span></span></button><small>{uploadingImage ? "Uploading image…" : uploadedCategoryImage ? "Image selected" : "Upload a PNG, JPG, or WEBP image up to 2 MB."}</small></label>
            {imagePreview && <div className="create-category-image-preview"><img src={imagePreview} alt="Category preview" /></div>}
          </div>
        </div>
        {error && <div className="create-category-error" role="alert">{error}</div>}
        <footer className="create-category-footer"><SecondaryButton onClick={onClose} disabled={saving || uploadingImage}>Cancel</SecondaryButton><PrimaryButton type="submit" disabled={saving || uploadingImage}>{uploadingImage ? "Uploading image…" : saving ? (category ? "Saving…" : "Creating…") : category ? "Save Changes" : "Add Category"}</PrimaryButton></footer>
        </section>
      </form>
      {imageSourceOpen && <div className="category-image-source-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setImageSourceOpen(false); }}><section className="category-image-source-dialog" role="dialog" aria-modal="true" aria-labelledby="category-image-source-title"><header><div><h2 id="category-image-source-title">Choose image source</h2><p>Where would you like to choose the category image from?</p></div><button type="button" aria-label="Close" onClick={() => setImageSourceOpen(false)}>×</button></header><div className="category-image-source-options"><button type="button" onClick={() => { setImageSourceOpen(false); imageInputRef.current?.click(); }}><i className="bi bi-laptop" aria-hidden="true"/><span><strong>Local computer</strong><small>Choose an image from your device</small></span><i className="bi bi-chevron-right" aria-hidden="true"/></button><button type="button" onClick={() => { setImageSourceOpen(false); setMediaPage(1); setMediaPickerOpen(true); }}><i className="bi bi-images" aria-hidden="true"/><span><strong>Media library</strong><small>Choose an image already uploaded to this store</small></span><i className="bi bi-chevron-right" aria-hidden="true"/></button></div></section></div>}
      {mediaPickerOpen && <div className="category-image-source-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setMediaPickerOpen(false); }}><section className="category-image-library-dialog" role="dialog" aria-modal="true" aria-labelledby="category-image-library-title"><header><div><h2 id="category-image-library-title">Choose an image</h2><p>Select an image already stored in this store’s media library.</p></div><button type="button" aria-label="Close media library" onClick={() => setMediaPickerOpen(false)}>×</button></header><div className="category-image-library-content"><input type="search" aria-label="Search media library" placeholder="Search images" value={mediaSearch} onChange={(event) => { setMediaPage(1); setMediaSearch(event.target.value); }} />{mediaError && <p className="category-media-error" role="alert">{mediaError}</p>}{mediaLoading ? <p className="category-media-empty" role="status">Loading images…</p> : mediaItems.length ? <div className="category-media-grid">{mediaItems.map((item) => <button type="button" key={item.id} onClick={() => chooseMediaImage(item)}><img src={mediaUrl(item.url)} alt={item.alt_text || item.title || item.file_name || ""} loading="lazy"/><span>{item.title || item.file_name || "Untitled image"}</span></button>)}</div> : !mediaError && <p className="category-media-empty">No images found in this store’s media library.</p>}<footer><button type="button" onClick={() => setMediaPage((page) => Math.max(1, page - 1))} disabled={mediaLoading || mediaPage <= 1}>Previous</button><span>Page {mediaPage} of {mediaTotalPages} · {mediaTotal} images</span><button type="button" onClick={() => setMediaPage((page) => Math.min(mediaTotalPages, page + 1))} disabled={mediaLoading || mediaPage >= mediaTotalPages}>Next</button></footer></div></section></div>}
  </main>;
}
