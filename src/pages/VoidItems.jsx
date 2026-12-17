import { useEffect, useMemo, useState } from "react";
import { ClipboardList, Package, ShoppingBag } from "lucide-react";
import { BackButton } from "../components/Buttons";
import "../styles/store-shifts.css";
import "../styles/void-items.css";
import { pendingStoreRead } from "../api/http";
import FiltersBar from "../components/FiltersBar";
import Pagination from "../components/Pagination";
import { listVoidItems } from "../api/voidItems";
import { normalizeCatalog, normalizeProduct, productsApi } from "../api/products";
import CustomDateRange from "../components/CustomDateRange";

function eventDateKey(value) {
  const match = String(value || "").match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] || "";
}

function formatVoidTimestamp(value) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  const hour = match ? (match[7]
    ? Number(match[4]) % 12 + (match[7].toUpperCase() === "PM" ? 12 : 0)
    : Number(match[4])) : 0;
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), hour, Number(match[5]), Number(match[6] || 0))
    : new Date(value);
  if (!value || Number.isNaN(date.getTime())) return { date: value || "—", time: "" };
  return {
    date: date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
    time: date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true }),
  };
}

function displayText(value) {
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return String(value.name ?? value.productName ?? value.product_name ?? value.variantName ?? value.variant_name
      ?? value.variationName ?? value.variation_name ?? value.label ?? value.title
      ?? value.displayName ?? value.display_name ?? value.option ?? value.value ?? "").trim();
  }
  return "";
}

function firstDisplayText(...values) {
  return values.map(displayText).find(Boolean) || "";
}

function formatVariantAttributes(attributes) {
  if (typeof attributes === "string") return attributes.trim();
  if (Array.isArray(attributes)) {
    return attributes.map((attribute) => {
      if (typeof attribute === "string") return attribute.trim();
      const name = displayText(attribute?.name ?? attribute?.key ?? attribute?.label);
      const value = displayText(attribute?.option ?? attribute?.value ?? attribute?.displayValue ?? attribute?.display_value);
      return [name, value].filter(Boolean).join(": ");
    }).filter(Boolean).join(", ");
  }
  if (attributes && typeof attributes === "object") {
    return Object.entries(attributes).map(([name, value]) => [name, displayText(value)].filter(Boolean).join(": ")).filter(Boolean).join(", ");
  }
  return "";
}

function variantOptionName(attributes) {
  if (!Array.isArray(attributes)) return "";
  return attributes.map((attribute) => displayText(
    typeof attribute === "string" ? attribute : attribute?.option ?? attribute?.value ?? attribute?.displayValue ?? attribute?.display_value,
  )).filter(Boolean).join(", ");
}

function variantDetails(row, product = {}) {
  const variation = row.variationDetails ?? row.variation_details ?? row.productVariation ?? row.product_variation
    ?? row.itemVariation ?? row.item_variation ?? row.variation ?? row.variant ?? row.productVariant ?? row.product_variant
    ?? product.variation ?? product.variant;
  const variationObject = variation && typeof variation === "object" && !Array.isArray(variation) ? variation : {};
  const variantName = firstDisplayText(
    row.variantName, row.variant_name, row.itemVariantName, row.item_variant_name,
    row.variationName, row.variation_name, row.itemVariationName, row.item_variation_name,
    row.variantLabel, row.variant_label, row.variationLabel, row.variation_label,
    row.itemVariant, row.item_variant, row.variation, row.variant, row.productVariant, row.product_variant,
    variationObject, product.variant, product.variation,
  );
  const variantId = row.variantId ?? row.variant_id ?? row.variationId ?? row.variation_id
    ?? row.itemVariantId ?? row.item_variant_id ?? variationObject.id;
  const attributes = [
    row.variantAttributes, row.variant_attributes, row.variationAttributes, row.variation_attributes,
    row.itemVariantAttributes, row.item_variant_attributes, variationObject.attributes,
    product.variationAttributes, product.variation_attributes,
    Array.isArray(variation) ? variation : undefined, variantId ? row.attributes ?? product.attributes : undefined,
  ].map(formatVariantAttributes).find(Boolean) || "";
  return {
    variantName: variantName || attributes,
    variantId,
  };
}

function removeParentPrefix(parentName, variantName) {
  const parent = String(parentName || "").trim();
  const variant = String(variantName || "").trim();
  if (!parent || !variant || variant.toLowerCase() === parent.toLowerCase()) return "";
  if (!variant.toLowerCase().startsWith(parent.toLowerCase())) return variant;
  const nextCharacter = variant.slice(parent.length, parent.length + 1);
  if (nextCharacter && !/[\s\-–—:|/]/.test(nextCharacter)) return variant;
  return variant.slice(parent.length).replace(/^[\s\-–—:|/]+/, "").trim() || variant;
}

