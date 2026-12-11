import { useEffect, useMemo, useState } from "react";
import { ClipboardList, Package, ShoppingBag } from "lucide-react";
import { BackButton } from "../components/Buttons";
import "../styles/store-shifts.css";
import "../styles/void-items.css";
import FiltersBar from "../components/FiltersBar";
import Pagination from "../components/Pagination";
import { listVoidItems } from "../api/voidItems";

function eventDateKey(value) {
  const match = String(value || "").match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] || "";
}

function formatVoidTimestamp(value) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  const hour = match ? (match[7]
    ? Number(match[4]) % 12 + (match[7].toUpperCase() === "PM" ? 12 : 0)
    : Number(match[4])) : 0;
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), hour, Number(match[5]), Number(match[6] || 0))
    : new Date(value);
  if (!value || Number.isNaN(date.getTime())) return { date: value || "—", time: "" };
  return {
    date: date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
    time: date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true }),
  };
}

/** Store-level view for voided line items. */
function VoidItems({ store, storeId: storeIdProp }) {
  const storeId = storeIdProp || store?.uuid || store?.storeUUID || store?.storeUuid || store?.store_uuid || store?.id || store?.storeId || store?.store_id;
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("any");
  const [deletedByFilter, setDeletedByFilter] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selectedItem, setSelectedItem] = useState(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    if (!storeId) { setRows([]); return undefined; }
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    const loadRows = async () => {
      const allRows = [];
      let nextPage = 1;
      while (true) {
        const response = await listVoidItems(storeId, { page: nextPage, perPage: 500, signal: controller.signal });
        const data = Array.isArray(response) ? response
          : Array.isArray(response?.data) ? response.data
            : Array.isArray(response?.data?.data) ? response.data.data
            : Array.isArray(response?.items) ? response.items
              : Array.isArray(response?.data?.items) ? response.data.items : [];
        if (!Array.isArray(response) && !Array.isArray(response?.data) &&
            !Array.isArray(response?.data?.data) && !Array.isArray(response?.items) &&
            !Array.isArray(response?.data?.items)) {
          throw new Error("Void Items API returned an unexpected response format.");
        }
        allRows.push(...data);
        const total = Number(response?.total);
        if (!data.length || data.length < 500 || (Number.isFinite(total) && allRows.length >= total)) break;
        nextPage += 1;
      }
      if (!controller.signal.aborted) setRows(allRows.map((row) => ({
          ...row,
          clientOrderId: row.clientOrderId ?? row.client_order_id,
          shiftId: row.shiftId ?? row.shift_id,
          shiftName: row.shiftName ?? row.shift_name,
          itemId: row.itemId ?? row.item_id,
          itemName: row.itemName ?? row.item_name ?? row.product_name,
          quantity: row.quantity ?? row.item_qty,
          total: row.total ?? row.item_total,
          deletedBy: row.deletedBy ?? row.deleted_by,
          date: row.date ?? row.event_timestamp ?? row.timestamp,
          dateKey: eventDateKey(row.date ?? row.event_timestamp ?? row.timestamp),
        })));
    };
    loadRows()
      .catch((error) => { if (error?.name !== "AbortError" && !controller.signal.aborted) setLoadError(error?.message || "Unable to load void items."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [storeId]);
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const dateOffset = (days) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - days);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  };
  const visibleRows = useMemo(() => rows.filter((row) => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || `${row.clientOrderId} ${row.itemId} ${row.itemName} ${row.deletedBy}`.toLowerCase().includes(query);
    const matchesDate = dateFilter === "today" ? row.dateKey === todayKey
      : dateFilter === "yesterday" ? row.dateKey === dateOffset(1)
        : dateFilter === "last7" ? row.dateKey >= dateOffset(6) && row.dateKey <= todayKey
          : dateFilter === "last30" ? row.dateKey >= dateOffset(29) && row.dateKey <= todayKey
            : dateFilter === "custom" ? (!from || row.dateKey >= from) && (!to || row.dateKey <= to)
              : true;
    const matchesDeletedBy = deletedByFilter === "all" || row.deletedBy === deletedByFilter;
    return matchesSearch && matchesDate && matchesDeletedBy;
  }), [rows, search, dateFilter, deletedByFilter, from, to, todayKey]);
  const pageRows = visibleRows.slice((page - 1) * pageSize, page * pageSize);

  if (selectedItem) {
    const voidTimestamp = formatVoidTimestamp(selectedItem.date);
    const displayTimestamp = selectedItem.date
      ? `${voidTimestamp.date}${voidTimestamp.time ? `, ${voidTimestamp.time}` : ""}`
      : null;
    const sections = [
      { title: "Order", Icon: ShoppingBag, fields: [
        ["Client Order ID", selectedItem.clientOrderId],
        ["Shift ID", selectedItem.shiftId],
        ["Shift Name", selectedItem.shiftName],
      ] },
      { title: "Item", Icon: Package, fields: [
        ["Item ID", selectedItem.itemId],
        ["Item Name", selectedItem.itemName],
        ["Item Quantity", selectedItem.quantity],
        ["Item Total", selectedItem.total],
      ] },
      { title: "Void details", Icon: ClipboardList, fields: [
        ["Deleted By", selectedItem.deletedBy],
        ["Date & Time", displayTimestamp],
      ] },
    ];

    return <section className="sm-screen pb-4 void-items-detail" aria-label="Void item details">
      <header className="sm-detail-heading">
        <div><h1>Void Item Details</h1><p>Details for the selected voided item.</p></div>
        <BackButton onClick={() => setSelectedItem(null)}>Back to Void Items</BackButton>
      </header>
      <div className="void-items-detail-sections">
        {sections.map(({ title, Icon, fields }) => <section className="void-items-detail-card" key={title}>
          <h2><span><Icon size={21} aria-hidden="true" /></span>{title}</h2>
          <dl>{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? "—"}</dd></div>)}</dl>
        </section>)}
      </div>
    </section>;
  }

  return <section className="sm-screen pb-4" aria-label="Void items">
    <header className="sm-page-heading">
      <div><h1>Void Items</h1><p>Review items voided from transactions at this store.</p></div>
    </header>

    {loadError && <div className="sm-alert sm-alert-error" role="alert">{loadError}</div>}

    <FiltersBar
      className={`sm-filter-card void-items-filters${dateFilter === "custom" ? " has-custom-range" : ""}`}
      searchValue={search}
      onSearchChange={(value) => { setSearch(value); setPage(1); }}
      searchPlaceholder="Search item, order, or employee..."
      searchAriaLabel="Search void items"
      filters={[{ key: "date", label: "Date", value: dateFilter, options: [
        { label: "Any date", value: "any" }, { label: "Today", value: "today" },
        { label: "Yesterday", value: "yesterday" }, { label: "Last 7 days", value: "last7" },
        { label: "Last 30 days", value: "last30" }, { label: "Custom range", value: "custom" },
      ], onChange: (value) => { setDateFilter(value); setPage(1); }}, { key: "deleted-by", label: "Deleted By", value: deletedByFilter, options: [
        { label: "All employees", value: "all" },
        ...Array.from(new Set(rows.map((row) => row.deletedBy).filter(Boolean))).sort().map((employee) => ({ label: employee, value: employee })),
      ], onChange: (value) => { setDeletedByFilter(value); setPage(1); }}]}
      trailingAction={dateFilter === "custom" ? <>
        <div className="void-items-date"><input aria-label="From date" type="date" value={from} max={to || undefined} onChange={(event) => { setFrom(event.target.value); setPage(1); }} /></div>
        <div className="void-items-date"><input aria-label="To date" type="date" value={to} min={from || undefined} onChange={(event) => { setTo(event.target.value); setPage(1); }} /></div>
      </> : null}
      onClear={() => { setSearch(""); setDateFilter("any"); setDeletedByFilter("all"); setFrom(""); setTo(""); setPage(1); }}
    />

    <div className="sm-records-card void-items-records">
      <div className="sm-table-wrap">
        <table className="sm-table void-items-table">
          <thead><tr><th>Client Order ID</th><th>Item Name</th><th>Item Quantity</th><th>Item Total</th><th>Deleted By</th><th>Date &amp; Time</th></tr></thead>
          <tbody>{loading ? <tr><td colSpan={6} className="sm-empty">Loading void items…</td></tr> : pageRows.length ? pageRows.map((row) => { const timestamp = formatVoidTimestamp(row.date); return <tr key={row.id} className="void-items-row" tabIndex={0} aria-label={`View void item ${row.itemName || row.itemId}`} onClick={() => setSelectedItem(row)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedItem(row); } }}><td>{row.clientOrderId || "—"}</td><td><span className="void-items-truncate" data-tooltip={`Item ID: ${row.itemId || "—"} | Product Name: ${row.itemName || "—"}`}>{row.itemName || row.itemId || "—"}</span></td><td>{row.quantity ?? "—"}</td><td>{row.total ?? "—"}</td><td>{row.deletedBy || "—"}</td><td data-no-tooltip="true"><span className="void-items-datetime"><strong>{timestamp.date}</strong>{timestamp.time && <small>{timestamp.time}</small>}</span></td></tr>; }) : <tr><td colSpan={6} className="sm-empty">{search || dateFilter !== "any" || deletedByFilter !== "all" || from || to ? "No void items match these filters." : "No void items found for this store."}</td></tr>}</tbody>
        </table>
      </div>
      <div className="sm-pagination-wrapper mt-4 mb-0">
        <Pagination currentPage={page} totalPages={Math.max(1, Math.ceil(visibleRows.length / pageSize))} totalItems={visibleRows.length} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} itemLabel="items" showWhenEmpty pageSizeOptions={[5, 10, 25, 50, 100]} />
      </div>
    </div>
  </section>;
}

export default VoidItems;
