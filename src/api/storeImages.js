import { uploadStoreMedia } from "./media";

export async function uploadStoreImage(storeId, file, imageFor = "product") {
  if (!storeId || !file) throw new Error("Store and image file are required.");
  const media = await uploadStoreMedia(storeId, file, { caption: imageFor });
  const url = media.url;
  return {
    ...(media.id ? { id: media.id } : {}),
    name: media.file_name || media.original_name || file.name,
    url,
    src: url,
  };
}
