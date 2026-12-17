import { api } from "./http";

// =========================================================
// STORE CATALOG PATH
// =========================================================

const storeProductsPath = (storeId) => `/connector/api/v1/stores/${encodeURIComponent(storeId)}/products`;
const storeProductsReadPath = (storeId) => `/api/v1/stores/${encodeURIComponent(storeId)}/products`;

function relationIds(values) {
    if (!Array.isArray(values)) return [];
    return values.map((item) => {
        if (item && typeof item === "object") return item.id != null ? { id: item.id } : null;
        return item != null && item !== "" ? { id: item } : null;
    }).filter(Boolean);
}

export function toPchProductPayload(values = {}) {
    const payload = {
        sku: values.sku ?? null,
        name: values.name ?? null,
        type: values.type ?? "simple",
        status: values.status ?? "active",
        featured: values.featured ?? null,
        catalog_visibility: values.catalog_visibility ?? values.catalogVisibility ?? "visible",
        description: values.description ?? null,
        short_description: values.short_description ?? values.shortDescription ?? null,
        global_unique_id: values.global_unique_id ?? values.globalUniqueId ?? null,
        regular_price: values.regular_price ?? values.regularPrice ?? values.price ?? null,
        sale_price: values.sale_price ?? values.salePrice ?? null,
        date_on_sale_from: values.date_on_sale_from ?? values.dateOnSaleFrom ?? null,
        date_on_sale_to: values.date_on_sale_to ?? values.dateOnSaleTo ?? null,
        virtual: values.virtual ?? null,
        downloadable: values.downloadable ?? null,
        tax_status: values.tax_status ?? values.taxStatus ?? null,
        tax_class: values.tax_class ?? values.taxClass ?? null,
        manage_stock: values.manage_stock ?? values.manageStock ?? null,
        stock_quantity: values.stock_quantity ?? values.stockQuantity ?? values.quantity ?? null,
        stock_status: values.stock_status ?? values.stockStatus ?? null,
        backorders: values.backorders ?? null,
        sold_individually: values.sold_individually ?? values.soldIndividually ?? null,
        weight: values.weight ?? null,
        dimensions: values.dimensions ?? null,
        shipping_class: values.shipping_class ?? values.shippingClass ?? null,
        shipping_class_id: values.shipping_class_id ?? values.shippingClassId ?? null,
        reviews_allowed: values.reviews_allowed ?? values.reviewsAllowed ?? null,
        purchase_note: values.purchase_note ?? values.purchaseNote ?? null,
        menu_order: values.menu_order ?? values.menuOrder ?? null,
        external_url: values.external_url ?? values.externalUrl ?? null,
        button_text: values.button_text ?? values.buttonText ?? null,
        download_limit: values.download_limit ?? values.downloadLimit ?? null,
        download_expiry: values.download_expiry ?? values.downloadExpiry ?? null,
        low_stock_amount: values.low_stock_amount ?? values.lowStockAmount ?? null,
        brand: values.brand ?? null,
        default_attributes: values.default_attributes ?? values.defaultAttributes ?? [],
        meta_data: values.meta_data ?? values.metaData ?? [],
        downloads: values.downloads ?? [],
        images: [],
        attributes: values.attributes ?? [],
        variations: values.variations ?? [],
    };
    const categoryIds = values.categories ?? (Array.isArray(values.categoryIds) ? values.categoryIds : values.categoryId !== undefined ? [values.categoryId].filter(Boolean) : undefined);
    if (Array.isArray(categoryIds)) payload.categories = relationIds(categoryIds);
    const tagIds = values.tags;
    if (Array.isArray(tagIds)) payload.tags = relationIds(tagIds);
    const rawImages = values.images ?? values.image;
    if (Array.isArray(rawImages)) {
        payload.images = rawImages.map((image) => typeof image === "string" ? { src: image, name: null, alt: null } : ({
            src: image?.src ?? image?.url ?? null,
            name: image?.name ?? null,
            alt: image?.alt ?? null,
        }));
    } else if (rawImages) {
        payload.images = [{
            src: typeof rawImages === "string" ? rawImages : rawImages.src ?? rawImages.url ?? null,
            name: typeof rawImages === "object" ? rawImages.name ?? null : null,
            alt: typeof rawImages === "object" ? rawImages.alt ?? null : null,
        }];
    }
    if (Array.isArray(values.variations)) {
        payload.variations = values.variations.map((variation) => ({
            ...(variation.id ? { id: variation.id } : {}),
            description: variation.description ?? variation.name ?? null,
            sku: variation.sku ?? null,
            regular_price: variation.regular_price ?? variation.regularPrice ?? variation.price ?? null,
            sale_price: variation.sale_price ?? variation.salePrice ?? null,
            status: variation.status ?? "active",
            useParentSku: variation.useParentSku ?? variation.use_parent_sku ?? false,
            tax_status: variation.tax_status ?? variation.taxStatus ?? null,
            tax_class: variation.tax_class ?? variation.taxClass ?? null,
            useParentTax: variation.useParentTax ?? variation.use_parent_tax ?? true,
            manage_stock: variation.manage_stock ?? variation.manageStock ?? null,
            stock_quantity: variation.stock_quantity ?? variation.stockQuantity ?? variation.quantity ?? null,
            stock_status: variation.stock_status ?? variation.stockStatus ?? null,
            backorders: variation.backorders ?? null,
            weight: variation.weight ?? null,
            dimensions: variation.dimensions ?? null,
            image: variation.image ? (typeof variation.image === "string" ? { src: variation.image, name: null, alt: null } : variation.image) : null,
            useParentImage: variation.useParentImage ?? variation.use_parent_image ?? false,
            attributes: variation.attributes ?? null,
            meta_data: variation.meta_data ?? variation.metaData ?? null,
        }));
    }
    payload.is_variant = values.is_variant ?? (String(payload.type).toLowerCase() === "variable" ? "Yes" : "No");
    payload.is_combo = values.is_combo ?? null;
    payload.in_stock = values.in_stock ?? (payload.stock_status === "instock" ? "Yes" : payload.stock_status === "outofstock" ? "No" : null);
    payload.on_sale = values.on_sale ?? Boolean(payload.sale_price);
    payload.purchasable = values.purchasable ?? null;
    payload.backorders_allowed = values.backorders_allowed ?? (payload.backorders == null ? null : String(payload.backorders).toLowerCase() !== "no");
    payload.permalink = values.permalink ?? null;
    const vegValue = typeof values.is_veg === "string" ? values.is_veg.trim().toLowerCase() : values.is_veg;
    if (vegValue !== undefined) {
        payload.is_veg = vegValue === null ? null : vegValue === true || vegValue === 1 || ["true", "yes", "1"].includes(vegValue);
    }
    return payload;
}

