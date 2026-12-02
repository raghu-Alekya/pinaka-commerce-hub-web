import { useEffect, useMemo, useRef, useState } from "react";
import FiltersBar from "../components/FiltersBar";
import ListActions from "../components/ListActions";
import Pagination from "../components/Pagination";
import { pendingStoreRead } from "../api/http";
import { normalizeCatalog, productsApi } from "../api/products";
import { modifierData, modifierGroupsApi, modifiersApi } from "../api/storeModifiers";
import { formatCurrency } from "../utils/currency";
import "../styles/modifier-management.css";

function parseModifierOption(option) {
  const raw = String(option || "").trim();
  const match = raw.match(/\(\s*\+?\s*(?:₹|rs\.?\s*)\s*([\d,]+(?:\.\d{1,2})?)\s*\)\s*$/i);
  return {
    raw,
    name: match ? raw.slice(0, match.index).trim() : raw,
    price: match ? Number(match[1].replace(/,/g, "")) || 0 : 0,
  };
}

function formatModifierOption(name, price) {
  const cleanName = String(name || "").trim();
  const amount = Number(price);
  return amount > 0 ? `${cleanName} (+₹${amount.toFixed(2)})` : cleanName;
}

function cloneGroup(group) {
  return { ...group, options: [...(group.options || [])], assignedItemIds: [...(group.assignedItemIds || [])] };
}

