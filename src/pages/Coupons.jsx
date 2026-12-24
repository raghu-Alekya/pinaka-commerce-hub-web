import FilterDropdown from "../components/FilterDropdown";
import FiltersBar from "../components/FiltersBar";
import { useEffect, useMemo, useRef, useState } from "react";
import Pagination from "../components/Pagination";
import BentoDetailModal from "../components/BentoDetailModal";
import DeleteConfirmationDialog from "../components/DeleteConfirmationDialog";
import ListActions from "../components/ListActions";
import { BackButton, PrimaryButton, SecondaryButton } from "../components/Buttons";
import StatusBadge from "../components/StatusBadge";
import { CalendarField } from "../components/CustomDateRange";
import MoneyInput from "../components/MoneyInput";
import { api, pendingStoreRead } from "../api/http";
import { catalogProductId } from "./discountForm";
import { formatCurrency } from "../utils/currency";
import { getStoreCoupons, invalidateStoreCoupons } from "../api/storeCoupons";
import "../styles/coupons.css";

const emptyCoupon = {
    code: "",
    discount_type: "",
    amount: "",
    description: "",
    date_expires: "",
    individual_use: false,
    exclude_sale_items: false,
    free_shipping: false,
    product_ids: "",
    required_product_ids: "",
    excluded_product_ids: "",
    product_categories: "",
    excluded_product_categories: "",
    email_restrictions: "",
    issue_enabled: false,
    coupon_generate_type: "",
    issue_usage_limit: "",
    minimum_amount: "",
    maximum_amount: "",
    usage_limit: "",
    usage_limit_per_user: "",
    limit_usage_to_x_items: "",
};

const listValues = (value) => Array.isArray(value) ? value : [];
const couponExpiryDate = (coupon = {}) => coupon.date_expires || coupon.dateExpires || coupon.expiryDate
    || coupon.expiry_date || coupon.date_expires_gmt || coupon.dateExpiresGmt || "";
const todayDateInputValue = () => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
};
const formatCouponExpiryDate = (value) => {
    if (!value) return "";
    const datePart = String(value).slice(0, 10);
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
    const date = match
        ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
        : new Date(value);
    return Number.isNaN(date.getTime())
        ? String(value)
        : new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
};

function normalizeCoupon(raw = {}) {
    const usageCount = Number(raw.usage_count ?? raw.usedCount ?? raw.used_count ?? 0);
    const usageLimit = raw.usage_limit ?? raw.usageLimit ?? "";
    const expiryDate = couponExpiryDate(raw);
    const expired = expiryDate && new Date(expiryDate) < new Date();
    const usedUp = Number(usageLimit) > 0 && usageCount >= Number(usageLimit);
    const rawStatus = String(raw.status || "Active").toLowerCase();
    const status = expired ? "Expired" : usedUp ? "Used" : (rawStatus === "active" || rawStatus === "enabled" ? "Active" : rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1));
    const typeMap = {
        percent: "Percentage discount",
        fixed_cart: "Fixed cart discount",
        fixed_product: "Fixed product discount",
    };
    const discountType = raw.discount_type || raw.discountType || "fixed_cart";
    const amountValue = raw.amount ?? raw.discount_amount ?? raw.discountAmount ?? "";
    const numericAmount = amountValue === "" ? NaN : Number(amountValue);
    const displayAmount = Number.isFinite(numericAmount)
        ? numericAmount.toFixed(2)
        : amountValue;
    return {
        ...raw,
        id: raw.id ?? raw.couponId ?? raw.coupon_id ?? raw.woocommerceId ?? raw.woocommerce_id ?? raw.code,
        code: raw.code || raw.coupon_code || "",
        type: typeMap[discountType] || raw.type || discountType,
        amount: amountValue === "" ? "—" : `${displayAmount}${discountType === "percent" ? "%" : ""}`,
        description: raw.description || "",
        productIds: listValues(raw.product_ids || raw.productIds).map(String),
        issuedOrderIds: listValues(raw.issuedOrderIds || raw.issued_order_ids),
        usedOrderIds: listValues(raw.usedOrderIds || raw.used_order_ids),
        usedCount: usageCount,
        usageLimit: usageLimit || "∞",
        expiryDate: expiryDate ? String(expiryDate).slice(0, 10) : "",
        status,
    };
}

function formatCouponAmount(value, currency, currencySymbol) {
    const text = String(value ?? "");
    if (!text || text === "—" || text.includes("%")) return text || "—";
    return formatCurrency(text.replace(/[^\d.-]/g, ""), currency, currencySymbol);
}

function couponToForm(coupon = {}) {
    const csv = (value) => Array.isArray(value) ? value.join(", ") : (value || "");
    const metadata = coupon.woocommercePayload?.meta_data || coupon.woocommerce_payload?.meta_data || coupon.meta_data || [];
    const storedRequiredProducts = Array.isArray(metadata)
        ? metadata.find(item => item?.key === "required_product_ids" || item?.key === "_required_product_ids")?.value
        : [];
    const requiredProducts = coupon.required_product_ids ?? coupon.requiredProductIds;
    const limitValue = value => value == null || value === "" || value === "∞" ? "" : String(value);
    const moneyValue = value => value == null || value === "" ? "" : (Number.isFinite(Number(value)) ? Number(value).toFixed(2) : String(value));
    return {
        ...emptyCoupon,
        ...coupon,
        code: coupon.code || "",
        discount_type: coupon.discount_type || coupon.discountType || "fixed_cart",
        amount: moneyValue(String(coupon.amount ?? "").replace(/[$,%]/g, "").trim()),
        date_expires: couponExpiryDate(coupon) ? String(couponExpiryDate(coupon)).slice(0, 10) : "",
        product_ids: csv(coupon.product_ids || coupon.productIds),
        required_product_ids: csv(Array.isArray(requiredProducts) && !requiredProducts.length ? storedRequiredProducts : requiredProducts ?? storedRequiredProducts),
        issue_enabled: coupon.is_issued ?? coupon.isIssued ?? coupon.generateCoupon ?? false,
        coupon_generate_type: coupon.coupon_generate_type ?? coupon.couponGenerateType ?? coupon.generateType ?? "",
        issue_usage_limit: limitValue(coupon.issuing_coupon_usage_limit ?? coupon.issuingCouponUsageLimit ?? coupon.generateLimit),
        individual_use: coupon.individual_use ?? coupon.individualUse ?? false,
        free_shipping: coupon.free_shipping ?? coupon.freeShipping ?? false,
        exclude_sale_items: coupon.exclude_sale_items ?? coupon.excludeSaleItems ?? false,
        excluded_product_ids: csv(coupon.excluded_product_ids || coupon.excludedProductIds),
        product_categories: csv(coupon.product_categories || coupon.productCategories),
        excluded_product_categories: csv(coupon.excluded_product_categories || coupon.excludedProductCategories),
        email_restrictions: csv(coupon.email_restrictions || coupon.emailRestrictions),
        minimum_amount: moneyValue(coupon.minimum_amount ?? coupon.minimumAmount),
        maximum_amount: moneyValue(coupon.maximum_amount ?? coupon.maximumAmount),
        usage_limit: limitValue(coupon.usage_limit ?? coupon.usageLimit),
        usage_limit_per_user: limitValue(coupon.usage_limit_per_user ?? coupon.usageLimitPerUser),
        limit_usage_to_x_items: limitValue(coupon.limit_usage_to_x_items ?? coupon.limitUsageToXItems),
    };
}

