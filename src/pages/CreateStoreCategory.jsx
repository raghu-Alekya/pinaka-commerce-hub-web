import { useEffect, useMemo, useState } from "react";
import { readCategoryPayload } from "../api/categories";
import { uploadStoreImage } from "../api/storeImages";
import "../styles/create-store-category.css";
import { getPosCurrencyTax, getStoreTaxClasses } from "./pos/currency-tax/api";

const slugify = (value) => value.toLowerCase().trim()
  .replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");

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
  const categoryTaxClass = category?.taxClass ?? category?.tax_class ?? categoryPayload.tax_class;
  const initialTaxClassKey = categoryTaxClass?.slug || categoryTaxClass?.id || categoryTaxClass?.tax_class_id || categoryTaxClass?.name || categoryTaxClass || "";
  const [taxClassSlug, setTaxClassSlug] = useState(String(initialTaxClassKey || "standard"));
  const [taxClasses, setTaxClasses] = useState([{ key: "standard", slug: "standard", name: "Standard", rate: "" }]);
  const [taxClassesLoading, setTaxClassesLoading] = useState(Boolean(storeId));
  const [image, setImage] = useState(null);
  const [uploadedCategoryImage, setUploadedCategoryImage] = useState(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const categoryImage = category?.category_image || category?.categoryImage || categoryPayload.category_image || categoryPayload.categoryImage || category?.image || category?.imageUrl || category?.image_url;
  const initialImage = typeof categoryImage === "string" ? categoryImage : categoryImage?.src || categoryImage?.url || "";
  const [imagePreview, setImagePreview] = useState(initialImage);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!storeId) return undefined;
    let active = true;
    const loadTaxClasses = async () => {
      setTaxClassesLoading(true);
      try {
        const settings = await getPosCurrencyTax(storeId).catch(() => null);
        let rows = settings?.taxClasses || settings?.tax_classes || settings?.configurationValue?.taxClasses || settings?.configuration_value?.tax_classes;
        if (!Array.isArray(rows) || !rows.length) rows = await getStoreTaxClasses(storeId).catch(() => []);
        const defaultRate = settings?.defaultTaxRate ?? settings?.default_tax_rate ?? settings?.default_tax_rate_percent ?? settings?.configurationValue?.defaultTaxRate ?? settings?.configuration_value?.default_tax_rate ?? "";
        const normalized = (Array.isArray(rows) ? rows : []).map((row) => {
          const slug = row.slug || row.taxClassSlug || row.tax_class_slug || "";
          const id = row.id || row.taxClassId || row.tax_class_id || "";
          const name = row.name || row.taxClassName || row.tax_class_name || "";
          return {
            ...row,
            id,
            slug,
            name,
            key: String(slug || id || name),
            rate: row.rate ?? row.taxRate ?? row.tax_rate ?? "",
          };
        }).filter((row) => row.key && row.name);
        const standardIndex = normalized.findIndex((row) => String(row.slug).toLowerCase() === "standard" || String(row.name).toLowerCase() === "standard");
        if (standardIndex >= 0) {
          normalized[standardIndex] = { ...normalized[standardIndex], rate: normalized[standardIndex].rate === "" ? defaultRate : normalized[standardIndex].rate };
        } else if (!normalized.length) normalized.push({ id: "", key: "standard", slug: "standard", name: "Standard", rate: defaultRate });
        if (active) {
          setTaxClasses(normalized);
          const matchingClass = normalized.find((row) => String(row.key) === String(initialTaxClassKey)
            || String(row.slug).toLowerCase() === String(initialTaxClassKey).toLowerCase()
            || String(row.name).toLowerCase() === String(initialTaxClassKey).toLowerCase());
          if (matchingClass) setTaxClassSlug(matchingClass.key);
          else if (!initialTaxClassKey) setTaxClassSlug((normalized.find((row) => row.slug === "standard" || row.name.toLowerCase() === "standard") || normalized[0]).key);
        }
      } catch {
        if (active) setTaxClasses([{ id: "", key: "standard", slug: "standard", name: "Standard", rate: "" }]);
      } finally {
        if (active) setTaxClassesLoading(false);
      }
    };
    loadTaxClasses();
    return () => { active = false; };
  }, [storeId, initialTaxClassKey]);

  const selectedTaxClass = taxClasses.find((item) => String(item.key) === String(taxClassSlug)
    || String(item.slug).toLowerCase() === String(taxClassSlug).toLowerCase());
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
      const uploaded = await uploadStoreImage(storeId, file, "product");
      if (!uploaded.id) throw new Error("Image uploaded, but the response did not include an image ID required by the category API.");
      setUploadedCategoryImage(uploaded);
    } catch (uploadError) {
      setError(uploadError?.message || "Could not upload the category image.");
    } finally {
      setUploadingImage(false);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (!name.trim()) return setError("Enter a category name.");
    if (image && !uploadedCategoryImage) return setError("Wait for the category image to finish uploading, then save again.");
    setSaving(true);
    try {
      const taxRateValue = selectedTaxClass?.rate;
      const taxClass = selectedTaxClass ? {
        id: selectedTaxClass.id || selectedTaxClass.taxClassId || selectedTaxClass.tax_class_id || selectedTaxClass.slug,
        name: selectedTaxClass.name || selectedTaxClass.tax_class_name || selectedTaxClass.slug,
        ...(taxRateValue !== "" && taxRateValue != null && Number.isFinite(Number(taxRateValue)) ? { rate: Number(taxRateValue) } : {}),
      } : null;
      const payload = {
        category_name: name.trim(),
        slug: (slug || slugify(name)).trim(),
        parent_category_id: parentId || null,
        description: description.trim(),
        tax_class: taxClass,
        category_image: uploadedCategoryImage || (categoryImage && typeof categoryImage === "object" ? categoryImage : null),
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
          <div className="create-category-section-heading"><span className="create-category-icon"><i className="bi bi-folder-plus" /></span><div><h3>Category Information</h3><p>Enter the basic details of the category.</p></div></div>
        <div className="create-category-fields">
          <label><span className="create-category-field-label">Category name <b className="create-category-required">*</b></span><input autoFocus required value={name} onChange={(event) => { setName(event.target.value); if (!slugEdited) setSlug(slugify(event.target.value)); }} placeholder="Enter category name" /></label>
          <label><span className="create-category-field-label">Slug</span><input value={slug} onChange={(event) => { setSlugEdited(true); setSlug(slugify(event.target.value)); }} placeholder="Enter category slug" /></label>
          <label className="create-category-parent"><span className="create-category-field-label">Parent category</span><select value={parentId} onChange={(event) => setParentId(event.target.value)}><option value="">None</option>{parentOptions.map((categoryOption) => <option key={categoryOption.id} value={categoryOption.id}>{`${"— ".repeat(categoryOption.depth)}${categoryOption.name}`}</option>)}</select></label>
          <label className="create-category-description"><span className="create-category-field-label">Description <small>Optional</small></span><textarea rows={4} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Enter category description" /></label>
          <div className="create-category-tax">
            <label htmlFor="category-tax-class">Assigned Tax Class (POS)</label>
            <div className="create-category-tax-controls">
              <select id="category-tax-class" value={taxClassSlug} onChange={(event) => setTaxClassSlug(event.target.value)} disabled={taxClassesLoading}>
                {taxClasses.map((taxClass) => <option key={taxClass.key} value={taxClass.key}>{taxClass.name}</option>)}
              </select>
              <input type="text" aria-label="Selected tax rate" value={displayedTaxRate} placeholder="—" disabled readOnly />
            </div>
            <small>Select tax class for POS custom items/products.</small>
          </div>
          <div className="create-category-image">
            <div className="create-category-image-heading"><span>Category Image</span><p>Upload a PNG, JPG, or WEBP image up to 2 MB.</p></div>
            <div className="create-category-image-row">
              <div className="create-category-image-preview">{imagePreview ? <img src={imagePreview} alt="Category preview" /> : <i className="bi bi-image" aria-hidden="true" />}</div>
              <label className="create-category-image-input"><span>Image file</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploadingImage || saving} onChange={(event) => handleImage(event.target.files?.[0])} /><small>{uploadingImage ? "Uploading image…" : uploadedCategoryImage ? "Image uploaded" : "Choose a file to upload"}</small></label>
            </div>
          </div>
        </div>
        {error && <div className="create-category-error" role="alert">{error}</div>}
        </section>
        <footer className="create-category-footer"><button type="button" className="create-category-cancel" onClick={onClose} disabled={saving || uploadingImage}>Cancel</button><button type="submit" className="create-category-submit" disabled={saving || uploadingImage}>{uploadingImage ? "Uploading image…" : saving ? (category ? "Saving…" : "Creating…") : category ? "Save Changes" : "Add Category"}</button></footer>
      </form>
  </main>;
}
