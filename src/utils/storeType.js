export function isGroceryStore(store) {
  const candidates = [
    store?.storeTypeName, store?.store_type_name,
    store?.storeTypeCode, store?.store_type_code,
    store?.type?.name, store?.type?.code,
    store?.storeType?.name, store?.storeType?.code,
    store?.storeType?.title, store?.storeType?.label,
    store?.store_type?.name, store?.store_type?.code,
    store?.store_type?.title, store?.store_type?.label,
    typeof store?.storeType === "string" ? store.storeType : "",
    typeof store?.store_type === "string" ? store.store_type : "",
    typeof store?.type === "string" ? store.type : "",
  ];

  return candidates.some((value) =>
    /\bgrocer(?:y|ies)\b/i.test(String(value || "").replace(/[_-]+/g, " ")),
  );
}
