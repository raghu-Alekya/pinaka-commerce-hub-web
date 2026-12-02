import { useState } from "react";
import { formatCurrency } from "../utils/currency";
import "../styles/menu-product-picker.css";

function categoryIcon(name = "") {
  const value = name.toLowerCase();
  if (/beverage|drink|juice|mocktail/.test(value)) return "bi-cup-straw";
  if (/soup/.test(value)) return "bi-cup-hot";
  if (/dessert|sweet|cake/.test(value)) return "bi-cake2";
  if (/starter|snack|appetizer|biryani|rice/.test(value)) return "bi-egg-fried";
  return "bi-grid";
}
export default function MenuProductPicker({ groups = [], selectedIds = [], selectedCategoryIds = [], onToggleProduct, onToggleGroup, expandedGroups = {}, availableModifierGroupsForProduct, priceEdits = {}, onChangePrice, store }) {
  const [expandedProducts, setExpandedProducts] = useState({});
  const [selectedOptions, setSelectedOptions] = useState({});

  const getProductGroups = (product) => {
    if (typeof availableModifierGroupsForProduct === "function") return availableModifierGroupsForProduct(product) || [];
    if (availableModifierGroupsForProduct instanceof Map) return availableModifierGroupsForProduct.get(String(product.id)) || [];
    return availableModifierGroupsForProduct?.[String(product.id)] || [];
  };

  const toggleOption = (productId, groupId, optionId, checked) => {
    const key = `${productId}:${groupId}`;
    setSelectedOptions((current) => {
      const options = current[key] || [];
      const next = checked ? [...new Set([...options, optionId])] : options.filter((id) => id !== optionId);
      return { ...current, [key]: next };
    });
  };

  return <div className="menu-product-picker-groups">{groups.map((category) => {
    const key = String(category.key);
    const selected = selectedCategoryIds.includes(key);
    const open = expandedGroups[key] ?? false;
    const title = category.pathNames[0] || category.rootCategory || "Category";
    const subtitle = category.pathNames.slice(1).join(" / ");
    return <section className="menu-product-picker-category" key={key}>
      <header className="menu-product-picker-category-header">
        <label><input type="checkbox" checked={selected} disabled={!category.products.length && !selected} onChange={(event) => onToggleProduct(category, event.target.checked)} /><i className={`menu-product-picker-category-icon bi ${categoryIcon(title)}`} aria-hidden="true" /><span><strong>{title}</strong>{subtitle && <small>{subtitle}</small>}</span></label>
        <div className="menu-product-picker-category-meta"><span>{category.products.length} {category.products.length === 1 ? "item" : "items"}</span><button type="button" aria-expanded={open} aria-label={`${open ? "Collapse" : "Expand"} ${category.pathNames.join(" ")}`} onClick={() => onToggleGroup(key)}><i className={`bi bi-chevron-${open ? "up" : "down"}`} /></button></div>
      </header>
      {open && (category.products.length ? category.products.map((product) => {
        const id = String(product.id);
        const productGroups = getProductGroups(product);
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
      }) : <p className="restaurant-menu-create-products-empty">No products in this category.</p>)}
    </section>;
  })}</div>;
}