// =========================================================
// PRODUCTS API
// =========================================================

export const productsApi = {
    // -----------------------------------------------------
    // GET STORE CATALOG
    // -----------------------------------------------------

    getAllCatalog: (storeId, { search = "", signal, token } = {}) => {
        if (!storeId) throw new Error("Store ID is required to load products.");
        const params = new URLSearchParams({ all: "true" });
        const term = String(search || "").trim();
        if (term) params.set("search", term);
        return api.get(`${storeProductsReadPath(storeId)}?${params}`, { signal, token });
    },

    getByCategory: (storeId, categoryId, { signal } = {}) => {
        if (!storeId || categoryId == null || categoryId === "") throw new Error("Store and category IDs are required to load category products.");
        return api.get(`/api/v1/store/${encodeURIComponent(storeId)}/store-categories/${encodeURIComponent(categoryId)}/products`, { signal });
    },

    getCatalog: async (storeId, token, { search = "" } = {}) => {
        if (!storeId) {
            throw new Error(
                "Store ID is required to load products."
            );
        }
        const params = new URLSearchParams({ all: "true" });
        const term = String(search || "").trim();
        if (term) params.set("search", term);
        return api.get(`${storeProductsReadPath(storeId)}?${params}`, { token });
    },

    importCsv: (storeId, file) => {
        if (!storeId || !file) throw new Error("Store and CSV file are required to import products.");
        const body = new FormData();
        body.append("file", file);
        const path = "/api/v1/stores/" + encodeURIComponent(storeId) + "/products/import-csv";
        return api.post(path, body);
    },

    getProduct: (storeId, productId, token) => {
        if (!storeId || !productId) throw new Error("Store and product IDs are required to load a product.");
        return api.get(`${storeProductsReadPath(storeId)}/${encodeURIComponent(productId)}`, { token });
    },

    getVariations: (storeId, productId, token) => {
        if (!storeId || !productId) throw new Error("Store and parent product IDs are required to load variations.");
        return api.get(`/api/v1/store/${encodeURIComponent(storeId)}/products/${encodeURIComponent(productId)}/variations`, { token });
    },

    createProduct: (storeId, payload) => {
        if (!storeId) throw new Error("Store ID is required to create a product.");
        return api.post(storeProductsPath(storeId), toPchProductPayload({ status: "active", catalogVisibility: "visible", ...payload }));
    },

    updateProduct: (storeId, productId, payload) => {
        if (!storeId || !productId) throw new Error("Store and product IDs are required to update a product.");
        return api.put(`${storeProductsPath(storeId)}/${encodeURIComponent(productId)}`, toPchProductPayload(payload));
    },

    bulkUpdate: (storeId, payload) => {
        if (!storeId) throw new Error("Store ID is required to update products.");
        return api.put(`${storeProductsPath(storeId)}/bulk`, payload);
    },

    deleteProduct: (storeId, productId) => {
        if (!storeId || !productId) throw new Error("Store and product IDs are required to delete a product.");
        return api.delete(`${storeProductsPath(storeId)}/${encodeURIComponent(productId)}`);
    },

    deleteVariation: (storeId, productId, variationId) => {
        if (!storeId || !productId || !variationId) throw new Error("Store, product, and variation IDs are required.");
        return api.delete(`${storeProductsPath(storeId)}/${encodeURIComponent(productId)}/variations/${encodeURIComponent(variationId)}`);
    },
};

