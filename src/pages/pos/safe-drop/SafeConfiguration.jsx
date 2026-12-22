import { useEffect, useRef, useState } from "react";
import MoneyInput from "../../../components/MoneyInput";
import { ApiError } from "../../../api/http";
import { storeMediaApi } from "../../../api/media";
import ListActions from "../../../components/ListActions";
import { PrimaryButton } from "../../../components/Buttons";
import {
  ConfigBadge, ConfigField, ConfigFooter, ConfigHeader, ConfigSwitch,
  DenominationRow, SettingInput,
  newRecordId, normalized, serverTaxClassId, useConfigEditor, useConfigState, usePosSettings, useSaveAction, validMoney,
} from "../shared";
import {
    getPosSafeDrop,
    createPosSafeDrop,
    syncSafeDropFeatureEnabled,
    updatePosSafeDrop,
} from "./api";
import { isStoredPosImage, loadStorePosConfiguration, posImageUrl, storedPosImagePath } from "../storePosConfiguration";

const MEDIA_PAGE_SIZE = 10;

const imageMimeType = (file) => {
    if (!file) return false;
    const mimeType = String(file.type || "").toLowerCase();
    const extension = String(file.name || "").split(".").pop().toLowerCase();
    if (["image/png", "image/jpeg", "image/webp"].includes(mimeType)) return mimeType;
    return ({ png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" })[extension] || "";
};

const isSupportedImageFile = (file) => Boolean(imageMimeType(file));

const readImageData = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
        if (typeof reader.result !== "string") {
            reject(new Error("The image could not be read. Please try again."));
            return;
        }
        const mimeType = imageMimeType(file);
        resolve(reader.result.replace(/^data:[^;,]+;base64,/i, `data:${mimeType};base64,`));
    };
    reader.onerror = () => reject(new Error("The image could not be read. Please try again."));
    reader.readAsDataURL(file);
});

