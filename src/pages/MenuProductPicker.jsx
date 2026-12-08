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

function categoryTree(group) {
  const nodes = new Map();
  const roots = [];
  const ensureNode = (entry, parent) => {
    const id = String(entry.id);
    if (!nodes.has(id)) {
      const node = { key: id, name: entry.name, categoryIds: [], productCategoryIds: {}, productModifierCategoryIds: {}, products: [], children: [] };
      nodes.set(id, node);
      if (parent) parent.children.push(node);
      else roots.push(node);
    }
    return nodes.get(id);
  };
  for (const categoryId of group.categoryIds || []) {
    const path = group.categoryPaths?.[String(categoryId)] || [{ id: categoryId, name: group.rootCategory }];
    let parent = null;
    for (const entry of path) parent = ensureNode(entry, parent);
    const leaf = parent;
    if (!leaf) continue;
    for (const product of group.products) {
      const id = String(product.id);
      if (!(group.productCategoryIds[id] || []).includes(String(categoryId))) continue;
      if (!leaf.products.some((item) => String(item.id) === id)) leaf.products.push(product);
      leaf.productCategoryIds[id] = [String(categoryId)];
      leaf.productModifierCategoryIds[id] = group.productModifierCategoryIds[id] || [String(categoryId)];
    }
  }
  const collect = (node) => {
    node.children.sort((a, b) => a.name.localeCompare(b.name));
    node.children.forEach(collect);
    node.categoryIds = [...new Set([...node.children.flatMap((child) => child.categoryIds), ...(node.products.length ? [node.key] : [])])];
    node.allProducts = [...new Map([...node.products, ...node.children.flatMap((child) => child.allProducts)].map((product) => [String(product.id), product])).values()];
    node.allCategoryIds = { ...Object.assign({}, ...node.children.map((child) => child.allCategoryIds)), ...node.productCategoryIds };
    for (const child of node.children) for (const [id, ids] of Object.entries(child.allCategoryIds)) {
      node.allCategoryIds[id] = [...new Set([...(node.allCategoryIds[id] || []), ...ids])];
    }
  };
  roots.sort((a, b) => a.name.localeCompare(b.name));
  roots.forEach(collect);
  return roots;
}

export default function MenuProductPicker({ groups, categoryProducts, onToggleProduct, onToggleGroup, expandedGroups, availableModifierGroupsForProduct, productPrices, modifierPrices, onProductPriceChange, onModifierPriceChange, store }) {
  const renderProduct = (product, node) => {
    const id = String(product.id);
    const assigned = (categoryProducts[node.key] || []).includes(id);
    const attachedGroups = availableModifierGroupsForProduct(id, node.productModifierCategoryIds[id] || [node.key]);
    return <article className="menu-product-picker-product" key={`${node.key}:${id}`}>
      <div className="menu-product-picker-product-row"><label><input type="checkbox" checked={assigned} onChange={(event) => onToggleProduct(node, event.target.checked, id)} /><span><strong>{product.name}</strong><b>{formatCurrency(product.price, store?.currency, store?.currencySymbol)}</b></span></label></div>
      {assigned && <div className="menu-product-picker-details"><label className="menu-product-picker-price">Menu price <input type="number" min="0" step="0.01" value={productPrices[id] ?? ""} placeholder={String(product.price ?? "0")} onChange={(event) => onProductPriceChange(id, event.target.value)} /></label>
        {attachedGroups.map((group) => <div className="restaurant-menu-product-modifiers" key={group.id}><strong>{group.name}</strong><div className="menu-product-picker-modifier-list">{group.modifiers.length ? group.modifiers.map((modifier) => {
          const data = modifier.jsonData ?? modifier.json_data ?? {};
          return <label className="menu-product-picker-price" key={modifier.id}>{data.name}<input type="number" min="0" step="0.01" value={modifierPrices[String(modifier.id)] ?? ""} placeholder={String(data.price ?? "0")} onChange={(event) => onModifierPriceChange(String(modifier.id), event.target.value)} /></label>;
        }) : <span>No available modifiers</span>}</div></div>)}</div>}
    </article>;
  };
  const renderNode = (node, depth = 0) => {
    const open = expandedGroups[node.key] ?? depth === 0;
    const assignments = node.allProducts.flatMap((product) => (node.allCategoryIds[String(product.id)] || []).map((categoryId) => ({ id: String(product.id), categoryId })));
    const selectedCount = assignments.filter(({ id, categoryId }) => (categoryProducts[categoryId] || []).includes(id)).length;
    const selected = assignments.length > 0 && selectedCount === assignments.length;
    const partial = selectedCount > 0 && !selected;
    const toggleGroup = { products: node.allProducts, categoryIds: node.categoryIds, productCategoryIds: node.allCategoryIds };
    return <section className={depth ? "menu-product-picker-subcategory" : "menu-product-picker-category"} key={node.key}>
      <header className={depth ? "menu-product-picker-subcategory-header" : "menu-product-picker-category-header"}>
        <label><input type="checkbox" checked={selected} ref={(element) => { if (element) element.indeterminate = partial; }} onChange={(event) => onToggleProduct(toggleGroup, event.target.checked)} />{depth === 0 && <i className={`menu-product-picker-category-icon bi ${categoryIcon(node.name)}`} aria-hidden="true" />}<span><strong>{node.name}</strong></span></label>
        <div className="menu-product-picker-category-meta"><span>{node.allProducts.length} {node.allProducts.length === 1 ? "item" : "items"}</span><button type="button" aria-expanded={open} aria-label={`${open ? "Collapse" : "Expand"} ${node.name}`} onClick={() => onToggleGroup(node.key)}><i className={`bi bi-chevron-${open ? "up" : "down"}`} /></button></div>
      </header>
      {open && <div className={depth === 0 ? "menu-product-picker-items has-overflow" : "menu-product-picker-subcategory-items"}>
        {node.products.map((product) => renderProduct(product, node))}
        {node.children.map((child) => renderNode(child, depth + 1))}
      </div>}
    </section>;
  };
  return <div className="menu-product-picker-groups">{groups.flatMap(categoryTree).map((node) => renderNode(node))}</div>;
}
