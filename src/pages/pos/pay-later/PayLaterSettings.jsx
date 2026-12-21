import { useEffect, useState } from "react";
import { ApiError } from "../../../api/http";
import { loadStorePosConfiguration, saveStorePosConfiguration } from "../storePosConfiguration";
import { ConfigHeader, ConfigSwitch, useConfigState, usePosSettings, useSaveAction } from "../shared";

function readEnabled(response) {
  const parse = (value) => {
    if (typeof value !== "string") return value;
    try { return JSON.parse(value); } catch { return value; }
  };
  const findFeature = (value) => {
    value = parse(value);
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = findFeature(item);
        if (found !== undefined) return found;
      }
      return undefined;
    }
    if (!value || typeof value !== "object") return undefined;

    if (typeof value.enabled === "boolean" && !value.name && !value.configurationName && !value.configuration_name) {
      return value.enabled;
    }

    if (String(value.name || "").toLowerCase() === "pay_later" && typeof value.enabled === "boolean") {
      return value.enabled;
    }
    const customFeatures = value.custom_features || value.customFeatures;
    if (Array.isArray(customFeatures)) {
      const payLater = customFeatures.find((feature) => String(feature?.name || "").toLowerCase() === "pay_later");
      if (typeof payLater?.enabled === "boolean") return payLater.enabled;
    }

    const configurationName = String(value.configurationName || value.configuration_name || "").toLowerCase();
    const configuration = value.configurationValue || value.configuration_value || value;
    if (configurationName === "functionality_settings") {
      const featureValue = configuration.features?.payLater ?? configuration.payLater;
      if (typeof featureValue === "boolean") return featureValue;
    }
    if (configurationName === "pay_later" && typeof configuration.enabled === "boolean") {
      return configuration.enabled;
    }

    for (const key of ["data", "result", "configurations", "storePosConfiguration", "store_pos_configuration"]) {
      if (value[key] !== undefined) {
        const found = findFeature(value[key]);
        if (found !== undefined) return found;
      }
    }
    return undefined;
  };

  return findFeature(response) ?? false;
}

export function PayLaterSettings() {
  const settings = usePosSettings();
  const [enabled, setEnabled] = useConfigState("payLaterEnabled", false);
  const [loading, setLoading] = useState(Boolean(settings.storeId));
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!settings.storeId) return undefined;
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    loadStorePosConfiguration(settings.storeId, "pay_later")
      .then((record) => {
        if (!active || !record) return;
        setEnabled(readEnabled(record));
        settings.session.baseline = { ...settings.session.draft };
      })
      .catch((error) => {
        const missingConfiguration = error instanceof ApiError && error.status === 404;
        if (!missingConfiguration && active) {
          setLoadFailed(true);
          alert(error?.message || "Unable to load Pay Later settings.");
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [settings.storeId]);

  const saveSettings = useSaveAction(async () => {
    if (!settings.storeId) {
      alert("Open Pay Later Settings from a store before saving.");
      return;
    }
    if (loading || loadFailed) return;
    await saveStorePosConfiguration(settings.storeId, "pay_later", { enabled });
    return true;
  });

  return <div className="pos-panel functionality-settings-panel">
    <ConfigHeader />
    <section className="pc-card functionality-settings-card">
   
      <div className="functionality-settings-list">
        <ConfigSwitch label="Pay Later Enable" checked={enabled} disabled={loading || loadFailed} onChange={setEnabled} />
      </div>
    </section>
    <div className="pos-form-actions">
      <button type="button" className="pc-button" onClick={() => settings.requestLeave(null)}>Cancel</button>
      <button type="button" className="pc-button pc-primary" disabled={loading || loadFailed} onClick={saveSettings}>Save Changes</button>
    </div>
  </div>;
}
