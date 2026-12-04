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

export default function MenuProductPicker({ groups, selectedCategoryIds, categoryProducts, onToggleProduct, onToggleGroup, expandedGroups, availableModifierGroupsForProduct, productPrices, modifierPrices, onProductPriceChange, onModifierPriceChange, store }) {
  return <div className="menu-product-picker-groups">{groups.map((category) => {
    const key = String(category.key);
    const selected = category.categoryIds?.length ? category.categoryIds.some((id) => selectedCategoryIds.includes(String(id))) : selectedCategoryIds.includes(key);
    const open = expandedGroups[key] ?? false;
    const title = category.pathNames[0] || category.rootCategory || "Category";
    const subtitle = (category.subCategoryNames || category.pathNames.slice(1)).join(" / ");
    return <section className="menu-product-picker-category" key={key}>
      <header className="menu-product-picker-category-header">
        <label><input type="checkbox" checked={selected} disabled={!category.products.length && !selected} onChange={(event) => onToggleProduct(category, event.target.checked)} /><i className={`menu-product-picker-category-icon bi ${categoryIcon(title)}`} aria-hidden="true" /><span><strong>{title}</strong>{subtitle && <small>{subtitle}</small>}</span></label>
        <div className="menu-product-picker-category-meta"><span>{category.products.length} {category.products.length === 1 ? "item" : "items"}</span><button type="button" aria-expanded={open} aria-label={`${open ? "Collapse" : "Expand"} ${category.pathNames.join(" ")}`} onClick={() => onToggleGroup(key)}><i className={`bi bi-chevron-${open ? "up" : "down"}`} /></button></div>
      </header>
      {open && (category.products.length ? category.products.map((product) => {
        const id = String(product.id);
        const assigned = (category.productCategoryIds?.[id] || [key]).some((categoryId) => (categoryProducts[String(categoryId)] || []).includes(id));
        const attachedGroups = availableModifierGroupsForProduct(id, category.productModifierCategoryIds?.[id] || category.categoryIds);
        return <article className="menu-product-picker-product" key={id}>
          <div className="menu-product-picker-product-row"><label><input type="checkbox" checked={assigned} onChange={(event) => onToggleProduct(category, event.target.checked, id)} /><span><strong>{product.name}</strong><b>{formatCurrency(product.price, store?.currency, store?.currencySymbol)}</b></span></label></div>
          {assigned && <div className="menu-product-picker-details"><label className="menu-product-picker-price">Menu price <input type="number" min="0" step="0.01" value={productPrices[id] ?? ""} placeholder={String(product.price ?? "0")} onChange={(event) => onProductPriceChange(id, event.target.value)} /></label>
          {attachedGroups.map((group) => <div className="restaurant-menu-product-modifiers" key={group.id}><strong>{group.name}</strong><div className="menu-product-picker-modifier-list">{group.modifiers.length ? group.modifiers.map((modifier) => {
            const data = modifier.jsonData ?? modifier.json_data ?? {};
            return <label className="menu-product-picker-price" key={modifier.id}>{data.name}<input type="number" min="0" step="0.01" value={modifierPrices[String(modifier.id)] ?? ""} placeholder={String(data.price ?? "0")} onChange={(event) => onModifierPriceChange(String(modifier.id), event.target.value)} /></label>;
          }) : <span>No available modifiers</span>}</div></div>)}</div>}
        </article>;
      }) : <p className="restaurant-menu-create-products-empty">No products in this category.</p>)}
    </section>;
  })}</div>;
}
