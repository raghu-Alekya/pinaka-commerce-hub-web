import { api } from "./http";

const mediaPath = (storeId) => {
  if (!storeId) throw new Error("Store ID is required to access media.");
  return `/api/v1/stores/${encodeURIComponent(storeId)}/media`;
};

export const storeMediaApi = {
  list: (storeId, { page = 1, limit = 20, search = "", media_type = "", status = "active", signal } = {}) => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit), status });
    if (search.trim()) params.set("search", search.trim());
    if (media_type) params.set("media_type", media_type);
    return api.get(`${mediaPath(storeId)}?${params}`, { signal });
  },

  upload: (storeId, file, metadata = {}) => {
    if (!file) throw new Error("Choose a file to upload.");
    const body = new FormData();
    body.append("file", file);
    for (const field of ["title", "alt_text", "caption", "description"]) {
      if (metadata[field]) body.append(field, metadata[field]);
    }
    return api.post(`${mediaPath(storeId)}/upload`, body);
  },

  trash: (storeId, mediaId) => api.delete(`${mediaPath(storeId)}/${encodeURIComponent(mediaId)}`),
  restore: (storeId, mediaId) => api.post(`${mediaPath(storeId)}/${encodeURIComponent(mediaId)}/restore`, {}),
  deletePermanently: (storeId, mediaId) => api.delete(`${mediaPath(storeId)}/${encodeURIComponent(mediaId)}/permanent`),
};

export async function uploadStoreMedia(storeId, file, metadata = {}) {
  const response = await storeMediaApi.upload(storeId, file, metadata);
  const media = response?.media || response?.data?.media || response?.data || response;
  if (!media?.url) throw new Error("The media upload completed without returning a file URL.");
  return media;
}
