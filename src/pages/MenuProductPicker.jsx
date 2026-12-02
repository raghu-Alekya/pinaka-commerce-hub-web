import { useEffect, useMemo, useState } from "react";
import { formatCurrency } from "../utils/currency";
import "../styles/menu-product-picker.css";

function readCatalogGroups(store, storeId) {
  const scope = store?.uuid || store?.id || storeId || "default";
  try {
    const data = JSON.parse(window.localStorage.getItem(`restaurant-modifier-groups:${scope}`) || "[]");
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function parseOption(option) {
  const raw = String(option || "").trim();
  const match = raw.match(/\(\s*\+?\s*(?:₹|rs\.?\s*)\s*([\d,]+(?:\.\d{1,2})?)\s*\)\s*$/i);
  return { id: raw.toLowerCase(), name: match ? raw.slice(0, match.index).trim() : raw, price: match ? Number(match[1].replace(/,/g, "")) || 0 : 0 };
}

function getCategoryIcon(name = "") {
  const value = name.toLowerCase();
  if (/beverage|drink|juice|mocktail/.test(value)) return "bi-cup-straw";
  if (/soup/.test(value)) return "bi-cup-hot";
  if (/dessert|sweet|cake/.test(value)) return "bi-cake2";
  if (/starter|snack|appetizer|biryani|rice/.test(value)) return "bi-egg-fried";
  return "bi-grid";
}
export default function MenuProductPicker({ groups, selectedIds, onToggleProduct, priceEdits = {}, onChangePrice, store, storeId }) {
  const [catalogGroups, setCatalogGroups] = useState([]);
  const [expandedProducts, setExpandedProducts] = useState({});
  const [selectedOptions, setSelectedOptions] = useState({});

  useEffect(() => setCatalogGroups(readCatalogGroups(store, storeId)), [store?.uuid, store?.id, storeId]);

  const groupByProduct = useMemo(() => {
    const result = new Map();
    catalogGroups.filter((group) => group.available !== false && Array.isArray(group.options) && group.options.length > 0).forEach((group) => {
      (group.assignedItemIds || []).forEach((productId) => {
        const key = String(productId);
        result.set(key, [...(result.get(key) || []), {
          ...group,
          options: (group.options || []).map(parseOption).filter((option) => option.name),
        }]);
      });
    });
    return result;
  }, [catalogGroups]);

  const toggleOption = (productId, groupId, optionId, checked) => {
    const key = `${productId}:${groupId}`;
    setSelectedOptions((current) => {
      const options = current[key] || [];
      const next = checked ? [...new Set([...options, optionId])] : options.filter((id) => id !== optionId);
      return { ...current, [key]: next };
    });
  };

  return <div className="menu-product-picker-groups">{groups.map((category) => {
    const categoryIds = category.products.map((product) => String(product.id));
    const categorySelected = categoryIds.length > 0 && categoryIds.every((id) => selectedIds.includes(id));
    const categoryOpen = Boolean(category.open);
    return <section className="menu-product-picker-category" key={category.key}>
      <header className="menu-product-picker-category-header">
        <label><input type="checkbox" checked={categorySelected} onChange={(event) => onToggleProduct(category, event.target.checked)} /><i className={`menu-product-picker-category-icon bi ${getCategoryIcon(category.pathNames[0])}`} aria-hidden="true" /><span><strong>{category.pathNames[0]}</strong>{category.pathNames.length > 1 && <small>{category.pathNames.slice(1).join(" / ")}</small>}</span></label>
        <div className="menu-product-picker-category-meta"><span>{category.products.length} {category.products.length === 1 ? "item" : "items"}</span><button type="button" aria-expanded={categoryOpen} aria-label={`${categoryOpen ? "Collapse" : "Expand"} ${category.pathNames.join(" ")}`} onClick={() => category.onToggle()}><i className={`bi bi-chevron-${categoryOpen ? "up" : "down"}`} /></button></div>
      </header>
      {categoryOpen && category.products.map((product) => {
        const id = String(product.id);
        const productGroups = groupByProduct.get(id) || [];
        const expanded = Boolean(expandedProducts[id]);
        const price = priceEdits[id] ?? product.price ?? "";
        return <article className="menu-product-picker-product" key={id}>
          <div className="menu-product-picker-product-row">
            <label><input type="checkbox" checked={selectedIds.includes(id)} onChange={(event) => onToggleProduct(category, event.target.checked, id)} /><span><strong>{product.name}</strong></span></label>
            <label className="menu-product-picker-price-editor">
              <span>{store?.currencySymbol || "₹"}</span>
              <input aria-label={`Menu price for ${product.name}`} type="number" min="0" step="0.01" value={price} onChange={(event) => onChangePrice?.(id, event.target.value)} />
            </label>
            {productGroups.length > 0 && <button type="button" className={`menu-product-picker-group-toggle${expanded ? " is-open" : ""}`} aria-expanded={expanded} onClick={() => setExpandedProducts((current) => ({ ...current, [id]: !current[id] }))}><i className="bi bi-plus-circle-fill" /> {productGroups.length} {productGroups.length === 1 ? "Group" : "Groups"}<i className={`bi bi-chevron-${expanded ? "up" : "down"}`} /></button>}
          </div>
          {expanded && productGroups.map((group) => {
            const key = `${id}:${group.id}`;
            const selected = selectedOptions[key] || [];
            return <section className="menu-product-picker-options" key={group.id}>
              <header><strong><i className="bi bi-plus-square-fill" /> {group.name}</strong><span>{selected.length}/{group.options.length} selected</span></header>
              <div>{group.options.map((option) => <label key={option.id}><input type="checkbox" checked={selected.includes(option.id)} onChange={(event) => toggleOption(id, group.id, option.id, event.target.checked)} /><span>{option.name}<small className={option.price > 0 ? "has-price" : ""}>{option.price > 0 ? `+${formatCurrency(option.price, store?.currency, store?.currencySymbol)}` : "Free"}</small></span></label>)}</div>
            </section>;
          })}
        </article>;
      })}
    </section>;
  })}</div>;
}