export default function ModifierManagement({ storeId, store }) {
  const [groups, setGroups] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [modifierAvailability, setModifierAvailability] = useState({});
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [tab, setTab] = useState("groups");
  const [pageMode, setPageMode] = useState("list");
  const [groupDraft, setGroupDraft] = useState(null);
  const [editingGroupId, setEditingGroupId] = useState(null);
  const [modifierDraft, setModifierDraft] = useState({ name: "", price: "", groupIds: [], available: true });
  const [modifierOrigin, setModifierOrigin] = useState(null);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [productDropdownOpen, setProductDropdownOpen] = useState(false);
  const productPickerRef = useRef(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [formError, setFormError] = useState("");
  const [viewingRecord, setViewingRecord] = useState(null);

  useEffect(() => {
    let active = true;
    if (!storeId) { setGroups([]); return undefined; }
    setGroups(null);
    setLoadError("");
    Promise.all([modifierGroupsApi.list(store?.uuid || storeId), modifiersApi.list(store?.uuid || storeId)])
      .then(([rows, modifiers]) => {
        if (!active) return;
        const modifierStatus = {};
        (Array.isArray(modifiers) ? modifiers : []).forEach((record) => {
          const data = modifierData(record);
          const key = String(data.name || "").toLowerCase();
          if (key) modifierStatus[key] = data.is_available !== false;
        });
        setModifierAvailability(modifierStatus);
        setGroups((Array.isArray(rows) ? rows : []).map((record) => {
          const data = modifierData(record);
          return { id: String(record.id), ...data, name: data.name || "", kind: data.kind || "Add-on", selection: data.selection || "Select multiple", options: Array.isArray(data.options) ? data.options : [], assignedItemIds: (data.product_ids || data.productIds || []).map(String), available: data.is_available !== false };
        }));
      })
      .catch((error) => { if (active) { setGroups([]); setLoadError(error.message || "Could not load modifier groups."); } });
    return () => { active = false; };
  }, [storeId, store?.uuid]);

  useEffect(() => {
    let active = true;
    if (!storeId) {
      setProducts([]);
      setProductsLoading(false);
      return undefined;
    }
    setProductsLoading(true);
    pendingStoreRead(`modifier-products:${storeId}`, () => productsApi.getCatalog(storeId))
      .then((response) => {
        if (!active) return;
        const catalog = normalizeCatalog(response);
        setProducts(Array.isArray(catalog.products) ? catalog.products : []);
      })
      .catch(() => { if (active) setProducts([]); })
      .finally(() => { if (active) setProductsLoading(false); });
    return () => { active = false; };
  }, [storeId]);

  useEffect(() => {
    if (!productDropdownOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!productPickerRef.current?.contains(event.target)) setProductDropdownOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [productDropdownOpen]);

  const modifierRows = useMemo(() => {
    const byName = new Map();
    (groups || []).forEach((group) => {
      (Array.isArray(group.options) ? group.options : []).forEach((option) => {
        const parsed = parseModifierOption(option);
        const key = parsed.raw.toLowerCase();
        if (!key) return;
        const row = byName.get(key) || { id: key, raw: parsed.raw, name: parsed.name, price: parsed.price, groupIds: [], groups: [] };
        if (!row.groupIds.includes(group.id)) {
          row.groupIds.push(group.id);
          row.groups.push(group);
        }
        byName.set(key, row);
      });
    });
    return [...byName.values()].map((row) => ({
      ...row,
      available: modifierAvailability[row.id] ?? row.groups.every((group) => group.available !== false),
    }));
  }, [groups, modifierAvailability]);

  const filteredGroups = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (groups || []).filter((group) => {
      const searchable = [group.name, ...(Array.isArray(group.options) ? group.options : [])];
      return (!query || searchable.some((value) => String(value).toLowerCase().includes(query)))
        && (!typeFilter || String(group.kind || "").toLowerCase() === typeFilter.toLowerCase());
    });
  }, [groups, search, typeFilter]);

  const filteredModifiers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return modifierRows.filter((row) => (!query || row.name.toLowerCase().includes(query) || row.groups.some((group) => group.name.toLowerCase().includes(query)))
      && (!typeFilter || row.groups.some((group) => String(group.kind || "").toLowerCase() === typeFilter.toLowerCase())));
  }, [modifierRows, search, typeFilter]);

  const activeRows = tab === "groups" ? filteredGroups : filteredModifiers;
  const pageRows = activeRows.slice((page - 1) * pageSize, page * pageSize);

  const clearFilters = () => { setSearch(""); setTypeFilter(""); setPage(1); };
  const goToList = (nextTab = tab) => {
    setTab(nextTab);
    setPageMode("list");
    setGroupDraft(null);
    setEditingGroupId(null);
    setModifierOrigin(null);
    setFormError("");
    setSearch("");
    setTypeFilter("");
    setProductSearch("");
    setProductDropdownOpen(false);
    setPage(1);
  };

  const beginGroupCreate = () => {
    setTab("groups");
    setGroupDraft({ id: `modifier-group-${Date.now()}`, name: "", kind: "Add-on", selection: "Select multiple", options: [], assignedItemIds: [], available: true });
    setEditingGroupId(null);
    setPageMode("group-form");
    setProductSearch("");
    setProductDropdownOpen(false);
    setFormError("");
  };
  const beginGroupEdit = (group) => {
    setGroupDraft(cloneGroup(group));
    setEditingGroupId(group.id);
    setPageMode("group-form");
    setProductSearch("");
    setProductDropdownOpen(false);
    setFormError("");
  };
  const saveGroup = async () => {
    if (!groupDraft?.name.trim()) { setFormError("Enter a modifier group name."); return; }
    const payload = { ...groupDraft, name: groupDraft.name.trim(), product_ids: groupDraft.assignedItemIds || [], category_ids: groupDraft.categoryIds || [], is_available: groupDraft.available !== false };
    delete payload.id; delete payload.assignedItemIds; delete payload.available; delete payload.categoryIds;
    setSaving(true); setFormError("");
    try {
      const saved = editingGroupId
        ? await modifierGroupsApi.update(store?.uuid || storeId, editingGroupId, payload)
        : await modifierGroupsApi.create(store?.uuid || storeId, payload);
      const savedId = String(saved?.id || editingGroupId);
      const existingModifiers = await modifiersApi.list(store?.uuid || storeId);
      const managed = (Array.isArray(existingModifiers) ? existingModifiers : []).filter((record) => {
        const data = modifierData(record);
        return data.managed_from_group_options === true && (data.modifier_group_ids || []).map(String).includes(savedId);
      });
      const used = new Set();
      for (const raw of groupDraft.options || []) {
        const parsed = parseModifierOption(raw);
        if (!parsed.name) continue;
        const key = parsed.name.toLowerCase(); used.add(key);
        const existing = managed.find((record) => String(modifierData(record).name || "").toLowerCase() === key);
        const data = { name: parsed.name, price: parsed.price, is_available: modifierAvailability[key] !== false, modifier_group_ids: [savedId], managed_from_group_options: true };
        if (existing) await modifiersApi.update(store?.uuid || storeId, existing.id, data);
        else await modifiersApi.create(store?.uuid || storeId, data);
      }
      await Promise.all(managed.filter((record) => !used.has(String(modifierData(record).name || "").toLowerCase())).map((record) => modifiersApi.remove(store?.uuid || storeId, record.id)));
      const refreshed = await modifierGroupsApi.list(store?.uuid || storeId);
      setGroups((Array.isArray(refreshed) ? refreshed : []).map((record) => {
        const data = modifierData(record);
        return { id: String(record.id), ...data, name: data.name || "", kind: data.kind || "Add-on", selection: data.selection || "Select multiple", options: Array.isArray(data.options) ? data.options : [], assignedItemIds: (data.product_ids || data.productIds || []).map(String), available: data.is_available !== false };
      }));
      goToList("groups");
    } catch (error) { setFormError(error.message || "Could not save modifier group."); }
    finally { setSaving(false); }
  };
  const deleteGroup = async (id) => {
    try { await modifierGroupsApi.remove(store?.uuid || storeId, id); setGroups((current) => current.filter((group) => group.id !== id)); }
    catch (error) { setLoadError(error.message || "Could not delete modifier group."); }
  };

  const beginModifierCreate = () => {
    setModifierOrigin(null);
    setModifierDraft({ name: "", price: "", groupIds: groups?.length ? [groups[0].id] : [], available: true });
    setPageMode("modifier-form");
    setFormError("");
  };
  const beginModifierEdit = (row) => {
    setModifierOrigin({ raw: row.raw, groupIds: row.groupIds });
    setModifierDraft({ name: row.name, price: row.price ? String(row.price) : "", groupIds: [...row.groupIds], available: row.available });
    setPageMode("modifier-form");
    setFormError("");
  };
  const saveModifier = async () => {
    const name = modifierDraft.name.trim();
    const price = modifierDraft.price;
    if (!name) { setFormError("Enter a modifier name."); return; }
    if (!modifierDraft.groupIds.length) { setFormError("Select at least one modifier group."); return; }
    if (price !== "" && (!Number.isFinite(Number(price)) || Number(price) < 0)) { setFormError("Enter a valid price."); return; }
    const value = formatModifierOption(name, price);
    const original = modifierOrigin;
    const updates = (groups || []).map((group) => {
      const options = (group.options || []).filter((option) => !(original && original.groupIds.includes(group.id) && option === original.raw));
      if (modifierDraft.groupIds.includes(group.id) && !options.some((option) => option.toLowerCase() === value.toLowerCase())) options.push(value);
      return { ...group, options, updatedAt: new Date().toISOString() };
    });
    setSaving(true); setFormError("");
    try {
      for (const group of updates) {
        if (!modifierDraft.groupIds.includes(group.id) && !(original?.groupIds || []).includes(group.id)) continue;
        const payload = { ...group, product_ids: group.assignedItemIds || [], category_ids: group.categoryIds || [], is_available: group.available !== false };
        delete payload.id; delete payload.assignedItemIds; delete payload.available; delete payload.categoryIds; delete payload.updatedAt;
        await modifierGroupsApi.update(store?.uuid || storeId, group.id, payload);
      }
    setModifierAvailability((current) => {
      const next = { ...current };
      if (original) delete next[original.raw.toLowerCase()];
      next[value.toLowerCase()] = modifierDraft.available;
      return next;
    });
      const allModifiers = await modifiersApi.list(store?.uuid || storeId);
      const old = (Array.isArray(allModifiers) ? allModifiers : []).find((record) => String(modifierData(record).name || "").toLowerCase() === (original?.raw ? parseModifierOption(original.raw).name.toLowerCase() : "") && modifierData(record).managed_from_group_options === true);
      const data = { name, price: Number(price || 0), is_available: modifierDraft.available, modifier_group_ids: modifierDraft.groupIds, managed_from_group_options: true };
      if (old) await modifiersApi.update(store?.uuid || storeId, old.id, data); else await modifiersApi.create(store?.uuid || storeId, data);
      if (old && String(modifierData(old).name || "").toLowerCase() !== name.toLowerCase()) await modifiersApi.remove(store?.uuid || storeId, old.id);
      setGroups(updates);
      setModifierAvailability((current) => ({ ...current, [value.toLowerCase()]: modifierDraft.available }));
      goToList("modifiers");
    } catch (error) { setFormError(error.message || "Could not save modifier."); }
    finally { setSaving(false); }
  };
  const deleteModifier = async (row) => {
    const updates = groups.map((group) => ({
      ...group,
      options: (group.options || []).filter((option) => !(row.groupIds.includes(group.id) && option.toLowerCase() === row.raw.toLowerCase())),
    }));
    try {
      for (const group of updates.filter((group) => row.groupIds.includes(group.id))) {
        const payload = { ...group, product_ids: group.assignedItemIds || [], category_ids: group.categoryIds || [], is_available: group.available !== false };
        delete payload.id; delete payload.assignedItemIds; delete payload.available; delete payload.categoryIds;
        await modifierGroupsApi.update(store?.uuid || storeId, group.id, payload);
      }
      const records = await modifiersApi.list(store?.uuid || storeId);
      const record = (Array.isArray(records) ? records : []).find((item) => String(modifierData(item).name || "").toLowerCase() === row.name.toLowerCase() && modifierData(item).managed_from_group_options === true);
      if (record) await modifiersApi.remove(store?.uuid || storeId, record.id);
      setGroups(updates);
      setModifierAvailability((current) => { const next = { ...current }; delete next[row.id]; return next; });
    } catch (error) { setLoadError(error.message || "Could not delete modifier."); }
  };

  const heading = pageMode === "group-form"
    ? editingGroupId ? "Edit Modifier Group" : "Add Modifier Group"
    : pageMode === "modifier-form"
      ? modifierOrigin ? "Edit Modifier" : "Add Modifier"
      : tab === "groups" ? "Modifier Groups" : "Modifiers";
  const subtitle = pageMode === "group-form"
    ? "Organize modifiers and choose the products that can use this group."
    : pageMode === "modifier-form"
      ? "Set the modifier price and assign it to one or more groups."
      : tab === "groups" ? "Create and manage groups of product modifiers." : "Create and manage individual product modifiers.";

  if (viewingRecord) {
    const isGroup = viewingRecord.kind === "group";
    const record = viewingRecord.row;
    const assignedIds = isGroup ? (record.assignedItemIds || []) : [...new Set(record.groups.flatMap((group) => group.assignedItemIds || []))];
    const assignedProducts = assignedIds.map((id) => products.find((product) => String(product.id) === String(id))).filter(Boolean);
    const modifierOptions = isGroup ? (record.options || []).map(parseModifierOption) : [];
    return <div className="modifier-management-page modifier-management-detail-page">
      <header className="products-header modifier-management-header">
        <div className="products-title-row"><div><h1>{record.name || "Modifier details"}</h1><p>{isGroup ? "Modifier group and assigned menu items." : "Modifier price, availability, and assigned groups."}</p></div></div>
        <div className="products-header-actions"><span className={`modifier-management-status ${(isGroup ? record.available !== false : record.available) ? "available" : "unavailable"}`}>{(isGroup ? record.available !== false : record.available) ? "Available" : "Unavailable"}</span><button type="button" className="modifier-management-back store-config-back-button" onClick={() => setViewingRecord(null)}><i className="bi bi-arrow-left" aria-hidden="true" /> Back to {isGroup ? "Modifier Groups" : "Modifiers"}</button></div>
      </header>
      <section className="modifier-management-detail-card"><h2><i className="bi bi-sliders" /> {isGroup ? "Modifier Group" : "Modifier"}</h2>
        <div className="modifier-management-detail-fields">{isGroup ? <><div><span>Group name</span><strong>{record.name || "Untitled group"}</strong></div><div><span>Group type</span><strong>{record.kind || "—"}</strong></div><div><span>Selection</span><strong>{record.selection || "Select multiple"}</strong></div><div><span>Modifiers</span><strong>{record.options?.length || 0}</strong></div></> : <><div><span>Modifier name</span><strong>{record.name}</strong></div><div><span>Price</span><strong>{formatCurrency(record.price, store?.currency, store?.currencySymbol)}</strong></div><div><span>Modifier groups</span><strong>{record.groups.map((group) => group.name).join(", ") || "—"}</strong></div></>}</div>
      </section>
      {isGroup && <section className="modifier-management-detail-card"><h2><i className="bi bi-box-seam" /> Modifiers ({modifierOptions.length})</h2><div className="modifier-management-detail-table-wrap"><table className="modifier-management-detail-table"><thead><tr><th>Modifier</th><th>Price</th></tr></thead><tbody>{modifierOptions.map((option) => <tr key={option.raw}><td>{option.name}</td><td>{formatCurrency(option.price, store?.currency, store?.currencySymbol)}</td></tr>)}{!modifierOptions.length && <tr><td colSpan="2" className="modifier-management-empty-cell">No modifiers in this group.</td></tr>}</tbody></table></div></section>}
      <section className="modifier-management-detail-card"><h2><i className="bi bi-box-seam" /> Available menu items ({assignedProducts.length})</h2><div className="modifier-management-detail-table-wrap"><table className="modifier-management-detail-table"><thead><tr><th>Product</th><th>SKU</th><th>Category</th></tr></thead><tbody>{assignedProducts.map((product) => <tr key={product.id}><td>{product.name}</td><td>{product.sku || product.skuCode || product.sku_code || "Not provided"}</td><td>{typeof product.category === "object" ? product.category?.name || "—" : product.category || "—"}</td></tr>)}{!assignedProducts.length && <tr><td colSpan="3" className="modifier-management-empty-cell">No products assigned.</td></tr>}</tbody></table></div></section>
      <div className="modifier-management-detail-actions"><button type="button" className="restaurant-menu-header-save" onClick={() => { if (isGroup) beginGroupEdit(record); else beginModifierEdit(record); setViewingRecord(null); }}>Edit {isGroup ? "Group" : "Modifier"}</button></div>
    </div>;
  }

  return <div className="modifier-management-page">
    <header className="products-header modifier-management-header">
      <div className="products-title-row"><div><h1>{heading}</h1><p>{subtitle}</p></div></div>
      <div className="products-header-actions">
        {pageMode === "list"
          ? tab === "groups" ? <button type="button" className="modifier-management-create" onClick={beginGroupCreate}><i className="bi bi-plus-lg" /> Add New Modifier Group</button>
            : <button type="button" className="modifier-management-create" onClick={beginModifierCreate} disabled={!groups?.length}><i className="bi bi-plus-lg" /> Add New Modifier</button>
          : <button type="button" className="modifier-management-back store-config-back-button" onClick={() => goToList(tab)}><i className="bi bi-arrow-left" aria-hidden="true" /> Back to {tab === "groups" ? "Modifier Groups" : "Modifiers"}</button>}
      </div>
    </header>

    {pageMode === "group-form" && groupDraft && <>
      <div className="modifier-management-form-grid">
        <section className="modifier-management-card">
          <h2>Modifier Group Details</h2><p>Set up the group and choose the products that can use it.</p>
          <div className="modifier-management-group-fields">
            <label className="modifier-management-field"><span className="modifier-management-field-label">Group name <b>*</b></span><input autoFocus value={groupDraft.name} onChange={(event) => { setGroupDraft((current) => ({ ...current, name: event.target.value })); setFormError(""); }} placeholder="Enter modifier group name" maxLength={80} /></label>
            <label className="modifier-management-field">Group type<select value={groupDraft.kind} onChange={(event) => setGroupDraft((current) => ({ ...current, kind: event.target.value }))}><option>Add-on</option><option>Modifier</option></select></label>
            <div className="modifier-management-availability"><span className="modifier-management-field-label">Availability</span><button type="button" role="switch" aria-checked={groupDraft.available !== false} className={`modifier-management-switch${groupDraft.available !== false ? " is-on" : ""}`} onClick={() => setGroupDraft((current) => ({ ...current, available: current.available === false }))}><span className="modifier-management-switch-thumb" /><span>{groupDraft.available !== false ? "Available" : "Unavailable"}</span></button></div>
          </div>
          {formError && <p className="modifier-management-error" role="alert">{formError}</p>}
        </section>
        <aside className="modifier-management-side">
          <section className="modifier-management-card"><h3>Available Menu Items</h3><p>Select products this group applies to.</p>
            <div className="modifier-management-product-picker" ref={productPickerRef}>
            <input className="modifier-management-search" type="search" value={productSearch} onFocus={() => setProductDropdownOpen(true)} onKeyDown={(event) => { if (event.key === "Escape") setProductDropdownOpen(false); }} onChange={(event) => { setProductSearch(event.target.value); setProductDropdownOpen(true); }} placeholder="Search products" aria-label="Search menu items" aria-expanded={productDropdownOpen} aria-haspopup="listbox" />
            {productDropdownOpen && <div className="modifier-management-product-list" role="listbox" aria-label="Available menu items" aria-multiselectable="true">{productsLoading ? <div className="modifier-management-muted">Loading products...</div> : products.filter((product) => !productSearch || String(product.name || "").toLowerCase().includes(productSearch.toLowerCase())).map((product) => {
              const id = String(product.id);
              const checked = groupDraft.assignedItemIds.includes(id);
              return <label key={id} role="option" aria-selected={checked}><input type="checkbox" checked={checked} onChange={() => setGroupDraft((current) => ({ ...current, assignedItemIds: checked ? current.assignedItemIds.filter((itemId) => itemId !== id) : [...current.assignedItemIds, id] }))} /><span>{product.name}<small>{typeof product.category === "object" ? product.category?.name || "Uncategorized" : product.category || "Uncategorized"}</small></span></label>;
            })}{!productsLoading && !products.some((product) => !productSearch || String(product.name || "").toLowerCase().includes(productSearch.toLowerCase())) && <div className="modifier-management-muted">{products.length ? "No matching products." : "No menu items available for this store."}</div>}</div>}
            </div>
          </section>
        </aside>
      </div>
      <div className="modifier-management-form-actions"><button type="button" className="restaurant-menu-header-cancel" onClick={() => goToList("groups")} disabled={saving}>Cancel</button><button type="button" className="restaurant-menu-header-save" onClick={saveGroup} disabled={saving}>{saving ? "Saving..." : editingGroupId ? "Save Changes" : "Create Modifier Group"}</button></div>
    </>}

    {pageMode === "modifier-form" && <>
      <div className="modifier-management-form-grid">
        <section className="modifier-management-card">
          <h2>Modifier Details</h2><p>Set the modifier name, price, and the groups where it is available.</p>
          <div className="modifier-management-modifier-fields">
            <label className="modifier-management-field"><span className="modifier-management-field-label">Modifier name <b>*</b></span><input autoFocus value={modifierDraft.name} onChange={(event) => { setModifierDraft((current) => ({ ...current, name: event.target.value })); setFormError(""); }} placeholder="Enter modifier name" maxLength={80} /></label>
            <label className="modifier-management-field">Price<input type="number" min="0" step="0.01" value={modifierDraft.price} onChange={(event) => { setModifierDraft((current) => ({ ...current, price: event.target.value })); setFormError(""); }} placeholder="0.00" /></label>
            <div className="modifier-management-availability"><span className="modifier-management-field-label">Availability</span><button type="button" role="switch" aria-checked={modifierDraft.available} className={`modifier-management-switch${modifierDraft.available ? " is-on" : ""}`} onClick={() => setModifierDraft((current) => ({ ...current, available: !current.available }))}><span className="modifier-management-switch-thumb" /><span>{modifierDraft.available ? "Available" : "Unavailable"}</span></button></div>
          </div>
          {formError && <p className="modifier-management-error" role="alert">{formError}</p>}
        </section>
        <section className="modifier-management-card"><h3>Modifier Groups <b>*</b></h3><p>Select one or more groups for this modifier.</p>
          <div className="modifier-management-product-list">{(groups || []).map((group) => <label key={group.id}><input type="checkbox" checked={modifierDraft.groupIds.includes(group.id)} onChange={(event) => setModifierDraft((current) => ({ ...current, groupIds: event.target.checked ? [...new Set([...current.groupIds, group.id])] : current.groupIds.filter((id) => id !== group.id) }))} /><span>{group.name}<small>{group.kind}</small></span></label>)}</div>
        </section>
      </div>
      <div className="modifier-management-form-actions"><button type="button" className="restaurant-menu-header-cancel" onClick={() => goToList("modifiers")} disabled={saving}>Cancel</button><button type="button" className="restaurant-menu-header-save" onClick={saveModifier} disabled={saving}>{saving ? "Saving..." : modifierOrigin ? "Save Changes" : "Create Modifier"}</button></div>
    </>}

    {pageMode === "list" && <>
      {loadError && <div className="modifier-management-error" role="alert">{loadError}</div>}
      <nav className="modifier-management-tabs" role="tablist" aria-label="Modifier management sections">
        <button type="button" role="tab" aria-selected={tab === "groups"} className={tab === "groups" ? "active" : ""} onClick={() => { setTab("groups"); clearFilters(); }}>Modifier Groups</button>
        <button type="button" role="tab" aria-selected={tab === "modifiers"} className={tab === "modifiers" ? "active" : ""} onClick={() => { setTab("modifiers"); clearFilters(); }}>Modifiers</button>
      </nav>
      {groups === null ? <div className="modifier-management-empty">Loading…</div> : <>
        <FiltersBar
          className="modifier-management-filters"
          searchValue={search}
          onSearchChange={(value) => { setSearch(value); setPage(1); }}
          searchPlaceholder={tab === "groups" ? "Search modifier groups..." : "Search modifiers..."}
          searchAriaLabel={tab === "groups" ? "Search modifier groups" : "Search modifiers"}
          filters={[{ key: "type", label: "Type", value: typeFilter, onChange: (value) => { setTypeFilter(value); setPage(1); }, options: [{ label: "All Types", value: "" }, ...[...new Set(groups.map((group) => group.kind))].map((kind) => ({ label: kind, value: kind }))] }]}
          onClear={clearFilters}
          clearLabel="Reset"
        />
        {tab === "groups" ? filteredGroups.length === 0 ? <div className="modifier-management-empty">{groups.length ? "No matching groups. Try changing your search or filters." : "No modifier groups yet. Add a group to organize product options."}</div> : <div className="modifier-management-table-wrap"><table className="modifier-management-table modifier-group-table">
          <thead><tr><th>Modifier Group</th><th>Product Categories</th><th>Modifiers</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{pageRows.map((group) => {
            const categories = [...new Set(group.assignedItemIds.map((id) => products.find((product) => String(product.id) === id)?.category).map((category) => typeof category === "object" ? category?.name : category).filter(Boolean))];
            const openView = () => setViewingRecord({ kind: "group", row: group });
            return <tr key={group.id} className={`modifier-management-selectable-row${viewingRecord?.row.id === group.id ? " is-selected" : ""}`} tabIndex={0} onClick={openView} onKeyDown={(event) => { if (event.target.closest("button, a, input, select, textarea, [role=\'button\']")) return; if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openView(); } }}><td><strong>{group.name || "Untitled group"}</strong></td><td>{categories.join(", ") || "—"}</td><td>{group.options.length}</td><td><span className={`modifier-management-status ${group.available === false ? "unavailable" : "available"}`}>{group.available === false ? "Unavailable" : "Available"}</span></td><td><ListActions onView={openView} onEdit={() => beginGroupEdit(group)} onDelete={() => deleteGroup(group.id)} viewLabel={`View ${group.name} group`} editLabel={`Edit ${group.name} group`} deleteLabel={`Delete ${group.name} group`} /></td></tr>;
          })}</tbody>
        </table></div> : filteredModifiers.length === 0 ? <div className="modifier-management-empty">{modifierRows.length ? "No matching modifiers. Try changing your search or filters." : "No modifiers yet. Add a modifier group first, then add modifiers to it."}</div> : <div className="modifier-management-table-wrap"><table className="modifier-management-table modifier-items-table">
          <thead><tr><th>Modifier</th><th>Modifier Groups</th><th>Price</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{pageRows.map((row) => { const openView = () => setViewingRecord({ kind: "modifier", row }); return <tr key={row.id} className={`modifier-management-selectable-row${viewingRecord?.row.id === row.id ? " is-selected" : ""}`} tabIndex={0} onClick={openView} onKeyDown={(event) => { if (event.target.closest("button, a, input, select, textarea, [role='button']")) return; if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openView(); } }}><td><strong>{row.name}</strong></td><td>{row.groups.map((group) => group.name).join(", ")}</td><td>{formatCurrency(row.price, store?.currency, store?.currencySymbol)}</td><td><span className={`modifier-management-status ${row.available ? "available" : "unavailable"}`}>{row.available ? "Available" : "Unavailable"}</span></td><td><ListActions onView={openView} onEdit={() => beginModifierEdit(row)} onDelete={() => deleteModifier(row)} viewLabel={`View ${row.name}`} editLabel={`Edit ${row.name}`} deleteLabel={`Delete ${row.name}`} /></td></tr>; })}</tbody>
        </table></div>}
        <div className="modifier-management-pagination"><Pagination currentPage={page} totalPages={Math.max(1, Math.ceil(activeRows.length / pageSize))} totalItems={activeRows.length} pageSize={pageSize} itemLabel={tab === "groups" ? "modifier groups" : "modifiers"} showWhenEmpty onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} /></div>
      </>}
    </>}

  </div>;
}
