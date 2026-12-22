import { useEffect, useRef, useState } from "react";
import { storeMediaApi } from "../api/media";
import { PrimaryButton, SecondaryButton } from "./Buttons";
import "../styles/image-source-picker.css";

const PAGE_SIZE = 10;

function mediaUrl(value) {
  const url = String(value || "").trim();
  if (!url || /^(?:https?:)?\/\//i.test(url) || /^(?:data|blob):/i.test(url) || url.startsWith("/")) return url;
  return `/uploads/${url.replace(/^\/+/, "")}`;
}

export default function ImageSourcePicker({
  storeId,
  accept = "image/*",
  multiple = false,
  disabled = false,
  triggerClassName = "image-source-picker-trigger",
  triggerVariant = "primary",
  children = "Choose file",
  ariaLabel = "Choose image source",
  mediaUnavailableMessage = "Assign this item to a store before choosing an image from its Media Library.",
  onLocalFiles,
  onMediaSelect,
}) {
  const input = useRef(null);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!mediaOpen) return undefined;
    if (!storeId) {
      setLoading(false);
      setItems([]);
      setError(mediaUnavailableMessage);
      return undefined;
    }
    let active = true;
    setLoading(true);
    setError("");
    const timer = window.setTimeout(async () => {
      try {
        const response = await storeMediaApi.list(storeId, { page, limit: PAGE_SIZE, search, media_type: "image", status: "active" });
        if (!active) return;
        const rows = response?.items || response?.data?.items || [];
        setItems(rows.filter((item) => item?.mime_type?.startsWith("image/") || item?.media_type === "image"));
        const pagination = response?.pagination || response?.data?.pagination || response?.meta || response?.data?.meta || {};
        const count = Number(response?.total ?? response?.data?.total ?? pagination.total ?? pagination.total_records ?? pagination.totalRecords ?? 0);
        const pages = Number(pagination.total_pages ?? pagination.totalPages ?? pagination.pages ?? 0) || Math.max(1, Math.ceil(count / PAGE_SIZE));
        setTotal(count);
        setTotalPages(pages);
      } catch (failure) {
        if (active) setError(failure?.message || "Unable to load store images.");
      } finally {
        if (active) setLoading(false);
      }
    }, 180);
    return () => { active = false; window.clearTimeout(timer); };
  }, [mediaOpen, mediaUnavailableMessage, page, search, storeId]);

  const chooseMedia = (item) => {
    onMediaSelect?.(item);
    setMediaOpen(false);
  };

  const TriggerButton = triggerVariant === "secondary" ? SecondaryButton : PrimaryButton;

  return <>
    <TriggerButton className={triggerClassName} aria-label={ariaLabel} disabled={disabled} onClick={() => setSourceOpen(true)}>{children}</TriggerButton>
    <input ref={input} className="image-source-picker-input" type="file" accept={accept} multiple={multiple} aria-hidden="true" tabIndex={-1} onChange={(event) => { const files = Array.from(event.target.files || []); event.target.value = ""; if (files.length) onLocalFiles?.(files); }} />
    {sourceOpen && <div className="image-source-picker-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSourceOpen(false); }}><section className="image-source-picker-modal" role="dialog" aria-modal="true" aria-labelledby="image-source-picker-title"><header className="image-source-picker-heading"><div><h2 id="image-source-picker-title">Choose image source</h2><p>Where would you like to choose the image from?</p></div><button type="button" aria-label="Close image source chooser" onClick={() => setSourceOpen(false)}>×</button></header><div className="image-source-picker-options"><button type="button" onClick={() => { setSourceOpen(false); input.current?.click(); }}><i className="bi bi-laptop" aria-hidden="true"/><span><strong>Local computer</strong><small>Choose an image from your device</small></span><i className="bi bi-chevron-right" aria-hidden="true"/></button><button type="button" onClick={() => { setPage(1); setSearch(""); setError(""); setMediaOpen(true); setSourceOpen(false); }}><i className="bi bi-images" aria-hidden="true"/><span><strong>Media library</strong><small>Choose an image already uploaded to this store</small></span><i className="bi bi-chevron-right" aria-hidden="true"/></button></div></section></div>}
    {mediaOpen && <div className="image-source-picker-overlay image-source-picker-media-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setMediaOpen(false); }}><section className="image-source-picker-modal image-source-picker-media-modal" role="dialog" aria-modal="true" aria-labelledby="image-source-picker-media-title"><header className="image-source-picker-heading"><div><h2 id="image-source-picker-media-title">Choose an image</h2><p>Select an image already stored in this store’s media library.</p></div><button type="button" aria-label="Close media picker" onClick={() => setMediaOpen(false)}>×</button></header><div className="image-source-picker-media-content"><input type="search" aria-label="Search media library" placeholder="Search images" value={search} onChange={(event) => { setPage(1); setSearch(event.target.value); }}/>{error && <p className="image-source-picker-error" role="alert">{error}</p>}{loading ? <p className="image-source-picker-empty" role="status">Loading images…</p> : items.length ? <div className="image-source-picker-grid">{items.map((item) => <button type="button" key={item.id || item.url} onClick={() => chooseMedia(item)}><img src={mediaUrl(item.url)} alt={item.alt_text || item.title || item.file_name || ""} loading="lazy"/><span>{item.title || item.file_name || item.original_name || "Untitled image"}</span></button>)}</div> : !error && <p className="image-source-picker-empty">No images found in this store’s media library.</p>}<footer className="image-source-picker-pagination"><button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={loading || page <= 1}>Previous</button><span>Page {page} of {totalPages} · {total} images</span><button type="button" onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={loading || page >= totalPages}>Next</button></footer></div></section></div>}
  </>;
}
