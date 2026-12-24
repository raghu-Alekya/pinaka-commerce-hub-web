import { api } from "./http";

export async function listVoidItems(storeId, { page = 1, perPage = 500, signal } = {}) {
  if (!storeId) throw new Error("Store is required to load void items.");
  const params = new URLSearchParams({ page: String(page), perPage: String(perPage) });
  const response = await api.get(
    `/api/v1/stores/${encodeURIComponent(storeId)}/pos/void-items?${params.toString()}`,
    { signal, cache: "no-store" },
  );
  if (response?.success === false) throw new Error(response.message || "Unable to load void items.");
  return response;
}
