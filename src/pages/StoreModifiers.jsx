import { useEffect, useMemo, useState } from "react";
import { api } from "../api/http";
import { flattenMenuCategories, modifierData, modifierGroupsApi, modifiersApi } from "../api/storeModifiers";
import MoneyInput from "../components/MoneyInput";
import "../styles/store-menu.css";

const modifierPlatforms = ["OrderOut", "POS", "Kiosk", "Online"];
const emptyGroup = () => ({ name: "", is_available: true, is_online: false, category_ids: [], platforms: [] });
const emptyModifier = () => ({ name: "", price: "", is_available: true, is_online: false, modifier_group_ids: [], platforms: [] });
const toggle = (values, value) => values.includes(value) ? values.filter((item) => item !== value) : [...values, value];

export default function StoreModifiers({ storeId }) {
  const [groups, setGroups] = useState([]);
  const [modifiers, setModifiers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [kind, setKind] = useState("groups");
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyGroup);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const categoryRows = useMemo(() => flattenMenuCategories(categories), [categories]);

  const reload = async () => {
    const [catalog, nextGroups, nextModifiers] = await Promise.all([
      api.get(`/stores/${encodeURIComponent(storeId)}/catalog`),
      modifierGroupsApi.list(storeId),
      modifiersApi.list(storeId),
    ]);
    setCategories(catalog?.categories ?? []);
    setGroups(Array.isArray(nextGroups) ? nextGroups : []);
    setModifiers(Array.isArray(nextModifiers) ? nextModifiers : []);
  };
  useEffect(() => {
    if (!storeId) return;
    let active = true;
    Promise.all([api.get(`/stores/${encodeURIComponent(storeId)}/catalog`), modifierGroupsApi.list(storeId), modifiersApi.list(storeId)])
      .then(([catalog, nextGroups, nextModifiers]) => {
        if (!active) return;
        setCategories(catalog?.categories ?? []);
        setGroups(Array.isArray(nextGroups) ? nextGroups : []);
        setModifiers(Array.isArray(nextModifiers) ? nextModifiers : []);
      })
      .catch((err) => { if (active) setError(err.message || "Unable to load modifiers."); });
    return () => { active = false; };
  }, [storeId]);

  const switchKind = (next) => {
    setKind(next);
    setEditingId(null);
    setForm(next === "groups" ? emptyGroup() : emptyModifier());
    setError("");
  };
  const edit = (record) => {
    const data = modifierData(record);
    setEditingId(record.id);
    setForm({ ...(kind === "groups" ? emptyGroup() : emptyModifier()), ...data });
    setError("");
  };
  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const service = kind === "groups" ? modifierGroupsApi : modifiersApi;
      if (editingId) await service.update(storeId, editingId, form);
      else await service.create(storeId, form);
      await reload();
      setEditingId(null);
      setForm(kind === "groups" ? emptyGroup() : emptyModifier());
    } catch (err) { setError(err.message || "Unable to save."); }
    finally { setBusy(false); }
  };
  const remove = async (record) => {
    if (!window.confirm(`Delete ${modifierData(record).name}?`)) return;
    setBusy(true);
    setError("");
    try {
      await (kind === "groups" ? modifierGroupsApi : modifiersApi).remove(storeId, record.id);
      await reload();
      if (editingId === record.id) { setEditingId(null); setForm(kind === "groups" ? emptyGroup() : emptyModifier()); }
    } catch (err) { setError(err.message || "Unable to delete."); }
    finally { setBusy(false); }
  };
  const records = kind === "groups" ? groups : modifiers;

  return <div className="store-menu-page">
    <header><h2>Add-ons &amp; Modifiers</h2><p>Assign modifier groups to categories and modifiers to groups.</p></header>
    <div className="store-menu-tabs">
      <button type="button" className={kind === "groups" ? "active" : ""} onClick={() => switchKind("groups")}>Modifier groups</button>
      <button type="button" className={kind === "modifiers" ? "active" : ""} onClick={() => switchKind("modifiers")}>Modifiers</button>
    </div>
    {error && <p className="store-menu-error" role="alert">{error}</p>}
    <div className="store-menu-layout">
      <form className="store-menu-panel" onSubmit={save}>
        <h3>{editingId ? "Edit" : "Add new"} {kind === "groups" ? "modifier group" : "modifier"}</h3>
        <label>Name <input required maxLength={255} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
        {kind === "modifiers" && <label>Price <MoneyInput required min="0" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} /></label>}
        <label className="store-menu-check"><input type="checkbox" checked={form.is_available} onChange={(event) => setForm({ ...form, is_available: event.target.checked })} /> Is available</label>
        <label className="store-menu-check"><input type="checkbox" checked={form.is_online} onChange={(event) => setForm({ ...form, is_online: event.target.checked })} /> Show online</label>
        <fieldset><legend>Available on platforms</legend>{modifierPlatforms.map((platform) => <label className="store-menu-check" key={platform}><input type="checkbox" checked={(form.platforms || []).includes(platform.toLowerCase())} onChange={() => setForm({ ...form, platforms: toggle(form.platforms || [], platform.toLowerCase()) })} /> {platform}</label>)}</fieldset>
        <fieldset><legend>{kind === "groups" ? "Available categories" : "Modifier groups"}</legend>
          {(kind === "groups" ? categoryRows : groups.map((group) => ({ id: group.id, label: modifierData(group).name }))).map((row) => {
            const field = kind === "groups" ? "category_ids" : "modifier_group_ids";
            return <label className="store-menu-check" key={row.id}><input type="checkbox" checked={(form[field] || []).includes(row.id)} onChange={() => setForm({ ...form, [field]: toggle(form[field] || [], row.id) })} /> {row.label}</label>;
          })}
        </fieldset>
        <div className="store-menu-actions"><button type="submit" disabled={busy}>{busy ? "Saving…" : editingId ? "Update" : "Create"}</button>{editingId && <button type="button" onClick={() => { setEditingId(null); setForm(kind === "groups" ? emptyGroup() : emptyModifier()); }}>Cancel</button>}</div>
      </form>
      <section className="store-menu-panel"><h3>{kind === "groups" ? "Modifier groups" : "Modifiers"}</h3>
        {!records.length && <p>No {kind === "groups" ? "modifier groups" : "modifiers"} yet.</p>}
        {records.map((record) => <div className="store-menu-record" key={record.id}>
          <div><strong>{modifierData(record).name}</strong><small>{kind === "modifiers" ? `Price: ${modifierData(record).price} · ` : ""}{modifierData(record).is_online ? "Online" : "Offline"} · {modifierData(record).is_available ? "Available" : "Unavailable"}</small></div>
          <div className="store-menu-actions"><button type="button" onClick={() => edit(record)}>Edit</button><button type="button" onClick={() => remove(record)} disabled={busy}>Delete</button></div>
        </div>)}
      </section>
    </div>
  </div>;
}