export function SafeConfiguration({ value, onSave, onBack }) {
    const settings = usePosSettings();
    const savedId = useRef(null);
    const chooserScrollPositions = useRef(null);
    const imageInputRefs = useRef(new Map());
    const currency = settings.currency;
    
    const [draft, setDraft] = useConfigState("draft", () => ({ ...value, tubes: value.tubes.map((row) => ({ ...row })), drops: value.drops.map((row) => ({ ...row })) }));
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [uploads, setUploads] = useState(0);
    const [unavailableDrops, setUnavailableDrops] = useState(new Set());
    const [imageSourceRowId, setImageSourceRowId] = useState(null);
    const [mediaPickerRowId, setMediaPickerRowId] = useState(null);
    const [mediaItems, setMediaItems] = useState([]);
    const [mediaSearch, setMediaSearch] = useState("");
    const [mediaLoading, setMediaLoading] = useState(false);
    const [mediaError, setMediaError] = useState("");
    const [mediaPage, setMediaPage] = useState(1);
    const [mediaTotal, setMediaTotal] = useState(0);
    const [mediaTotalPages, setMediaTotalPages] = useState(1);
    const update = (field, next) => { setDraft((current) => ({ ...current, [field]: next })); setMessage(""); setError(""); };
    const updateRow = (list, id, patch) => {
        setDraft((current) => ({ ...current, [list]: current[list].map((row) => row.id === id ? { ...row, ...patch } : row) })); setMessage("");
    };
    const upload = (id, file) => {
        if (!file) return;
        if (!isSupportedImageFile(file) || file.size > 2 * 1024 * 1024) {
            setError("Select a PNG, JPG or WEBP image smaller than 2 MB."); return;
        }
        setUploads((count) => count + 1); setError("");
        readImageData(file)
            .then((image) => {
                updateRow("drops", id, { image, imageName: file.name, file: null });
                setUnavailableDrops((current) => { const next = new Set(current); next.delete(id); return next; });
                setError("");
            })
            .catch((failure) => setError(failure?.message || "The image could not be read. Please try again."))
            .finally(() => setUploads((count) => Math.max(0, count - 1)));
    };
    const rememberChooserScroll = () => {
        chooserScrollPositions.current = {
            window: { x: window.scrollX, y: window.scrollY },
            elements: [...document.querySelectorAll("*")]
                .filter((element) => element.scrollHeight > element.clientHeight + 1 && getComputedStyle(element).overflowY !== "visible")
                .map((element) => [element, element.scrollLeft, element.scrollTop]),
        };
    };
    const restoreChooserScroll = () => {
        const positions = chooserScrollPositions.current;
        if (!positions) return;
        const restore = () => {
            window.scrollTo(positions.window.x, positions.window.y);
            positions.elements.forEach(([element, left, top]) => {
                if (element.isConnected) { element.scrollLeft = left; element.scrollTop = top; }
            });
        };
        restore();
        requestAnimationFrame(() => requestAnimationFrame(restore));
    };
    useEffect(() => {
        if (!mediaPickerRowId || !settings.storeId) return undefined;
        let active = true;
        setMediaLoading(true);
        setMediaError("");
        const timer = window.setTimeout(async () => {
            try {
                const response = await storeMediaApi.list(settings.storeId, { page: mediaPage, limit: MEDIA_PAGE_SIZE, search: mediaSearch, media_type: "image", status: "active" });
                if (!active) return;
                const rows = response?.items || response?.data?.items || [];
                setMediaItems(rows.filter((item) => item?.mime_type?.startsWith("image/") || item?.media_type === "image"));
                const pagination = response?.pagination || response?.data?.pagination || response?.meta || response?.data?.meta || {};
                const total = Number(response?.total ?? response?.data?.total ?? pagination.total ?? pagination.total_records ?? pagination.totalRecords ?? 0);
                const totalPages = Number(pagination.total_pages ?? pagination.totalPages ?? pagination.pages ?? 0) || Math.max(1, Math.ceil(total / MEDIA_PAGE_SIZE));
                setMediaTotal(total);
                setMediaTotalPages(totalPages);
            } catch (failure) {
                if (active) setMediaError(failure?.message || "Unable to load store images.");
            } finally {
                if (active) setMediaLoading(false);
            }
        }, 180);
        return () => { active = false; window.clearTimeout(timer); };
    }, [mediaPickerRowId, mediaPage, mediaSearch, settings.storeId]);
    const chooseLibraryImage = (item) => {
        const image = storedPosImagePath(item?.url);
        const rowId = mediaPickerRowId;
        if (!image || !rowId) return;
        updateRow("drops", rowId, { image, imageName: item.title || item.file_name || item.original_name || "Denomination image", file: null });
        setUnavailableDrops((current) => { const next = new Set(current); next.delete(rowId); return next; });
        setMediaPickerRowId(null);
        setMediaError("");
    };
    const moneyOrNull = (amount) => validMoney(amount) ? Number(amount) : null;
    const safeDropPayload = (source) => ({
        enabled: source.enabled,
        primarySafe: source.primarySafe.trim(),
        dropEnabled: Boolean(source.enabled && source.dropEnabled),
        threshold: moneyOrNull(source.threshold),
        minimum: moneyOrNull(source.minimum),
        maximum: moneyOrNull(source.maximum),
        managerApproval: source.managerApproval,
        cashierInitiated: source.cashierInitiated,
        reasonRequired: source.reasonRequired,
        tubeSize: source.tubeSize === "" ? null : Number(source.tubeSize),
        tubes: source.tubes.map((row) => ({
            ...(typeof row.id === "string" && serverTaxClassId.test(row.id) ? { id: row.id } : {}),
            amount: Number(row.amount),
            quantity: Number(row.quantity),
        })),
        drops: source.drops.map((row) => ({
                ...(typeof row.id === "string" && serverTaxClassId.test(row.id) ? { id: row.id } : {}),
                amount: Number(row.amount),
                imageName: row.imageName || "denomination",
                image: row.image,
            })),
    });
    const applySafeDrop = (record, safeEnabledOverride, safeDropEnabledOverride) => {
        const enabled = typeof safeEnabledOverride === "boolean" ? safeEnabledOverride : Boolean(record.enabled);
        const dropEnabled = enabled && (typeof safeDropEnabledOverride === "boolean"
            ? safeDropEnabledOverride
            : typeof record.dropEnabled === "boolean" ? record.dropEnabled : Boolean(record.enabled));
        const next = {
            enabled,
            primarySafe: record.primarySafe || "",
            dropEnabled,
            threshold: record.threshold === null || record.threshold === undefined ? "" : String(record.threshold),
            minimum: record.minimum === null || record.minimum === undefined ? "" : String(record.minimum),
            maximum: record.maximum === null || record.maximum === undefined ? "" : String(record.maximum),
            managerApproval: Boolean(record.managerApproval),
            cashierInitiated: Boolean(record.cashierInitiated),
            reasonRequired: Boolean(record.reasonRequired),
            tubeSize: record.tubeSize === null || record.tubeSize === undefined ? "" : String(record.tubeSize),
            tubes: (record.tubes || []).map((row) => ({
                id: row.id,
                amount: String(row.amount),
                quantity: String(row.quantity),
            })),
            drops: (record.drops || []).map((row) => ({
                id: row.id,
                amount: String(row.amount),
                image: row.image || row.imageUrl || row.imageData,
                imageName: row.imageName,
            })),
        };
        savedId.current = record.id;
        setUnavailableDrops(new Set());
        setDraft(next);
        onSave(next);
        settings.session.baseline = { ...settings.session.draft };
    };
    useEffect(() => {
        if (!settings.storeId) return undefined;
        let active = true;
        Promise.allSettled([
            getPosSafeDrop(settings.storeId),
            loadStorePosConfiguration(settings.storeId, "functionality_settings"),
        ]).then(([safeResult, functionalityResult]) => {
            if (!active) return;
            const safeRecord = safeResult.status === "fulfilled" ? safeResult.value : null;
            const functionalityRecord = functionalityResult.status === "fulfilled" ? functionalityResult.value : null;
            if (safeResult.status === "rejected" && !(safeResult.reason instanceof ApiError && safeResult.reason.status === 404)) {
                setError(safeResult.reason?.message || "Unable to load safe and safe drop settings.");
            }
            if (functionalityResult.status === "rejected" && !(functionalityResult.reason instanceof ApiError && functionalityResult.reason.status === 404)) {
                setError(functionalityResult.reason?.message || "Unable to load functionality settings.");
            }
            const functionalityFeatures = functionalityRecord?.features || {};
            const legacyEnabled = typeof functionalityFeatures.safeAndSafeDrop === "boolean"
                ? functionalityFeatures.safeAndSafeDrop
                : undefined;
            const safeEnabledOverride = typeof functionalityFeatures.safe === "boolean"
                ? functionalityFeatures.safe
                : legacyEnabled;
            const safeDropEnabledOverride = typeof functionalityFeatures.safeDrop === "boolean"
                ? functionalityFeatures.safeDrop
                : legacyEnabled;
            if (safeRecord?.id) {
                applySafeDrop(safeRecord, safeEnabledOverride, safeDropEnabledOverride);
            } else if (safeEnabledOverride !== undefined || safeDropEnabledOverride !== undefined) {
                const enabled = Boolean(safeEnabledOverride || safeDropEnabledOverride);
                const next = { ...settings.session.draft, enabled, dropEnabled: enabled && Boolean(safeDropEnabledOverride) };
                setDraft(next);
                onSave(next);
                settings.session.baseline = { ...settings.session.draft };
            }
        });
        return () => { active = false; };
    }, [settings.storeId]);
    const save = useSaveAction(async () => {
        if (!settings.storeId) {
            setError("Open Safe & Safe Drop from a store before saving.");
            return false;
        }
        if (draft.enabled && !draft.tubes.length) {
            setError("Please assign at least one denomination for Safe. Tube denomination is required.");
            return false;
        }
        if (draft.enabled && draft.dropEnabled && !draft.drops.length) {
            setError("Please assign at least one denomination for Safe Drop.");
            return false;
        }
        if (draft.enabled && !draft.primarySafe.trim()) { setError("Enter a primary safe."); return; }
        if (draft.enabled && draft.dropEnabled && (![draft.threshold, draft.minimum, draft.maximum].every((amount) => validMoney(amount)) || Number(draft.minimum) > Number(draft.maximum))) {
            setError("Enter positive drop amounts with up to two decimal places. Minimum drop must not exceed maximum drop."); return;
        }
        if (draft.tubeSize && (!Number.isSafeInteger(Number(draft.tubeSize)) || Number(draft.tubeSize) <= 0)) { setError("Tube size must be a positive whole number."); return; }
        if (draft.tubes.some((row) => !validMoney(row.amount) || !Number.isSafeInteger(Number(row.quantity)) || Number(row.quantity) <= 0)) { setError("Every tube needs a positive amount and a positive whole-number quantity."); return; }
        const hasIcon = (row) => isStoredPosImage(row.image) || (typeof row.image === "string" && /^data:image\/(png|jpeg|webp);base64,/i.test(row.image));
        if (draft.drops.some((row) => !validMoney(row.amount) || !hasIcon(row))) { setError("Every safe-drop denomination needs a positive amount and a PNG, JPG, or WEBP image."); return; }
        if (unavailableDrops.size) { setError("Some safe-drop images are unavailable in this store. Select and upload a replacement for each unavailable image before saving."); return; }
        if ([draft.tubes, draft.drops].some((list) => new Set(list.map((row) => Number(row.amount))).size !== list.length)) { setError("Denomination amounts must be unique within each list."); return; }
        if (uploads > 0) { setError("Please wait for the image upload to finish."); return false; }
        const next = { ...draft, primarySafe: draft.primarySafe.trim(), dropEnabled: Boolean(draft.enabled && draft.dropEnabled) };
        const payload = safeDropPayload(next);
        if (new Blob([JSON.stringify(payload)]).size > 18 * 1024 * 1024) {
            setError("The combined denomination images are too large. Please use smaller images or fewer denominations.");
            return false;
        }
        const record = savedId.current
            ? await updatePosSafeDrop(settings.storeId, payload)
            : await createPosSafeDrop(settings.storeId, payload);
        await syncSafeDropFeatureEnabled(settings.storeId, next.enabled, next.dropEnabled);
        applySafeDrop(record);
        setError("");
        setMessage("Changes are saved.");
        return true;
    });
    const moneyField = (label, field) => <ConfigField label={`${label} (${currency})`}><MoneyInput min="0.01" step="0.01" value={draft[field]} onChange={(e) => update(field, e.target.value)} /></ConfigField>;
    return <section className="pc-screen">
        <ConfigHeader icon="safe" title="Safe & Safe Drop" description="Manage your safe, drop rules and cash-handling denominations." />
        <div className="pc-safe-grid">
            <section className="pc-card"><h3>Safe Management</h3><ConfigSwitch label="Safe Enabled" checked={draft.enabled} onChange={(next) => { setDraft((current) => ({ ...current, enabled: next, dropEnabled: next ? current.dropEnabled : false })); setMessage(""); }} />
                <fieldset disabled={!draft.enabled}><ConfigField label="Primary Safe"><input value={draft.primarySafe} placeholder="SAFE-01" onChange={(e) => update("primarySafe", e.target.value)} /></ConfigField></fieldset>
                <ConfigField label="Currency"><select value={currency} disabled aria-label="Store currency (managed in Currency & Taxes)"><option value={currency}>{currency}</option></select></ConfigField>
            </section>
            <section className="pc-card"><h3>Safe Drop</h3><ConfigSwitch label="Safe Drop Enabled" checked={draft.dropEnabled} disabled={!draft.enabled} onChange={(next) => update("dropEnabled", next)} />
                <fieldset disabled={!draft.enabled || !draft.dropEnabled}>{moneyField("Trigger Threshold", "threshold")}{moneyField("Minimum Drop", "minimum")}{moneyField("Maximum Drop", "maximum")}</fieldset>
            </section>
            <section className="pc-card"><h3>Approval & Permissions</h3><fieldset disabled={!draft.enabled || !draft.dropEnabled}>
                <ConfigSwitch label="Manager Approval Required" checked={draft.managerApproval} onChange={(next) => update("managerApproval", next)} />
                <ConfigSwitch label="Cashier Can Initiate" checked={draft.cashierInitiated} onChange={(next) => update("cashierInitiated", next)} />
                <ConfigSwitch label="Reason Required" checked={draft.reasonRequired} onChange={(next) => update("reasonRequired", next)} />
            </fieldset><p className="pc-help">Drop controls are available when the safe and safe drop are enabled.</p></section>
        </div>
        <section className="pc-card pc-spaced"><h3>Tube Settings</h3><div className="pc-form-grid">
            <ConfigField label="Safe Drop Tube Size"><input type="number" min="1" step="1" value={draft.tubeSize} placeholder="Enter tube size" onChange={(e) => update("tubeSize", e.target.value)} /></ConfigField>
        </div></section>
        <section className="pc-card pc-spaced"><div className="pc-section-heading"><div><h3>Manage Tube Denominations</h3><p>Set the amount and quantity for each tube denomination.</p></div><PrimaryButton onClick={() => update("tubes", [...draft.tubes, { id: newRecordId(), amount: "", quantity: "" }])}><i className="bi bi-plus-lg" aria-hidden="true" /> Add Denomination</PrimaryButton></div>
            <div className="pc-table-wrap"><table className="pc-table"><caption className="pc-sr-only">Tube denominations</caption><thead><tr>{["Currency", "Amount", "Quantity", "Actions"].map((text) => <th key={text} scope="col">{text}</th>)}</tr></thead><tbody>{draft.tubes.map((row, index) => <tr key={row.id}><td>{currency}</td><td><MoneyInput aria-label={`Tube ${index + 1} amount`} min="0.01" step="0.01" value={row.amount} onChange={(e) => updateRow("tubes", row.id, { amount: e.target.value })} /></td><td><input aria-label={`Tube ${index + 1} quantity`} type="number" min="1" step="1" value={row.quantity} onChange={(e) => updateRow("tubes", row.id, { quantity: e.target.value })} /></td><td><ListActions onDelete={() => update("tubes", draft.tubes.filter((item) => item.id !== row.id))} deleteLabel={`Remove tube ${index + 1}`} /></td></tr>)}{!draft.tubes.length && <tr><td colSpan="4" className="pc-empty">No tube denominations added yet.</td></tr>}</tbody></table></div>
        </section>
        <section className="pc-card pc-spaced"><div className="pc-section-heading"><div><h3>Manage Safe Drop Denominations</h3><p>Add amounts and denomination images for safe drops.</p></div><PrimaryButton onClick={() => update("drops", [...draft.drops, { id: newRecordId(), amount: "", image: "", imageName: "" }])}><i className="bi bi-plus-lg" aria-hidden="true" /> Add Denomination</PrimaryButton></div>
            {!draft.drops.length && <p className="pc-empty">No safe-drop denominations added yet.</p>}
            {draft.drops.map((row, index) => <div className="pc-denomination" key={row.id}>
                <ConfigField label={`Amount (${currency})`}><MoneyInput min="0.01" step="0.01" value={row.amount} onChange={(e) => updateRow("drops", row.id, { amount: e.target.value })} /></ConfigField>
                <div className="pc-upload">
                    {row.image && <img src={posImageUrl(row.image)} alt={`Safe-drop denomination ${row.amount}`} onError={(event) => { event.currentTarget.alt = `Image unavailable; select a replacement for safe-drop denomination ${row.amount}`; setUnavailableDrops((current) => new Set(current).add(row.id)); }} onLoad={() => setUnavailableDrops((current) => { if (!current.has(row.id)) return current; const next = new Set(current); next.delete(row.id); return next; })} />}
                    <div className="pc-field">
                        <span>Denomination Image</span>
                        <div className="pc-image-file-control">
                            <input ref={(element) => { if (element) imageInputRefs.current.set(row.id, element); else imageInputRefs.current.delete(row.id); }} id={`safe-drop-image-${row.id}`} className="pc-image-file-input" type="file" aria-label={`Choose image for safe-drop denomination ${index + 1}`} disabled={uploads > 0} accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" onChange={(e) => { restoreChooserScroll(); upload(row.id, e.target.files?.[0]); e.target.value = ""; }} />
                            <button type="button" className="pc-image-file-button" disabled={uploads > 0} onClick={() => { rememberChooserScroll(); setImageSourceRowId(row.id); }}>Choose file</button>
                            <span className="pc-image-file-name" title={row.imageName || ""}>{row.imageName || "No file selected"}</span>
                        </div>
                        <small>{row.imageName ? "Selected image" : "PNG, JPG or WEBP · Up to 2 MB"}</small>
                    </div>
                </div>
                <ListActions onDelete={() => { setUnavailableDrops((current) => { const next = new Set(current); next.delete(row.id); return next; }); update("drops", draft.drops.filter((item) => item.id !== row.id)); }} deleteLabel={`Remove safe-drop denomination ${index + 1}`} />
            </div>)}
        </section>
        {imageSourceRowId && <div className="pc-image-source-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setImageSourceRowId(null); }}><section className="pc-image-source-modal" role="dialog" aria-modal="true" aria-labelledby="pc-image-source-title"><header className="pc-image-modal-heading"><div><h2 id="pc-image-source-title">Choose image source</h2><p>Where would you like to choose the denomination image from?</p></div><button type="button" aria-label="Close image source chooser" onClick={() => setImageSourceRowId(null)}>×</button></header><div className="pc-image-source-options"><button type="button" onClick={() => { const rowId = imageSourceRowId; setImageSourceRowId(null); imageInputRefs.current.get(rowId)?.click(); }}><i className="bi bi-laptop" aria-hidden="true"/><span><strong>Local computer</strong><small>Choose an image from your device</small></span><i className="bi bi-chevron-right" aria-hidden="true"/></button><button type="button" onClick={() => { setMediaSearch(""); setMediaPage(1); setMediaError(""); setMediaPickerRowId(imageSourceRowId); setImageSourceRowId(null); }}><i className="bi bi-images" aria-hidden="true"/><span><strong>Media library</strong><small>Choose an image already uploaded to this store</small></span><i className="bi bi-chevron-right" aria-hidden="true"/></button></div></section></div>}
        {mediaPickerRowId && <div className="pc-image-source-overlay pc-media-picker-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setMediaPickerRowId(null); }}><section className="pc-image-source-modal pc-media-picker-modal" role="dialog" aria-modal="true" aria-labelledby="pc-media-picker-title"><header className="pc-image-modal-heading"><div><h2 id="pc-media-picker-title">Choose an image</h2><p>Select an image already stored in this store’s media library.</p></div><button type="button" aria-label="Close media picker" onClick={() => setMediaPickerRowId(null)}>×</button></header><div className="pc-media-picker-content"><input type="search" aria-label="Search media library" placeholder="Search images" value={mediaSearch} onChange={(event) => { setMediaPage(1); setMediaSearch(event.target.value); }}/>{mediaError && <p className="pc-media-picker-error" role="alert">{mediaError}</p>}{mediaLoading ? <p className="pc-media-picker-empty" role="status">Loading images…</p> : mediaItems.length ? <div className="pc-media-picker-grid">{mediaItems.map((item) => <button type="button" key={item.id || item.url} onClick={() => chooseLibraryImage(item)}><img src={posImageUrl(item.url)} alt={item.alt_text || item.title || item.file_name || ""} loading="lazy"/><span>{item.title || item.file_name || item.original_name || "Untitled image"}</span></button>)}</div> : !mediaError && <p className="pc-media-picker-empty">No images found in this store’s media library.</p>}<footer className="pc-media-picker-pagination"><button type="button" onClick={() => setMediaPage((page) => Math.max(1, page - 1))} disabled={mediaLoading || mediaPage <= 1}>Previous</button><span>Page {mediaPage} of {mediaTotalPages} · {mediaTotal} images</span><button type="button" onClick={() => setMediaPage((page) => Math.min(mediaTotalPages, page + 1))} disabled={mediaLoading || mediaPage >= mediaTotalPages}>Next</button></footer></div></section></div>}
        {error && <p role="alert" className="pc-error">{error}</p>}
        <ConfigFooter onBack={onBack} onSave={save} disabled={uploads > 0} message={uploads > 0 ? "Reading denomination image…" : message} />
    </section>;
}