export default function Coupons({
    embedded = false,
    merchantId,
    storeId,
    store,
}) {
    const [search, setSearch] = useState("");
    const [typeFilter, setTypeFilter] = useState("");
    const [statusFilter, setStatusFilter] = useState("");

    // =========================================================
    // PAGINATION
    // =========================================================

    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(5);

    // =========================================================
    // VIEW DETAILS
    // =========================================================

    const [selectedCoupon, setSelectedCoupon] = useState(null);

    const [coupons, setCoupons] = useState([]);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState("");
    const [attempt, setAttempt] = useState(0);
    const ownerId = merchantId || store?.merchantId || store?.merchant_id || store?.merchant?.id;
    const [catalogProducts, setCatalogProducts] = useState([]);
    const [catalogError, setCatalogError] = useState("");
    const [catalogCategories, setCatalogCategories] = useState([]);
    const [categoryError, setCategoryError] = useState("");
    const [categoryLoading, setCategoryLoading] = useState(false);
    const [editorMode, setEditorMode] = useState("");
    useEffect(() => {
        let active = true;
        if (!storeId || !editorMode) return undefined;
        setCatalogError("");
        pendingStoreRead(`coupon-products:${storeId}`, () => api.get(`/api/v1/store/${encodeURIComponent(storeId)}/dynamic-pricing/products?search=`))
            .then(result => { if (active) setCatalogProducts(Array.isArray(result) ? result : []); })
            .catch(error => { if (active) setCatalogError(error.message || "Unable to load store products."); });
        return () => { active = false; };
    }, [storeId, editorMode]);
    useEffect(() => {
        if (!storeId || !editorMode) return undefined;
        let active = true;
        setCatalogCategories([]);
        setCategoryError("");
        setCategoryLoading(true);
        pendingStoreRead(`coupon-categories:${storeId}`, () => api.get(`/api/v1/store/${encodeURIComponent(storeId)}/store-categories`))
            .then(result => { if (active) setCatalogCategories(Array.isArray(result) ? result : []); })
            .catch(error => { if (active) setCategoryError(error.message || "Unable to load store categories."); })
            .finally(() => { if (active) setCategoryLoading(false); });
        return () => { active = false; };
    }, [storeId, editorMode]);
    useEffect(() => {
        let active = true;
        setCoupons([]);
        if (!storeId || !ownerId) return;
        setLoading(true);
        setLoadError("");
        getStoreCoupons(ownerId, storeId, { refresh: true }).then(rows => { if (active) setCoupons(rows.map(normalizeCoupon)); })
          .catch(error => { if (active) setLoadError(error.message || "Unable to load coupons."); })
          .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [ownerId, storeId, attempt]);
    const [couponForm, setCouponForm] = useState(emptyCoupon);
    const [formError, setFormError] = useState("");
    const [savingCoupon, setSavingCoupon] = useState(false);
    const couponSaveLock = useRef(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleteError, setDeleteError] = useState("");

    // =========================================================
    // COUPON SYNC STATES
    // =========================================================

    const [syncMessage, setSyncMessage] = useState("");

    // =========================================================
    // COUPONS
    // =========================================================

    // =========================================================
    // COUPON TYPES
    // =========================================================

    const couponTypes = useMemo(() => {
        return [
            ...new Set(
                coupons
                    .map((coupon) => coupon.type)
                    .filter(Boolean)
            ),
        ];
    }, [coupons]);

    // =========================================================
    // FILTER COUPONS
    // =========================================================

    const filteredCoupons = useMemo(() => {
        return coupons.filter((coupon) => {
            const searchText = `
                ${coupon.code || ""}
                ${coupon.issuedOrderIds?.join(" ") || ""}
                ${coupon.usedOrderIds?.join(" ") || ""}
                ${coupon.type || ""}
                ${coupon.description || ""}
                ${coupon.productIds?.join(" ") || ""}
            `.toLowerCase();

            const matchesSearch =
                !search ||
                searchText.includes(
                    search.toLowerCase()
                );

            const matchesType =
                !typeFilter ||
                coupon.type === typeFilter;

            const matchesStatus =
                !statusFilter ||
                coupon.status === statusFilter;

            return (
                matchesSearch &&
                matchesType &&
                matchesStatus
            );
        });
    }, [
        coupons,
        search,
        typeFilter,
        statusFilter,
    ]);

    // =========================================================
    // PAGINATION
    // =========================================================

    const totalItems = filteredCoupons.length;

    const totalPages = Math.ceil(
        totalItems / pageSize
    );

    const paginatedCoupons = useMemo(() => {
        const startIndex =
            (currentPage - 1) * pageSize;

        const endIndex =
            startIndex + pageSize;

        return filteredCoupons.slice(
            startIndex,
            endIndex
        );
    }, [
        filteredCoupons,
        currentPage,
        pageSize,
    ]);

    // =========================================================
    // RESET PAGE WHEN FILTERS CHANGE
    // =========================================================

    useEffect(() => {
        setCurrentPage(1);
    }, [
        search,
        typeFilter,
        statusFilter,
    ]);

    // =========================================================
    // KEEP CURRENT PAGE VALID
    // =========================================================

    useEffect(() => {
        if (
            totalPages > 0 &&
            currentPage > totalPages
        ) {
            setCurrentPage(totalPages);
        }
    }, [
        currentPage,
        totalPages,
    ]);

    // =========================================================
    // CLEAR FILTERS
    // =========================================================

    const clearFilters = () => {
        setSearch("");
        setTypeFilter("");
        setStatusFilter("");
        setCurrentPage(1);
    };

    // =========================================================
    // SUMMARY
    // =========================================================

    const fixedCartCount = filteredCoupons.filter(
        (coupon) => coupon.type === "Fixed cart discount"
    ).length;

    const expiredCount = coupons.filter(
        (coupon) => coupon.status === "Expired"
    ).length;

    const percentageCount = filteredCoupons.filter(
        (coupon) => coupon.type === "Percentage discount"
    ).length;

    const openCreate = () => {
        setCouponForm(emptyCoupon);
        setFormError("");
        setEditorMode("create");
    };

    const openEdit = (coupon) => {
        setCouponForm(couponToForm(coupon));
        setFormError("");
        setSelectedCoupon(null);
        setEditorMode("edit");
    };

    const handleSaveCoupon = async (event) => {
        event.preventDefault();
        if (!storeId) {
            setFormError("Select a store before creating or editing a coupon.");
            return;
        }
        if (!couponForm.code.trim() || !couponForm.discount_type || couponForm.amount === "") {
            setFormError("Coupon name, discount type, and amount are required.");
            return;
        }
        if (!Number.isFinite(Number(couponForm.amount)) || Number(couponForm.amount) < 0) {
            setFormError("Enter a valid discount amount.");
            return;
        }
        if (
            (couponForm.minimum_amount !== "" && (!Number.isFinite(Number(couponForm.minimum_amount)) || Number(couponForm.minimum_amount) < 0))
            || (couponForm.maximum_amount !== "" && (!Number.isFinite(Number(couponForm.maximum_amount)) || Number(couponForm.maximum_amount) < 0))
        ) {
            setFormError("Enter a valid spend limit amount.");
            return;
        }
        if (couponSaveLock.current) return;
        if (editorMode === "edit" && !couponForm.id) { setFormError("Coupon ID is missing."); return; }
        if (!ownerId) { setFormError("Merchant ID is missing for this store."); return; }
        couponSaveLock.current = true;
        setSavingCoupon(true);
        setFormError("");
        try {
            const csv = value => String(value || "").split(",").map(item => item.trim()).filter(Boolean);
            const ids = value => csv(value).map(item => {
                if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item)) {
                    throw new Error("Product and category IDs must be UUIDs from this store.");
                }
                return item;
            });
            const limit = value => {
                if (value === "" || value == null) return null;
                const n = Number(value);
                if (!Number.isSafeInteger(n) || n < 0) throw new Error("Usage limits must be non-negative integers.");
                return n;
            };
            const payload = {
                merchantId: ownerId, storeId, code: couponForm.code.trim(),
                amount: Number(couponForm.amount).toFixed(2), discountType: couponForm.discount_type,
                description: couponForm.description || "", individualUse: Boolean(couponForm.individual_use),
                productIds: ids(couponForm.product_ids), requiredProductIds: ids(couponForm.required_product_ids),
                excludedProductIds: ids(couponForm.excluded_product_ids),
                usageLimit: limit(couponForm.usage_limit), usageLimitPerUser: limit(couponForm.usage_limit_per_user),
                limitUsageToXItems: limit(couponForm.limit_usage_to_x_items),
                freeShipping: Boolean(couponForm.free_shipping), productCategories: ids(couponForm.product_categories),
                excludedProductCategories: ids(couponForm.excluded_product_categories), excludeSaleItems: Boolean(couponForm.exclude_sale_items),
                minimumAmount: couponForm.minimum_amount === "" ? "0.00" : Number(couponForm.minimum_amount).toFixed(2),
                maximumAmount: couponForm.maximum_amount === "" ? "0.00" : Number(couponForm.maximum_amount).toFixed(2),
                is_issued: Boolean(couponForm.issue_enabled),
                coupon_generate_type: couponForm.issue_enabled ? couponForm.coupon_generate_type || null : null,
                issuing_coupon_usage_limit: couponForm.issue_enabled ? limit(couponForm.issue_usage_limit) : null,
                emailRestrictions: csv(couponForm.email_restrictions), dateExpires: couponForm.date_expires || null,
            };
            const response = editorMode === "edit"
                ? await api.put(`/coupons/${encodeURIComponent(couponForm.id)}`, payload)
                : await api.post("/coupons", payload);
            if (response?.success === false) throw new Error(response.message || "Unable to create coupon.");
            invalidateStoreCoupons(ownerId, storeId);
            setEditorMode("");
            setSyncMessage(editorMode === "edit" ? "Coupon updated successfully." : "Coupon created successfully.");
            setAttempt(value => value + 1);
        } catch (error) { setFormError(error.message || "Unable to create coupon."); }
        finally { couponSaveLock.current = false; setSavingCoupon(false); }
    };

    const handleDeleteCoupon = async () => {
        if (!deleteTarget?.id || !storeId || couponSaveLock.current) return;
        couponSaveLock.current = true;
        setSavingCoupon(true);
        setDeleteError("");
        try {
            const response = await api.delete(`/coupons/${encodeURIComponent(deleteTarget.id)}`);
            if (response?.success === false) throw new Error(response.message || "Unable to delete coupon.");
            invalidateStoreCoupons(ownerId, storeId);
            setDeleteTarget(null);
            setSelectedCoupon(null);
            setSyncMessage("Coupon deleted successfully.");
            setAttempt(value => value + 1);
        } catch (error) { setDeleteError(error.message || "Unable to delete coupon."); }
        finally { couponSaveLock.current = false; setSavingCoupon(false); }
    };

    if (editorMode) {
        return (
            <CouponEditor
                mode={editorMode}
                form={couponForm}
                setForm={setCouponForm}
                error={formError}
                busy={savingCoupon}
                products={catalogProducts}
                categories={catalogCategories}
                storeId={storeId}
                catalogError={catalogError}
                categoryError={categoryError}
                categoryLoading={categoryLoading}
                onSubmit={handleSaveCoupon}
                onClose={() => { if (!couponSaveLock.current) setEditorMode(""); }}
            />
        );
    }

    // =========================================================
    // RENDER
    // =========================================================

    return (
        <div className="coupons-page">
            {loading && <p role="status">Loading coupons…</p>}
            {loadError && <p role="alert">{loadError} <button type="button" onClick={() => setAttempt(value => value + 1)}>Retry</button></p>}

            {/* =================================================
                HEADER
            ================================================= */}

            <div className="coupons-header">

                <div className="coupons-title-area">
                    <div>
                        <h1>Coupons</h1>

                        <p>
                            View coupons available for this
                            store.
                        </p>
                    </div>

                </div>

                <div className="coupons-header-actions">

                    <PrimaryButton
                        onClick={openCreate}
                        disabled={!storeId}
                    >
                        <i className="bi bi-plus-lg" />
                        Create Coupon
                    </PrimaryButton>

                </div>

            </div>

            {syncMessage && <div className="coupons-sync-message success">
                <i className="bi bi-check-circle" />
                <span>{syncMessage}</span>
                <button type="button" onClick={() => setSyncMessage("")} aria-label="Close"><i className="bi bi-x" /></button>
            </div>}

            {!storeId && (
                <div className="coupons-sync-message error" role="alert">
                    <i className="bi bi-exclamation-circle" />
                    <span>Select a store to manage its coupons.</span>
                </div>
            )}

            {/* =================================================
                SUMMARY
            ================================================= */}

            <div className="coupons-summary">

                {/* TOTAL */}

                <div className="coupon-summary-card">

                    <div className="coupon-summary-icon purple">
                        <i className="bi bi-ticket-perforated" />
                    </div>

                    <div>
                        <span>Total Coupons</span>

                        <strong>
                            {coupons.length}
                        </strong>
                    </div>

                </div>

                {/* FIXED CART DISCOUNT */}

                <div className="coupon-summary-card">

                    <div className="coupon-summary-icon green">
                        <i className="bi bi-cart" />
                    </div>

                    <div>
                        <span>Fixed cart discount</span>

                        <strong>
                            {fixedCartCount}
                        </strong>
                    </div>

                </div>

                {/* PERCENTAGE DISCOUNT */}

                <div className="coupon-summary-card">

                    <div className="coupon-summary-icon orange">
                        <i className="bi bi-percent" />
                    </div>

                    <div>
                        <span>Percentage discount</span>

                        <strong>
                            {percentageCount}
                        </strong>
                    </div>

                </div>

                {/* EXPIRED */}

                <div className="coupon-summary-card">

                    <div className="coupon-summary-icon red">
                        <i className="bi bi-calendar-x" />
                    </div>

                    <div>
                        <span>Expired</span>

                        <strong>
                            {expiredCount}
                        </strong>
                    </div>

                </div>

            </div>

            {/* =================================================
                TOOLBAR
            ================================================= */}

            <FiltersBar
                className="coupons-toolbar coupons-filter-bar"
                searchValue={search}
                onSearchChange={setSearch}
                searchPlaceholder="Search coupon code, order ID..."
                searchAriaLabel="Search coupons"
                filters={[
                    {
                        key: "coupon-type",
                        label: "Coupon type",
                        value: typeFilter,
                        options: [
                            { value: "", label: "All Types" },
                            ...couponTypes.map((type) => ({ value: type, label: type })),
                        ],
                        onChange: setTypeFilter,
                    },
                    {
                        key: "coupon-status",
                        label: "Coupon status",
                        value: statusFilter,
                        options: [
                            { value: "", label: "All Status" },
                            { value: "Active", label: "Active" },
                            { value: "Expired", label: "Expired" },
                            { value: "Used", label: "Used" },
                        ],
                        onChange: setStatusFilter,
                    },
                ]}
                onClear={clearFilters}
                clearLabel="Reset"
            />

            {/* =================================================
                MAIN CARD
            ================================================= */}
            <div className="coupons-card">

                {/* =================================================
                    TABLE HEADER
                ================================================= */}

                {/* =================================================
                    TABLE
                ================================================= */}

                <div className="coupons-table-wrapper">

                    <table className="coupons-table">

                        <thead>

                            <tr>

                                <th>Code</th>
                                {/* <th>Issued Order ID</th> */}
                                {/* <th>Used Order ID</th> */}
                                <th>Coupon Type</th>
                                <th>Coupon Amount</th>
                                <th>Usage / Limit</th>
                                <th>Expiry Date</th>
                                <th>Barcode</th>
                                <th>Actions</th>

                            </tr>

                        </thead>

                        <tbody>

                            {paginatedCoupons.length ? paginatedCoupons.map(
                                (coupon) => (
                                    <CouponRow
                                        key={coupon.id}
                                        coupon={coupon}
                                        currency={store?.currency}
                                        currencySymbol={store?.currencySymbol}
                                        onView={() =>
                                            setSelectedCoupon(coupon)
                                        }
                                        onEdit={() => openEdit(coupon)}
                                        onDelete={() => { setDeleteError(""); setDeleteTarget(coupon); }}
                                    />
                                )
                            ) : (
                                <tr>
                                    <td className="coupons-table-empty" colSpan="7">
                                        <div className="products-table-empty-state">
                                
                                            <span>
                                                {loading
                                                    ? "Loading coupons..."
                                                    : loadError
                                                        ? "Coupons could not be loaded."
                                                        : "No coupons found"}
                                            </span>
                                            
                                        </div>
                                    </td>
                                </tr>
                            )}

                        </tbody>

                    </table>

                </div>

                {/* =================================================
                    PAGINATION
                ================================================= */}

                {!loading && (
                    <Pagination
                        currentPage={currentPage}
                        totalPages={totalPages}
                        totalItems={totalItems}
                        pageSize={pageSize}
                        onPageChange={setCurrentPage}
                        itemLabel="Coupons"
                        showWhenEmpty
                        onPageSizeChange={(size) => {
                            setPageSize(size);
                            setCurrentPage(1);
                        }}
                    />
                )}

            </div>

            {/* =================================================
                VIEW COUPON DETAILS
            ================================================= */}

            <BentoDetailModal
                open={Boolean(selectedCoupon)}
                onClose={() => setSelectedCoupon(null)}
                headerIcon="bi-ticket-perforated"
                title="Coupon Details"
                code={selectedCoupon?.code ? `Code: ${selectedCoupon.code}` : ""}
                hero={
                    selectedCoupon
                        ? {
                              icon: "bi-ticket-detailed",
                              title: selectedCoupon.code || "Coupon",
                              subtitle: selectedCoupon.type || "Store Discount",
                              metricLabel: "DISCOUNT VALUE",
                              metricValue: selectedCoupon.amount
                                  ? (String(selectedCoupon.type || "").toLowerCase().includes("percent")
                                        ? `${selectedCoupon.amount}%`
                                        : formatCouponAmount(selectedCoupon.amount, store?.currency, store?.currencySymbol))
                                  : "—",
                          }
                        : null
                }
                layout="bento-3"
                sections={
                    selectedCoupon
                        ? [
                              {
                                  title: "DISCOUNT SPECS",
                                  fields: [
                                      {
                                          label: "COUPON CODE",
                                          value: selectedCoupon.code,
                                          mono: true,
                                      },
                                      {
                                          label: "DISCOUNT TYPE",
                                          value: selectedCoupon.type || "Percentage discount",
                                      },
                                      {
                                          label: "STATUS",
                                          value: selectedCoupon.status || "Active",
                                          render: (val) => (
                                              <span
                                                  className={`bento-status-pill ${
                                                      String(val).toLowerCase() === "active"
                                                          ? "active"
                                                          : "inactive"
                                                  }`}
                                              >
                                                  {val || "Active"}
                                              </span>
                                          ),
                                      },
                                  ],
                              },
                              {
                                  title: "USAGE CONSTRAINTS",
                                  fields: [
                                      {
                                          label: "USAGE REDEEMED",
                                          value: `${selectedCoupon.usedCount || 0} / ${
                                              selectedCoupon.usageLimit || "Unlimited"
                                          }`,
                                      },
                                      {
                                          label: "EXPIRATION DATE",
                                          value: formatCouponExpiryDate(selectedCoupon.expiryDate),
                                          emptyText: "No Expiration",
                                      },
                                      {
                                          label: "DESCRIPTION",
                                          value: selectedCoupon.description,
                                          emptyText: "No description provided",
                                      },
                                  ],
                              },
                              {
                                  title: "LINKED REFERENCES",
                                  fields: [
                                      {
                                          label: "PRODUCT IDS",
                                          value: selectedCoupon.productIds,
                                          render: (val) => {
                                              if (!val || !val.length)
                                                  return (
                                                      <span className="bento-field-value empty-state">
                                                          No products linked
                                                      </span>
                                                  );
                                              return (
                                                  <div className="bento-chips-wrap">
                                                      {val.map((p, i) => (
                                                          <span key={i} className="bento-chip">
                                                              {p}
                                                          </span>
                                                      ))}
                                                  </div>
                                              );
                                          },
                                      },
                                      {
                                          label: "USED ORDER IDS",
                                          value: selectedCoupon.usedOrderIds,
                                          render: (val) => {
                                              if (!val || !val.length)
                                                  return (
                                                      <span className="bento-field-value empty-state">
                                                          No orders used
                                                      </span>
                                                  );
                                              return (
                                                  <div className="bento-chips-wrap">
                                                      {val.map((o, i) => (
                                                          <span key={i} className="bento-chip">
                                                              {o}
                                                          </span>
                                                      ))}
                                                  </div>
                                              );
                                          },
                                      },
                                  ],
                              },
                          ]
                        : []
                }
            />

            <DeleteConfirmationDialog
                isOpen={Boolean(deleteTarget)}
                title="Delete coupon?"
                message={deleteTarget ? `Delete “${deleteTarget.code}” from this store?` : "This coupon will be removed from this store."}
                busy={savingCoupon}
                error={deleteError}
                onCancel={() => { if (!couponSaveLock.current) setDeleteTarget(null); }}
                onConfirm={handleDeleteCoupon}
            />

        </div>
    );
}

