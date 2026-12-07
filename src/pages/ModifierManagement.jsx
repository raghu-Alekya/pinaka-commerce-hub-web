import { useEffect, useMemo, useRef, useState } from "react";
import FiltersBar from "../components/FiltersBar";
import FilterDropdown from "../components/FilterDropdown";
import ListActions from "../components/ListActions";
import Pagination from "../components/Pagination";
import { pendingStoreRead } from "../api/http";
import { normalizeCatalog, productsApi } from "../api/products";
import { formatCurrency } from "../utils/currency";
import { modifierGroupsApi, modifiersApi, modifierData, menusApi } from "../api/storeModifiers";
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
  const [modifierRecords, setModifierRecords] = useState([]);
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
  const [statusFilter, setStatusFilter] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [productDropdownOpen, setProductDropdownOpen] = useState(false);
  const productPickerRef = useRef(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [viewingRecord, setViewingRecord] = useState(null);

  useEffect(() => {
    let active = true;
    if (!storeId) { setGroups([]); return; }
    Promise.all([modifierGroupsApi.list(storeId), modifiersApi.list(storeId)]).then(([groupRows, modifierRows]) => {
      if (!active) return;
      const modifiers = Array.isArray(modifierRows) ? modifierRows : [];
      setModifierRecords(modifiers);
      const nextGroups = (Array.isArray(groupRows) ? groupRows : []).map((record) => {
        const data = modifierData(record);
        const options = modifiers.filter((item) => !item.isDeleted && !item.is_deleted && (modifierData(item).modifier_group_ids || []).map(String).includes(String(record.id)))
          .map((item) => formatModifierOption(modifierData(item).name, modifierData(item).price));
        return { id: record.id, name: data.name || "", kind: data.kind || "Add-on", selection: data.selection || "Select multiple",
          options, assignedItemIds: (data.product_ids || []).map(String), available: data.is_available !== false, inactive: Boolean(record.isDeleted ?? record.is_deleted) };
      });
      setGroups(nextGroups);
      setModifierAvailability(Object.fromEntries(modifiers.map((item) => {
        const data = modifierData(item);
        return [formatModifierOption(data.name, data.price).toLowerCase(), data.is_available !== false];
      })));
    }).catch((error) => { if (active) { setGroups([]); setFormError(error.message || "Could not load modifiers."); } });
    return () => { active = false; };
  }, [storeId]);

  useEffect(() => {
    let active = true;
    if (!storeId) {
      setProducts([]);
      setProductsLoading(false);
      return undefined;
    }
    setProductsLoading(true);
    pendingStoreRead(`modifier-products:${storeId}`, () => Promise.allSettled([
      menusApi.menuCatalog(storeId),
      productsApi.getCatalog(storeId),
      menusApi.menuTemplate(storeId),
    ]))
      .then((results) => {
        if (!active) return;
        const catalogs = results.filter((result) => result.status === "fulfilled")
          .map((result) => normalizeCatalog(result.value, result.value?.categories, result.value?.tags));
        const byId = new Map();
        for (const catalog of catalogs) {
          for (const product of catalog.products || []) {
            const id = String(product.id ?? "");
            if (!id) continue;
            const previous = byId.get(id);
            byId.set(id, previous ? { ...previous, ...product,
              name: product.name || previous.name,
              category: product.category || previous.category } : product);
          }
        }
        setProducts([...byId.values()]);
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
        const record = modifierRecords.find((item) => formatModifierOption(modifierData(item).name, modifierData(item).price).toLowerCase() === key);
        const row = byName.get(key) || { id: key, recordId: record?.id, raw: parsed.raw, name: parsed.name, price: parsed.price, groupIds: [], groups: [] };
        if (!row.groupIds.includes(group.id)) {
          row.groupIds.push(group.id);
          row.groups.push(group);
        }
        byName.set(key, row);
      });
    });
    for (const record of modifierRecords.filter((item) => item.isDeleted ?? item.is_deleted)) {
      const data = modifierData(record);
      const raw = formatModifierOption(data.name, data.price);
      const key = raw.toLowerCase();
      if (!key || byName.has(key)) continue;
      const linkedGroups = (groups || []).filter((group) => (data.modifier_group_ids || []).map(String).includes(String(group.id)));
      byName.set(key, { id: key, recordId: record.id, raw, name: data.name || "", price: data.price || 0, groupIds: linkedGroups.map((group) => group.id), groups: linkedGroups, inactive: true });
    }
    return [...byName.values()].map((row) => ({
      ...row,
      available: modifierAvailability[row.id] ?? row.groups.every((group) => group.available !== false),
    }));
  }, [groups, modifierAvailability, modifierRecords]);

  const filteredGroups = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (groups || []).filter((group) => {
      const searchable = [group.name, ...(Array.isArray(group.options) ? group.options : [])];
      const status = group.inactive ? "inactive" : group.available === false ? "unavailable" : "available";
      return (!query || searchable.some((value) => String(value).toLowerCase().includes(query)))
        && (!typeFilter || String(group.kind || "").toLowerCase() === typeFilter.toLowerCase())
        && (!statusFilter || status === statusFilter);
    });
  }, [groups, search, typeFilter, statusFilter]);

  const filteredModifiers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return modifierRows.filter((row) => {
      const status = row.inactive ? "inactive" : row.available ? "available" : "unavailable";
      return (!query || row.name.toLowerCase().includes(query) || row.groups.some((group) => group.name.toLowerCase().includes(query)))
        && (!typeFilter || row.groups.some((group) => String(group.kind || "").toLowerCase() === typeFilter.toLowerCase()))
        && (!statusFilter || status === statusFilter);
    });
  }, [modifierRows, search, typeFilter, statusFilter]);

  const activeRows = tab === "groups" ? filteredGroups : filteredModifiers;
  const pageRows = activeRows.slice((page - 1) * pageSize, page * pageSize);

  const clearFilters = () => { setSearch(""); setTypeFilter(""); setStatusFilter(""); setPage(1); };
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
    const saved = { ...groupDraft, name: groupDraft.name.trim(), updatedAt: new Date().toISOString() };
    setSaving(true);
    try {
      const data = { name: saved.name, kind: saved.kind, selection: saved.selection, product_ids: saved.assignedItemIds, category_ids: [], is_available: saved.available };
      const record = editingGroupId
        ? await modifierGroupsApi.update(storeId, editingGroupId, data)
        : await modifierGroupsApi.create(storeId, data);
      saved.id = record.id || saved.id;
    } catch (error) { setFormError(error.message || "Could not save modifier group."); return; }
    finally { setSaving(false); }
    setGroups((current) => editingGroupId
      ? current.map((group) => group.id === editingGroupId ? saved : group)
      : [...current, saved]);
    goToList("groups");
  };
  const deleteGroup = async (id) => {
    try { await modifierGroupsApi.remove(storeId, id); setGroups((current) => current.map((group) => group.id === id ? { ...group, inactive: true } : group)); }
    catch (error) { setFormError(error.message || "Could not delete modifier group."); }
  };
  const reactivateGroup = async (id) => {
    try { await modifierGroupsApi.reactivate(storeId, id); setGroups((current) => current.map((group) => group.id === id ? { ...group, inactive: false } : group)); }
    catch (error) { setFormError(error.message || "Could not reactivate modifier group."); }
  };

  const beginModifierCreate = () => {
    setModifierOrigin(null);
    setModifierDraft({ name: "", price: "", groupIds: [], available: true });
    setPageMode("modifier-form");
    setFormError("");
  };
  const beginModifierEdit = (row) => {
    setModifierOrigin({ raw: row.raw, groupIds: row.groupIds, id: row.recordId });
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
    setSaving(true);
    setFormError("");
    try {
      const data = { name, price: String(price || 0), modifier_group_ids: modifierDraft.groupIds, is_available: modifierDraft.available };
      const record = original?.id
        ? await modifiersApi.update(storeId, original.id, data)
        : await modifiersApi.create(storeId, data);
      setModifierRecords((current) => original?.id
        ? current.map((item) => item.id === original.id ? record : item)
        : [...current, record]);
      setGroups((current) => (current || []).map((group) => {
        const options = (group.options || []).filter((option) => !(original && original.groupIds.includes(group.id) && option === original.raw));
        if (modifierDraft.groupIds.includes(group.id) && !options.some((option) => option.toLowerCase() === value.toLowerCase())) options.push(value);
        return { ...group, options };
      }));
      setModifierAvailability((current) => ({ ...current, [value.toLowerCase()]: modifierDraft.available }));
      goToList("modifiers");
    } catch (error) { setFormError(error.message || "Could not save modifier."); }
    finally { setSaving(false); }
  };
  const deleteModifier = async (row) => {
    try { await modifiersApi.remove(storeId, row.recordId); }
    catch (error) { setFormError(error.message || "Could not delete modifier."); return; }
    setModifierRecords((current) => current.map((item) => item.id === row.recordId ? { ...item, isDeleted: true } : item));
    setGroups((current) => current.map((group) => ({
      ...group,
      options: (group.options || []).filter((option) => !(row.groupIds.includes(group.id) && option.toLowerCase() === row.raw.toLowerCase())),
    })));
    setModifierAvailability((current) => { const next = { ...current }; delete next[row.id]; return next; });
  };
  const reactivateModifier = async (row) => {
    try {
      const record = await modifiersApi.reactivate(storeId, row.recordId);
      setModifierRecords((current) => current.map((item) => item.id === row.recordId ? record : item));
      setGroups((current) => current.map((group) => row.groupIds.includes(group.id) && !group.options.includes(row.raw) ? { ...group, options: [...group.options, row.raw] } : group));
    } catch (error) { setFormError(error.message || "Could not reactivate modifier."); }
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
          ? tab === "groups" ? <button type="button" className="modifier-management-create" onClick={beginGroupCreate}><i className="bi bi-plus-lg" /> Add Modifier Group</button>
            : <button type="button" className="modifier-management-create" onClick={beginModifierCreate} disabled={!groups?.length}><i className="bi bi-plus-lg" /> Add Modifier</button>
          : <button type="button" className="modifier-management-back store-config-back-button" onClick={() => goToList(tab)}><i className="bi bi-arrow-left" aria-hidden="true" /> Back to {tab === "groups" ? "Modifier Groups" : "Modifiers"}</button>}
      </div>
    </header>

    {pageMode === "group-form" && groupDraft && <>
      <div className="modifier-management-form-grid">
        <section className="modifier-management-card">
          <h2>Modifier Group Details</h2><p>Set up the group and choose the products that can use it.</p>
          <div className="modifier-management-group-fields">
            <label className="modifier-management-field"><span className="modifier-management-field-label">Group name <b>*</b></span><input autoFocus value={groupDraft.name} onChange={(event) => { setGroupDraft((current) => ({ ...current, name: event.target.value })); setFormError(""); }} placeholder="Enter modifier group name" maxLength={80} /></label>
            <label className="modifier-management-field">Group type<FilterDropdown aria-label="Group type" className="modifier-management-type-select" value={groupDraft.kind} onChange={(event) => setGroupDraft((current) => ({ ...current, kind: event.target.value }))}><option value="Add-on">Add-on</option><option value="Modifier">Modifier</option></FilterDropdown></label>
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
            {groupDraft.assignedItemIds.length > 0 && <div className="modifier-management-selected-products">
              <div className="modifier-management-selected-products-heading"><strong>Added products</strong><span>{groupDraft.assignedItemIds.length}</span></div>
              <ul>{groupDraft.assignedItemIds.map((id) => {
                const product = products.find((item) => String(item.id) === String(id));
                const category = typeof product?.category === "object" ? product.category?.name : product?.category;
                return <li key={id}><span><strong>{product?.name || `Product ${id}`}</strong><small>{category || "Uncategorized"}</small></span><button type="button" aria-label={`Remove ${product?.name || `product ${id}`}`} onClick={() => setGroupDraft((current) => ({ ...current, assignedItemIds: current.assignedItemIds.filter((itemId) => String(itemId) !== String(id)) }))}><i className="bi bi-x-lg" /></button></li>;
              })}</ul>
            </div>}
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
      {formError && <div className="modifier-management-error" role="alert">{formError}</div>}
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
          filters={[
            { key: "type", label: "Type", value: typeFilter, onChange: (value) => { setTypeFilter(value); setPage(1); }, options: [{ label: "All Types", value: "" }, ...[...new Set(groups.map((group) => group.kind))].map((kind) => ({ label: kind, value: kind }))] },
            { key: "status", label: "Status", value: statusFilter, onChange: (value) => { setStatusFilter(value); setPage(1); }, options: [{ label: "All Statuses", value: "" }, { label: "Available", value: "available" }, { label: "Unavailable", value: "unavailable" }, { label: "Inactive", value: "inactive" }] },
          ]}
          onClear={clearFilters}
          clearLabel="Reset"
        />
        {tab === "groups" ? filteredGroups.length === 0 ? <div className="modifier-management-empty">{groups.length ? "No matching groups. Try changing your search or filters." : "No modifier groups yet. Add a group to organize product options."}</div> : <div className="modifier-management-table-wrap"><table className="modifier-management-table modifier-group-table">
          <thead><tr><th>Modifier Group</th><th>Products</th><th>Modifiers</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{pageRows.map((group) => {
            const openView = () => setViewingRecord({ kind: "group", row: group });
            return <tr key={group.id} className={`modifier-management-selectable-row${viewingRecord?.row.id === group.id ? " is-selected" : ""}`} tabIndex={0} onClick={openView} onKeyDown={(event) => { if (event.target.closest("button, a, input, select, textarea, [role=\'button\']")) return; if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openView(); } }}><td><span>{group.name || "Untitled group"}</span></td><td>{new Set(group.assignedItemIds.map(String)).size}</td><td>{group.options.length}</td><td><span className={`modifier-management-status ${group.inactive || group.available === false ? "unavailable" : "available"}`}>{group.inactive ? "Inactive" : group.available === false ? "Unavailable" : "Available"}</span></td><td><ListActions onView={openView} onEdit={group.inactive ? undefined : () => beginGroupEdit(group)} onDelete={group.inactive ? undefined : () => deleteGroup(group.id)} onActivate={group.inactive ? () => reactivateGroup(group.id) : undefined} activateLabel={`Reactivate ${group.name} group`} viewLabel={`View ${group.name} group`} editLabel={`Edit ${group.name} group`} deleteLabel={`Deactivate ${group.name} group`} /></td></tr>;
          })}</tbody>
        </table></div> : filteredModifiers.length === 0 ? <div className="modifier-management-empty">{modifierRows.length ? "No matching modifiers. Try changing your search or filters." : "No modifiers yet. Add a modifier group first, then add modifiers to it."}</div> : <div className="modifier-management-table-wrap"><table className="modifier-management-table modifier-items-table">
          <thead><tr><th>Modifier</th><th>Modifier Groups</th><th>Price</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{pageRows.map((row) => { const openView = () => setViewingRecord({ kind: "modifier", row }); return <tr key={row.id} className={`modifier-management-selectable-row${viewingRecord?.row.id === row.id ? " is-selected" : ""}`} tabIndex={0} onClick={openView} onKeyDown={(event) => { if (event.target.closest("button, a, input, select, textarea, [role='button']")) return; if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openView(); } }}><td><span>{row.name}</span></td><td>{row.groups.map((group) => group.name).join(", ")}</td><td>{formatCurrency(row.price, store?.currency, store?.currencySymbol)}</td><td><span className={`modifier-management-status ${row.inactive || !row.available ? "unavailable" : "available"}`}>{row.inactive ? "Inactive" : row.available ? "Available" : "Unavailable"}</span></td><td><ListActions onView={openView} onEdit={row.inactive ? undefined : () => beginModifierEdit(row)} onDelete={row.inactive ? undefined : () => deleteModifier(row)} onActivate={row.inactive ? () => reactivateModifier(row) : undefined} activateLabel={`Reactivate ${row.name}`} viewLabel={`View ${row.name}`} editLabel={`Edit ${row.name}`} deleteLabel={`Deactivate ${row.name}`} /></td></tr>; })}</tbody>
        </table></div>}
        <div className="modifier-management-pagination"><Pagination currentPage={page} totalPages={Math.max(1, Math.ceil(activeRows.length / pageSize))} totalItems={activeRows.length} pageSize={pageSize} itemLabel={tab === "groups" ? "modifier groups" : "modifiers"} showWhenEmpty onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} /></div>
      </>}
    </>}

  </div>;
}
