import { useEffect, useState } from "react";
import { BackButton } from "../components/Buttons";
import DeviceNavigation from "../components/DeviceNavigation";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ShoppingBag, CreditCard, CircleDollarSign, Package, ReceiptText, Award } from "lucide-react";
import { formatMoney, getOrder, normalizeOrderStatus } from "../api/orders";
import { productsApi } from "../api/products";
import { listStorePosPayments } from "../api/storePosPayments";
import { getCurrencySymbol } from "../utils/currency";
import { apiRequest, pendingStoreRead } from "../api/http";
import "../styles/orders.css";
import "../styles/employee-view.css";

function metaValue(entries, key) {
  const match = asArray(entries).find((entry) => entry?.key === key)
  return match?.value;
}

function asArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function asObject(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function metaValueFrom(entries, keys) {
  for (const key of keys) {
    const value = metaValue(entries, key);
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
}

function displayDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function titleCase(value) {
  const text = String(value || "").replace(/^#/, "").replace(/_/g, " ").trim();
  if (!text) return "—";
  return text.toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function paymentTransactionId(payment = {}) {
  const candidates = [
    payment.providerTransactionId, payment.provider_transaction_id,
    payment.transactionId, payment.transaction_id,
    payment.transactionNumber, payment.transaction_number,
    payment.txnId, payment.txn_id,
    payment.transactionReference, payment.transaction_reference,
    payment.paymentReference, payment.payment_reference,
    payment.reference,
    payment.transaction?.id, payment.provider_transaction?.id,
    payment.localId, payment.local_id,
  ];
  const value = candidates.find((candidate) => candidate !== undefined && candidate !== null && String(candidate).trim() !== "");
  return value === undefined ? "—" : String(value);
}

function statusClass(status) {
  const value = String(status || "").toLowerCase();
  if (value.includes("create")) return "created";
  if (value.includes("complete")) return "completed";
  if (value.includes("pending")) return "pending";
  if (value.includes("cancel")) return "cancelled";
  if (value.includes("refund")) return "refunded";
  if (value.includes("partial")) return "partial";
  if (value.includes("inactive")) return "inactive";
  if (value.includes("active")) return "active";
  return "processing";
}

function lineItemSku(item) {
  const metadata = asArray(item.meta_data || item.metaData);
  const metadataSku = metadata.find((entry) =>
    ["sku", "product_sku", "productsku"].includes(String(entry?.key || "").toLowerCase()),
  )?.value;
  const candidates = [
    item.sku, item.productSku, item.product_sku,
    item.product?.sku, item.productDetails?.sku, item.product_details?.sku,
    metadataSku,
  ];
  return candidates.find((value) => value != null && String(value).trim() && !["not provided", "—", "–", "-"].includes(String(value).trim().toLowerCase())) || "";
}

function productCatalogMap(response) {
  const root = asObject(response);
  const rows = [response, root.data, root.products, root.items, root.results,
    root.data?.products, root.data?.items, root.data?.results]
    .find(Array.isArray) || [];
  const map = new Map();
  const nameCounts = new Map();
  const getKeys = (product) => [
    product.id, product.uuid, product.productId, product.product_id,
    product.productUuid, product.product_uuid, product.storeProductId,
    product.store_product_id, product.wordpressId, product.wordpress_id,
    product.sku, product.name,
  ].filter((key) => key !== undefined && key !== null && String(key).trim());
  for (const product of rows) {
    if (!product || typeof product !== "object") continue;
    for (const key of getKeys(product)) map.set(String(key).trim().toLowerCase(), product);
    const name = String(product.name || "").trim().toLowerCase();
    if (name) nameCounts.set(name, (nameCounts.get(name) || 0) + 1);
  }
  // Name fallback is safe only when the catalog has one exact match.
  for (const product of rows) {
    const name = String(product?.name || "").trim().toLowerCase();
    if (name && nameCounts.get(name) === 1) map.set(`name:${name}`, product);
  }
  return map;
}

function displayPlacedBy(value) {
  if (!value || value === "—") return "—";
  if (typeof value === "object") return value.name || value.fullName || value.full_name || "—";
  const text = String(value).trim();
  return text || "—";
}

function buildPreviewOrderView(summary, fallbackCurrency, fallbackCurrencySymbol) {
  const currency = summary.currency || fallbackCurrency || "INR";
  const currencySymbol = summary.currencySymbol || fallbackCurrencySymbol || getCurrencySymbol(currency);
  const totalValue = Number(summary.totalValue) || 0;
  return {
    number: summary.wooOrderId || summary.number || "—",
    status: normalizeOrderStatus(summary.status || "Created"),
    currency,
    currencySymbol,
    timezone: "—",
    createdAt: displayDate(summary.createdAt),
    clientOrderId: summary.offlineOrderId || "—",
    customer: summary.author || "Walk-in Customer",
    phone: "—",
    email: "—",
    paymentMethod: summary.paymentMethod || "—",
    paymentStatus: "—",
    deviceId: "—",
    placedBy: "—",
    shiftId: "—",
    payLater: "No",
    subtotal: formatMoney(totalValue, currency, currencySymbol),
    discount: formatMoney(0, currency, currencySymbol),
    tax: formatMoney(0, currency, currencySymbol),
    total: formatMoney(totalValue, currency, currencySymbol),
    changeAmount: formatMoney(Number(summary.changeAmount ?? summary.change_amount) || 0, currency, currencySymbol),
    refundedAmount: null,
    refundedItemIds: new Set(),
    lineItems: Array.isArray(summary.lineItems) ? summary.lineItems : [],
    rawSubtotal: totalValue,
    rawTotal: totalValue,
    hasDiscount: false,
    feeLines: [],
    taxLines: [],
    couponLines: [],
    discountLines: [],
    payments: [],
    loyalty: { creditedPoints: 0, redeemedPoints: 0, expiredPoints: 0, availablePoints: 0, overallCreditedPoints: 0, overallRedeemedPoints: 0, overallExpiredPoints: 0, overallAvailablePoints: 0, redeemedValue: 0 },
    zone: summary.zone || "—",
    tableNumber: summary.tableNumber || "—",
    kots: Array.isArray(summary.kots) ? summary.kots : [],
    kotCount: Number(summary.kotCount) || 0,
  };
}

function lineItemsFromKots(kots, orderLineItems = []) {
  const ticketItems = asArray(kots).flatMap((kot) =>
    asArray(kot.items || kot.lineItems || kot.line_items || kot.orderItems || kot.order_items),
  );
  if (!ticketItems.length) return orderLineItems;

  return ticketItems.map((rawItem) => {
    const item = typeof rawItem === "string" ? { name: rawItem } : asObject(rawItem);
    const name = item.name || item.productName || item.product_name || item.title || "Item";
    const sku = item.sku || item.productSku || item.product_sku || "";
    const matchedOrderItem = orderLineItems.find((orderItem) =>
      (sku && String(orderItem.sku || "").toLowerCase() === String(sku).toLowerCase())
      || String(orderItem.name || "").trim().toLowerCase() === String(name).trim().toLowerCase(),
    );
    const quantity = item.quantity ?? item.qty ?? matchedOrderItem?.quantity ?? 1;
    const unitPrice = item.unitPrice ?? item.unit_price ?? item.price ?? item.regularPrice ?? item.regular_price;
    const lineTotal = item.lineTotal ?? item.line_total ?? item.totalPrice ?? item.total_price ?? item.total;
    return {
      ...(matchedOrderItem || {}),
      ...item,
      name,
      sku: sku || matchedOrderItem?.sku || "",
      quantity,
      orderSubtotal: item.orderSubtotal ?? item.subtotal ?? matchedOrderItem?.orderSubtotal ?? unitPrice,
      orderTotal: item.orderTotal ?? lineTotal ?? matchedOrderItem?.orderTotal ?? (unitPrice != null ? Number(unitPrice) * Number(quantity) : undefined),
      hasPrice: item.hasPrice ?? matchedOrderItem?.hasPrice ?? (unitPrice != null || lineTotal != null || matchedOrderItem != null),
    };
  });
}

function catalogProductForLineItem(item, productByKey) {
  const product = item.product || item.productDetails || item.product_details || {};
  const ids = [
    item.productId,
    item.product_id,
    product.id,
    product.productId,
    product.product_id,
    item.variationId,
    item.variation_id,
  ];
  for (const id of ids) {
    if (id !== undefined && id !== null && productByKey.has(String(id).trim().toLowerCase())) {
      return productByKey.get(String(id).trim().toLowerCase());
    }
  }
  const sku = lineItemSku(item);
  if (sku && productByKey.has(String(sku).trim().toLowerCase())) {
    return productByKey.get(String(sku).trim().toLowerCase());
  }
  const name = String(item.name || item.productName || item.product_name || item.title || "").trim().toLowerCase();
  return name ? productByKey.get(`name:${name}`) : undefined;
}

function numericPrice(...values) {
  for (const value of values) {
    if (value === undefined || value === null || String(value).trim() === "") continue;
    const amount = Number(value);
    if (Number.isFinite(amount) && amount >= 0) return amount;
  }
  return undefined;
}

function numericAmount(...values) {
  for (const value of values) {
    if (value === undefined || value === null || String(value).trim() === "") continue;
    const amount = Number(value);
    if (Number.isFinite(amount)) return amount;
  }
  return undefined;
}

function buildView(payload, fallbackCurrency = "USD", fallbackCurrencySymbol) {
  // The API may return the order directly or wrap it in `data` / `order`.
  const payloadData = asObject(payload?.data);
  const response = Object.keys(payloadData).length ? payloadData : asObject(payload);
  const order = asObject(response?.order || response);
  const storeOrder = asObject(response?.storeOrder || response?.store_order || order?.storeOrder || order?.store_order);
  const request = asObject(order.requestPayload || order.request_payload || storeOrder.requestPayload || storeOrder.request_payload || response.requestPayload || response.request_payload);
  const billing = asObject(request.billing || request.billingAddress || request.billing_address || order.billing || storeOrder.billing || response.billing || order.billingAddress || order.billing_address);
  const customer = asObject(order.customer || storeOrder.customer || response.customer || request.customer || order.customerDetails || order.customer_details);
  const metadata = asArray(storeOrder.metaData).length
    ? asArray(storeOrder.metaData)
    : asArray(storeOrder.metadata || storeOrder.meta_data).length
      ? asArray(storeOrder.metadata || storeOrder.meta_data)
      : asArray(order.metadata || order.meta_data || request.meta_data);
  const currency = storeOrder.currency || order.currency || request.currency || fallbackCurrency || "USD";
  const currencySymbol = storeOrder.currencySymbol || storeOrder.currency_symbol || order.currencySymbol || order.currency_symbol || request.currencySymbol || request.currency_symbol || fallbackCurrencySymbol || getCurrencySymbol(currency);
  const rawLineItems = [
    asArray(storeOrder.lineItems),
    asArray(storeOrder.line_items),
    asArray(order.lineItems),
    asArray(order.line_items),
    asArray(request.line_items),
    asArray(response?.items),
  ].find((items) => Array.isArray(items) && items.length) || [];
  const lineItems = rawLineItems.map((item) => ({
    ...item,
    name: item.name || item.productName || item.product_name || item.title || "Item",
    sku: lineItemSku(item),
    quantity: item.quantity ?? item.qty,
    subtotal: item.subtotal ?? item.subtotalAmount ?? item.subtotal_amount ?? item.originalPrice ?? item.original_price
      ?? item.priceBeforeDiscount ?? item.price_before_discount ?? item.regularPrice ?? item.regular_price
      ?? item.totalPrice ?? item.total_price ?? item.total,
    total: item.total ?? item.discountedPrice ?? item.discounted_price ?? item.totalPrice ?? item.total_price ?? item.subtotal,
    orderSubtotal: item.subtotal ?? item.subtotalAmount ?? item.subtotal_amount,
    orderTotal: item.total ?? item.totalPrice ?? item.total_price,
    originalUnitPrice: item.regularPrice ?? item.regular_price ?? item.originalPrice ?? item.original_price
      ?? item.priceBeforeDiscount ?? item.price_before_discount ?? item.price,
  }));
  const isPartialRefund = /partial[\s_-]*refund/i.test(String(response.status || storeOrder.status || order.status || order.orderStatus || ""));
  const seenRefunds = new Set();
  const refundRows = isPartialRefund ? asArray(response.refunds) : [];
  const refundedItemIds = new Set();
  const refundedAmount = refundRows.reduce((sum, refund, index) => {
    const detail = asObject(refund.metadata);
    const refundId = String(detail.refund_id ?? detail.legacy_refund_id ?? `row-${index}`);
    if (seenRefunds.has(refundId)) return sum;
    seenRefunds.add(refundId);
    const items = asArray(detail.line_items);
    items.forEach((item) => {
      const id = item.order_item_id ?? item.line_item_id ?? item.id;
      if (id != null) refundedItemIds.add(String(id));
    });
    const itemAmount = items.reduce((amount, item) => amount + (Number(item.refundable_amount ?? item.refund_total) || 0), 0);
    return sum + (itemAmount > 0 ? itemAmount : Number(refund.amount) || 0);
  }, 0);
  const creditedPoints = lineItems.reduce((sum, item) => {
    const itemMeta = asArray(item.meta_data || item.metaData);
    return sum + (Number(metaValueFrom(itemMeta, ["_credited_loyalty_points", "credited_loyalty_points"])) || 0);
  }, 0);
  const redeemedPoints = Number(metaValueFrom(metadata, ["redeem_points", "order_redeem_points"])) || 0;
  const expiredPoints = Number(metaValueFrom(metadata, ["expired_points", "order_expired_points"])) || 0;
  const redeemedValue = Number(metaValueFrom(metadata, ["redeemed_value", "redeem_amount"])) || 0;
  const availablePoints = Math.max(0, creditedPoints - redeemedPoints - expiredPoints);
  const loyaltyStatus = redeemedPoints > 0 ? "Used" : creditedPoints > 0 ? "Active" : "—";
  const taxLines = [storeOrder.taxLines, storeOrder.tax_lines, order.taxLines, order.tax_lines, request.tax_lines]
    .map(asArray).find((lines) => lines.length) || [];
  const paymentRecords = [
    storeOrder.payments, storeOrder.paymentRecords, storeOrder.payment_records,
    order.payments, order.paymentRecords, order.payment_records,
    response.payments, response.paymentRecords, response.payment_records,
    request.payments, request.paymentRecords, request.payment_records,
    metaValue(metadata, "_pos_payments"), metaValue(metadata, "pos_payments"),
    metaValue(metadata, "_pos_payment_records"), metaValue(metadata, "payment_records"),
  ].map(asArray).find((records) => records.length) || [];
  const payments = paymentRecords.flatMap((record) => {
    const nested = asArray(record?.payments || record?.records || record?.paymentRecords || record?.payment_records);
    return nested.length ? nested : [record];
  });
  const subtotal = storeOrder.subtotal ?? storeOrder.subtotalAmount ?? storeOrder.subtotal_amount ?? order.subtotal ?? order.subtotalAmount ?? order.subtotal_amount;
  const rawCouponLines = [storeOrder.couponLines, storeOrder.coupon_lines, order.couponLines, order.coupon_lines, request.couponLines, request.coupon_lines]
    .map(asArray).find((lines) => lines.length) || [];
  const generatedCouponPayload = asObject(metaValue(metadata, "_pos_generated_coupon"));
  const generatedCoupons = asArray(generatedCouponPayload.coupons);
  const declaredCouponDiscount = Number(metaValueFrom(metadata, ["_pos_coupon_discount", "pos_coupon_discount"]));
  const appliedCouponByCode = new Map();
  rawCouponLines.forEach((coupon) => {
    const code = String(coupon?.code || coupon?.couponCode || coupon?.coupon_code || coupon?.name || "").trim();
    if (code) appliedCouponByCode.set(code.toLowerCase(), { ...coupon, code });
  });
  const metadataCouponCodes = metaValueFrom(metadata, ["_pos_coupon_codes", "pos_coupon_codes"]);
  const couponCodeList = Array.isArray(metadataCouponCodes)
    ? metadataCouponCodes
    : String(metadataCouponCodes || "").split(/[\s,;]+/);
  couponCodeList.map((code) => String(code || "").trim()).filter(Boolean).forEach((code) => {
    const key = code.toLowerCase();
    if (!appliedCouponByCode.has(key)) appliedCouponByCode.set(key, { code, discount: 0 });
  });
  const appliedCouponLines = [...appliedCouponByCode.values()].map((coupon) => {
    const amount = Number(coupon.discount ?? coupon.discountAmount ?? coupon.discount_amount);
    let appliedAmount = appliedCouponByCode.size === 1 && Number.isFinite(declaredCouponDiscount) && declaredCouponDiscount > 0
      ? declaredCouponDiscount
      : Number.isFinite(amount) && amount > 0 ? amount : 0;
    const generatedDefinition = generatedCoupons.find((generated) =>
      String(generated?.code || generated?.couponCode || generated?.coupon_code || "").trim().toLowerCase()
        === String(coupon.code || "").trim().toLowerCase());
    if (generatedDefinition && String(generatedDefinition.discount_type || "").toLowerCase() === "fixed_cart") {
      const configuredLimit = Number(generatedDefinition.max_amount ?? generatedDefinition.amount);
      if (Number.isFinite(configuredLimit) && configuredLimit >= 0) {
        appliedAmount = Math.min(appliedAmount, configuredLimit);
      }
    }
    return {
      ...coupon,
      source: "Applied",
      amount: appliedAmount,
    };
  });
  const appliedCouponCodes = new Set(appliedCouponLines.map((coupon) => String(coupon.code || "").toLowerCase()));
  const generatedCouponLines = generatedCoupons.flatMap((coupon) => {
    const code = String(coupon?.code || coupon?.couponCode || coupon?.coupon_code || coupon?.name || "").trim();
    if (!code || appliedCouponCodes.has(code.toLowerCase())) return [];
    const amount = Number(coupon.amount);
    return [{
      ...coupon,
      code,
      source: "Generated",
      amount: Number.isFinite(amount) ? amount : 0,
    }];
  }).slice(0, 1);
  const couponLines = [...appliedCouponLines, ...generatedCouponLines];
  const hasCoupon = couponLines.length > 0 || (Number.isFinite(declaredCouponDiscount) && declaredCouponDiscount > 0);
  const allFeeLines = [storeOrder.feeLines, storeOrder.fee_lines, order.feeLines, order.fee_lines, request.feeLines, request.fee_lines]
    .map(asArray).find((lines) => lines.length) || [];
  const merchantDiscountLine = allFeeLines.find((fee) => /merchant[\s_-]*discount/i.test(String(fee?.name || fee?.title || fee?.code || "")));
  const feeLines = allFeeLines.filter((fee) => {
    const name = String(fee?.name || fee?.title || fee?.code || "");
    return !/merchant[\s_-]*discount/i.test(name)
      && !(hasCoupon && /coupon[\s_-]*discount/i.test(name));
  });
  const merchantDiscount = storeOrder.merchantDiscount ?? storeOrder.merchant_discount
    ?? order.merchantDiscount ?? order.merchant_discount
    ?? request.merchantDiscount ?? request.merchant_discount
    ?? metaValueFrom(metadata, ["_merchant_discount", "merchant_discount"])
    ?? merchantDiscountLine?.total ?? merchantDiscountLine?.amount;
  const discount = storeOrder.discountTotal ?? storeOrder.discount_total ?? storeOrder.discountAmount ?? storeOrder.discount_amount
    ?? order.discountTotal ?? order.discount_total ?? order.discountAmount ?? order.discount_amount;
  const discountLines = [
    ...lineItems.flatMap((item) => {
      const itemMeta = item.meta_data || item.metaData;
      const discountType = item.discountType || item.discount_type
        || metaValueFrom(itemMeta, ["_pos_discount_type", "pos_discount_type"]);
      const explicitAmount = numericPrice(
        item.discountAmount,
        item.discount_amount,
        item.discount,
        metaValueFrom(itemMeta, ["_pos_auto_discount", "pos_auto_discount", "discount_amount"]),
      );
      const itemSubtotal = numericPrice(item.orderSubtotal, item.subtotal);
      const itemTotal = numericPrice(item.orderTotal, item.total);
      const value = explicitAmount ?? (itemSubtotal !== undefined && itemTotal !== undefined && itemSubtotal > itemTotal
        ? itemSubtotal - itemTotal
        : undefined);
      const discountedProductName = metaValueFrom(itemMeta, [
        "_pos_discount_product_name", "pos_discount_product_name",
        "_pos_discounted_product_name", "discounted_product_name",
      ]) || item.discountProductName || item.discount_product_name;
      const discountedProductIds = [
        item.discountProductIds, item.discount_product_ids,
        item.discountProductId, item.discount_product_id,
        metaValueFrom(itemMeta, ["_pos_discount_product_ids", "pos_discount_product_ids", "discount_product_ids", "discount_product_id"]),
      ].flatMap((ids) => Array.isArray(ids) ? ids : String(ids ?? "").split(/[,\s]+/)).filter(Boolean).map(String);
      const targetLine = lineItems.find((candidate) => [
        candidate.id, candidate.productId, candidate.product_id,
        candidate.product?.id, candidate.productDetails?.id, candidate.product_details?.id,
        candidate.sku,
      ].some((id) => id != null && discountedProductIds.includes(String(id))));
      const displayName = /mix[\s_-]*match/i.test(String(discountType || ""))
        ? (discountedProductName || targetLine?.name || item.name)
        : item.name;
      return Number.isFinite(value) && value > 0 ? [{
        name: displayName,
        type: titleCase(discountType) || "Item discount",
        amount: value,
      }] : [];
    }),
    ...(Number(merchantDiscount) > 0 ? [{
      name: "Merchant discount",
      type: "Merchant discount",
      amount: Number(merchantDiscount),
    }] : []),
  ];
  if (!discountLines.length && Number(discount) > 0 && !hasCoupon) {
    discountLines.push({ name: "Discount", type: "Order discount", amount: Number(discount) });
  }
  const hasDiscount = Number(discount) > 0 || Number(merchantDiscount) > 0
    || discountLines.length > 0 || couponLines.length > 0;
  const taxLineTotal = taxLines.reduce(
    (sum, line) => sum + (Number(line.tax_total ?? line.taxTotal ?? line.amount) || 0),
    0,
  );
  const itemTaxTotal = lineItems.reduce(
    (sum, item) => sum + (Number(item.total_tax ?? item.totalTax ?? item.tax) || 0),
    0,
  );
  const tax = storeOrder.taxTotal ?? storeOrder.tax_total ?? storeOrder.taxAmount ?? storeOrder.tax_amount
    ?? storeOrder.totalTax ?? storeOrder.total_tax ?? storeOrder.tax
    ?? order.taxTotal ?? order.tax_total ?? order.taxAmount ?? order.tax_amount
    ?? order.totalTax ?? order.total_tax ?? order.tax
    ?? request.tax_total ?? request.total_tax ?? request.cart_tax
    ?? (taxLines.length ? taxLineTotal : undefined)
    ?? (itemTaxTotal || undefined)
    ?? metaValueFrom(metadata, ["_pos_order_tax", "pos_order_tax"]);
  const total = order.totalAmount ?? order.total_amount ?? storeOrder.total ?? storeOrder.totalAmount ?? storeOrder.total_amount ?? order.total ?? request.total;
  const shownSubtotal = subtotal ?? lineItems.reduce((sum, item) => sum + (Number(item.subtotal) || 0), 0);
  const couponDiscountTotal = Number.isFinite(declaredCouponDiscount) && declaredCouponDiscount > 0
    ? declaredCouponDiscount
    : appliedCouponLines.reduce((sum, coupon) => sum + (Number(coupon.amount) || 0), 0);
  const inferredDiscount = discountLines.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const shownDiscount = Number(discount) > 0 ? discount : inferredDiscount > 0 ? inferredDiscount : hasCoupon ? couponDiscountTotal : discount;
  const shownTotal = total ?? (payments.length
    ? payments.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0)
    : lineItems.reduce((sum, item) => sum + (Number(item.total) || 0), 0));
  const cashReceived = numericAmount(
    storeOrder.cashReceived, storeOrder.cash_received, storeOrder.cashReceivedAmount, storeOrder.cash_received_amount,
    order.cashReceived, order.cash_received, order.cashReceivedAmount, order.cash_received_amount,
    request.cashReceived, request.cash_received,
    metaValueFrom(metadata, ["pos_cash_received", "_pos_cash_received", "cash_received"]),
  );
  const explicitChangeAmount = numericAmount(
    storeOrder.changeAmount, storeOrder.change_amount,
    order.changeAmount, order.change_amount,
    request.changeAmount, request.change_amount,
    metaValueFrom(metadata, ["pos_change_returned", "_pos_change_returned", "change_amount"]),
  );
  const inferredChangeAmount = cashReceived != null ? cashReceived - Number(shownTotal || 0) : undefined;
  const changeAmount = Math.max(0, explicitChangeAmount > 0
    ? explicitChangeAmount
    : inferredChangeAmount ?? explicitChangeAmount ?? 0);
  const currentStatus = response.status || order.status || storeOrder.status || order.orderStatus || order.order_status;
  const inferredPaymentStatus = String(currentStatus || "").toLowerCase().includes("complete")
    ? "Paid"
    : ["created", "pending", "pending payment", "processing"].some((status) => String(currentStatus || "").toLowerCase().includes(status))
      ? "Pending Payment"
      : undefined;

  return {
    id: order.id,
    number: String(order.orderNumber || order.order_number || order.number || request.number || order.id || "").replace(/^#/, ""),
    status: normalizeOrderStatus(storeOrder.status || storeOrder.orderStatus || storeOrder.order_status || order.orderStatus || order.order_status || order.status || request.status),
    currency: storeOrder.currency || order.currency || request.currency || fallbackCurrency || "USD",
    currencySymbol,
    timezone: storeOrder.timezone || storeOrder.time_zone || "UTC",
    createdAt: displayDate(storeOrder.createdAt || storeOrder.created_at || order.createdAt || order.created_at || order.dateCreated || order.date_created || order.created || request.date_created || request.created_at || response.createdAt || response.created_at),
    clientOrderId: storeOrder.clientOrderId || storeOrder.client_order_id || order.clientOrderId || order.client_order_id || metaValue(metadata, "_pos_client_order_id") || "—",
    zone: storeOrder.zoneName || storeOrder.zone_name || order.zoneName || order.zone_name || order.zone?.name || order.zone || metaValueFrom(metadata, ["zone_name", "dining_zone", "zone"]) || "—",
    tableNumber: storeOrder.tableNumber || storeOrder.table_number || order.tableNumber || order.table_number || order.tableNo || order.table_no || order.table?.number || order.table?.name || metaValueFrom(metadata, ["table_number", "table_no", "dining_table"]) || "—",
    kots: asArray(storeOrder.kots || storeOrder.KOTs || storeOrder.kotDetails || storeOrder.kot_details || order.kots || order.KOTs || order.kotDetails || order.kot_details),
    kotCount: Number(storeOrder.kotCount ?? storeOrder.kot_count ?? order.kotCount ?? order.kot_count) || 0,
    customer: storeOrder.customerName || storeOrder.customer_name || order.customerName || order.customer_name || [billing.first_name, billing.last_name].filter(Boolean).join(" ") || customer.name || "Walk-in Customer",
    phone: storeOrder.customerPhone || storeOrder.customer_phone || storeOrder.phone || order.customerPhone || order.customer_phone || order.phone || order.phoneNumber || order.phone_number || request.customerPhone || request.customer_phone || request.phone || request.phone_number || billing.phone || billing.phoneNumber || billing.phone_number || customer.phone || customer.phoneNumber || customer.phone_number || metaValueFrom(metadata, ["customerPhone", "customer_phone", "billing_phone", "_billing_phone", "phone"]) || "—",
    email: storeOrder.customerEmail || storeOrder.customer_email || storeOrder.email || order.customerEmail || order.customer_email || order.email || request.customerEmail || request.customer_email || request.email || billing.email || customer.email || metaValueFrom(metadata, ["billing_email", "_billing_email", "customer_email", "email"]) || "—",
    paymentMethod: titleCase(storeOrder.paymentMethodTitle || storeOrder.payment_method_title || storeOrder.paymentMethod || storeOrder.payment_method || order.paymentMethod || order.payment_method || request.payment_method),
    paymentStatus: titleCase(
      order.paymentStatus || order.payment_status || storeOrder.paymentStatus || storeOrder.payment_status || response.paymentStatus || response.payment_status
        || payments.find((payment) => payment.status || payment.paymentStatus || payment.payment_status)?.status
        || payments.find((payment) => payment.paymentStatus || payment.payment_status)?.paymentStatus
        || payments.find((payment) => payment.payment_status)?.payment_status
        || inferredPaymentStatus,
    ),
    deviceId: storeOrder.deviceId || storeOrder.device_id || order.deviceId || order.device_id || metaValue(metadata, "pos_device_id") || "—",
    placedBy: storeOrder.placedBy || storeOrder.placed_by || storeOrder.placedByName || storeOrder.placed_by_name ||
      order.placedBy || order.placed_by || order.placedByName || order.placed_by_name ||
      metaValueFrom(metadata, ["pos_placed_by", "_pos_placed_by", "placed_by", "placed_by_name"]) || "—",
    shiftId: storeOrder.shiftId || order.shiftId || metaValue(metadata, "shift_id") || "—",
    payLater: storeOrder.payLater ? "Yes" : "No",
    subtotal: formatMoney(shownSubtotal, currency, currencySymbol),
    discount: formatMoney(shownDiscount, currency, currencySymbol),
    tax: formatMoney(tax, currency, currencySymbol),
    total: formatMoney(shownTotal, currency, currencySymbol),
    changeAmount: formatMoney(changeAmount, currency, currencySymbol),
    refundedAmount: isPartialRefund ? formatMoney(refundedAmount, currency, currencySymbol) : null,
    refundedItemIds,
    lineItems,
    rawSubtotal: numericAmount(shownSubtotal),
    rawTotal: numericAmount(shownTotal),
    hasDiscount,
    feeLines,
    taxLines,
    couponLines,
    discountLines,
    payments,
    loyalty: {
      creditedPoints,
      redeemedPoints,
      expiredPoints,
      availablePoints,
      overallCreditedPoints: creditedPoints,
      overallRedeemedPoints: redeemedPoints,
      overallExpiredPoints: expiredPoints,
      overallAvailablePoints: availablePoints,
      redeemedValue,
      status: loyaltyStatus,
      createdDate: metaValueFrom(metadata, ["points_created_date", "loyalty_created_at"]),
      expiryDate: metaValueFrom(metadata, ["points_expiry_date", "loyalty_expiry_date"]),
    },
  };
}

function findTotalOrder(payload, orderKeys) {
  const root = asObject(payload);
  const data = asObject(root.data);
  const rows = Array.isArray(root.orders_data) ? root.orders_data
    : Array.isArray(data.orders_data) ? data.orders_data
      : Array.isArray(root.orders) ? root.orders
        : Array.isArray(data.orders) ? data.orders
          : Array.isArray(root.data) ? root.data : [];
  return rows.find((row) => [
    row?.id, row?.order_id, row?.client_order_id, row?.clientOrderId,
    row?.woo_order_id, row?.order_number, row?.number,
  ].some((value) => value !== undefined && value !== null && orderKeys.has(String(value).trim().replace(/^#/, "").toLowerCase())));
}

async function getTotalOrderByKeys(orderKeys, storeId) {
  const perPage = 100;
  for (let page = 1; page <= 100; page += 1) {
    const query = new URLSearchParams({ page: String(page), per_page: String(perPage) });
    if (storeId) query.set("storeId", storeId);
    const payload = await apiRequest(`/orders/total-orders?${query}`, {
      headers: storeId ? { "x-store-id": storeId } : undefined,
    });
    const match = findTotalOrder(payload, orderKeys);
    if (match) return match;
    const root = asObject(payload);
    const data = asObject(root.data);
    const total = Number(root.order_total_count ?? data.order_total_count ?? 0);
    const perPageValue = Number(root.per_page ?? data.per_page ?? perPage);
    if (!total || page * perPageValue >= total) break;
  }
  return null;
}

export default function OrderDetail({ embedded = false, orderId: providedOrderId, storeId: providedStoreId, merchantId, orderNumber: providedOrderNumber, currency: providedCurrency, currencySymbol: providedCurrencySymbol, restaurantOrder = false, orderSummary, previewOrder = false, onBack }) {
  const { orderId: routeOrderId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const orderId = providedOrderId || routeOrderId;
  const storeId = providedStoreId || searchParams.get("store") || "";
  const orderNumber = providedOrderNumber || searchParams.get("number") || "";
  const employeeMerchantId = merchantId || searchParams.get("merchant") || "";
  const isRestaurantOrder = restaurantOrder || searchParams.get("restaurant") === "1";
  const [view, setView] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const displayLineItems = isRestaurantOrder && view?.kots?.length
    ? lineItemsFromKots(view.kots, view.lineItems)
    : view?.lineItems || [];

  const listQuery = new URLSearchParams();
  if (searchParams.get("merchant")) listQuery.set("merchant", searchParams.get("merchant"));
  if (searchParams.get("store")) listQuery.set("store", searchParams.get("store"));
  const backTo = location.state?.from || `/orders${listQuery.toString() ? `?${listQuery}` : ""}`;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    if (previewOrder && orderSummary) {
      setView(buildPreviewOrderView(orderSummary, providedCurrency, providedCurrencySymbol));
      setLoading(false);
      return () => { active = false; };
    }
    getOrder(orderId, storeId)
      .then(async (payload) => {
        if (!active) return;
        let nextView = buildView(payload, providedCurrency || searchParams.get("currency") || "USD", providedCurrencySymbol || searchParams.get("currencySymbol"));
        if (isRestaurantOrder) {
          nextView = {
            ...nextView,
            zone: orderSummary?.zone || nextView.zone,
            tableNumber: orderSummary?.tableNumber || nextView.tableNumber,
            kots: orderSummary?.kots?.length ? orderSummary.kots : nextView.kots,
            kotCount: orderSummary?.kotCount ?? nextView.kotCount,
          };
        }
        const orderKeys = new Set([
          orderId, orderNumber, nextView.number, nextView.clientOrderId,
          payload?.id, payload?.order?.id, payload?.woo_order_id, payload?.order?.woo_order_id,
        ].filter(Boolean).map((value) => String(value).trim().replace(/^#/, "").toLowerCase()));
        const hasCustomerIdentity = nextView.customer !== "Walk-in Customer"
          || (nextView.phone !== "—" && Boolean(nextView.phone))
          || (nextView.email !== "—" && Boolean(nextView.email));
        const totalOrder = !hasCustomerIdentity
          || (nextView.loyalty.redeemedValue > 0 && nextView.loyalty.redeemedPoints > 0)
          ? null
          : await getTotalOrderByKeys(orderKeys, storeId).catch(() => null);
        if (totalOrder) {
          const totalRedeemedPoints = Number(totalOrder.redeem_points ?? totalOrder.order_redeem_points);
          const totalRedeemedValue = Number(totalOrder.redeem_amount ?? totalOrder.redeemed_value ?? totalOrder.loyalty_amount);
          nextView = {
            ...nextView,
            loyalty: {
              ...nextView.loyalty,
              redeemedPoints: nextView.loyalty.redeemedPoints || (Number.isFinite(totalRedeemedPoints) ? totalRedeemedPoints : 0),
              redeemedValue: nextView.loyalty.redeemedValue || (Number.isFinite(totalRedeemedValue) ? totalRedeemedValue : 0),
            },
          };
        }
        if (employeeMerchantId && storeId && hasCustomerIdentity) {
          try {
            const loyaltyResponse = await apiRequest("/connector/api/v1/loyalty/get-all-customers", {
              headers: { "x-merchant-id": employeeMerchantId, "x-store-id": storeId },
            });
            const customers = Array.isArray(loyaltyResponse?.data)
              ? loyaltyResponse.data
              : Array.isArray(loyaltyResponse?.customers) ? loyaltyResponse.customers : [];
            const contactCustomer = customers.find((candidate) => {
              const contact = String(candidate?.contact || "").trim().toLowerCase();
              return contact && [nextView.phone, nextView.email]
                .filter((value) => value && value !== "—")
                .some((value) => String(value).trim().toLowerCase() === contact);
            });
            const loyaltyOrderKeys = new Set([orderId, nextView.number, nextView.clientOrderId]
              .filter(Boolean).map((value) => String(value).trim().toLowerCase()));
            const matchedCustomerTransactions = customers.flatMap((candidate) => (Array.isArray(candidate?.transactions)
              ? candidate.transactions : [])
              .filter((transaction) => loyaltyOrderKeys.has(String(transaction?.order_id ?? transaction?.orderId ?? "").trim().toLowerCase()))
              .map((transaction) => ({ candidate, transaction })));
            const customer = matchedCustomerTransactions[0]?.candidate || contactCustomer;
            const transactions = matchedCustomerTransactions.map(({ transaction }) => transaction);
            if (transactions.length) {
              const creditedPoints = transactions.reduce((sum, row) => sum + (Number(row.credited_points) || 0), 0);
              const redeemedPoints = transactions.reduce((sum, row) => sum + (Number(row.redeemed_points) || 0), 0);
              const expiredPoints = transactions.reduce((sum, row) => sum + (Number(row.expired_points) || 0), 0);
              const latest = transactions[transactions.length - 1];
              nextView = {
                ...nextView,
                phone: nextView.phone === "—" && customer?.contact ? String(customer.contact) : nextView.phone,
                loyalty: {
                  creditedPoints,
                  redeemedPoints,
                  expiredPoints,
                  availablePoints: Math.max(0, creditedPoints - redeemedPoints - expiredPoints),
                  overallCreditedPoints: Number(customer?.credited ?? customer?.credited_points) || creditedPoints,
                  overallRedeemedPoints: Number(customer?.redeemed ?? customer?.redeemed_points) || redeemedPoints,
                  overallExpiredPoints: Number(customer?.expired ?? customer?.expired_points) || expiredPoints,
                  overallAvailablePoints: Number(customer?.available_points ?? customer?.available) || Math.max(0, creditedPoints - redeemedPoints - expiredPoints),
                  redeemedValue: nextView.loyalty.redeemedValue,
                  status: latest.points_status || nextView.loyalty.status,
                  createdDate: latest.points_created_date || nextView.loyalty.createdDate,
                  expiryDate: latest.points_expiry_date || nextView.loyalty.expiryDate,
                },
              };
            }
            if (customer && !transactions.length) {
              nextView = {
                ...nextView,
                phone: nextView.phone === "—" && customer?.contact ? String(customer.contact) : nextView.phone,
                loyalty: {
                  ...nextView.loyalty,
                  overallCreditedPoints: Number(customer.credited ?? customer.credited_points) || 0,
                  overallRedeemedPoints: Number(customer.redeemed ?? customer.redeemed_points) || 0,
                  overallExpiredPoints: Number(customer.expired ?? customer.expired_points) || 0,
                  overallAvailablePoints: Number(customer.available_points ?? customer.available) || 0,
                },
              };
            }
          } catch {
            // Keep the order-local loyalty metadata as a fallback.
          }
        }
        if (!nextView.payments.length && storeId) {
          const paymentPayload = await listStorePosPayments(storeId).catch(() => null);
          const paymentRows = Array.isArray(paymentPayload?.payments)
            ? paymentPayload.payments
            : Array.isArray(paymentPayload?.data?.payments) ? paymentPayload.data.payments : [];
          const orderKeys = new Set([orderId, nextView.number, nextView.clientOrderId]
            .filter(Boolean).map((value) => String(value).trim().toLowerCase()));
          const matchingPayments = paymentRows.filter((payment) => [
            payment.order_id, payment.orderId, payment.order_number, payment.orderNumber,
            payment.client_order_id, payment.clientOrderId,
          ].filter((value) => value !== undefined && value !== null && value !== "")
            .some((value) => orderKeys.has(String(value).trim().toLowerCase())));
          nextView = { ...nextView, payments: matchingPayments };
        }
        if (storeId && (nextView.hasDiscount || nextView.lineItems.some((item) => !item.sku))) {
          try {
            const [catalog, discountsResponse] = await Promise.all([
              productsApi.getCatalog(storeId),
              nextView.hasDiscount
                ? apiRequest(`/api/v1/stores/${encodeURIComponent(storeId)}/discounts?per_page=100`)
                : Promise.resolve(null),
            ]);
            const productByKey = productCatalogMap(catalog);
            const discountData = asObject(discountsResponse?.data ?? discountsResponse);
            const discountRows = asArray(discountsResponse?.data ?? discountsResponse).length
              ? asArray(discountsResponse?.data ?? discountsResponse)
              : ["auto", "mix_match", "multipack"].flatMap((type) =>
                asArray(discountData[type]).map((discount) => ({ ...discount, type })),
              );
            const discountByRuleId = new Map();
            discountRows.forEach((discount) => {
              const id = discount.id ?? discount.discount_id ?? discount.rule_id;
              if (id != null) {
                const keys = [String(id), `${discount.type === "mix_match" ? "MM" : ""}_${id}`];
                keys.forEach((key) => discountByRuleId.set(key.toLowerCase(), discount));
              }
              if (discount.code) discountByRuleId.set(String(discount.code).toLowerCase(), discount);
            });
            const discountLines = nextView.discountLines.map((line) => {
              if (!/mix[\s_-]*match/i.test(line.type)) return line;
              const item = nextView.lineItems.find((candidate) => candidate.name === line.name
                && /mix[\s_-]*match/i.test(String(candidate.discountType || candidate.discount_type
                  || metaValueFrom(candidate.meta_data || candidate.metaData, ["_pos_discount_type", "pos_discount_type"]) || "")));
              const meta = item?.meta_data || item?.metaData;
              const ruleId = metaValueFrom(meta, ["_pos_discount_rule_id", "pos_discount_rule_id"]);
              const rule = discountByRuleId.get(String(ruleId || "").toLowerCase());
              const productIds = rule?.discount_product_ids ?? rule?.discounted_products ?? rule?.discount_products;
              const targetIds = (Array.isArray(productIds) ? productIds : String(productIds || "").split(/[,\s]+/))
                .map((product) => typeof product === "object" ? product.product_id ?? product.id : product)
                .filter((id) => id != null && id !== "");
              const targetProduct = targetIds.map((id) => productByKey.get(String(id).toLowerCase())).find(Boolean);
              return targetProduct?.name ? { ...line, name: targetProduct.name } : line;
            });
            nextView = {
              ...nextView,
              discountLines,
              lineItems: nextView.lineItems.map((item) => ({
                item,
                catalogProduct: catalogProductForLineItem(item, productByKey),
              })).map(({ item, catalogProduct }) => {
                const quantity = Number(item.quantity);
                const divisor = Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
                const rawProduct = catalogProduct?.raw || {};
                const productPayload = catalogProduct?.rawPayload || {};
                const itemProduct = asObject(item.product || item.productDetails || item.product_details);
                const itemMeta = asArray(item.meta_data || item.metaData);
                const subtotal = numericPrice(item.subtotal, item.total);
                const total = numericPrice(item.total, item.subtotal);
                const discountAmount = numericPrice(
                  item.discountAmount,
                  item.discount_amount,
                  item.discount,
                  metaValueFrom(itemMeta, ["_pos_auto_discount", "pos_auto_discount", "discount_amount"]),
                );
                let originalUnitPrice = numericPrice(
                  item.regularPrice,
                  item.regular_price,
                  item.originalPrice,
                  item.original_price,
                  itemProduct.regularPrice,
                  itemProduct.regular_price,
                  metaValueFrom(itemMeta, ["regular_price", "_regular_price", "original_price"]),
                  rawProduct.regularPrice,
                  rawProduct.regular_price,
                  productPayload.regularPrice,
                  productPayload.regular_price,
                  item.price,
                  itemProduct.price,
                );
                if (originalUnitPrice === undefined && subtotal !== undefined) {
                  originalUnitPrice = subtotal / divisor;
                }
                const discountedUnitPrice = total === undefined ? undefined : total / divisor;
                if (discountAmount !== undefined && discountedUnitPrice !== undefined
                  && (originalUnitPrice === undefined || originalUnitPrice <= discountedUnitPrice)) {
                  originalUnitPrice = discountedUnitPrice + discountAmount / divisor;
                }
                return {
                  ...item,
                  sku: lineItemSku(item) || catalogProduct?.sku || "",
                  originalUnitPrice,
                  discountedUnitPrice,
                };
              }),
            };
          } catch {
            // Keep the order details available when the catalog cannot be read.
          }
        }
        if (active) {
          setView(orderNumber ? { ...nextView, number: orderNumber.replace(/^#/, "") } : nextView);
        }
      })
      .catch((loadError) => {
        if (!active) return;
        setView(null);
        setError(loadError?.message || "Failed to load this order.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orderId, storeId, orderNumber, providedCurrency, providedCurrencySymbol, isRestaurantOrder, orderSummary, previewOrder]);

  return (
    <div className="employee-view-page order-detail-page">
      {!embedded && <DeviceNavigation title="View Order" listLabel="Orders" onBack={() => navigate(backTo)} />}
      <div className="employee-view-header order-detail-heading-row">
        <div>
          <h1>{view ? `Order ${view.number}` : "Order"}</h1>
          <p>{isRestaurantOrder ? "Restaurant order, dining, line item, and kitchen ticket details." : "Order, payment, line, and tender details for this sale."}</p>
        </div>
        <div className={`order-detail-heading-actions${embedded ? " is-embedded" : ""}`}>
          {view && (
            <span className={`order-status ${statusClass(view.status)}`}>
              <i className="bi bi-circle-fill" />
              {view.status}
            </span>
          )}
          {embedded && <BackButton onClick={onBack}>Back</BackButton>}
        </div>
      </div>

      {loading && <p role="status">Loading order...</p>}
      {error && <div className="employee-view-error" role="alert">{error}</div>}

      {view && (
        <div className="employee-view-sections order-detail-layout">
          <DetailBlock title="Order">
            <Fields items={[["Order ID", view.number], ["Client order ID", view.clientOrderId], ...(isRestaurantOrder ? [["Zone", view.zone], ["Table", view.tableNumber]] : []), ["Created", view.createdAt], ["Currency", view.currency], ["Timezone", view.timezone], ["Customer", view.customer], ["Phone", view.phone], ["Email", view.email]]} />
          </DetailBlock>

          <DetailBlock title="Payment and device">
            <Fields items={[["Payment", view.paymentMethod], ["Pay later", view.payLater], ["Device ID", view.deviceId], ["Placed by", displayPlacedBy(view.placedBy)], ["Shift", view.shiftId]]} />
          </DetailBlock>

          <DetailBlock title="Totals">
            <Fields items={[["Subtotal", view.subtotal], ["Discount", view.discount], ["Tax", view.tax], ["Total", view.total], ["Change amount", view.changeAmount], ...(view.refundedAmount ? [["Refunded amount", view.refundedAmount]] : [])]} />
          </DetailBlock>

          {!isRestaurantOrder && <DetailBlock title="Loyalty points">
            <Fields items={[
              ["Customer number", view.phone !== "—" ? view.phone : view.email],
              ["Order credited points", view.loyalty.creditedPoints],
              ["Customer available points", view.loyalty.overallAvailablePoints],
              ["Order redeemed points", view.loyalty.redeemedPoints],
              ["Amount used", formatMoney(view.loyalty.redeemedValue, view.currency, view.currencySymbol)],
            ]} />
          </DetailBlock>}

          <DetailBlock title="Line items">
            <Lines
              columns={["Product", "SKU", "Qty", "Unit price", "Line total"]}
              hideSku={isRestaurantOrder}
              rowClassNames={displayLineItems.map((item) => view.refundedItemIds.has(String(item.id ?? item.order_item_id ?? item.orderItemId ?? "")) ? "order-detail-refunded-item" : "")}
              rows={displayLineItems.map((item) => {
                const quantity = Number(item.quantity);
                const divisor = Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
                const isPayout = /payout/i.test(String(item.name || ""));
                const lineSubtotal = isPayout ? numericAmount(item.orderSubtotal) : numericPrice(item.orderSubtotal);
                let lineTotal = isPayout ? numericAmount(item.orderTotal) : numericPrice(item.orderTotal);
                let payoutAmount;
                if (isPayout && (lineTotal === undefined || lineTotal === 0)) {
                  const itemMeta = asArray(item.meta_data || item.metaData);
                  const explicitAmount = numericAmount(
                    item.payoutAmount,
                    item.payout_amount,
                    item.paidOutAmount,
                    item.paid_out_amount,
                    item.amount,
                    item.value,
                    metaValueFrom(itemMeta, ["_pos_payout_amount", "pos_payout_amount", "payout_amount", "paid_out_amount"]),
                  );
                  const orderPayout = [view.rawTotal, view.rawSubtotal]
                    .find((amount) => Number.isFinite(amount) && amount < 0);
                  payoutAmount = explicitAmount !== undefined && explicitAmount !== 0
                    ? -Math.abs(explicitAmount)
                    : orderPayout;
                  if (payoutAmount !== undefined) lineTotal = payoutAmount;
                }
                const lineDiscount = numericPrice(
                  item.discountAmount,
                  item.discount_amount,
                  item.discount,
                  metaValueFrom(asArray(item.meta_data || item.metaData), ["_pos_auto_discount", "pos_auto_discount", "discount_amount"]),
                );
                const hasDiscount = !isPayout && ((lineDiscount !== undefined && lineDiscount > 0)
                  || (lineSubtotal !== undefined && lineTotal !== undefined && lineSubtotal > lineTotal + 0.005));
                const discountedUnitPrice = Number((lineTotal ?? lineSubtotal ?? 0) / divisor);
                const originalUnitPrice = hasDiscount
                  ? Number((lineSubtotal !== undefined && lineSubtotal > lineTotal ? lineSubtotal / divisor : item.originalUnitPrice ?? (discountedUnitPrice + (lineDiscount || 0) / divisor)))
                  : discountedUnitPrice;
                const displayedLineTotal = lineTotal ?? (discountedUnitPrice * divisor);
                const itemHasPrice = item.hasPrice !== false;
                return [
                  item.name || item.productName || "Item",
                  item.sku || "—",
                  item.quantity ?? "—",
                  itemHasPrice ? <span className="order-line-price">
                    {hasDiscount && (
                      <del className="order-line-price-original">
                        {formatMoney(originalUnitPrice, view.currency, view.currencySymbol)}
                      </del>
                    )}
                    <strong className={hasDiscount ? "order-line-price-discounted" : undefined}>
                      {formatMoney(hasDiscount ? discountedUnitPrice : originalUnitPrice, view.currency, view.currencySymbol)}
                    </strong>
                  </span> : "—",
                  itemHasPrice ? formatMoney(displayedLineTotal, view.currency, view.currencySymbol) : "—",
                ];
              })}
            />
          </DetailBlock>

          {view.feeLines.length > 0 && <DetailBlock title="Fees">
            <Lines
              columns={["Name", "Tax status", "Total"]}
              rows={view.feeLines.map((fee) => [fee.name || fee.title || "Fee", fee.taxStatus || fee.tax_status || "—", formatMoney(fee.total ?? fee.amount, view.currency, view.currencySymbol)])}
            />
          </DetailBlock>}

          {view.discountLines.length > 0 && <DetailBlock title="Discounts">
            <Lines
              columns={["Name", "Type", "Amount"]}
              rows={view.discountLines.map((discount) => [discount.name || "Discount", discount.type || "—", formatMoney(discount.amount, view.currency, view.currencySymbol)])}
            />
          </DetailBlock>}

          <DetailBlock title="Tax">
            <Lines
              columns={["Label", "Rate", "Tax Amount"]}
              rows={view.taxLines.map((tax) => [tax.label || tax.rateCode || tax.rate_code || "Tax", `${tax.ratePercent ?? tax.rate_percent ?? 0}%`, formatMoney(tax.taxTotal ?? tax.tax_total ?? tax.amount, view.currency, view.currencySymbol)])}
            />
          </DetailBlock>

          <DetailBlock title="Coupons">
            <Lines
              columns={["Code", "Status", "Amount"]}
              rows={view.couponLines.map((coupon) => [
                coupon.code || coupon.couponCode || coupon.coupon_code || coupon.name || "—",
                coupon.source || "Applied",
                formatMoney(coupon.amount ?? 0, view.currency, view.currencySymbol),
              ])}
            />
          </DetailBlock>

          <DetailBlock title="Payments">
            <Lines
              columns={["Method", "Transaction ID", "Amount", "Status"]}
              rows={view.payments.map((payment) => [
                payment.method || payment.paymentMethod || payment.payment_method || payment.paymentMethodTitle || payment.payment_method_title || payment.payment_type || "—",
                paymentTransactionId(payment),
                formatMoney(payment.amount ?? payment.tenderAmount ?? payment.tender_amount, view.currency, view.currencySymbol),
                titleCase(payment.status || payment.paymentStatus || payment.payment_status),
              ])}
            />
          </DetailBlock>

        </div>
      )}
    </div>
  );
}

function DetailBlock({ title, children }) {
  const Icon = title === "Order" ? ShoppingBag
    : title === "Payment and device" || title === "Payments" ? CreditCard
      : title === "Totals" ? CircleDollarSign
          : title === "Line items" ? Package
            : title === "Loyalty points" ? Award
          : ReceiptText;
  return (
    <section className="employee-view-card order-detail-block">
      <div className="employee-view-card-header"><span><Icon size={19} /></span><h2>{title}</h2></div>
      {children}
    </section>
  );
}

function Fields({ items }) {
  return (
    <dl className="employee-view-grid">
      {items.map(([label, value]) => (
        <div className="employee-view-field" key={label}>
          <dt>{label}</dt>
          <dd>{displayOrderValue(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function displayOrderValue(value) {
  return value == null || (typeof value === "string" && (!value.trim() || value.trim() === "—"))
    ? "Not provided"
    : value;
}

function Lines({ columns, rows, rowClassNames = [], hideSku = false }) {
  if (!rows.length) return <p className="order-detail-empty">None</p>;
  return (
    <div className="order-detail-table-wrap">
      <table className="orders-table order-detail-table">
        <thead>
          <tr>{columns.filter((column) => !(hideSku && column === "SKU")).map((column) => <th key={column}>{column}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row[0]}-${index}`} className={rowClassNames[index] || undefined}>
              {row.map((cell, cellIndex) => hideSku && columns[cellIndex] === "SKU" ? null : <td key={`${columns[cellIndex]}-${index}`}>{displayOrderValue(cell)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
