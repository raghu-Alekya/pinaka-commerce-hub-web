import { useEffect, useState } from "react";
import { uploadStoreMedia } from "../../../api/media";
import ImageSourcePicker from "../../../components/ImageSourcePicker";
import { ConfigFooter, ConfigHeader, ConfigSwitch, useConfigState, usePosSettings, useSaveAction } from "../shared";
import { posImageUrl } from "../storePosConfiguration";
import { getKioskPromotionalImages, saveKioskPromotionalImages } from "../../../api/kioskimages";

const CONFIG_NAME = "kioskPromotionalImages";
const GROUPS = [
  { key: "portrait", title: "Portrait Promotions", description: "Images shown in the portrait promotion area." },
  { key: "fullScreen", title: "Full-Screen Promotions", description: "Images shown as full-screen kiosk promotions." },
  { key: "banner", title: "Banner Promotions", description: "Images shown in the restaurant kiosk banner area." },
];
const EMPTY = { enabled: true, portrait: [], fullScreen: [], banner: [] };
const isImageFile = (file) => ["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type);

function normalize(value) {
  const source = value?.[CONFIG_NAME] || value || {};
  const images = (key) => Array.isArray(source[key]) ? source[key].map((item) => typeof item === "string" ? { url: item, name: "" } : ({ url: item?.url || item?.image || "", name: item?.name || item?.imageName || "", id: item?.id })).filter((item) => item.url) : [];
  return { enabled: source.enabled !== false, portrait: images("portrait"), fullScreen: images("fullScreen"), banner: images("banner") };
}

export function KioskImages({ onBack }) {
  const settings = usePosSettings();
  const [draft, setDraft] = useConfigState(CONFIG_NAME, EMPTY);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const update = (next) => { setDraft(next); setError(""); setMessage(""); };

  useEffect(() => {
    if (!settings.storeId) return undefined;
    let active = true;
    getKioskPromotionalImages(settings.merchantId, settings.storeId).then((record) => {
      if (!active || !record || typeof record !== "object") return;
      const loaded = normalize(record);
      setDraft(loaded);
      settings.session.saved[CONFIG_NAME] = loaded;
      settings.session.baseline[CONFIG_NAME] = loaded;
      settings.session.draft[CONFIG_NAME] = loaded;
    }).catch((cause) => {
      if (active && cause?.status !== 404) setError(cause?.message || "Unable to load kiosk promotional images.");
    });
    return () => { active = false; };
  }, [settings.storeId]);

  const addFiles = (group, files) => {
    const selected = Array.from(files || []);
    if (!selected.length) return;
    const invalid = selected.find((file) => !isImageFile(file) || file.size > 20 * 1024 * 1024);
    if (invalid) { setError("Choose PNG, JPG, WEBP, or GIF images up to 20 MB each."); return; }
    Promise.all(selected.map((file) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ url: String(reader.result || ""), name: file.name, pendingFile: file });
      reader.onerror = () => reject(new Error(`Unable to read ${file.name}.`));
      reader.readAsDataURL(file);
    }))).then((items) => update({ ...draft, [group]: [...draft[group], ...items] })).catch((cause) => setError(cause.message));
  };

  const addLibraryImage = (group, item) => {
    if (!item?.url) return;
    update({ ...draft, [group]: [...draft[group], { url: item.url, name: item.title || item.file_name || item.original_name || "Promotional image" }] });
  };

  const save = useSaveAction(async () => {
    if (!settings.storeId) { setError("Open Kiosk Promotional Images from a store before saving."); return false; }
    setError("");
    try {
      const payload = { enabled: draft.enabled };
      for (const { key } of GROUPS) {
        payload[key] = await Promise.all(draft[key].map(async (item) => {
          if (item.pendingFile) {
            const media = await uploadStoreMedia(settings.storeId, item.pendingFile, {
              title: item.name || item.pendingFile.name,
              caption: `Kiosk ${key} promotion`,
              alt_text: item.name || item.pendingFile.name,
            });
            return { ...(item.id ? { id: item.id } : {}), url: media.url, name: media.file_name || media.original_name || item.name };
          }
          if (/^https?:\/\//i.test(item.url) || item.url.startsWith("/uploads/")) {
            return { ...(item.id ? { id: item.id } : {}), url: item.url, name: item.name || "" };
          }
          throw new Error("Remove an invalid image and add it again.");
        }));
      }
      const response = await saveKioskPromotionalImages(settings.merchantId, settings.storeId, payload);
      const saved = normalize(response || payload);
      update(saved);
      settings.session.saved[CONFIG_NAME] = saved;
      settings.session.baseline[CONFIG_NAME] = saved;
      settings.session.draft[CONFIG_NAME] = saved;
      setMessage("Kiosk promotional images saved.");
      return true;
    } catch (cause) {
      setError(cause?.message || "Unable to save kiosk promotional images.");
      return false;
    }
  });

  return <section className="pc-screen pc-promo-screen">
    <ConfigHeader icon="images" title="Kiosk Promotional Images" description="Manage the three promotion image groups used by restaurant kiosks." />
    {error && <p className="pc-error" role="alert">{error}</p>}
    <section className="pc-card">
      <h3>Kiosk Promotions</h3>
      <div className="pc-promo-enable"><span>Enable/Disable Images</span><div className="pc-promo-enable-control"><ConfigSwitch checked={draft.enabled} onChange={(enabled) => update({ ...draft, enabled })} /><small>Enable promotional images on this store's kiosk.</small></div></div>
    </section>
    {GROUPS.map(({ key, title, description }) => <section className="pc-card pc-spaced" key={key}>
      <h3>{title}</h3><p className="pc-muted">{description}</p>
      <div className="pc-promo-gallery">
        {draft[key].map((item, index) => <div className="pc-promo-item" key={`${item.url}-${index}`}>
          <div className="pc-promo-preview"><img src={posImageUrl(item.url)} alt={item.name || `${title} image ${index + 1}`} /></div>
          {item.name && <small className="pc-promo-name" title={item.name}>{item.name}</small>}
          <button type="button" className="pc-promo-remove" onClick={() => update({ ...draft, [key]: draft[key].filter((_, imageIndex) => imageIndex !== index) })}>Remove</button>
        </div>)}
        {!draft[key].length && <p className="pc-empty">No images added yet.</p>}
      </div>
      <div className="pc-promo-actions"><ImageSourcePicker storeId={settings.storeId} multiple accept="image/png,image/jpeg,image/webp,image/gif" triggerClassName="pc-button pc-primary" ariaLabel={`Choose ${title.toLowerCase()} source`} onLocalFiles={(files) => addFiles(key, files)} onMediaSelect={(item) => addLibraryImage(key, item)}><i className="bi bi-upload" aria-hidden="true" /> Upload / Select Images</ImageSourcePicker>
        <button type="button" className="pc-button pc-secondary pc-danger" onClick={() => update({ ...draft, [key]: [] })} disabled={!draft[key].length}>Clear All</button></div>
    </section>)}
    <ConfigFooter onBack={onBack} onSave={save} message={message} />
  </section>;
}