function CouponProductPicker({ label, products, storeId, value, onChange }) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [matches, setMatches] = useState([]);
    const [knownProducts, setKnownProducts] = useState([]);
    const [loading, setLoading] = useState(false);
    const [searchError, setSearchError] = useState("");
    const root = useRef(null);
    const ids = String(value || "").split(",").map(item => item.trim()).filter(Boolean);
    const productName = product => String(product?.name || "Unnamed product");
    const available = query.trim() ? matches : products;
    const selected = [...products, ...knownProducts].filter((product, index, all) => ids.includes(catalogProductId(product)) && all.findIndex(item => catalogProductId(item) === catalogProductId(product)) === index);
    const selectedNames = ids.map(id => selected.find(product => catalogProductId(product) === id)?.name || id).join(", ");
    const missingIds = ids.filter(id => !selected.some(product => catalogProductId(product) === id));
    const missingIdsKey = missingIds.join(",");
    useEffect(() => { setMatches([]); setKnownProducts([]); setSearchError(""); }, [storeId]);
    useEffect(() => {
        if (!storeId || !missingIdsKey) return undefined;
        let active = true;
        Promise.all(missingIdsKey.split(",").map(id =>
            pendingStoreRead(`coupon-product:${storeId}:${id}`, () =>
                api.get(`/api/v1/store/${encodeURIComponent(storeId)}/dynamic-pricing/products?search=${encodeURIComponent(id)}`))
                .then(result => (Array.isArray(result) ? result : []).find(product => catalogProductId(product) === id))
        )).then(found => {
            if (active) setKnownProducts(current => [...new Map([...current, ...found.filter(Boolean)].map(product => [catalogProductId(product), product])).values()]);
        }).catch(() => {});
        return () => { active = false; };
    }, [storeId, missingIdsKey]);
    useEffect(() => {
        if (!open || !storeId || !query.trim()) { setLoading(false); setSearchError(""); return undefined; }
        let active = true;
        setLoading(true);
        setSearchError("");
        const timer = setTimeout(() => {
            api.get(`/api/v1/store/${encodeURIComponent(storeId)}/dynamic-pricing/products?search=${encodeURIComponent(query.trim())}`)
                .then(result => { if (active) {
                    const items = Array.isArray(result) ? result : [];
                    setMatches(items);
                    setKnownProducts(current => [...new Map([...current, ...items].map(product => [catalogProductId(product), product])).values()]);
                } })
                .catch(error => { if (active) setSearchError(error.message || "Unable to search products."); })
                .finally(() => { if (active) setLoading(false); });
        }, 250);
        return () => { active = false; clearTimeout(timer); };
    }, [open, query, storeId]);
    useEffect(() => {
        const dismiss = event => { if (!root.current?.contains(event.target)) { setOpen(false); setQuery(""); } };
        document.addEventListener("pointerdown", dismiss);
        return () => document.removeEventListener("pointerdown", dismiss);
    }, []);
    return <div className="discount-product-picker" ref={root}>
        <div className="discount-product-search">
            <i className="bi bi-search" aria-hidden="true" />
            <input aria-label={label} role="combobox" aria-expanded={open} autoComplete="off"
                placeholder={ids.length ? selectedNames : "Search store products..."}
                value={open ? query : selectedNames}
                onFocus={() => { setOpen(true); setQuery(""); }}
                onChange={event => { setQuery(event.target.value); setOpen(true); }}
                onKeyDown={event => { if (event.key === "Escape") { setOpen(false); setQuery(""); } }} />
        </div>
        {open && <div className="discount-product-menu" role="listbox">
            {available.filter(product => catalogProductId(product) && (query.trim() || productName(product).toLowerCase().includes(query.toLowerCase()))).map(product => {
                const id = catalogProductId(product);
                const chosen = ids.includes(id);
                return <button type="button" key={id} role="option" aria-selected={chosen} onClick={() => {
                    setKnownProducts(current => [...new Map([...current, product].map(item => [catalogProductId(item), item])).values()]);
                    onChange((chosen ? ids.filter(item => item !== id) : [...ids, id]).join(","));
                }}><span>{productName(product)}</span>{chosen && <i className="bi bi-check2" aria-hidden="true" />}</button>;
            })}
            {loading ? <p>Searching products...</p> : searchError ? <p>{searchError}</p> : !available.some(product => catalogProductId(product)) && <p>No store products found.</p>}
        </div>}
    </div>;
}

