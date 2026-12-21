import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api/http";
import { flattenMenuCategories, modifierData, modifierGroupsApi, modifiersApi, menusApi, productCategoryIds } from "../api/storeModifiers";
import "../styles/store-menu.css";

const platforms = [
  "pos-dine-in",
  "pos-takeaway",
  "kiosk-dine-in",
  "kiosk-takeaway",
  "dine-in",
  "takeaway",
  "orderout",
  "online",
  "mobile"
];

const labels = {
  "pos-dine-in": "POS Dine-in",
  "pos-takeaway": "POS Takeaway",
  "kiosk-dine-in": "Kiosk Dine-in",
  "kiosk-takeaway": "Kiosk Takeaway",
  "dine-in": "Dine-in",
  takeaway: "Takeaway",
  orderout: "OrderOut",
  pos: "POS",
  online: "Online",
  mobile: "Mobile"
};

export default function StoreMenuBuilder({ storeId }) {
  const [catalog, setCatalog] = useState({ categories: [], products: [] });
  const [groups, setGroups] = useState([]);
  const [modifiers, setModifiers] = useState([]);
  const [menus, setMenus] = useState([]);
  const [menuName, setMenuName] = useState("");
  const [description, setDescription] = useState("");
  const [destinations, setDestinations] = useState([]);
  const [selectedProducts, setSelectedProducts] = useState([]);
  const [expanded, setExpanded] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadMenus = useCallback(async () => {
    const result = await menusApi.list(storeId);
    setMenus(Array.isArray(result) ? result : result?.menus ?? []);
  }, [storeId]);

  useEffect(() => {
    if (!storeId) return;
    let active = true;
    Promise.all([api.get(`/stores/${encodeURIComponent(storeId)}/catalog`), modifierGroupsApi.list(storeId), modifiersApi.list(storeId), menusApi.list(storeId)])
      .then(([nextCatalog, nextGroups, nextModifiers, nextMenus]) => {
        if (!active) return;
        setCatalog({ categories: nextCatalog?.categories ?? [], products: nextCatalog?.products ?? [] });
        setGroups(Array.isArray(nextGroups) ? nextGroups : []);
        setModifiers(Array.isArray(nextModifiers) ? nextModifiers : []);
        setMenus(Array.isArray(nextMenus) ? nextMenus : nextMenus?.menus ?? []);
      })
      .catch((err) => { if (active) setError(err.message || "Unable to load menu data."); });
    return () => { active = false; };
  }, [storeId]);

  const products = useMemo(
    () => Array.isArray(catalog.products)
        ? catalog.products
        : [],
    [catalog.products]
);

const productsFor = useCallback(
    (categoryId) =>
        products.filter((product) =>
            productCategoryIds(product)
                .map(String)
                .includes(String(categoryId))
        ),
    [products]
);

const categories = useMemo(() => {
    const flattened = flattenMenuCategories(
        catalog.categories
    );

    const uniqueCategories = new Map();

    flattened.forEach((category) => {
        if (category.id == null) return;

        const id = String(category.id);

        if (!uniqueCategories.has(id)) {
            uniqueCategories.set(id, {
                ...category,
                id
            });
        }
    });

    return [...uniqueCategories.values()].filter(
        (category) =>
            productsFor(category.id).length > 0
    );
}, [catalog.categories, productsFor]);
  const availableGroupsFor = (categoryId, productId) => groups.filter((group) => {
    const data = modifierData(group);
    const productIds = (data.product_ids || data.products || []).map((item) => String(typeof item === "object" ? item.id : item));
    return data.is_available !== false && (productIds.includes(String(productId)) || (data.category_ids || []).map(String).includes(categoryId));
  });
  const availableModifiersFor = (groupId) => modifiers.filter((modifier) => {
    const data = modifierData(modifier);
    return data.is_available !== false && (data.modifier_group_ids || []).map(String).includes(String(groupId));
  });
  const setCategory = (categoryId, checked) => {
    const ids = productsFor(categoryId).map((product) => String(product.id));
    setSelectedProducts((current) => checked ? [...new Set([...current, ...ids])] : current.filter((id) => !ids.includes(id)));
  };
  const toggleProduct = (id) => setSelectedProducts((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  const selectedCategoryIds = useMemo(
    () =>
        categories
            .filter((category) =>
                productsFor(category.id).some(
                    (product) =>
                        selectedProducts.includes(
                            String(product.id)
                        )
                )
            )
            .map((category) => category.id),
    [categories, productsFor, selectedProducts]
);
  const selectedCategoryCount = selectedCategoryIds.length;

  const saveMenu = async (event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await menusApi.save(storeId, { menu_name: menuName, menu_description: description, platforms: destinations, category_ids: selectedCategoryIds, product_ids: selectedProducts });
      await loadMenus();
      setMenuName(""); setDescription(""); setDestinations([]); setSelectedProducts([]);
    } catch (err) { setError(err.message || "Unable to save menu."); }
    finally { setBusy(false); }
  };
  const publish = async (menu) => {
    setError(""); setBusy(true);
    try { await menusApi.publish(storeId, menu.id); await loadMenus(); }
    catch (err) { setError(err.message || "Unable to publish menu."); }
    finally { setBusy(false); }
  };
  const remove = async (menu) => {
    if (!window.confirm(`Delete ${menu.menuName}?`)) return;
    setBusy(true);
    try { await menusApi.remove(storeId, menu.id); await loadMenus(); }
    catch (err) { setError(err.message || "Unable to delete menu."); }
    finally { setBusy(false); }
  };

  return <form className="store-menu-page" onSubmit={saveMenu}>
    <header><h2>Create Menu</h2><p>Choose destinations, categories, items, and their available modifiers.</p></header>
    {error && <p className="store-menu-error" role="alert">{error}</p>}
    <section className="store-menu-panel">
      <h3>Menu details</h3>
      <div className="store-menu-fields"><label>Menu name <input required value={menuName} onChange={(event) => setMenuName(event.target.value)} placeholder="Enter menu name" /></label><label>Description <input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Add a short description" /></label></div>
      <fieldset><legend>Show this menu on</legend><div className="store-menu-platforms">{platforms.map((platform) => <label className="store-menu-check" key={platform}><input type="checkbox" checked={destinations.includes(platform)} onChange={() => setDestinations((current) => current.includes(platform) ? current.filter((item) => item !== platform) : [...current, platform])} /> {labels[platform]}</label>)}</div></fieldset>
    </section>
    <section className="store-menu-panel">
      <div className="store-menu-heading"><div><h3>Categories &amp; Items</h3><p>Products come from the store catalog.</p></div><div className="store-menu-actions"><button type="button" onClick={() => setSelectedProducts([...new Set(products.map((product) => String(product.id)))])}>Select all</button><button type="button" onClick={() => setSelectedProducts([])}>Clear all</button></div></div>
      <div className="store-menu-category-grid">{categories.map((category) => {
        const items = productsFor(category.id);
        const itemIds = items.map((item) => String(item.id));
        const allSelected = itemIds.length > 0 && itemIds.every((id) => selectedProducts.includes(id));
        const open = expanded.includes(category.id);
        return <div className="store-menu-category" key={category.id}>
          <div className="store-menu-category-title"><label className="store-menu-check"><input type="checkbox" checked={allSelected} disabled={!items.length} onChange={(event) => setCategory(category.id, event.target.checked)} /> {category.label}</label><button type="button" aria-label={`${open ? "Collapse" : "Expand"} ${category.label}`} onClick={() => setExpanded((current) => open ? current.filter((id) => id !== category.id) : [...current, category.id])}>{open ? "⌃" : "⌄"}</button></div>
          {open && <div className="store-menu-category-body">{!items.length && <p>No catalog items in this category.</p>}{items.map((item) => {
            const id = String(item.id);
            return <div className="store-menu-product" key={id}><label className="store-menu-check"><input type="checkbox" checked={selectedProducts.includes(id)} onChange={() => toggleProduct(id)} /> <span>{item.name || item.title || `Product ${id}`}<small>{item.price ?? item.sale_price ?? ""}</small></span></label>
              {selectedProducts.includes(id) && availableGroupsFor(category.id, id).map((group) => <div className="store-menu-modifier-group" key={group.id}><strong>{modifierData(group).name}</strong><ul>{availableModifiersFor(group.id).map((modifier) => <li key={modifier.id}>{modifierData(modifier).name} · {modifierData(modifier).price}</li>)}</ul>{!availableModifiersFor(group.id).length && <small>No available modifiers in this group.</small>}</div>)}
            </div>;
          })}</div>}
        </div>;
      })}</div>
      {!categories.length && <p>No catalog categories found. Add or sync categories and products first.</p>}
    </section>
    <div className="store-menu-actions"><button type="submit" disabled={busy || !menuName.trim() || !destinations.length}>{busy ? "Saving…" : "Create menu"}</button></div>
    <footer className="store-menu-summary">Draft · {selectedCategoryCount} / {categories.length} categories · {selectedProducts.length} / {products.length} items · {destinations.length} destinations</footer>
    {menus.length > 0 && <section className="store-menu-panel"><h3>Saved menus</h3>{menus.map((menu) => <div className="store-menu-record" key={menu.id}><div><strong>{menu.menuName}</strong><small>{menu.platform} · {menu.isPublished ? "Published" : "Draft"}</small></div><div className="store-menu-actions">{menu.platform === "ORDEROUT" && <button type="button" disabled={busy} onClick={() => publish(menu)}>{menu.isPublished ? "Update OrderOut" : "Publish OrderOut"}</button>}<button type="button" disabled={busy} onClick={() => remove(menu)}>Delete</button></div></div>)}</section>}
  </form>;
}