function productIdentifiers(product) {
  const payload = parseCatalogValue(product.payload);
  const productData = payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
  return [
    product.id, product.uuid, product.productId, product.product_id, product.productUuid,
    product.product_uuid, product.storeProductId, product.store_product_id,
    product.wordpressId, product.wordpress_id,
    product.externalId, product.external_id,
    productData.id, productData.wordpressId, productData.wordpress_id,
    productData.externalId, productData.external_id,
    // Catalog APIs may expose variation IDs under their own field names
    // instead of `id`; void events still send that ID as `item_id`.
    product.variantId, product.variant_id, product.variationId, product.variation_id,
    product.itemId, product.item_id,
  ].filter((value) => value !== undefined && value !== null && String(value).trim()).map(String);
}

function parseCatalogValue(value) {
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); } catch { return value; }
}

function expandCatalogProducts(products) {
  return products.map((product) => {
    const payload = parseCatalogValue(product.payload);
    const expanded = payload && typeof payload === "object" && !Array.isArray(payload)
      ? { ...payload, ...product }
      : { ...product };
    const variations = parseCatalogValue(expanded.variations);
    expanded.variations = Array.isArray(variations) ? variations.map((variation) => {
      const variationPayload = parseCatalogValue(variation?.payload);
      const mergedVariation = variationPayload && typeof variationPayload === "object" && !Array.isArray(variationPayload)
        ? { ...variationPayload, ...variation }
        : variation;
      if (mergedVariation && typeof mergedVariation === "object") {
        mergedVariation.id ??= mergedVariation.variationId ?? mergedVariation.variation_id
          ?? mergedVariation.variantId ?? mergedVariation.variant_id;
      }
      return mergedVariation;
    }) : [];
    return normalizeProduct(expanded);
  });
}

function catalogVariantsById(products) {
  const productById = new Map();
  products.forEach((product) => productIdentifiers(product).forEach((id) => productById.set(id.toLowerCase(), product)));
  const variants = new Map();
  const addVariant = (ids, parentName, name, variantId, parentItemId) => {
    const variantName = removeParentPrefix(parentName, name) || name;
    ids.forEach((id) => variants.set(id.toLowerCase(), {
      parentItemName: parentName,
      parentItemId,
      variantName,
      variantId,
    }));
  };

  products.forEach((product) => {
    if (product.parentId) {
      const parentId = typeof product.parentId === "object"
        ? product.parentId.id ?? product.parentId.uuid ?? product.parentId.wordpressId
          ?? product.parentId.wordpress_id
        : product.parentId;
      const parent = productById.get(String(parentId).toLowerCase());
      if (parent) {
        const name = firstDisplayText(product.name, product.description, product.title)
          || formatVariantAttributes(product.attributes);
        addVariant(productIdentifiers(product), parent.name, name, product.id, parent.id);
      }
    }

    (Array.isArray(product.variations) ? product.variations : []).forEach((rawVariation) => {
      const variation = normalizeProduct(rawVariation);
      const name = firstDisplayText(
        rawVariation?.variantName, rawVariation?.variant_name, rawVariation?.name,
      ) || variantOptionName(rawVariation?.attributes ?? variation.attributes)
        || firstDisplayText(rawVariation?.description, variation.name)
        || formatVariantAttributes(rawVariation?.attributes ?? variation.attributes);
      addVariant(
        [...new Set([...productIdentifiers(variation), ...productIdentifiers(rawVariation)])],
        product.name,
        name,
        variation.id ?? rawVariation?.id,
        product.id,
      );
    });
  });
  return variants;
}

function catalogProductsById(products) {
  const productById = new Map();
  products.forEach((product) => productIdentifiers(product).forEach((id) => productById.set(id.toLowerCase(), product)));
  return productById;
}

