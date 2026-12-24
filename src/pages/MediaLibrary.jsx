import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import DeleteConfirmationDialog from "../components/DeleteConfirmationDialog";
import FilterDropdown from "../components/FilterDropdown";
import { SearchBar } from "../components/FiltersBar";
import Pagination from "../components/Pagination";
import { PrimaryButton, SecondaryButton } from "../components/Buttons";
import { pendingStoreRead } from "../api/http";
import { storeMediaApi } from "../api/media";
import "../styles/media-library.css";

const mediaLabel = (item) => item?.title || item?.file_name || item?.fileName || "Untitled media";
const mediaDate = (item) => {
  const date = new Date(item?.created_at || item?.createdAt || "");
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};
const mediaUrl = (value) => {
  const url = String(value || "").trim();
  if (!url) return "";
  if (/^(?:https?:)?\/\//i.test(url) || /^(?:data|blob):/i.test(url)) return url;
  if (url.startsWith("/")) return url;
  if (/^uploads\//i.test(url)) return `/${url}`;
  return `/uploads/${url.replace(/^\/+/, "")}`;
};
const rowsFrom = (response) => response?.items || response?.data?.items || [];
const mediaPageLimit = 100;

export default function MediaLibrary({ storeId }) {
  const inputRef = useRef(null);
  const copyFeedbackTimer = useRef(null);
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [mediaType, setMediaType] = useState("");
  const [status, setStatus] = useState("active");
  const [month, setMonth] = useState("all");
  const [layout, setLayout] = useState("grid");
  const [selectionMode, setSelectionMode] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [notice, setNotice] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const [reload, setReload] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [permanentDelete, setPermanentDelete] = useState(false);

  const loadMedia = useCallback(async (isActive = () => true) => {
    if (!storeId) {
      setLoading(false);
      setItems([]);
      setError("Store ID is unavailable. Reopen this store and try again.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const allItems = [];
      const pageSignatures = new Set();
      let pageNumber = 1;
      while (true) {
        const params = { page: pageNumber, limit: mediaPageLimit, search, media_type: mediaType, status };
        const requestKey = `media-list:${storeId}:${JSON.stringify(params)}`;
        const response = await pendingStoreRead(requestKey, () => storeMediaApi.list(storeId, params));
        if (!isActive()) return;

        const pageItems = rowsFrom(response);
        const signature = pageItems
          .map((item) => String(item.id ?? item.media_id ?? item.mediaId ?? item.url ?? JSON.stringify(item)))
          .join("\u001f");
        if (signature && pageSignatures.has(signature)) {
          throw new Error("The media service returned a repeated page while loading the full list.");
        }
        if (signature) pageSignatures.add(signature);
        allItems.push(...pageItems);

        const pagination = response?.pagination ?? response?.data?.pagination ?? {};
        const reportedPages = Number(
          pagination.total_pages ?? pagination.totalPages ??
          response?.total_pages ?? response?.data?.total_pages ?? 0,
        );
        const reportedTotal = Number(
          response?.total ?? response?.data?.total ??
          pagination.total ?? pagination.total_records ?? 0,
        );
        if (reportedPages > 0 && pageNumber >= reportedPages) break;
        if (reportedTotal > 0 && allItems.length >= reportedTotal) break;
        if (!pageItems.length) break;
        if (reportedPages <= 0 && reportedTotal <= 0 && pageItems.length < mediaPageLimit) break;
        pageNumber += 1;
      }

      setItems(allItems);
      setSelected(new Set());
    } catch (failure) {
      if (isActive() && failure?.name !== "AbortError") setError(failure?.message || "Unable to load the media library.");
    } finally {
      if (isActive()) setLoading(false);
    }
  }, [mediaType, search, status, storeId]);

  useEffect(() => {
    let active = true;
    loadMedia(() => active);
    return () => { active = false; };
  }, [loadMedia, reload]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setSearch(query.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => () => window.clearTimeout(copyFeedbackTimer.current), []);

  const months = useMemo(() => [...new Set(items.map((item) => {
    const date = new Date(item.created_at || item.createdAt || "");
    return Number.isNaN(date.getTime()) ? "" : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  }).filter(Boolean))], [items]);
  const visibleItems = useMemo(() => items.filter((item) => {
    if (month === "all") return true;
    const date = new Date(item.created_at || item.createdAt || "");
    return !Number.isNaN(date.getTime()) && `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}` === month;
  }), [items, month]);
  const totalPages = Math.max(1, Math.ceil(visibleItems.length / pageSize));
  const pageItems = useMemo(
    () => visibleItems.slice((page - 1) * pageSize, page * pageSize),
    [visibleItems, page, pageSize],
  );
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);
  const toggleItem = (id) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(String(id))) next.delete(String(id)); else next.add(String(id));
    return next;
  });

  const uploadFiles = async (files) => {
    if (!files.length) return;
    let uploadedCount = 0;
    setBusy(true);
    setUploading(true);
    setError("");
    setUploadError("");
    setNotice("");
    try {
      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) throw new Error(`${file.name} is larger than the 25 MB upload limit.`);
        await storeMediaApi.upload(storeId, file);
        uploadedCount += 1;
      }
      setNotice(`${files.length} file${files.length === 1 ? "" : "s"} uploaded successfully.`);
      setPage(1);
      setStatus("active");
      setReload((value) => value + 1);
    } catch (failure) {
      setUploadError(failure?.message || "Unable to upload media.");
      if (uploadedCount > 0) setReload((value) => value + 1);
    } finally {
      setBusy(false);
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const copyMediaLink = async (event, item) => {
    event.preventDefault();
    event.stopPropagation();
    const path = mediaUrl(item.url);
    if (!path) {
      setError("This media item does not have a file link.");
      return;
    }
    const link = new URL(path, window.location.origin).href;
    const fallbackCopy = () => {
        const field = document.createElement("textarea");
        field.value = link;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        let copied = false;
        try { copied = document.execCommand("copy"); }
        finally { field.remove(); }
        return copied;
    };
    try {
      let copied = false;
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(link);
          copied = true;
        } catch {
          copied = fallbackCopy();
        }
      } else {
        copied = fallbackCopy();
      }
      if (!copied) throw new Error("Clipboard access is unavailable.");
      setError("");
      setNotice("Link copied to clipboard.");
      setCopiedId(String(item.id));
      window.clearTimeout(copyFeedbackTimer.current);
      copyFeedbackTimer.current = window.setTimeout(() => setCopiedId(""), 1800);
    } catch (failure) {
      setError(failure?.message || "Could not copy this media link.");
    }
  };

  const downloadMedia = (event, item) => {
    event.preventDefault();
    event.stopPropagation();
    const path = mediaUrl(item.url);
    if (!path) {
      setError("This media item does not have a file link.");
      return;
    }
    const link = document.createElement("a");
    link.href = new URL(path, window.location.origin).href;
    link.download = item.file_name || item.fileName || mediaLabel(item);
    link.rel = "noreferrer";
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const runDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError("");
    try {
      if (permanentDelete) await storeMediaApi.deletePermanently(storeId, deleteTarget.id);
      else await storeMediaApi.trash(storeId, deleteTarget.id);
      setDeleteTarget(null);
      setSelected(new Set());
      setSelectionMode(false);
      setNotice(permanentDelete ? "Media permanently deleted." : "Media moved to trash.");
      setReload((value) => value + 1);
    } catch (failure) {
      setError(failure?.message || "Unable to update this media item.");
    } finally {
      setBusy(false);
    }
  };

  const restore = async (item) => {
    setBusy(true);
    setError("");
    try {
      await storeMediaApi.restore(storeId, item.id);
      setNotice("Media restored.");
      setReload((value) => value + 1);
    } catch (failure) {
      setError(failure?.message || "Unable to restore this media item.");
    } finally {
      setBusy(false);
    }
  };

  const bulkAction = async (action) => {
    if (!selected.size) return;
    setBusy(true);
    setError("");
    try {
      await Promise.all([...selected].map((id) => action === "restore"
        ? storeMediaApi.restore(storeId, id)
        : action === "permanent"
          ? storeMediaApi.deletePermanently(storeId, id)
          : storeMediaApi.trash(storeId, id)));
      setSelected(new Set());
      setSelectionMode(false);
      setNotice(`${selected.size} item${selected.size === 1 ? "" : "s"} updated.`);
      setReload((value) => value + 1);
    } catch (failure) {
      setError(failure?.message || "Some selected items could not be updated.");
      setReload((value) => value + 1);
    } finally {
      setBusy(false);
    }
  };

  return <section className="media-library" aria-label="Store media library">
    <header className="media-library-heading">
      <div><h2>Media Library</h2><p>Browse and manage files connected to this store.</p></div>
      <div className="media-header-actions">
        {selected.size > 0 && <>
          <span className="media-selected-count" aria-live="polite">{selected.size} selected</span>
          <button type="button" className="media-header-trash-button" aria-label={status === "trash" ? "Delete selected media permanently" : "Move selected media to trash"} title={status === "trash" ? "Delete permanently" : "Move to trash"} onClick={() => {
            if (status === "trash") {
              setPermanentDelete(true);
              setDeleteTarget({ id: [...selected], title: `${selected.size} selected items` });
            } else if (selected.size === 1) {
              const item = visibleItems.find((media) => String(media.id) === [...selected][0]);
              if (item) {
                setPermanentDelete(false);
                setDeleteTarget(item);
              }
            } else {
              bulkAction("trash");
            }
          }} disabled={busy}>
            <i className="bi bi-trash3" aria-hidden="true" />
          </button>
        </>}
        <SecondaryButton aria-pressed={selectionMode} onClick={() => { setSelectionMode((current) => !current); setSelected(new Set()); }} disabled={!visibleItems.length || busy}>{selectionMode ? "Cancel selection" : "Bulk select"}</SecondaryButton>
        <PrimaryButton onClick={() => inputRef.current?.click()} disabled={busy}>
        <i className={`bi ${busy ? "bi-arrow-repeat" : "bi-upload"}`} aria-hidden="true" /> {uploading ? "Uploading…" : busy ? "Working…" : "Add Media File"}
        </PrimaryButton>
      </div>
      <input ref={inputRef} type="file" accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt" multiple hidden onChange={(event) => uploadFiles(Array.from(event.target.files || []))} />
    </header>

    {error && <div className="media-library-error" role="alert"><span>{error}</span><button type="button" onClick={() => setReload((value) => value + 1)}>Retry</button></div>}
    {uploadError && <div className="media-library-error" role="alert"><span>{uploadError}</span><button type="button" onClick={() => setUploadError("")}>Dismiss</button></div>}
    {notice && <div className="media-library-success" role="status">{notice}</div>}

    <div className="media-toolbar">
        <SearchBar className="media-search" value={query} onChange={setQuery} placeholder="Search media..." ariaLabel="Search media" inputType="search" />
        <FilterDropdown aria-label="Filter by type" value={mediaType} onChange={(event) => { setPage(1); setMediaType(event.target.value); }}><option value="">All media items</option><option value="image">Images</option><option value="video">Videos</option><option value="audio">Audio</option><option value="document">Documents</option></FilterDropdown>
        <FilterDropdown aria-label="Filter by date" value={month} onChange={(event) => { setMonth(event.target.value); setPage(1); }}><option value="all">All dates</option>{months.map((value) => <option key={value} value={value}>{new Date(`${value}-01T00:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" })}</option>)}</FilterDropdown>
        <FilterDropdown aria-label="Media status" value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); setSelected(new Set()); }}><option value="active">Library</option><option value="trash">Trash</option><option value="all">All statuses</option></FilterDropdown>
        <div className="media-view-toggle" aria-label="Media layout">
          <button type="button" aria-label="List view" aria-pressed={layout === "list"} onClick={() => setLayout("list")}><i className="bi bi-list-ul" /></button>
          <button type="button" aria-label="Grid view" aria-pressed={layout === "grid"} onClick={() => setLayout("grid")}><i className="bi bi-grid-3x3-gap" /></button>
        </div>

    </div>
    {selectionMode && selected.size > 0 && <div className="media-selection-actions">
      {status === "trash" && <button type="button" onClick={() => bulkAction("restore")} disabled={busy}>Restore selected</button>}
    </div>}

    {loading ? <div className="media-library-empty" role="status">Loading media…</div> : visibleItems.length === 0 ? (
      <div className="media-library-empty">{search || month !== "all" ? "No media matches these filters." : status === "trash" ? "Trash is empty." : "No media files found for this store."}</div>
    ) : <div className={`media-items ${layout} ${selectionMode || selected.size ? "selectable" : ""}`}>
      {pageItems.map((item) => <article className={`media-item ${selected.has(String(item.id)) ? "selected" : ""}`} key={item.id}>
        <button type="button" className="media-item-select" onClick={() => toggleItem(item.id)} aria-label={`Select ${mediaLabel(item)}`} aria-pressed={selected.has(String(item.id))}>
          <span className="media-item-preview">{item.mime_type?.startsWith("image/") ? <img src={mediaUrl(item.url)} alt={item.alt_text || mediaLabel(item)} loading="lazy" /> : <span className="media-file-icon"><i className={`bi ${item.media_type === "video" ? "bi-camera-video" : item.media_type === "audio" ? "bi-music-note-beamed" : "bi-file-earmark"}`} /></span>}
            <span className="media-item-check"><i className={`bi ${selected.has(String(item.id)) ? "bi-check-circle-fill" : "bi-circle"}`} /></span>
          </span>
          <span className="media-item-caption"><strong>{mediaLabel(item)}</strong><small>{mediaDate(item)}{item.file_size ? ` · ${(Number(item.file_size) / 1024).toFixed(0)} KB` : ""}</small></span>
        </button>
        <div className="media-item-actions">
          <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => copyMediaLink(event, item)} disabled={busy || !item.url}>{copiedId === String(item.id) ? "Copied!" : <><i className="bi bi-link-45deg" aria-hidden="true" /> Copy link</>}</button>
          <button type="button" className="icon-only" aria-label={`Download ${mediaLabel(item)}`} title="Download" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => downloadMedia(event, item)} disabled={busy || !item.url}><i className="bi bi-download" aria-hidden="true" /></button>
          {(status === "trash" || item.deleted_at) && <><button type="button" onClick={() => restore(item)} disabled={busy}>Restore</button><button type="button" className="danger" onClick={() => { setPermanentDelete(true); setDeleteTarget(item); }} disabled={busy}>Delete permanently</button></>}
        </div>
      </article>)}
    </div>}

    {!loading && <Pagination
      currentPage={page}
      totalPages={totalPages}
      totalItems={visibleItems.length}
      pageSize={pageSize}
      onPageChange={setPage}
      onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
      itemLabel="media items"
      showWhenEmpty
    />}

    <DeleteConfirmationDialog
      isOpen={Boolean(deleteTarget)}
      title={permanentDelete ? "Delete media permanently?" : "Move media to trash?"}
      message={permanentDelete ? `“${deleteTarget?.title || mediaLabel(deleteTarget || {})}” will be permanently removed.` : `“${mediaLabel(deleteTarget || {})}” can be restored from the trash.`}
      confirmLabel={permanentDelete ? "Delete permanently" : "Move to trash"}
      busy={busy}
      busyLabel={permanentDelete ? "Deleting…" : "Moving…"}
      onCancel={() => { if (!busy) setDeleteTarget(null); }}
      onConfirm={deleteTarget && Array.isArray(deleteTarget.id) ? async () => {
        setBusy(true); setError("");
        try {
          await Promise.all(deleteTarget.id.map((id) => storeMediaApi.deletePermanently(storeId, id)));
          setDeleteTarget(null); setSelected(new Set()); setSelectionMode(false); setNotice("Selected media permanently deleted."); setReload((value) => value + 1);
        } catch (failure) { setError(failure?.message || "Unable to delete selected media."); setReload((value) => value + 1); }
        finally { setBusy(false); }
      } : runDelete}
    />
  </section>;
}
