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
    const payload = {};
    const fields = {
        name: "name", slug: "slug", type: "type", status: "status", featured: "featured",
        catalogVisibility: "catalog_visibility", description: "description", shortDescription: "short_description",
        sku: "sku", globalUniqueId: "global_unique_id", price: "regular_price", regularPrice: "regular_price",
        salePrice: "sale_price", dateOnSaleFrom: "date_on_sale_from", dateOnSaleTo: "date_on_sale_to",
        virtual: "virtual", downloadable: "downloadable", taxStatus: "tax_status", taxClass: "tax_class",
        manageStock: "manage_stock", quantity: "stock_quantity", stockQuantity: "stock_quantity",
        stockStatus: "stock_status", backorders: "backorders", soldIndividually: "sold_individually",
        weight: "weight", dimensions: "dimensions", shippingClass: "shipping_class", shippingClassId: "shipping_class_id",
        reviewsAllowed: "reviews_allowed", purchaseNote: "purchase_note", menuOrder: "menu_order",
        externalUrl: "external_url", buttonText: "button_text", downloadLimit: "download_limit", downloadExpiry: "download_expiry",
        lowStockAmount: "low_stock_amount", brand: "brand", defaultAttributes: "default_attributes", metaData: "meta_data",
    };
    for (const [key, target] of Object.entries(fields)) {
        if (Object.prototype.hasOwnProperty.call(values, key)) payload[target] = values[key];
    }
    for (const key of Object.keys(fields).map((item) => fields[item])) {
        if (Object.prototype.hasOwnProperty.call(values, key)) payload[key] = values[key];
    }
    if (Object.prototype.hasOwnProperty.call(values, "image")) {
        const image = values.image;
        payload.images = Array.isArray(image) ? image : image ? [{ src: typeof image === "string" ? image : image.src || image.url, name: image.name, alt: image.alt }] : [];
    } else if (Object.prototype.hasOwnProperty.call(values, "images")) payload.images = values.images;
    if (Object.prototype.hasOwnProperty.call(values, "categories")) payload.categories = relationIds(values.categories);
    else if (Object.prototype.hasOwnProperty.call(values, "categoryIds") || Object.prototype.hasOwnProperty.call(values, "categoryId")) {
        payload.categories = relationIds(values.categoryIds?.length ? values.categoryIds : values.categoryId ? [values.categoryId] : []);
    }
    if (Object.prototype.hasOwnProperty.call(values, "tags")) payload.tags = relationIds(values.tags);
    if (Object.prototype.hasOwnProperty.call(values, "attributes")) payload.attributes = values.attributes;
    if (Object.prototype.hasOwnProperty.call(values, "variations")) payload.variations = values.variations.map((variation) => ({
        ...(variation.id ? { id: variation.id } : {}),
        description: variation.description || variation.name || "",
        sku: variation.sku || "",
        regular_price: variation.regular_price ?? variation.regularPrice ?? variation.price ?? "",
        sale_price: variation.sale_price ?? variation.salePrice ?? "",
        status: variation.status || "active",
        manage_stock: Boolean(variation.manage_stock ?? variation.manageStock),
        stock_quantity: variation.stock_quantity ?? variation.stockQuantity ?? variation.quantity ?? null,
        stock_status: variation.stock_status ?? variation.stockStatus ?? "instock",
        backorders: variation.backorders || "no",
        weight: variation.weight || "",
        dimensions: variation.dimensions || {},
        ...(variation.image ? { image: typeof variation.image === "string" ? { src: variation.image } : variation.image } : {}),
        attributes: (variation.attributes || []).map((attribute) => ({ name: attribute.name, option: attribute.option ?? attribute.value ?? "" })),
        ...(variation.meta_data || variation.metaData ? { meta_data: variation.meta_data || variation.metaData } : {}),
    }));
    return payload;
}

// =========================================================
// PRODUCTS API
// =========================================================

export const productsApi = {
    // -----------------------------------------------------
    // GET STORE CATALOG
    // -----------------------------------------------------

    getCatalog: (
        storeId,
        token
    ) => {
        if (!storeId) {
            throw new Error(
                "Store ID is required to load products."
            );
        }

        return api.get(`${storeProductsReadPath(storeId)}?page=1&limit=100`, { token });
    },

    getProduct: (storeId, productId, token) => {
        if (!storeId || !productId) throw new Error("Store and product IDs are required to load a product.");
        return api.get(`${storeProductsPath(storeId)}/${encodeURIComponent(productId)}`, { token });
    },

    createProduct: (storeId, payload) => {
        if (!storeId) throw new Error("Store ID is required to create a product.");
        return api.post(storeProductsPath(storeId), toPchProductPayload({ status: "active", catalogVisibility: "visible", ...payload }));
    },

    updateProduct: (storeId, productId, payload) => {
        if (!storeId || !productId) throw new Error("Store and product IDs are required to update a product.");
        return api.put(`${storeProductsPath(storeId)}/${encodeURIComponent(productId)}`, toPchProductPayload(payload));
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
    const products =
        response?.products ??
        response?.data?.products ??
        response?.data?.items ??
        response?.data?.records ??
        response?.result?.products ??
        response?.result?.items ??
        response?.items ??
        response?.records ??
        (Array.isArray(response?.data) ? response.data : undefined) ??
        [];

    return Array.isArray(products)
        ? products
        : [];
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
    const rawPayload =
        product?.payload &&
        typeof product.payload ===
            "object"
            ? product.payload
            : {};
    const rawCategories = product?.categories ?? rawPayload?.categories ?? [];
    const categoryReferences = Array.isArray(rawCategories) ? rawCategories : [];
    const category = categories.find((item) =>
        String(item?.id) === String(product?.categoryId ?? product?.category_id ?? rawPayload?.categoryId ?? rawPayload?.category_id ?? categoryReferences[0]?.id ?? "")
        || categoryReferences.some((reference) => String(typeof reference === "object" ? reference?.name : reference).toLowerCase() === String(item?.name ?? "").toLowerCase())
    );
    const resolvedCategories = categoryReferences.map((reference) => {
        if (typeof reference !== "string") return reference;
        const match = categories.find((item) => String(item?.name ?? "").toLowerCase() === reference.toLowerCase());
        return match ? { id: match.id, name: match.name } : reference;
    });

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
        id:
            product?.id ??
            rawPayload?.id ??
            "",

        merchantId:
            product?.merchantId ??
            "",

        storeId:
            product?.storeId ??
            "",

        categoryId:
            product?.categoryId ??
            product?.category_id ??
            rawPayload?.categoryId ??
            rawPayload?.category_id ??
            product?.categories?.[0]?.id ??
            rawPayload?.categories?.[0]?.id ??
            category?.id ??
            "",

        categories:
            resolvedCategories,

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