// =========================================================
// EXTRACT PRODUCTS
// =========================================================

export function extractProducts(
    response
) {
    if (Array.isArray(response)) return response;
    const visited = new Set();
    const queue = [response];
    while (queue.length) {
        const current = queue.shift();
        if (!current || typeof current !== "object" || visited.has(current)) continue;
        visited.add(current);
        for (const key of ["products", "items", "records", "results"]) {
            if (Array.isArray(current[key])) return current[key];
        }
        for (const key of ["data", "result", "payload"]) {
            const nested = current[key];
            if (Array.isArray(nested)) return nested;
            if (nested && typeof nested === "object") queue.push(nested);
        }
    }
    return [];
}

// =========================================================
// EXTRACT CATEGORIES
// =========================================================

export function extractCategories(
    response
) {
    const categories =
        response?.categories ??
        response?.data?.categories ??
        [];

    return Array.isArray(categories)
        ? categories
        : [];
}

// =========================================================
// NORMALIZE PRODUCT
// =========================================================

export function normalizeProduct(
    product = {},
    categories = [],
    tagRows = [],
) {
    let rawPayload = product?.payload && typeof product.payload === "object" ? product.payload : {};
    if (typeof product?.payload === "string") {
        try {
            const parsed = JSON.parse(product.payload);
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) rawPayload = parsed;
        } catch {
            rawPayload = {};
        }
    }
    const rawCategories = product?.categories ?? rawPayload?.categories ?? [];
    const categoryReferences = Array.isArray(rawCategories) ? rawCategories : [];
    const rawCategoryIds = product?.category_ids ?? rawPayload?.category_ids ?? [];
    const categoryIdReferences = Array.isArray(rawCategoryIds) ? rawCategoryIds : [];
    const category = categories.find((item) =>
        String(item?.id) === String(product?.categoryId ?? product?.category_id ?? rawPayload?.categoryId ?? rawPayload?.category_id ?? categoryReferences[0]?.id ?? "")
        || categoryReferences.some((reference) => String(typeof reference === "object" ? reference?.name : reference).toLowerCase() === String(item?.name ?? "").toLowerCase())
    );
    let categoryPayload = category?.payload ?? {};
    if (typeof categoryPayload === "string") {
        try { categoryPayload = JSON.parse(categoryPayload); } catch { categoryPayload = {}; }
    }
    if (typeof categoryPayload?.payload === "string") {
        try { categoryPayload = { ...categoryPayload, ...JSON.parse(categoryPayload.payload) }; } catch { /* Keep decoded category payload. */ }
    } else if (categoryPayload?.payload && typeof categoryPayload.payload === "object") {
        categoryPayload = { ...categoryPayload, ...categoryPayload.payload };
    }
    if (!categoryPayload || typeof categoryPayload !== "object") categoryPayload = {};
    const resolvedCategories = [...categoryReferences, ...categoryIdReferences].map((reference) => {
        const referenceId = reference && typeof reference === "object"
            ? reference.id ?? reference.category_id ?? reference.categoryId
            : reference;
        const referenceName = reference && typeof reference === "object"
            ? reference.name ?? reference.category_name ?? reference.categoryName
            : "";
        const match = categories.find((item) =>
            (referenceId != null && String(item?.id ?? item?.category_id ?? item?.categoryId) === String(referenceId))
            || (referenceName && String(item?.name ?? item?.category_name ?? item?.categoryName ?? "").toLowerCase() === String(referenceName).toLowerCase())
            || (typeof reference === "string" && String(item?.name ?? item?.category_name ?? item?.categoryName ?? "").toLowerCase() === reference.toLowerCase())
        );
        if (match) return { ...match, id: match.id ?? match.category_id ?? match.categoryId, name: match.name ?? match.category_name ?? match.categoryName };
        if (reference && typeof reference === "object") return reference;
        return typeof reference === "string" ? { name: reference } : null;
    }).filter(Boolean);
    const categoryNames = [...new Set(resolvedCategories.map((item) =>
        typeof item === "string" ? item : item?.name ?? item?.category_name ?? item?.categoryName
    ).filter(Boolean).map(String))];

    // -----------------------------------------------------
    // BASIC PRODUCT DATA
    // -----------------------------------------------------

    const name =
        product?.name ??
        rawPayload?.name ??
        "";

    const price =
        product?.price ??
        product?.regular_price ??
        rawPayload?.regular_price ??
        rawPayload?.price ??
        "";

    const image =
        product?.image ??
        product?.images?.[0]?.src ??
        rawPayload?.images?.[0]?.src ??
        rawPayload?.image ??
        "";

    // -----------------------------------------------------
    // TAGS
    // -----------------------------------------------------

    const rawTags = Array.isArray(
        product?.tags
    )
        ? product.tags
        : Array.isArray(
              rawPayload?.tags
          )
        ? rawPayload.tags
        : [];

    const tags = rawTags
        .map((tag) => {
            const tagId = tag && typeof tag === "object" ? tag.id ?? tag.tag_id : tag;
            const knownTag = tagRows.find((item) => String(item?.id ?? item?.tag_id) === String(tagId));
            let tagPayload = knownTag?.payload ?? {};
            if (typeof tagPayload === "string") {
                try { tagPayload = JSON.parse(tagPayload); } catch { tagPayload = {}; }
            }
            const knownName = knownTag?.name || knownTag?.tag_name || knownTag?.tagName
                || tagPayload?.tag_name || tagPayload?.tagName || tagPayload?.name;
            if (
                typeof tag ===
                "string"
            ) {
                return knownName || tag;
            }

            if (
                tag &&
                typeof tag ===
                    "object"
            ) {
                return (
                    tag.name ??
                    tag.tag_name ??
                    knownName ??
                    tag.slug ??
                    tag.id ??
                    ""
                );
            }

            return "";
        })
        .filter(Boolean);

    // -----------------------------------------------------
    // STOCK QUANTITY
    // -----------------------------------------------------

    const quantity =
        product?.quantity ??
        product?.stockQuantity ??
        product?.stock_quantity ??
        rawPayload?.quantity ??
        rawPayload?.stockQuantity ??
        rawPayload?.stock_quantity;

    // -----------------------------------------------------
    // STOCK STATUS
    // -----------------------------------------------------

    const stockStatus =
        product?.stockStatus ??
        product?.stock_status ??
        rawPayload?.stockStatus ??
        rawPayload?.stock_status ??
        "";

    // -----------------------------------------------------
    // PRODUCT TYPE
    // -----------------------------------------------------

    const type =
        product?.type ??
        product?.productType ??
        rawPayload?.type ??
        rawPayload?.product_type ??
        "";

    // -----------------------------------------------------
    // BRAND
    // -----------------------------------------------------

    const brand =
        product?.brand ??
        rawPayload?.brand ??
        "";

    // -----------------------------------------------------
    // TAX
    // -----------------------------------------------------

    const taxStatus =
        product?.taxStatus ??
        product?.tax_status ??
        rawPayload?.taxStatus ??
        rawPayload?.tax_status ??
        "";

    const taxClass =
        product?.taxClass ??
        product?.tax_class ??
        rawPayload?.taxClass ??
        rawPayload?.tax_class ??
        "";

    // -----------------------------------------------------
    // RETURN NORMALIZED PRODUCT
    // -----------------------------------------------------

    return {
        is_veg: (product?.is_veg ?? rawPayload?.is_veg) === true,
        id:
            product?.id ??
            product?.uuid ??
            product?.product_id ??
            product?.productId ??
            product?.product_uuid ??
            product?.productUuid ??
            product?.store_product_id ??
            product?.storeProductId ??
            product?.external_id ??
            product?.externalId ??
            rawPayload?.id ??
            rawPayload?.uuid ??
            rawPayload?.product_id ??
            rawPayload?.productId ??
            rawPayload?.product_uuid ??
            rawPayload?.productUuid ??
            rawPayload?.store_product_id ??
            rawPayload?.storeProductId ??
            rawPayload?.external_id ??
            rawPayload?.externalId ??
            "",

        // Keep alternate catalog identifiers available to consumers that
        // receive WooCommerce IDs in discount records.
        productId: product?.productId ?? product?.product_id ?? rawPayload?.productId ?? rawPayload?.product_id ?? "",
        product_id: product?.product_id ?? product?.productId ?? rawPayload?.product_id ?? rawPayload?.productId ?? "",
        productUuid: product?.productUuid ?? product?.product_uuid ?? rawPayload?.productUuid ?? rawPayload?.product_uuid ?? product?.uuid ?? rawPayload?.uuid ?? "",
        product_uuid: product?.product_uuid ?? product?.productUuid ?? rawPayload?.product_uuid ?? rawPayload?.productUuid ?? product?.uuid ?? rawPayload?.uuid ?? "",
        wordpressId: product?.wordpressId ?? product?.wordpress_id ?? rawPayload?.wordpressId ?? rawPayload?.wordpress_id ?? "",
        wordpress_id: product?.wordpress_id ?? product?.wordpressId ?? rawPayload?.wordpress_id ?? rawPayload?.wordpressId ?? "",

        merchantId:
            product?.merchantId ??
            "",

        storeId:
            product?.storeId ??
            "",

        categoryId:
            product?.categoryId ?? product?.category_id ?? rawPayload?.categoryId ?? rawPayload?.category_id ??
            product?.category_ids?.[0]?.id ?? product?.category_ids?.[0] ?? rawPayload?.category_ids?.[0]?.id ?? rawPayload?.category_ids?.[0] ??
            product?.categories?.[0]?.id ?? rawPayload?.categories?.[0]?.id ?? category?.id ?? "",

        categoryIds: (() => {
            const refs = product?.category_ids ?? rawPayload?.category_ids;
            if (Array.isArray(refs) && refs.length) return refs.map((ref) => typeof ref === "object" ? ref?.id : ref).filter((id) => id != null).map(String);
            return resolvedCategories.map((ref) => typeof ref === "object" ? ref?.id : categories.find((item) => String(item?.name ?? "").toLowerCase() === String(ref ?? "").toLowerCase())?.id).filter((id) => id != null && id !== "").map(String);
        })(),

        categories:
            resolvedCategories,

        categoryNames,

        parentId:
            product?.parentId ??
            product?.parent_id ??
            product?.parentProductId ??
            product?.parent_product_id ??
            rawPayload?.parentId ??
            rawPayload?.parent_id ??
            rawPayload?.parentProductId ??
            rawPayload?.parent_product_id ??
            "",

        attributes:
            product?.attributes ??
            rawPayload?.attributes ??
            [],

        variations:
            product?.variations ??
            rawPayload?.variations ??
            [],

        name,

        slug:
            product?.slug ??
            rawPayload?.slug ??
            "",

        sku:
            product?.sku ??
            rawPayload?.sku ??
            "",

        type,

        status:
            product?.status ??
            rawPayload?.status ??
            "active",

        brand,

        price,

        salePrice:
            product?.salePrice ??
            product?.sale_price ??
            rawPayload?.sale_price ??
            rawPayload?.salePrice ??
            "",

        image,

        tags,

        category:
            product?.category ??
            product?.category_name ??
            category?.name ??
            category?.category_name ??
            category?.categoryName ??
            categoryPayload?.category_name ??
            categoryPayload?.categoryName ??
            categoryPayload?.name ??
            "",

        quantity,

        stockStatus,

        manageStock:
            product?.manageStock ?? product?.manage_stock ?? rawPayload?.manageStock ?? rawPayload?.manage_stock ?? false,

        lowStockAmount:
            product?.lowStockAmount ?? product?.low_stock_amount ?? rawPayload?.lowStockAmount ?? rawPayload?.low_stock_amount ?? "",

        is_veg:
            product?.is_veg ?? product?.isVeg ?? rawPayload?.is_veg ?? rawPayload?.isVeg ?? null,

        is_combo:
            product?.is_combo ?? product?.isCombo ?? rawPayload?.is_combo ?? rawPayload?.isCombo ?? "No",

        meta_data:
            product?.meta_data ?? product?.metaData ?? rawPayload?.meta_data ?? rawPayload?.metaData ?? [],

        taxStatus,

        taxClass,

        createdAt:
            product?.createdAt ??
            product?.created_at ??
            "",

        updatedAt:
            product?.updatedAt ??
            product?.updated_at ??
            product?.dateModified ??
            product?.date_modified ??
            product?.dateModifiedGmt ??
            product?.date_modified_gmt ??
            rawPayload?.updatedAt ??
            rawPayload?.updated_at ??
            rawPayload?.dateModified ??
            rawPayload?.date_modified ??
            rawPayload?.dateModifiedGmt ??
            rawPayload?.date_modified_gmt ??
            "",
    };
}

// =========================================================
// NORMALIZE COMPLETE CATALOG
// =========================================================

export function normalizeCatalog(
    response,
    categoryRows = extractCategories(response),
    tagRows = [],
) {
    const categories = Array.isArray(categoryRows) ? categoryRows : extractCategories(response);

    const products =
        extractProducts(
            response
        );

    return {
        storeId:
            response?.storeId ??
            "",

        merchantId:
            response?.merchantId ??
            "",

        categoryCount:
            response?.categoryCount ??
            categories.length,

        productCount:
            response?.productCount ??
            products.length,

        categories,

        products: products.map(
            (product) =>
                normalizeProduct(
                    product,
                    categories,
                    tagRows,
                )
        ),
    };
}
