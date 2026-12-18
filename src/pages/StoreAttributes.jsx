import { useEffect, useRef, useState } from "react";
import ListActions from "../components/ListActions";
import { BackButton, PrimaryButton, SecondaryButton } from "../components/Buttons";
import DeleteConfirmationDialog from "../components/DeleteConfirmationDialog";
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
  const [pendingDeleteTerm, setPendingDeleteTerm] = useState(null);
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

  const deleteTerm = (term) => {
    setError("");
    setPendingDeleteTerm(term);
  };

  const confirmDeleteTerm = async () => {
    const term = pendingDeleteTerm;
    if (!term) return;
    setBusyTermId(term.id);
    setError("");
    try {
      await onDeleteItem(term);
      setTerms((current) => current.filter((item) => item.id !== term.id));
      setPendingDeleteTerm(null);
    } catch (submitError) {
      setError(submitError?.message || "Could not delete this term.");
    } finally {
      setBusyTermId(null);
    }
  };

  return <>
  <main className="configure-attribute-page">
    <header className="configure-attribute-header"><div><h2>Configure Terms</h2><p>Manage the available items for {attribute.name}.</p></div><BackButton className="configure-attribute-back" onClick={onClose}>Back to Attributes</BackButton></header>
    <section className="configure-attribute-card">
      <form className="configure-attribute-add-form" onSubmit={submit}><label htmlFor="attribute-item-name">Item name</label><div><input id="attribute-item-name" value={itemName} onChange={(event) => setItemName(event.target.value)} placeholder="Enter item name" /><PrimaryButton type="submit" disabled={!itemName.trim() || saving}>{saving ? "Adding…" : "Add item"}</PrimaryButton></div></form>
      {error && <div className="configure-attribute-error" role="alert">{error}</div>}
      <div className="configure-attribute-items"><h4>Configured items <span>{terms.length}</span></h4>{loadingTerms ? <p className="configure-attribute-empty">Loading configured items…</p> : terms.length ? <ul>{terms.map((term, index) => <li className="configure-attribute-term-row" key={term.id || `${term.name}-${index}`}>
        {editingTermId === term.id ? <form className="configure-attribute-term-edit" onSubmit={(event) => { event.preventDefault(); saveEdit(term); }}><input aria-label={`Edit ${term.name}`} value={editingName} onChange={(event) => setEditingName(event.target.value)} autoFocus /><PrimaryButton type="submit" disabled={!editingName.trim() || busyTermId === term.id}>{busyTermId === term.id ? "Saving…" : "Save"}</PrimaryButton><SecondaryButton type="button" onClick={() => { setEditingTermId(null); setEditingName(""); }} disabled={busyTermId === term.id}>Cancel</SecondaryButton></form> : <><span>{term.name || term.value || String(term)}</span><ListActions
          onEdit={() => { setEditingTermId(term.id); setEditingName(term.name || term.value || String(term)); setError(""); }}
          onDelete={() => deleteTerm(term)}
          editLabel={`Edit ${term.name || "term"}`}
          deleteLabel={`Delete ${term.name || "term"}`}
          deleteIconClassName="bi bi-trash"
          editDisabled={!term.id || busyTermId === term.id}
          deleteDisabled={!term.id || busyTermId === term.id}
        /></>}
      </li>)}</ul> : <p className="configure-attribute-empty">No items have been configured yet.</p>}</div>
    </section>
  </main>
  <DeleteConfirmationDialog
    isOpen={Boolean(pendingDeleteTerm)}
    title="Delete configured item?"
    message={pendingDeleteTerm ? `Delete the ${pendingDeleteTerm.name || pendingDeleteTerm.value || "item"} term? This action cannot be undone.` : ""}
    busy={Boolean(pendingDeleteTerm && busyTermId === pendingDeleteTerm.id)}
    error={error}
    onCancel={() => { if (!busyTermId) { setPendingDeleteTerm(null); setError(""); } }}
    onConfirm={confirmDeleteTerm}
  />
  </>;
}

export default function StoreAttributes(props) {
  return <StoreTaxonomy {...props} initialTab="attributes" ConfigureTermsComponent={ConfigureAttributeTerms} />;
}
