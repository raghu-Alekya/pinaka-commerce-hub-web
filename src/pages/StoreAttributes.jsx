import { useEffect, useState } from "react";
import StoreTaxonomy from "./StoreTaxonomy";
import "../styles/store-attributes.css";
import { deleteProductAttributeTerm, listProductAttributeTerms, updateProductAttributeTerm } from "../api/productAttributes";

function ConfigureAttributeTerms({ merchantId, storeId, attribute, onClose, onAddItem, onMutation }) {
  const [itemName, setItemName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [terms, setTerms] = useState([]);
  const [editingId, setEditingId] = useState("");
  const [editingName, setEditingName] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    listProductAttributeTerms(merchantId, storeId, attribute.id, { signal: controller.signal })
      .then((response) => {
        const body = response?.data && !Array.isArray(response.data) ? response.data : response;
        const rows = Array.isArray(response?.data) ? response.data : Array.isArray(body?.data) ? body.data : [];
        setTerms(rows);
      })
      .catch((loadError) => {
        if (loadError?.name !== "AbortError") setError(loadError?.message || "Could not load terms.");
      });
    return () => controller.abort();
  }, [merchantId, storeId, attribute.id]);

  const submit = async (event) => {
    event.preventDefault();
    if (!itemName.trim()) return;
    setSaving(true);
    setError("");
    try {
      const result = await onAddItem(itemName.trim(), terms.length);
      const body = result?.data?.data || result?.data || result;
      if (body?.id) setTerms((current) => [...current, body]);
      setItemName("");
    } catch (submitError) {
      setError(submitError?.message || "Could not add this item.");
    } finally {
      setSaving(false);
    }
  };

  const saveTerm = async (term) => {
    setSaving(true);
    setError("");
    try {
      const slug = editingName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const response = await updateProductAttributeTerm(merchantId, storeId, attribute.id, term.id, { name: editingName.trim(), slug });
      const updated = response?.data?.data || response?.data || response;
      setTerms((current) => current.map((item) => item.id === term.id ? (updated?.id ? updated : { ...item, name: editingName.trim() }) : item));
      await onMutation?.();
      setEditingId("");
    } catch (saveError) {
      setError(saveError?.message || "Could not update this term.");
    } finally {
      setSaving(false);
    }
  };

  const removeTerm = async (term) => {
    if (!window.confirm(`Delete the ${term.name} term?`)) return;
    setError("");
    try {
      await deleteProductAttributeTerm(merchantId, storeId, attribute.id, term.id);
      setTerms((current) => current.filter((item) => item.id !== term.id));
      await onMutation?.();
    } catch (deleteError) {
      setError(deleteError?.message || "Could not delete this term.");
    }
  };

  return <main className="configure-attribute-page">
    <header className="configure-attribute-header"><div><h2>Configure Terms</h2><p>Manage the available items for {attribute.name}.</p></div><button type="button" className="configure-attribute-back" onClick={onClose}><i className="bi bi-arrow-left" /> Back to Attributes</button></header>
    <section className="configure-attribute-card">
      <div className="configure-attribute-card-heading"><span className="configure-attribute-icon"><i className="bi bi-list-check" /></span><div><h3>{attribute.name} items</h3><p>Add terms that can be assigned to products.</p></div></div>
      <form className="configure-attribute-add-form" onSubmit={submit}><label htmlFor="attribute-item-name">Item name</label><div><input id="attribute-item-name" value={itemName} onChange={(event) => setItemName(event.target.value)} placeholder="Enter item name" /><button type="submit" disabled={!itemName.trim() || saving}>{saving ? "Adding…" : "Add item"}</button></div></form>
      {error && <div className="configure-attribute-error" role="alert">{error}</div>}
      <div className="configure-attribute-items"><h4>Configured items <span>{terms.length}</span></h4>{terms.length ? <ul>{terms.map((term, index) => <li key={term.id || `${term.name}-${index}`}>
        {editingId === term.id ? <div className="configure-attribute-term-edit"><input aria-label="Term name" value={editingName} onChange={(event) => setEditingName(event.target.value)} /><button type="button" disabled={!editingName.trim() || saving} onClick={() => saveTerm(term)}>Save</button><button type="button" disabled={saving} onClick={() => setEditingId("")}>Cancel</button></div> : <><span>{term.name}</span><div className="configure-attribute-term-actions"><button type="button" aria-label={`Edit ${term.name}`} onClick={() => { setEditingId(term.id); setEditingName(term.name); }}>Edit</button><button type="button" aria-label={`Delete ${term.name}`} onClick={() => removeTerm(term)}>Delete</button></div></>}
      </li>)}</ul> : <p className="configure-attribute-empty">No items have been configured yet.</p>}</div>
    </section>
  </main>;
}

export default function StoreAttributes(props) {
  const { merchantId, storeId, store } = props;
  const resolvedMerchantId = merchantId || store?.merchantId || store?.merchant_id ||
    store?.merchant?.id || store?.merchant?.merchantId || store?.merchant?.merchant_id;
  const resolvedStoreId = storeId || store?.uuid || store?.storeUuid || store?.store_uuid || store?.id;
  return <StoreTaxonomy {...props} merchantId={resolvedMerchantId} storeId={resolvedStoreId} initialTab="attributes" ConfigureTermsComponent={ConfigureAttributeTerms} />;
}