function CouponCategoryPicker({ label, categories, loading, value, onChange }) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const root = useRef(null);
    const ids = String(value || "").split(",").map(item => item.trim()).filter(Boolean);
    const names = ids.map(id => categories.find(category => String(category.id) === id)?.name || id).join(", ");
    const matches = categories.filter(category => String(category.name || "").toLowerCase().includes(query.trim().toLowerCase())).slice(0, 50);
    useEffect(() => {
        const dismiss = event => { if (!root.current?.contains(event.target)) { setOpen(false); setQuery(""); } };
        document.addEventListener("pointerdown", dismiss);
        return () => document.removeEventListener("pointerdown", dismiss);
    }, []);
    return <div className="discount-product-picker" ref={root}>
        <div className="discount-product-search">
            <i className="bi bi-search" aria-hidden="true" />
            <input aria-label={label} role="combobox" aria-expanded={open} autoComplete="off"
                placeholder="Search store categories..." value={open ? query : names}
                onFocus={() => { setOpen(true); setQuery(""); }}
                onChange={event => { setQuery(event.target.value); setOpen(true); }}
                onKeyDown={event => { if (event.key === "Escape") { setOpen(false); setQuery(""); } }} />
        </div>
        {open && <div className="discount-product-menu" role="listbox">
            {matches.map(category => {
                const id = String(category.id);
                const chosen = ids.includes(id);
                return <button type="button" key={id} role="option" aria-selected={chosen}
                    onClick={() => onChange((chosen ? ids.filter(item => item !== id) : [...ids, id]).join(","))}>
                    <span>{category.name || "Unnamed category"}</span>{chosen && <i className="bi bi-check2" aria-hidden="true" />}
                </button>;
            })}
            {!matches.length && <p>{loading ? "Loading categories..." : "No store categories found."}</p>}
        </div>}
    </div>;
}