/** Store-level view for voided line items. */
function VoidItems({ store, storeId: storeIdProp }) {
  const storeId = storeIdProp || store?.uuid || store?.storeUUID || store?.storeUuid || store?.store_uuid || store?.id || store?.storeId || store?.store_id;
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("any");
  const [deletedByFilter, setDeletedByFilter] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [draftFrom, setDraftFrom] = useState("");
  const [draftTo, setDraftTo] = useState("");
  const [dateRangeOpen, setDateRangeOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [variantLookupError, setVariantLookupError] = useState("");
  useEffect(() => {
    if (!storeId) { setRows([]); return undefined; }
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    setVariantLookupError("");
    const loadRows = async () => {
      const allRows = [];
      let nextPage = 1;
      const catalogPromise = pendingStoreRead(
        `store-products:${storeId}:all:false`,
        () => productsApi.getCatalog(storeId),
      ).then((response) => ({ response }), (error) => ({ error }));
      while (true) {
        const currentPage = nextPage;
        const response = await pendingStoreRead(
          `void-items:${storeId}:${currentPage}:500`,
          () => listVoidItems(storeId, { page: currentPage, perPage: 500 }),
        );
        if (controller.signal.aborted) return;
        const data = Array.isArray(response) ? response
          : Array.isArray(response?.data) ? response.data
            : Array.isArray(response?.data?.data) ? response.data.data
            : Array.isArray(response?.items) ? response.items
              : Array.isArray(response?.data?.items) ? response.data.items : [];
        if (!Array.isArray(response) && !Array.isArray(response?.data) &&
            !Array.isArray(response?.data?.data) && !Array.isArray(response?.items) &&
            !Array.isArray(response?.data?.items)) {
          throw new Error("Void Items API returned an unexpected response format.");
        }
        allRows.push(...data);
        const total = Number(response?.total);
        if (!data.length || data.length < 500 || (Number.isFinite(total) && allRows.length >= total)) break;
        nextPage += 1;
      }
      let variantsById = new Map();
      let productsById = new Map();
      try {
        const catalogResult = await catalogPromise;
        if (catalogResult.error) throw catalogResult.error;
        const catalogResponse = catalogResult.response;
        if (catalogResponse?.success === false) {
          throw new Error(catalogResponse.message || "Unable to load the store product catalog.");
        }
        const catalogProducts = expandCatalogProducts(normalizeCatalog(catalogResponse).products);
        variantsById = catalogVariantsById(catalogProducts);
        productsById = catalogProductsById(catalogProducts);
      } catch (error) {
        if (!controller.signal.aborted) {
          setVariantLookupError(error?.message || "Unable to load variant details from the store product catalog.");
        }
      }
      if (!controller.signal.aborted) setRows(allRows.map((row) => {
        const product = row.product ?? row.productDetails ?? row.product_details ?? {};
        const parent = row.parentItem ?? row.parent_item ?? row.parentProduct ?? row.parent_product ?? row.parent;
        const itemId = row.itemId ?? row.item_id;
        const eventItemName = firstDisplayText(row.itemName, row.item_name, row.productName, row.product_name);
        const rowVariantId = row.variantId ?? row.variant_id ?? row.variationId ?? row.variation_id;
        const catalogProduct = productsById.get(String(itemId ?? "").toLowerCase());
        const catalogVariantById = [rowVariantId, itemId]
          .filter((id) => id != null && String(id).trim())
          .map((id) => variantsById.get(String(id).toLowerCase()))
          .find(Boolean);
        const catalogProductParentId = catalogProduct?.parentId && typeof catalogProduct.parentId === "object"
          ? catalogProduct.parentId.id ?? catalogProduct.parentId.uuid ?? catalogProduct.parentId.wordpressId
            ?? catalogProduct.parentId.wordpress_id
          : catalogProduct?.parentId;
        const catalogProductParent = catalogProductParentId == null
          ? null : productsById.get(String(catalogProductParentId).toLowerCase());
        const catalogProductVariant = catalogProductParentId != null ? {
          parentItemName: catalogProductParent?.name,
          parentItemId: catalogProductParent?.id ?? catalogProductParentId,
          variantName: removeParentPrefix(catalogProductParent?.name,
            firstDisplayText(catalogProduct.name, catalogProduct.description, catalogProduct.title)
              || formatVariantAttributes(catalogProduct.attributes)),
          variantId: catalogProduct.id,
        } : null;
        const catalogVariant = catalogVariantById || catalogProductVariant;
        const rowParentItemId = row.parentItemId ?? row.parent_item_id ?? row.parentId ?? row.parent_id;
        const catalogSaysSimple = !catalogVariant && rowParentItemId == null && Boolean(catalogProduct);
        const parentItemId = catalogSaysSimple ? null : catalogVariant?.parentItemId
          ?? rowParentItemId;
        const catalogParent = parentItemId == null ? null : productsById.get(String(parentItemId).toLowerCase());
        const parentItemName = catalogSaysSimple
          ? firstDisplayText(catalogProduct.name, catalogProduct)
          : firstDisplayText(
          row.parentItemName, row.parent_item_name, row.parentProductName, row.parent_product_name,
          catalogVariant?.parentItemName, catalogParent?.name, parent,
        );
        const variant = variantDetails(row, product);
        const variantName = !catalogSaysSimple && (removeParentPrefix(parentItemName, variant.variantName)
          || catalogVariant?.variantName
          || "");
        return {
          ...row,
          clientOrderId: row.clientOrderId ?? row.client_order_id,
          shiftId: row.shiftId ?? row.shift_id,
          shiftName: row.shiftName ?? row.shift_name,
          parentItemId,
          itemId,
          // The event name is the API-provided fallback for rows whose product
          // is no longer resolvable in the current catalog.
          itemName: parentItemName || eventItemName || (itemId ? `Product unavailable (${itemId})` : "Product unavailable"),
          parentItemName,
          variantName,
          variantId: catalogSaysSimple ? null : variant.variantId ?? catalogVariant?.variantId,
          quantity: row.quantity ?? row.item_qty,
          total: row.total ?? row.item_total,
          deletedBy: row.deletedBy ?? row.deleted_by,
          date: row.date ?? row.event_timestamp ?? row.timestamp,
          dateKey: eventDateKey(row.date ?? row.event_timestamp ?? row.timestamp),
        };
      }));
    };
    loadRows()
      .catch((error) => { if (error?.name !== "AbortError" && !controller.signal.aborted) setLoadError(error?.message || "Unable to load void items."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [storeId]);
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const dateOffset = (days) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - days);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  };
  const visibleRows = useMemo(() => rows.filter((row) => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || `${row.clientOrderId} ${row.itemId} ${row.itemName} ${row.variantName} ${row.variantId} ${row.deletedBy}`.toLowerCase().includes(query);
    const matchesDate = dateFilter === "today" ? row.dateKey === todayKey
      : dateFilter === "yesterday" ? row.dateKey === dateOffset(1)
        : dateFilter === "last7" ? row.dateKey >= dateOffset(6) && row.dateKey <= todayKey
          : dateFilter === "last30" ? row.dateKey >= dateOffset(29) && row.dateKey <= todayKey
            : dateFilter === "custom" ? (!from || row.dateKey >= from) && (!to || row.dateKey <= to)
              : true;
    const matchesDeletedBy = deletedByFilter === "all" || row.deletedBy === deletedByFilter;
    return matchesSearch && matchesDate && matchesDeletedBy;
  }), [rows, search, dateFilter, deletedByFilter, from, to, todayKey]);
  const pageRows = visibleRows.slice((page - 1) * pageSize, page * pageSize);
  const chooseDateFilter = (value) => {
    setDateFilter(value);
    setPage(1);
    if (value === "custom") {
      setDraftFrom(from);
      setDraftTo(to);
      setDateRangeOpen(true);
    } else {
      setDateRangeOpen(false);
    }
  };

  if (selectedItem) {
    const voidTimestamp = formatVoidTimestamp(selectedItem.date);
    const displayTimestamp = selectedItem.date
      ? `${voidTimestamp.date}${voidTimestamp.time ? `, ${voidTimestamp.time}` : ""}`
      : null;
    const sections = [
      { title: "Order", Icon: ShoppingBag, fields: [
        ["Client Order ID", selectedItem.clientOrderId],
        ["Shift ID", selectedItem.shiftId],
        ["Shift Name", selectedItem.shiftName],
      ] },
      { title: "Item", Icon: Package, fields: [
        ["Item ID", selectedItem.itemId],
        [selectedItem.variantName ? "Parent Item" : "Item Name", selectedItem.parentItemName || selectedItem.itemName],
        ...(selectedItem.variantId ? [["Parent Product ID", selectedItem.parentItemId]] : []),
        ...(selectedItem.variantName ? [["Variant Item", selectedItem.variantName]] : []),
        ...(selectedItem.variantId ? [["Variant ID", selectedItem.variantId]] : []),
        ["Item Quantity", selectedItem.quantity],
        ["Item Total", selectedItem.total],
      ] },
      { title: "Void details", Icon: ClipboardList, fields: [
        ["Deleted By", selectedItem.deletedBy],
        ["Date & Time", displayTimestamp],
      ] },
    ];

    return <section className="sm-screen pb-4 void-items-detail" aria-label="Void item details">
      <header className="sm-detail-heading">
        <div><h1>Void Item Details</h1><p>Details for the selected voided item.</p></div>
        <BackButton onClick={() => setSelectedItem(null)}>Back to Void Items</BackButton>
      </header>
      <div className="void-items-detail-sections">
        {sections.map(({ title, Icon, fields }) => <section className="void-items-detail-card" key={title}>
          <h2><span><Icon size={21} aria-hidden="true" /></span>{title}</h2>
          <dl>{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? "—"}</dd></div>)}</dl>
        </section>)}
      </div>
    </section>;
  }

  return <section className="sm-screen pb-4" aria-label="Void items">
    <header className="sm-page-heading">
      <div><h1>Void Items</h1><p>Review items voided from transactions at this store.</p></div>
    </header>

    {loadError && <div className="sm-alert sm-alert-error" role="alert">{loadError}</div>}
    {variantLookupError && <div className="sm-alert sm-alert-error" role="alert">Variant details could not be loaded: {variantLookupError}</div>}

    <div className="pch-date-range-anchor">
      <FiltersBar
        className="sm-filter-card void-items-filters"
        searchValue={search}
        onSearchChange={(value) => { setSearch(value); setPage(1); }}
        searchPlaceholder="Search item, order, or employee..."
        searchAriaLabel="Search void items"
        filters={[{ key: "date", label: "Date", value: dateFilter, options: [
          { label: "Any date", value: "any" }, { label: "Today", value: "today" },
          { label: "Yesterday", value: "yesterday" }, { label: "Last 7 days", value: "last7" },
          { label: "Last 30 days", value: "last30" }, { label: "Custom range", value: "custom" },
        ], onChange: chooseDateFilter}, { key: "deleted-by", label: "Deleted By", value: deletedByFilter, options: [
          { label: "All employees", value: "all" },
          ...Array.from(new Set(rows.map((row) => row.deletedBy).filter(Boolean))).sort().map((employee) => ({ label: employee, value: employee })),
        ], onChange: (value) => { setDeletedByFilter(value); setPage(1); }}]}
        onClear={() => { setSearch(""); setDateFilter("any"); setDeletedByFilter("all"); setFrom(""); setTo(""); setDraftFrom(""); setDraftTo(""); setDateRangeOpen(false); setPage(1); }}
      />
      {dateRangeOpen && <CustomDateRange
        startDate={draftFrom}
        endDate={draftTo}
        onStartDateChange={setDraftFrom}
        onEndDateChange={setDraftTo}
        onApply={(start, end) => { setFrom(start); setTo(end); setDateRangeOpen(false); setPage(1); }}
        onClear={() => { setFrom(""); setTo(""); setDateFilter("any"); setDateRangeOpen(false); setPage(1); }}
      />}
    </div>

    <div className="sm-records-card void-items-records">
      <div className="sm-table-wrap">
        <table className="sm-table void-items-table">
          <thead><tr><th>Client Order ID</th><th>Item Name</th><th>Item Quantity</th><th>Item Total</th><th>Voided By</th><th>Date &amp; Time</th></tr></thead>
          <tbody>{loading ? <tr><td colSpan={6} className="sm-empty">Loading void items…</td></tr> : pageRows.length ? pageRows.map((row) => { const timestamp = formatVoidTimestamp(row.date); const parentName = row.parentItemName || row.itemName || row.itemId; const displayName = row.variantName ? `${parentName} - ${row.variantName}` : parentName; const itemDescription = [displayName, row.variantId && `Variant ID: ${row.variantId}`].filter(Boolean).join(" | "); return <tr key={row.id} className="void-items-row" tabIndex={0} aria-label={`View void item ${itemDescription}`} onClick={() => setSelectedItem(row)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedItem(row); } }}><td>{row.clientOrderId || "—"}</td><td><span className="void-items-truncate" data-tooltip={`Item ID: ${row.itemId || "—"} | ${itemDescription || "Product Name unavailable"}`}>{displayName || "—"}</span></td><td>{row.quantity ?? "—"}</td><td>{row.total ?? "—"}</td><td>{row.deletedBy || "—"}</td><td data-no-tooltip="true"><span className="void-items-datetime"><strong>{timestamp.date}</strong>{timestamp.time && <small>{timestamp.time}</small>}</span></td></tr>; }) : <tr><td colSpan={6} className="sm-empty">{search || dateFilter !== "any" || deletedByFilter !== "all" || from || to ? "No void items match these filters." : "No void items found for this store."}</td></tr>}</tbody>
        </table>
      </div>
      <div className="sm-pagination-wrapper mt-4 mb-0">
        <Pagination currentPage={page} totalPages={Math.max(1, Math.ceil(visibleRows.length / pageSize))} totalItems={visibleRows.length} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} itemLabel="items" showWhenEmpty pageSizeOptions={[5, 10, 25, 50, 100]} />
      </div>
    </div>
  </section>;
}

export default VoidItems;
