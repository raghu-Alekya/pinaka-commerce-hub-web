export function catalogProductId(product) {
  const ids = catalogProductIds(product);
  return ids.find(isUuid) || ids[0] || "";
}

export function catalogProductIds(product) {
  const candidates = [product?.id, product?.uuid, product?.product_id, product?.productId, product?.product_uuid, product?.productUuid,
    product?.store_product_id, product?.storeProductId, product?.external_id, product?.externalId,
    product?.payload?.id, product?.payload?.product_id, product?.payload?.productId,
    product?.payload?.uuid, product?.payload?.store_product_id, product?.payload?.storeProductId,
    product?.wordpressId, product?.wordpress_id];
  const ids = [];
  for (const candidate of candidates) {
    const value = String(candidate ?? "").trim();
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
      if (!ids.includes(value)) ids.push(value);
      continue;
    }
    const id = Number(candidate);
    if (value !== "" && Number.isInteger(id) && id > 0 && !ids.includes(String(id))) ids.push(String(id));
  }
  return ids;
}

export function storedProductId(discount) {
  return catalogProductId({
    id: discount?.product_id ?? discount?.main_product_id,
  });
}

export function catalogProductNames(products) {
  const names = new Map();
  for (const product of Array.isArray(products) ? products : []) {
    const name = String(
      product?.name ?? product?.product_name ?? product?.productName ?? product?.title ??
      product?.payload?.name ?? product?.payload?.product_name ?? product?.payload?.title ?? ""
    ).trim();
    if (!name) continue;
    const ids = [...catalogProductIds(product), catalogProductId(product)]
      .map(value => String(value ?? "").trim())
      .filter(Boolean);
    ids.forEach(id => names.set(id, name));
  }
  return names;
}

export function validateDiscountForm(form, { orderLevel = false, mode = "" } = {}) {
  if (!form?.type) return { tab: "details", message: "Select a discount type." };
  if (orderLevel && form.type !== "auto") return { tab: "details", message: "Restaurant discounts apply to the entire order; select Auto Discount." };
  if (!String(form.code || "").trim() || !form.discount_type || form.amount === "" || form.amount == null) {
    return { tab: "details", message: "Discount name, discount type, and amount are required." };
  }
  const amount = Number(form.amount);
  if (!Number.isFinite(amount) || amount <= 0 || (form.discount_type === "percent" && amount > 100)) {
    return {
      tab: "details",
      message: form.discount_type === "percent"
        ? "Enter an amount greater than 0 and no more than 100%."
        : "Enter a valid discount amount greater than 0.",
    };
  }
  const productId = String(form.product || "").trim();
  if (!orderLevel && !isUuid(productId)) {
    return {
      tab: "rules",
      message: form.type === "mix_match" ? "Choose a main trigger product." : "Select a product.",
    };
  }
  const discountedIds = productIdList(form.discounted_products);
  if (!orderLevel && form.type === "mix_match" && !discountedIds.length) {
    return { tab: "rules", message: "Select at least one discounted product." };
  }
  if (!orderLevel && form.type === "mix_match" && discountedIds.includes(productId)) {
    return { tab: "rules", message: "The trigger product cannot also be a discounted product." };
  }
  const quantity = Number(form.qty);
  if (form.type === "multipack" && (!Number.isInteger(quantity) || quantity < 1)) {
    return { tab: "rules", message: "Pack quantity must be a whole number of at least 1." };
  }
  if (form.minimum_amount !== "" && form.maximum_amount !== "" && Number(form.minimum_amount) > Number(form.maximum_amount)) {
    return { tab: "rules", message: "Maximum spend must be greater than or equal to minimum spend." };
  }
  if (form.min_qty !== "" && form.max_qty !== "" && Number(form.min_qty) > Number(form.max_qty)) {
    return { tab: "limits", message: "Maximum quantity must be greater than or equal to minimum quantity." };
  }
  if (mode === "create") {
    const today = localIsoDate();
    if (form.date_starts && form.date_starts < today) {
      return { tab: "limits", message: "Start date must be today or later." };
    }
    if (form.date_expires && form.date_expires < today) {
      return { tab: "limits", message: "Expiry date must be today or later." };
    }
  }
  if (form.date_starts && form.date_expires && form.date_starts > form.date_expires) {
    return { tab: "limits", message: "Expiry date must be on or after the start date." };
  }
  return { ok: true };
}

export function buildDiscountPayload(form, { orderLevel = false } = {}) {
  const productId = String(form.product || "").trim();
  const discountedIds = productIdList(form.discounted_products);
  const payload = {
    type: form.type,
    code: String(form.code).trim(),
    discount_type: form.discount_type,
    amount: Number(form.amount),
    pinaka_discount_auto_apply: form.auto_apply ? "yes" : "no",
    ...(!orderLevel ? { product_id: productId } : {}),
  };
  if (!orderLevel && form.type === "mix_match") {
    payload.discount_product_ids = discountedIds;
    payload.required_product_ids = [productId];
  }
  for (const key of ["qty", "usage_limit", "minimum_amount", "maximum_amount", "min_qty", "max_qty"]) {
    if (form[key] !== "" && form[key] != null) payload[key] = Number(form[key]);
  }
  if (form.date_starts) payload.date_starts = form.date_starts;
  if (form.date_expires) payload.date_expires = form.date_expires;
  return payload;
}

function productIdList(value) {
  return String(value || "")
    .split(",")
    .map(item => item.trim())
    .filter(isUuid);
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function localIsoDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