function CouponEditor({ mode, form, setForm, error, busy, products = [], categories = [], storeId, catalogError = "", categoryError = "", categoryLoading = false, onSubmit, onClose }) {
    const [activeTab, setActiveTab] = useState("general");
    const editorTabs = [
        ["general", "General", "bi-ticket-perforated"],
        ["restrictions", "Usage restriction", "bi-slash-circle"],
        ["limits", "Usage limits", "bi-arrows-collapse"],
        ["issuing", "Issuing Coupon", "bi-wrench-adjustable"],
    ];
    const change = (event) => {
        const { value, type, checked } = event.target;
        const name = event.target.dataset.formField || event.target.name;
        if (name === "code" && value !== "" && !/^\d+$/.test(value)) return;
        setForm((current) => ({ ...current, [name]: type === "checkbox" ? checked : value }));
    };
    const field = (label, name, options = {}) => (
        <label className="coupon-form-field" key={name}>
            <span>{name === "amount" && form.discount_type === "percent" ? "Discount percentage" : label}{options.required ? <> <span className="text-red-500">*</span></> : ""}</span>
            {options.textarea ? (
                <textarea name={name} value={form[name] || ""} onChange={change} rows={3} />
            ) : options.select ? (
                <FilterDropdown name={name} value={form[name] || ""} onChange={change} required={options.required}>
                    {options.select.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                </FilterDropdown>
            ) : options.type === "date" ? (
                <CalendarField label={label} value={form[name] || ""} min={name === "date_expires" ? todayDateInputValue() : undefined} showLabel={false} allowManualEntry openBeside="left" onChange={(value) => setForm((current) => ({ ...current, [name]: value }))} />
            ) : options.money ? (
                <div className="coupon-money-input-wrap">
                    <MoneyInput
                        name={`coupon_pricing_${storeId || "store"}_${name}`}
                        data-form-field={name}
                        autoComplete="off"
                        value={form[name] ?? ""}
                        onChange={change}
                        required={options.required}
                        min={options.min}
                        max={options.max}
                        step={options.step}
                    />
                    {name === "amount" && form.discount_type === "percent" && <span className="coupon-money-suffix" aria-label="percent">%</span>}
                </div>
            ) : (
                <input
                    name={name === "code" ? "coupon_name_entry" : name}
                    data-form-field={name === "code" ? "code" : undefined}
                    type={options.type || "text"}
                    inputMode={name === "code" ? "numeric" : undefined}
                    autoComplete={name === "code" ? "off" : undefined}
                    autoCapitalize={name === "code" ? "off" : undefined}
                    spellCheck={name === "code" ? false : undefined}
                    value={form[name] ?? ""}
                    onChange={change}
                    onKeyDown={event => {
                        if (name === "code" && event.key.length === 1 && !/\d/.test(event.key)) event.preventDefault();
                    }}
                    required={options.required}
                    min={options.min}
                    step={options.step}
                />
            )}
            {options.help && <small>{options.help}</small>}
        </label>
    );
    const toggle = (label, name) => (
        <label className="coupon-form-toggle" key={name}>
            <input type="checkbox" name={name} checked={Boolean(form[name])} onChange={change} />
            <span>{label}</span>
        </label>
    );

    return (
        <div className="coupons-page coupon-editor-page">
            <header className="coupons-header coupon-editor-heading">
                <div className="coupons-title-area">
                    <div>
                        <h1 id="coupon-editor-title">{mode === "edit" ? "Edit Coupon" : "Create Coupon"}</h1>
                        <p>Set coupon details and optional restrictions.</p>
                    </div>
                </div>
                <BackButton onClick={onClose}>Back to Coupons</BackButton>
                </header>
                <section className="coupon-editor-layout">
                    <nav className="coupon-editor-tabs" role="tablist" aria-label="Coupon settings">
                        {editorTabs.map(([id, label, icon]) => (
                            <button key={id} type="button" role="tab" aria-selected={activeTab === id} className={activeTab === id ? "active" : ""} onClick={() => setActiveTab(id)}>
                                <i className={`bi ${icon}`} /><span>{label}</span>
                            </button>
                        ))}
                    </nav>
                    <form className="coupon-editor-form" onSubmit={onSubmit} autoComplete="off">
                        <div className="coupon-editor-body">
                            {activeTab === "general" && <>
                                <h2>General</h2>
                                <div className="coupon-editor-grid">
                                    {field("Coupon name", "code", { required: true, help: "This is the coupon code customers enter at checkout." })}
                                    {field("Discount type", "discount_type", { required: true, select: [["", "Select discount type"], ["fixed_cart", "Fixed cart discount"], ["percent", "Percentage discount"], ["fixed_product", "Fixed product discount"]] })}
                                    {field("Discount amount", "amount", { required: true, money: true, min: "0", step: "0.01" })}
                                    {field("Expiry date", "date_expires", { type: "date" })}
                                    {field("Description", "description", { textarea: true })}
                                </div>
                            </>}
                            {activeTab === "restrictions" && <>
                                <h2>Usage restriction</h2>
                                <div className="coupon-editor-grid">
                                    {field("Minimum spend", "minimum_amount", { money: true, min: "0", step: "0.01" })}
                                    {field("Maximum spend", "maximum_amount", { money: true, min: "0", step: "0.01" })}
                                    <label className="coupon-form-field" key="product_ids">
                                        <span>Products</span>
                                        <CouponProductPicker label="Products" products={products} storeId={storeId} value={form.product_ids} onChange={value => setForm(current => ({ ...current, product_ids: value }))} />
                                        <small>{catalogError || "Search products in this store."}</small>
                                    </label>
                                    <label className="coupon-form-field" key="required_product_ids">
                                        <span>Required products</span>
                                        <CouponProductPicker label="Required products" products={products} storeId={storeId} value={form.required_product_ids} onChange={value => setForm(current => ({ ...current, required_product_ids: value }))} />
                                        <small>Optional. The cart must include these store products.</small>
                                    </label>
                                    <label className="coupon-form-field" key="excluded_product_ids">
                                        <span>Excluded products</span>
                                        <CouponProductPicker label="Excluded products" products={products} storeId={storeId} value={form.excluded_product_ids} onChange={value => setForm(current => ({ ...current, excluded_product_ids: value }))} />
                                        <small>Optional. These store products cannot use the coupon.</small>
                                    </label>
                                    <label className="coupon-form-field" key="product_categories">
                                        <span>Product categories</span>
                                        <CouponCategoryPicker label="Product categories" categories={categories} loading={categoryLoading} value={form.product_categories} onChange={value => setForm(current => ({ ...current, product_categories: value }))} />
                                        <small>{categoryError || "Choose categories from this store."}</small>
                                    </label>
                                    <label className="coupon-form-field" key="excluded_product_categories">
                                        <span>Excluded categories</span>
                                        <CouponCategoryPicker label="Excluded categories" categories={categories} loading={categoryLoading} value={form.excluded_product_categories} onChange={value => setForm(current => ({ ...current, excluded_product_categories: value }))} />
                                        <small>Optional. Products in these categories cannot use the coupon.</small>
                                    </label>
                                    {field("Allowed emails", "email_restrictions", { help: "Comma-separated email addresses." })}
                                </div>
                                <div className="coupon-editor-toggles">
                                    {toggle("Individual use only", "individual_use")}
                                    {toggle("Exclude sale items", "exclude_sale_items")}
                                    {toggle("Allow free shipping", "free_shipping")}
                                </div>
                            </>}
                            {activeTab === "limits" && <>
                                <h2>Usage limits</h2>
                                <div className="coupon-editor-grid">
                                    {field("Coupon usage limit", "usage_limit", { type: "number", min: "0", step: "1", help: "Leave blank for unlimited usage." })}
                                    {field("Usage limit per user", "usage_limit_per_user", { type: "number", min: "0", step: "1" })}
                                    {field("Limit usage to X items", "limit_usage_to_x_items", { type: "number", min: "0", step: "1" })}
                                </div>
                            </>}
                            {activeTab === "issuing" && <>
                                <h2>Issuing Coupon</h2>
                                <div className="coupon-editor-toggles coupon-issue-enable">
                                    {toggle("Enable coupon issuing", "issue_enabled")}
                                </div>
                                {form.issue_enabled && <div className="coupon-editor-grid coupon-issue-fields">
                                    {field("Coupon generate type", "coupon_generate_type", { select: [["", "Select type"], ["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["yearly", "Yearly"]] })}
                                    {field("Coupon usage limit", "issue_usage_limit", { type: "number", min: "1", step: "1" })}
                                </div>}
                                <p className="coupon-editor-note">Issuing settings are optional and can be configured later.</p>
                            </>}
                        </div>
                        {error && <p className="coupon-form-error" role="alert">{error}</p>}
                    <footer className="coupon-editor-actions">
                        <SecondaryButton className="coupon-form-cancel" onClick={onClose} disabled={busy}>Cancel</SecondaryButton>
                        <PrimaryButton type="submit" className="coupon-form-save" disabled={busy}>{busy ? "Saving…" : mode === "edit" ? "Save Changes" : "Create Coupon"}</PrimaryButton>
                    </footer>
                    </form>
                </section>
        </div>
    );
}

// =========================================================
// COUPON ROW
// =========================================================

function CouponRow({ coupon, currency, currencySymbol, onView, onEdit, onDelete }) {
    return (
        <tr
            className="coupon-row-clickable"
            onClick={onView}
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
                if (
                    event.key === "Enter" ||
                    event.key === " "
                ) {
                    event.preventDefault();
                    onView?.();
                }
            }}
        >

            {/* =================================================
                CODE
            ================================================= */}

            <td>

                <div className="coupon-code-cell">

                    <div>

                        <strong>
                            {coupon.code}
                        </strong>

                    </div>

                </div>

            </td>

            {/* =================================================
                ISSUED ORDER ID
            ================================================= */}

            {/*
            <td>

                <OrderList
                    values={coupon.issuedOrderIds}
                />

            </td>
            */}

            {/* =================================================
                USED ORDER ID
            ================================================= */}

            {/*
            <td>

                <OrderList
                    values={coupon.usedOrderIds}
                />

            </td>
            */}

            {/* =================================================
                COUPON TYPE
            ================================================= */}

            <td>

                <StatusBadge status="active" className="coupon-type">
                    {String(coupon.type || "—").replace(/\s+discount\s*$/i, "")}
                </StatusBadge>

            </td>

            {/* =================================================
                COUPON AMOUNT
            ================================================= */}

            <td>

                <span className="coupon-amount">
                    {formatCouponAmount(coupon.amount, currency, currencySymbol)}
                </span>

            </td>

            {/* =================================================
                USAGE / LIMIT
            ================================================= */}

            <td>

                <div className="coupon-usage">

                    <span>
                        {coupon.usedCount || 0}
                    </span>

                    <span>/</span>

                    <span>
                        {coupon.usageLimit || "∞"}
                    </span>

                </div>

            </td>

            {/* =================================================
                EXPIRY DATE
            ================================================= */}

            <td>

                <span className="coupon-expiry">
                    {formatCouponExpiryDate(coupon.expiryDate) || "—"}
                </span>

            </td>

            {/* =================================================
                BARCODE
            ================================================= */}

            <td>

                <Barcode
                    value={coupon.code}
                />

            </td>

            <td className="coupon-row-actions" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                <ListActions
                    onView={onView}
                    onEdit={onEdit}
                    onDelete={onDelete}
                    viewLabel={`View ${coupon.code}`}
                    editLabel={`Edit ${coupon.code}`}
                    deleteLabel={`Delete ${coupon.code}`}
                />
            </td>

        </tr>
    );
}

// =========================================================
// ORDER LIST
// =========================================================

function OrderList({ values }) {

    if (!values || values.length === 0) {
        return (
            <span className="empty-value">
                —
            </span>
        );
    }

    const visible = values.slice(0, 2);

    return (
        <div className="coupon-order-list">

            {visible.map((order) => (
                <span key={order}>
                    {order}
                </span>
            ))}

            {values.length > 2 && (
                <small>
                    +{values.length - 2} more
                </small>
            )}

        </div>
    );
}

// =========================================================
// BARCODE
// =========================================================

function Barcode({ value }) {
    const downloadBarcode = () => {
        const widths = Array.from({ length: 24 }, (_, index) => (
            index % 4 === 0 ? 3 : index % 2 === 0 ? 2 : 1
        ));
        const barcodeWidth = widths.reduce((total, width) => total + width, 0) + widths.length - 1;
        const label = String(value ?? "");
        const imageWidth = Math.max(barcodeWidth + 16, label.length * 7 + 16);
        const escapeXml = (text) => text.replace(/[<>&"']/g, (character) => ({
            "<": "&lt;",
            ">": "&gt;",
            "&": "&amp;",
            "\"": "&quot;",
            "'": "&apos;",
        })[character]);
        let x = 8;
        const bars = widths.map((width) => {
            const bar = `<rect x="${x}" y="4" width="${width}" height="40" fill="#202733"/>`;
            x += width + 1;
            return bar;
        }).join("");
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${imageWidth}" height="64" viewBox="0 0 ${imageWidth} 64"><rect width="100%" height="100%" fill="#fff"/>${bars}<text x="${imageWidth / 2}" y="58" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" fill="#536078">${escapeXml(label)}</text></svg>`;
        const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
        const link = document.createElement("a");
        const filename = label.trim().replace(/[<>:"/\\|?*\u0000-\u001F]/g, "-") || "coupon";
        link.href = url;
        link.download = `${filename}-barcode.svg`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    return (
        <div className="coupon-barcode-cell">

            <div className="barcode">

                {Array.from(
                    { length: 24 },
                    (_, index) => (
                        <span
                            key={index}
                            style={{
                                width:
                                    index % 4 === 0
                                        ? "3px"
                                        : index % 2 === 0
                                            ? "2px"
                                            : "1px",
                            }}
                        />
                    )
                )}

            </div>

            <small>
                {value}
            </small>

            <button
                type="button"
                className="barcode-download"
                aria-label={`Download barcode for ${value}`}
                onClick={downloadBarcode}
            >
                <i className="bi bi-download" aria-hidden="true" />
                Download
            </button>

        </div>
    );
}
