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

export default function MenuProductPicker({ groups, selectedCategoryIds, categoryProducts, onToggleProduct, onToggleGroup, expandedGroups, availableModifierGroupsForProduct, store }) {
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
        const assigned = (categoryProducts[key] || []).includes(id);
        const attachedGroups = assigned ? availableModifierGroupsForProduct(id, key) : [];
        return <article className="menu-product-picker-product" key={id}>
          <div className="menu-product-picker-product-row"><label><input type="checkbox" checked={assigned} onChange={(event) => onToggleProduct(category, event.target.checked, id)} /><span><strong>{product.name}</strong><b>{formatCurrency(product.price, store?.currency, store?.currencySymbol)}</b></span></label></div>
          {attachedGroups.map((group) => <div className="restaurant-menu-product-modifiers" key={group.id}><strong>{group.name}</strong><span>{group.modifiers.length ? group.modifiers.map((modifier) => modifier.jsonData?.name ?? modifier.json_data?.name).filter(Boolean).join(", ") : "No available modifiers"}</span></div>)}
        </article>;
      }) : <p className="restaurant-menu-create-products-empty">No products in this category.</p>)}
    </section>;
  })}</div>;
}
