import { loadStorePosConfiguration } from "../storePosConfiguration";
import { saveShiftSettings, normalizeShiftTime } from "../../../api/shiftSettings";
import { useEffect, useRef, useState } from "react";
import { BackButton, PrimaryButton, SecondaryButton } from "../../../components/Buttons";
import FilterDropdown from "../../../components/FilterDropdown";
import "../../../styles/restaurant-shift-settings.css";

const blankShift = index => ({ shift_id: index + 1, name: "", start: "", end: "" });
export default function ShiftSettings({ storeId, onBack }) {
  const storageKey = `restaurant-shift-settings:${storeId}`;
  const [settings, setSettings] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved && Array.isArray(saved.shifts) && saved.shift_count >= 1 && saved.shift_count <= 24) return saved;
    } catch { /* Start with the plugin defaults when no valid draft exists. */ }
    return { shift_count: 1, total_hours: 24, shifts: [blankShift(0)] };
  });
  const [existing, setExisting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    setExisting(false);
    loadStorePosConfiguration(storeId, "manage_shifts")
      .then(record => {
        if (!active) return;
        if (Array.isArray(record?.manage_shifts)) {
          setSettings({ shift_count: Number(record.shift_count) || record.manage_shifts.length || 1, total_hours: record.total_hours ?? 24, shifts: record.manage_shifts.map((shift, index) => ({ shift_id: shift.shift_num || index + 1, name: shift.name || "", start: normalizeShiftTime(shift.start ?? shift.start_time ?? shift.from), end: normalizeShiftTime(shift.end ?? shift.end_time ?? shift.to) })) });
          setExisting(true);
        }
      })
      .catch(err => {
        if (active && err.status !== 404) {
          setError(err.message || "Unable to load shift settings. Reload before saving.");
          setLoadFailed(true);
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [storeId]);
  const [saving, setSaving] = useState(false);
  const savePending = useRef(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const update = change => { setSettings(current => ({ ...current, ...change })); setMessage(""); setError(""); };
  const changeShift = (index, field, value) => update({ shifts: settings.shifts.map((shift, position) => position === index ? { ...shift, [field]: value } : shift) });
  const changeCount = value => {
    const count = Number(value);
    update({ shift_count: count, shifts: Array.from({ length: Math.max(count, settings.shifts.length) }, (_, index) => settings.shifts[index] || blankShift(index)) });
  };
  const save = async event => {
    event.preventDefault();
    if (savePending.current || !storeId) return;
    savePending.current = true;
    setSaving(true);
    setMessage("");
    setError("");
    try {
      await saveShiftSettings(storeId, settings, existing);
      setExisting(true);
      setMessage("Shift settings saved successfully.");
    } catch (err) {
      setError(err.message || "Unable to save shift settings.");
    } finally {
      savePending.current = false;
      setSaving(false);
    }
  };
  return <section className="restaurant-shift-settings" aria-label="Shift settings">
    <header className="pc-heading"><div className="pc-heading-title"><span className="pc-icon"><i className="bi bi-clock-history" aria-hidden="true" /></span><div><h1>Shift Settings</h1><p>Set the number of shifts and their working hours.</p></div></div><div className="pc-heading-actions">{onBack && <BackButton onClick={onBack} disabled={saving} />}</div></header>
    <form id="restaurant-shift-settings-form" onSubmit={save}>
      <fieldset disabled={saving || loading || loadFailed} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <div className="restaurant-shift-summary">
        <label htmlFor="restaurant-shift-count">Number of Shifts</label>
        <FilterDropdown id="restaurant-shift-count" aria-label="Number of Shifts" value={settings.shift_count} onChange={event => changeCount(event.target.value)}>
          {Array.from({ length: 24 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}
        </FilterDropdown>
        <label htmlFor="restaurant-shift-hours">Total Shift Hours</label>
        <input id="restaurant-shift-hours" type="number" min="1" max="24" step="0.01" required value={settings.total_hours} onChange={event => update({ total_hours: event.target.value })} />
      </div>
      <div className="restaurant-shift-rows">
        {settings.shifts.slice(0, settings.shift_count).map((shift, index) => <fieldset key={shift.shift_id}>
          <legend>Shift {index + 1}</legend>
          <div className="restaurant-shift-fields">
            <label>Name<input type="text" value={shift.name} onChange={event => changeShift(index, "name", event.target.value)} /></label>
            <label>From<input type="time" value={shift.start} onChange={event => changeShift(index, "start", event.target.value)} /></label>
            <label>To<input type="time" value={shift.end} onChange={event => changeShift(index, "end", event.target.value)} /></label>
          </div>
        </fieldset>)}
      </div>
      </fieldset>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </form>
    <div className="restaurant-shift-actions">
      {onBack && <SecondaryButton type="button" onClick={onBack} disabled={saving || loading}>Cancel</SecondaryButton>}
      <PrimaryButton form="restaurant-shift-settings-form" type="submit" className="restaurant-shift-save" disabled={!storeId || saving || loading || loadFailed}>{loading ? "Loading…" : saving ? "Saving…" : "Save Changes"}</PrimaryButton>
    </div>
  </section>;
}
