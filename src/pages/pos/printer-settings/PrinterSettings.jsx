import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../../api/http";
import { getAccessToken } from "../../../auth/tokenStore";
import ImageSourcePicker from "../../../components/ImageSourcePicker";
import { SecondaryButton } from "../../../components/Buttons";
import {
  ConfigField,
  ConfigFooter,
  ConfigHeader,
  useConfigState,
  usePosSettings,
  useSaveAction,
} from "../shared";
import { getPrinterSettings, savePrinterSettings } from "./api";
import { posImageUrl, storedPosImagePath, uploadStorePosImage } from "../storePosConfiguration";

const DEFAULTS = { header: "", footer: "", address: "", logo: "", logoName: "" };
const RECEIPT_TEXT_ALLOWED = /^[A-Za-z0-9 \t\r\n!@#$%&*()_+=.,:;'"\/?-]*$/;
const UNSUPPORTED_RECEIPT_TEXT_CHARACTERS = /[^A-Za-z0-9 \t\r\n!@#$%&*()_+=.,:;'"\/?-]/g;
const RECEIPT_TEXT_FIELDS = ["header", "footer", "address"];

function formatReceiptText(value) {
  return String(value ?? "").replace(UNSUPPORTED_RECEIPT_TEXT_CHARACTERS, "");
}

function getInvalidReceiptTextFields(values) {
  return RECEIPT_TEXT_FIELDS.filter((field) => !RECEIPT_TEXT_ALLOWED.test(String(values[field] ?? "")));
}

function mapGeneralSettings(record = {}) {
  const logo = record.logo_url || record.logoUrl || record.image_url || record.imageUrl || record.logo || record.image || "";
  return {
    ...DEFAULTS,
    header: record.receipt_header ?? record.receiptHeader ?? record.header ?? "",
    footer: record.receipt_footer ?? record.receiptFooter ?? record.footer ?? "",
    address: record.address ?? record.receipt_address ?? record.receiptAddress ?? "",
    logo,
    logoName: logo ? logo.split("/").pop() : "",
  };
}

function storeReceiptAddress(store = {}) {
  const address = store.address && typeof store.address === "object" ? store.address : {};
  const line1 = store.addressLine1 || store.address_line1 || store.address_line_1 || address.addressLine1 || address.line1 || address.street || address.streetAddress ||
    (typeof store.address === "string" ? store.address : "");
  const line2 = store.addressLine2 || store.address_line2 || store.address_line_2 || address.addressLine2 || address.line2 || address.unit || "";
  const city = store.city || address.city || "";
  const state = store.state || address.state || "";
  const zip = store.zip || store.zipCode || store.zip_code || store.postalCode || store.postal_code || address.zipCode || address.zip_code || address.postalCode || address.postal_code || "";
  const country = store.country || address.country || "";
  const region = [city, [state, zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return [line1, line2, region, country].filter(Boolean).join(", ");
}

export function PrinterSettings({ onBack }) {
  const settings = usePosSettings();
  const logoFile = useRef(null);
  const [draft, setDraft] = useConfigState("printerSettings", DEFAULTS);
  const [generalSettings, setGeneralSettings] = useState({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [downloading, setDownloading] = useState(false);
  const update = (field, value) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setMessage("");
  };
  const updateReceiptText = (field, value) => {
    update(field, formatReceiptText(value));
    setError("");
  };

  useEffect(() => {
    if (!settings.storeId) return undefined;
    let active = true;
    getPrinterSettings(settings.merchantId, settings.storeId)
      .then((record) => {
        if (!active || !record || typeof record !== "object") return;
        const general = record || {};
        setGeneralSettings(general);
        const loaded = {
          ...mapGeneralSettings(general),
          header: general.receipt_header ?? general.receiptHeader ?? general.header ?? "",
          footer: general.receipt_footer ?? general.receiptFooter ?? general.footer ?? "",
          address: general.address ?? general.receipt_address ?? general.receiptAddress ?? storeReceiptAddress(settings.store) ?? "",
          logo: storedPosImagePath(general.logo_url || general.logoUrl || general.image_url || general.imageUrl || general.logo || general.image || ""),
          logoName: (general.logo_url || general.logoUrl || general.image_url || general.imageUrl || general.logo || general.image)
            ? String(general.logo_url || general.image_url || general.logo || general.image).split("/").pop()
            : "",
        };
        setDraft(loaded);
        settings.session.saved.printerSettings = loaded;
        settings.session.baseline.printerSettings = loaded;
        settings.session.draft.printerSettings = loaded;
      })
      .catch((cause) => {
        if (active && !(cause instanceof ApiError && cause.status === 404)) {
          setError(cause?.message || "Unable to load printer settings.");
        }
      });
    return () => { active = false; };
  }, [settings.storeId, settings.merchantId, settings.store]);

  const save = useSaveAction(async () => {
    if (!settings.storeId) {
      setError("Open Printer Settings from a store before saving.");
      return false;
    }
    setError("");
    const invalidReceiptFields = getInvalidReceiptTextFields(draft);
    if (invalidReceiptFields.length > 0) {
      const fieldNames = invalidReceiptFields
        .map((field) => ({ header: "Receipt Header", footer: "Receipt Footer", address: "Address" })[field])
        .join(", ");
      setError(`Remove unsupported characters from ${fieldNames} before saving.`);
      return false;
    }
    let logo = storedPosImagePath(draft.logo || "");
    let logoName = draft.logoName || "";
    if (logoFile.current) {
      if (!/^image\/(png|jpeg|webp)$/.test(logoFile.current.type) || logoFile.current.size > 2 * 1024 * 1024) {
        setError("Choose a PNG, JPG, or WEBP logo up to 2 MB.");
        return false;
      }
      const uploaded = await uploadStorePosImage(settings.storeId, logoFile.current, settings.merchantId);
      logo = uploaded.path;
      logoName = uploaded.imageName || logoName;
      logoFile.current = null;
    } else if (logo && !logo.startsWith("/uploads/") && !logo.startsWith("data:image/")) {
      setError("Choose a PNG, JPG, or WEBP logo up to 2 MB.");
      return false;
    }
    const generalPayload = {
      ...generalSettings,
      receipt_header: draft.header,
      receipt_footer: draft.footer,
      address: draft.address,
      logo_url: logo,
      logoUrl: logo,
      image_url: logo,
      imageUrl: logo,
      logo,
      image: logo,
    };
    const saved = await savePrinterSettings(settings.merchantId, settings.storeId, generalPayload);
    const nextGeneral = {
      ...generalPayload,
      ...(saved && typeof saved === "object" ? saved : {}),
      receipt_header: draft.header,
      receipt_footer: draft.footer,
      address: draft.address,
      logo_url: logo,
    };
    setGeneralSettings(nextGeneral);
    const next = { ...draft, header: draft.header, footer: draft.footer, address: draft.address, logo, logoName };
    setDraft(next);
    settings.session.saved.printerSettings = next;
    settings.session.baseline.printerSettings = next;
    settings.session.draft.printerSettings = next;
    setMessage("Printer settings saved.");
    return true;
  });

  const selectLogo = (file) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 2 * 1024 * 1024) {
      setError("Choose a PNG, JPG, or WEBP logo up to 2 MB.");
      return;
    }
    logoFile.current = file;
    const reader = new FileReader();
    reader.onload = () => {
      update("logo", String(reader.result || ""));
      update("logoName", file.name);
      setError("");
    };
    reader.onerror = () => setError("Unable to read the selected logo.");
    reader.readAsDataURL(file);
  };

  const selectLibraryLogo = (item) => {
    if (!item?.url) return;
    logoFile.current = null;
    update("logo", storedPosImagePath(item.url));
    update("logoName", item.title || item.file_name || item.original_name || "Store logo");
    setError("");
  };

  const downloadLogo = async () => {
    if (!draft.logo || downloading) return;
    setDownloading(true);
    setError("");
    try {
      const response = await fetch(posImageUrl(storedPosImagePath(draft.logo), { sameOrigin: true }), {
        credentials: "include",
        headers: getAccessToken() ? { Authorization: `Bearer ${getAccessToken()}` } : {},
      });
      if (!response.ok) throw new Error(`Logo download failed (${response.status}).`);
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = draft.logoName || String(draft.logo).split("/").pop() || "store-logo";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (cause) {
      setError(cause?.message || "Unable to download the store logo.");
    } finally {
      setDownloading(false);
    }
  };

  return <section className="pc-screen">
    <ConfigHeader icon="printer" title="Printer Settings" description="Customize the logo and text printed on store receipts." />
    {error && <p className="pc-error" role="alert">{error}</p>}
    <section className="pc-card">
      <h3>Receipt Branding</h3>
      <div className="pc-form-grid">
        <ConfigField label="Receipt Header">
          <textarea rows={3} maxLength={500} value={draft.header || ""} onChange={(event) => updateReceiptText("header", event.target.value)} placeholder="Store name, address, or welcome message" />
        </ConfigField>
        <ConfigField label="Receipt Footer">
          <textarea rows={3} maxLength={500} value={draft.footer || ""} onChange={(event) => updateReceiptText("footer", event.target.value)} placeholder="Thank you message or return policy" />
        </ConfigField>
        <ConfigField label="Address">
          <textarea rows={3} maxLength={500} value={draft.address || ""} onChange={(event) => updateReceiptText("address", event.target.value)} placeholder="Store address printed on receipts" />
        </ConfigField>
      </div>
    </section>
    <section className="pc-card pc-spaced">
      <h3>Store Logo</h3>
      <p className="pc-help">Upload a PNG, JPG, or WEBP logo up to 2 MB.</p>
      <div className="pc-printer-logo-row">
        {draft.logo
          ? <img className="pc-printer-logo-preview" src={posImageUrl(draft.logo)} alt="Receipt logo preview" />
          : <span className="pc-printer-logo-placeholder" aria-hidden="true"><i className="bi bi-image" /></span>}
        <div className="pc-printer-logo-controls">
          <ConfigField label="Logo image">
            <ImageSourcePicker storeId={settings.storeId} accept="image/png,image/jpeg,image/webp" triggerVariant="primary" ariaLabel="Choose receipt logo source" onLocalFiles={(files) => selectLogo(files[0])} onMediaSelect={selectLibraryLogo}>Choose file</ImageSourcePicker>
          </ConfigField>
          {draft.logoName && <small>{draft.logoName}</small>}
          {draft.logo && <div className="pc-printer-logo-actions">
            <SecondaryButton className="pc-button" disabled={downloading} onClick={downloadLogo}>
              <i className="bi bi-download" aria-hidden="true" /> {downloading ? "Downloading…" : "Download Logo"}
            </SecondaryButton>
            <SecondaryButton className="pc-button" onClick={() => { logoFile.current = null; update("logo", ""); update("logoName", ""); }}>Remove Logo</SecondaryButton>
          </div>}
        </div>
      </div>
    </section>
    <ConfigFooter onBack={onBack} message={message} onSave={save} />
  </section>;
}
