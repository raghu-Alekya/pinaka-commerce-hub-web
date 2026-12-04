import { api } from "./http";

export async function uploadStoreImage(storeId, file, imageFor = "product") {
  if (!storeId || !file) throw new Error("Store and image file are required.");
  const body = new FormData();
  body.append("file", file);
  body.append("image_for", imageFor);
  const response = await api.post(`/api/v1/stores/${encodeURIComponent(storeId)}/upload-image`, body);

  const objects = [];
  const pending = [response];
  const seen = new Set();
  while (pending.length && objects.length < 30) {
    const value = pending.shift();
    if (!value || typeof value !== "object" || seen.has(value)) continue;
    seen.add(value);
    objects.push(value);
    Object.values(value).forEach((child) => {
      if (child && typeof child === "object") pending.push(child);
    });
  }
  const first = (...keys) => {
    for (const object of objects) {
      for (const key of keys) {
        if (object[key] !== undefined && object[key] !== null && object[key] !== "") return object[key];
      }
    }
    return undefined;
  };
  const url = (typeof response === "string" ? response : undefined)
    || first("url", "image_url", "imageUrl", "file_url", "fileUrl", "path", "image_path", "imagePath", "file_path", "filePath", "location", "secure_url", "public_url", "publicUrl");
  if (!url) {
    const responseKeys = objects.flatMap((item) => Object.keys(item)).filter((key) => !/token|authorization|secret/i.test(key));
    throw new Error(`Image upload returned no recognized image URL. Response fields: ${[...new Set(responseKeys)].join(", ") || "none"}.`);
  }
  const id = first("id", "image_id", "imageId", "file_id", "fileId");
  const name = first("name", "file_name", "fileName", "originalname", "original_name", "filename");
  return {
    ...(id ? { id } : {}),
    name: name || file.name,
    url,
    src: url,
  };
}
