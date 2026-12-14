import { useEffect, useState } from "react";
import { ApiError } from "../../../api/http";
import { uploadStoreMedia } from "../../../api/media";
import ImageSourcePicker from "../../../components/ImageSourcePicker";
import { ConfigFooter, ConfigHeader, ConfigSwitch, useConfigState, usePosSettings, useSaveAction } from "../shared";
import { posImageUrl } from "../storePosConfiguration";
import { getPromotionalImages, savePromotionalImages } from "./api";

const DEFAULTS = { enabled: false, images: [] };
const isImageFile = (file) => ["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type);

export function CustomerDisplayPromotionalImages({ onBack }) {
  const settings = usePosSettings();
  const [draft, setDraft] = useConfigState("customerDisplayPromotionalImages", DEFAULTS);
  const [removedImageIds, setRemovedImageIds] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [url, setUrl] = useState("");
  const [showUrlEntry, setShowUrlEntry] = useState(false);
  settings.session.resets.customerDisplayPromotionalImageRemovals = () => setRemovedImageIds([]);
  const update = (next) => { setDraft(next); setError(""); setMessage(""); };

  useEffect(() => {
    if (!settings.storeId) return undefined;
    let active = true;
    getPromotionalImages(settings.merchantId, settings.storeId).then((record) => {
      if (!active || !record || typeof record !== "object") return;
      const loaded = { enabled: Boolean(record.enabled), images: record.images.map((image) => ({ id: image.id, image: image.url, imageName: image.name || "" })) };
      setDraft(loaded);
      settings.session.saved.customerDisplayPromotionalImages = loaded;
      settings.session.baseline.customerDisplayPromotionalImages = loaded;
      settings.session.draft.customerDisplayPromotionalImages = loaded;
    }).catch((cause) => {
      if (active && !(cause instanceof ApiError && cause.status === 404)) setError(cause?.message || "Unable to load promotional images.");
    });
    return () => { active = false; };
  }, [settings.storeId]);

  const selectImages = (files) => {
    if (!files.length) return;
    const invalid = files.find((file) => !isImageFile(file) || file.size > 5 * 1024 * 1024);
    if (invalid) { setError("Choose PNG, JPG, WEBP, or GIF images up to 5 MB each."); return; }
    Promise.all(files.map((file) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ image: String(reader.result || ""), imageName: file.name, pendingFile: file });
      reader.onerror = () => reject(new Error(`Unable to read ${file.name}.`));
      reader.readAsDataURL(file);
    }))).then((images) => update({ ...draft, images: [...draft.images, ...images] })).catch((cause) => setError(cause.message));
  };

  const selectLibraryImage = (item) => {
    if (!item?.url) return;
    update({ ...draft, images: [...draft.images, { image: item.url, imageName: item.title || item.file_name || item.original_name || "Promotional image" }] });
  };

  const addByUrl = () => {
    let parsed;
    try { parsed = new URL(url.trim()); } catch { setError("Enter a valid image URL."); return; }
    if (!/^https?:$/.test(parsed.protocol)) { setError("Image URLs must start with http:// or https://."); return; }
    update({ ...draft, images: [...draft.images, { image: parsed.href, imageName: parsed.pathname.split("/").pop() || parsed.hostname }] });
    setUrl("");
    setShowUrlEntry(false);
  };

  const save = useSaveAction(async () => {
    if (!settings.storeId) { setError("Open Customer Display Promotional Images from a store before saving."); return false; }
    setError("");
    try {
      const images = await Promise.all(draft.images.map(async (item) => {
        if (item.pendingFile) {
          const media = await uploadStoreMedia(settings.storeId, item.pendingFile, { caption: "Customer display promotional image" });
          return { id: item.id, url: media.url, name: media.file_name || media.original_name || item.imageName };
        }
        if (/^https?:\/\//i.test(item.image) || item.image.startsWith("/uploads/")) {
          return { id: item.id, url: item.image, name: item.imageName || "" };
        }
        throw new Error("Remove an invalid image and add it again.");
      }));
      const saved = await savePromotionalImages(settings.merchantId, settings.storeId, { enabled: draft.enabled, images, removeIds: removedImageIds });
      const imageNames = new Map(images.map((item) => [item.url, item.name]));
      const next = { enabled: Boolean(saved?.enabled ?? draft.enabled), images: saved.images.map((item) => ({ id: item.id, image: item.url, imageName: imageNames.get(item.url) || "" })) };
      setDraft(next);
      setRemovedImageIds([]);
      settings.session.saved.customerDisplayPromotionalImages = next;
      settings.session.baseline.customerDisplayPromotionalImages = next;
      settings.session.draft.customerDisplayPromotionalImages = next;
      setMessage("Promotional images saved.");
      return true;
    } catch (cause) {
      setError(cause?.message || "Unable to save promotional images.");
      return false;
    }
  });

  return <section className="pc-screen pc-promo-screen">
    <ConfigHeader icon="images" title="Customer Display Promotional Images" description="Choose the promotional images displayed to customers at checkout." />
    {error && <p className="pc-error" role="alert">{error}</p>}
    <section className="pc-card">
      <h3>Enable/Disable Features</h3>
      <div className="pc-promo-enable">
        <span>Enable/Disable Images</span>
        <div className="pc-promo-enable-control">
          <ConfigSwitch checked={draft.enabled} onChange={(enabled) => update({ ...draft, enabled })} />
          <small>Enable promotional images on customer displays.</small>
        </div>
      </div>
    </section>
    <section className="pc-card pc-spaced">
      <h3>Manage Promotion Images</h3>
      <div className="pc-promo-gallery">
        {draft.images.map((item, index) => <div className="pc-promo-item" key={`${item.image}-${index}`}>
          <div className="pc-promo-preview">{item.image ? <img src={posImageUrl(item.image)} alt={item.imageName || `Promotional image ${index + 1}`} /> : <i className="bi bi-image" aria-hidden="true" />}</div>
          {item.imageName && <small className="pc-promo-name" data-tooltip={item.imageName}>{item.imageName}</small>}
          <button type="button" className="pc-promo-remove" onClick={() => { if (item.id) setRemovedImageIds((current) => current.includes(item.id) ? current : [...current, item.id]); update({ ...draft, images: draft.images.filter((_, imageIndex) => imageIndex !== index) }); }}>Remove</button>
        </div>)}
        {!draft.images.length && <p className="pc-empty">No promotional images added yet.</p>}
      </div>
      <div className="pc-promo-actions">
        <ImageSourcePicker storeId={settings.storeId} multiple accept="image/png,image/jpeg,image/webp,image/gif" triggerClassName="pc-button pc-primary" ariaLabel="Choose promotional image source" onLocalFiles={selectImages} onMediaSelect={selectLibraryImage}><i className="bi bi-upload" aria-hidden="true" /> Upload / Select Images</ImageSourcePicker>
        {!showUrlEntry && <button type="button" className="pc-button pc-secondary" onClick={() => setShowUrlEntry(true)}>Add Image by URL</button>}
        {showUrlEntry && <div className="pc-promo-url"><input autoFocus type="url" value={url} onChange={(event) => setUrl(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addByUrl(); } }} aria-label="Image URL" /><button type="button" className="pc-button pc-primary" onClick={addByUrl}>Add</button><button type="button" className="pc-button pc-secondary" onClick={() => { setShowUrlEntry(false); setUrl(""); }}>Cancel</button></div>}
        <button type="button" className="pc-button pc-secondary pc-danger" onClick={() => { setRemovedImageIds((current) => [...new Set([...current, ...draft.images.map((image) => image.id).filter(Boolean)])]); update({ ...draft, images: [] }); }} disabled={!draft.images.length}>Clear All</button>
      </div>
    </section>
    <ConfigFooter onBack={onBack} onSave={save} message={message} />
  </section>;
}
