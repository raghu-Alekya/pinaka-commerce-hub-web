import { formatCurrency } from "../utils/currency";
import "../styles/menu-product-picker.css";

function getDietType(product = {}) {
  const raw = product.is_veg ?? product.isVeg ?? product.isVegetarian ?? product.is_vegetarian;
  const flag = String(raw ?? "").trim().toLowerCase();
  const values = [product.name, product.dietType, product.diet_type, product.foodType, product.food_type,
    product.vegetarianType, product.vegetarian_type,
    ...(Array.isArray(product.tags) ? product.tags : []),
    ...(Array.isArray(product.attributes) ? product.attributes.flatMap((item) => [item?.name, item?.option, item?.value]) : [])];
  const text = values.filter(Boolean).map((value) => typeof value === "object" ? value.name ?? value.value ?? "" : value).join(" ").toLowerCase().replace(/[_-]+/g, " ");
  if (/\bnon\s*(?:veg|vegetarian)\b|\b(?:chicken|mutton|lamb|beef|pork|fish|prawn|shrimp|seafood)\b/.test(text)) return "nonveg";
  if (/\bveg(?:etarian)?\b|\b(?:paneer|tofu|vegan)\b/.test(text)) return "veg";
  if (raw === true || ["true", "yes", "1", "veg", "vegetarian"].includes(flag)) return "veg";
  if (raw === false || ["false", "no", "0", "nonveg", "non-veg", "non vegetarian", "non-vegetarian"].includes(flag)) return "nonveg";
  return "unspecified";
}

function groupByDiet(products) {
  const groups = { veg: [], nonveg: [], unspecified: [] };
  products.forEach((product) => groups[getDietType(product)].push(product));
  return [
    { key: "veg", label: "Veg", products: groups.veg },
    { key: "nonveg", label: "Non Veg", products: groups.nonveg },
    { key: "unspecified", label: "Not Specified", products: groups.unspecified },
  ].filter((group) => group.products.length);
}

function categoryIcon(name = "") {
  const value = name.toLowerCase();
  if (/beverage|drink|juice|mocktail/.test(value)) return "bi-cup-straw";
  if (/soup/.test(value)) return "bi-cup-hot";
  if (/dessert|sweet|cake/.test(value)) return "bi-cake2";
  if (/starter|snack|appetizer|biryani|rice/.test(value)) return "bi-egg-fried";
  return "bi-grid";
}

export default function MenuProductPicker({ groups, selectedCategoryIds, categoryProducts, onToggleProduct, onToggleDietGroup, onToggleGroup, expandedGroups, availableModifierGroupsForProduct, productPrices, modifierPrices, onProductPriceChange, onModifierPriceChange, store }) {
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
      {open && (category.products.length ? <div className={`menu-product-picker-items${category.products.length > 5 ? " has-overflow" : ""}`}>{groupByDiet(category.products).map((dietGroup) => {
        const selectedCount = dietGroup.products.filter((product) => {
          const id = String(product.id);
          return (category.productCategoryIds?.[id] || [key]).some((categoryId) => (categoryProducts[String(categoryId)] || []).includes(id));
        }).length;
        const allSelected = selectedCount === dietGroup.products.length;
        const partiallySelected = selectedCount > 0 && !allSelected;
        return <section className={`menu-product-picker-diet-group ${dietGroup.key}`} key={dietGroup.key}>
        <header><label><input type="checkbox" checked={allSelected} ref={(element) => { if (element) element.indeterminate = partiallySelected; }} aria-label={`${allSelected ? "Deselect" : "Select"} all ${dietGroup.label} items in ${title}`} onChange={(event) => onToggleDietGroup(category, dietGroup.products.map((product) => String(product.id)), event.target.checked)} /><strong><i aria-hidden="true" />{dietGroup.label}</strong></label><span>{dietGroup.products.length} {dietGroup.products.length === 1 ? "item" : "items"}</span></header>
        {dietGroup.products.map((product) => {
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
      })}
      </section>;
      })}</div> : <p className="restaurant-menu-create-products-empty">No products in this category.</p>)}
    </section>;
  })}</div>;
}
