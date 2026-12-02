import { useEffect, useMemo, useState } from "react";
import FiltersBar from "../components/FiltersBar";
import ListActions from "../components/ListActions";
import Pagination from "../components/Pagination";
import { pendingStoreRead } from "../api/http";
import { normalizeCatalog } from "../api/products";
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
  const [productSearch, setProductSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    let active = true;
    if (!storeId) { setGroups([]); return; }
    Promise.all([modifierGroupsApi.list(storeId), modifiersApi.list(storeId)]).then(([groupRows, modifierRows]) => {
      if (!active) return;
      const modifiers = Array.isArray(modifierRows) ? modifierRows : [];
      setModifierRecords(modifiers);
      const nextGroups = (Array.isArray(groupRows) ? groupRows : []).map((record) => {
        const data = modifierData(record);
        const options = modifiers.filter((item) => (modifierData(item).modifier_group_ids || []).map(String).includes(String(record.id)))
          .map((item) => formatModifierOption(modifierData(item).name, modifierData(item).price));
        return { id: record.id, name: data.name || "", kind: data.kind || "Add-on", selection: data.selection || "Select multiple",
          options, assignedItemIds: (data.product_ids || []).map(String), available: data.is_available !== false };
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
    pendingStoreRead(`modifier-products:${storeId}`, () => menusApi.menuCatalog(storeId))
      .then((response) => {
        if (!active) return;
        const catalog = normalizeCatalog(response);
        setProducts(Array.isArray(catalog.products) ? catalog.products : []);
      })
      .catch(() => { if (active) setProducts([]); })
      .finally(() => { if (active) setProductsLoading(false); });
    return () => { active = false; };
  }, [storeId]);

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
    return [...byName.values()].map((row) => ({
      ...row,
      available: modifierAvailability[row.id] ?? row.groups.every((group) => group.available !== false),
    }));
  }, [groups, modifierAvailability, modifierRecords]);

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
    setPage(1);
  };

  const beginGroupCreate = () => {
    setTab("groups");
    setGroupDraft({ id: `modifier-group-${Date.now()}`, name: "", kind: "Add-on", selection: "Select multiple", options: [], assignedItemIds: [], available: true });
    setEditingGroupId(null);
    setPageMode("group-form");
    setProductSearch("");
    setFormError("");
  };
  const beginGroupEdit = (group) => {
    setGroupDraft(cloneGroup(group));
    setEditingGroupId(group.id);
    setPageMode("group-form");
    setProductSearch("");
    setFormError("");
  };
  const saveGroup = async () => {
    if (!groupDraft?.name.trim()) { setFormError("Enter a modifier group name."); return; }
    const saved = { ...groupDraft, name: groupDraft.name.trim(), updatedAt: new Date().toISOString() };
    try {
      const data = { name: saved.name, kind: saved.kind, selection: saved.selection, product_ids: saved.assignedItemIds, category_ids: [], is_available: saved.available };
      const record = editingGroupId
        ? await modifierGroupsApi.update(storeId, editingGroupId, data)
        : await modifierGroupsApi.create(storeId, data);
      saved.id = record.id || saved.id;
    } catch (error) { setFormError(error.message || "Could not save modifier group."); return; }
    setGroups((current) => editingGroupId
      ? current.map((group) => group.id === editingGroupId ? saved : group)
      : [...current, saved]);
    goToList("groups");
  };
  const deleteGroup = async (id) => {
    try { await modifierGroupsApi.remove(storeId, id); setGroups((current) => current.filter((group) => group.id !== id)); }
    catch (error) { setFormError(error.message || "Could not delete modifier group."); }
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
    try {
      const data = { name, price: String(price || 0), modifier_group_ids: modifierDraft.groupIds, is_available: modifierDraft.available };
      const record = original?.id
        ? await modifiersApi.update(storeId, original.id, data)
        : await modifiersApi.create(storeId, data);
      setModifierRecords((current) => original?.id
        ? current.map((item) => item.id === original.id ? record : item)
        : [...current, record]);
    } catch (error) { setFormError(error.message || "Could not save modifier."); return; }
    setGroups((current) => (current || []).map((group) => {
      const options = (group.options || []).filter((option) => !(original && original.groupIds.includes(group.id) && option === original.raw));
      if (modifierDraft.groupIds.includes(group.id) && !options.some((option) => option.toLowerCase() === value.toLowerCase())) options.push(value);
      return { ...group, options, updatedAt: new Date().toISOString() };
    }));
    setModifierAvailability((current) => {
      const next = { ...current };
      if (original) delete next[original.raw.toLowerCase()];
      next[value.toLowerCase()] = modifierDraft.available;
      return next;
    });
    goToList("modifiers");
  };
  const deleteModifier = async (row) => {
    try { await modifiersApi.remove(storeId, row.recordId); }
    catch (error) { setFormError(error.message || "Could not delete modifier."); return; }
    setModifierRecords((current) => current.filter((item) => item.id !== row.recordId));
    setGroups((current) => current.map((group) => ({
      ...group,
      options: (group.options || []).filter((option) => !(row.groupIds.includes(group.id) && option.toLowerCase() === row.raw.toLowerCase())),
    })));
    setModifierAvailability((current) => { const next = { ...current }; delete next[row.id]; return next; });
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
            <input className="modifier-management-search" type="search" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Search products" aria-label="Search menu items" />
            {productsLoading ? <div className="modifier-management-muted">Loading products…</div> : <div className="modifier-management-product-list">{products.filter((product) => !productSearch || String(product.name || "").toLowerCase().includes(productSearch.toLowerCase())).map((product) => {
              const id = String(product.id);
              const checked = groupDraft.assignedItemIds.includes(id);
              return <label key={id}><input type="checkbox" checked={checked} onChange={() => setGroupDraft((current) => ({ ...current, assignedItemIds: checked ? current.assignedItemIds.filter((itemId) => itemId !== id) : [...current.assignedItemIds, id] }))} /><span>{product.name}<small>{typeof product.category === "object" ? product.category?.name || "Uncategorized" : product.category || "Uncategorized"}</small></span></label>;
            })}</div>}
          </section>
        </aside>
      </div>
      <div className="modifier-management-form-actions"><button type="button" className="restaurant-menu-header-cancel" onClick={() => goToList("groups")}>Cancel</button><button type="button" className="restaurant-menu-header-save" onClick={saveGroup}>{editingGroupId ? "Save Changes" : "Create Modifier Group"}</button></div>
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
      <div className="modifier-management-form-actions"><button type="button" className="restaurant-menu-header-cancel" onClick={() => goToList("modifiers")}>Cancel</button><button type="button" className="restaurant-menu-header-save" onClick={saveModifier}>{modifierOrigin ? "Save Changes" : "Create Modifier"}</button></div>
    </>}

    {pageMode === "list" && <>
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
            return <tr key={group.id}><td><strong>{group.name || "Untitled group"}</strong></td><td>{categories.join(", ") || "—"}</td><td>{group.options.length}</td><td><span className={`modifier-management-status ${group.available === false ? "unavailable" : "available"}`}>{group.available === false ? "Unavailable" : "Available"}</span></td><td><ListActions onEdit={() => beginGroupEdit(group)} onDelete={() => deleteGroup(group.id)} editLabel={`Edit ${group.name} group`} deleteLabel={`Delete ${group.name} group`} /></td></tr>;
          })}</tbody>
        </table></div> : filteredModifiers.length === 0 ? <div className="modifier-management-empty">{modifierRows.length ? "No matching modifiers. Try changing your search or filters." : "No modifiers yet. Add a modifier group first, then add modifiers to it."}</div> : <div className="modifier-management-table-wrap"><table className="modifier-management-table modifier-items-table">
          <thead><tr><th>Modifier</th><th>Modifier Groups</th><th>Price</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{pageRows.map((row) => <tr key={row.id}><td><strong>{row.name}</strong></td><td>{row.groups.map((group) => group.name).join(", ")}</td><td>{formatCurrency(row.price, store?.currency, store?.currencySymbol)}</td><td><span className={`modifier-management-status ${row.available ? "available" : "unavailable"}`}>{row.available ? "Available" : "Unavailable"}</span></td><td><ListActions onEdit={() => beginModifierEdit(row)} onDelete={() => deleteModifier(row)} editLabel={`Edit ${row.name}`} deleteLabel={`Delete ${row.name}`} /></td></tr>)}</tbody>
        </table></div>}
        <div className="modifier-management-pagination"><Pagination currentPage={page} totalPages={Math.max(1, Math.ceil(activeRows.length / pageSize))} totalItems={activeRows.length} pageSize={pageSize} itemLabel={tab === "groups" ? "modifier groups" : "modifiers"} showWhenEmpty onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} /></div>
      </>}
    </>}
  </div>;
}
