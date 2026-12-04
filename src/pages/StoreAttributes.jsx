import { useEffect, useRef, useState } from "react";
import StoreTaxonomy from "./StoreTaxonomy";
import "../styles/store-attributes.css";

function ConfigureAttributeTerms({ attribute, loadingTerms, onClose, onAddItem, onEditItem, onDeleteItem }) {
  const [itemName, setItemName] = useState("");
  const [terms, setTerms] = useState(attribute.terms || []);
  const [editingTermId, setEditingTermId] = useState(null);
  const [editingName, setEditingName] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [busyTermId, setBusyTermId] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => setTerms(attribute.terms || []), [attribute.id, attribute.terms]);

  const hasDuplicateTermName = (name, excludedTermId = null) => {
    const normalizedName = String(name || "").trim().toLowerCase();
    return terms.some((term) => String(term.name || term.value || term).trim().toLowerCase() === normalizedName
      && (excludedTermId == null || String(term.id) !== String(excludedTermId)));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!itemName.trim() || savingRef.current) return;
    if (hasDuplicateTermName(itemName)) {
      setError("This item already exists. Enter a different name.");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      const response = await onAddItem(itemName.trim());
      if (Array.isArray(response?.terms)) {
        setTerms(response.terms);
      } else {
        const data = response?.created ?? response?.term ?? response?.data?.term ?? response?.data ?? response;
        const createdTerm = data && typeof data === "object" ? { ...data, name: data.name || itemName.trim() } : { name: itemName.trim() };
        setTerms((current) => current.some((term) => (createdTerm.id && String(term.id) === String(createdTerm.id))
          || String(term.name || term.value || "").trim().toLowerCase() === itemName.trim().toLowerCase())
          ? current
          : [...current, createdTerm]);
      }
      setItemName("");
    } catch (submitError) {
      setError(submitError?.message || "Could not add this item.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const saveEdit = async (term) => {
    const name = editingName.trim();
    if (!name) return setError("Enter a term name.");
    if (hasDuplicateTermName(name, term.id)) {
      setError("An item with this name already exists. Enter a different name.");
      return;
    }
    setBusyTermId(term.id);
    setError("");
    try {
      await onEditItem(term, name);
      const slug = name.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
      setTerms((current) => current.map((item) => item.id === term.id ? { ...item, name, slug } : item));
      setEditingTermId(null);
      setEditingName("");
    } catch (submitError) {
      setError(submitError?.message || "Could not update this term.");
    } finally {
      setBusyTermId(null);
    }
  };

  const deleteTerm = async (term) => {
    if (!window.confirm(`Delete the ${term.name} term?`)) return;
    setBusyTermId(term.id);
    setError("");
    try {
      await onDeleteItem(term);
      setTerms((current) => current.filter((item) => item.id !== term.id));
    } catch (submitError) {
      setError(submitError?.message || "Could not delete this term.");
    } finally {
      setBusyTermId(null);
    }
  };

  return <main className="configure-attribute-page">
    <header className="configure-attribute-header"><div><h2>Configure Terms</h2><p>Manage the available items for {attribute.name}.</p></div><button type="button" className="configure-attribute-back" onClick={onClose}><i className="bi bi-arrow-left" /> Back to Attributes</button></header>
    <section className="configure-attribute-card">
      <div className="configure-attribute-card-heading"><span className="configure-attribute-icon"><i className="bi bi-list-check" /></span><div><h3>{attribute.name} items</h3><p>Add terms that can be assigned to products.</p></div></div>
      <form className="configure-attribute-add-form" onSubmit={submit}><label htmlFor="attribute-item-name">Item name</label><div><input id="attribute-item-name" value={itemName} onChange={(event) => setItemName(event.target.value)} placeholder="Enter item name" /><button type="submit" disabled={!itemName.trim() || saving}>{saving ? "Adding…" : "Add item"}</button></div></form>
      {error && <div className="configure-attribute-error" role="alert">{error}</div>}
      <div className="configure-attribute-items"><h4>Configured items <span>{terms.length}</span></h4>{loadingTerms ? <p className="configure-attribute-empty">Loading configured items…</p> : terms.length ? <ul>{terms.map((term, index) => <li className="configure-attribute-term-row" key={term.id || `${term.name}-${index}`}>
        {editingTermId === term.id ? <form className="configure-attribute-term-edit" onSubmit={(event) => { event.preventDefault(); saveEdit(term); }}><input aria-label={`Edit ${term.name}`} value={editingName} onChange={(event) => setEditingName(event.target.value)} autoFocus /><button type="submit" disabled={!editingName.trim() || busyTermId === term.id}>{busyTermId === term.id ? "Saving…" : "Save"}</button><button type="button" onClick={() => { setEditingTermId(null); setEditingName(""); }} disabled={busyTermId === term.id}>Cancel</button></form> : <><span>{term.name || term.value || String(term)}</span><div className="configure-attribute-term-actions"><button type="button" onClick={() => { setEditingTermId(term.id); setEditingName(term.name || term.value || String(term)); setError(""); }} disabled={!term.id || busyTermId === term.id} title={term.id ? "Edit term" : "Term ID unavailable; refresh the attributes list"}>Edit</button><button type="button" className="danger" onClick={() => deleteTerm(term)} disabled={!term.id || busyTermId === term.id} title={term.id ? "Delete term" : "Term ID unavailable; refresh the attributes list"}>{busyTermId === term.id ? "Deleting…" : "Delete"}</button></div></>}
      </li>)}</ul> : <p className="configure-attribute-empty">No items have been configured yet.</p>}</div>
    </section>
  </main>;
}

export default function StoreAttributes(props) {
  return <StoreTaxonomy {...props} initialTab="attributes" ConfigureTermsComponent={ConfigureAttributeTerms} />;
}
