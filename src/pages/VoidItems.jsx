import { useMemo, useState } from "react";
import "../styles/store-shifts.css";
import "../styles/void-items.css";
import FiltersBar from "../components/FiltersBar";
import Pagination from "../components/Pagination";

const sampleVoidItems = [
  { id: "void-1", offlineOrderId: "262899672", shiftId: "15712", shiftName: "Shift Start-Cashier 2026-06-10 20:09:34", itemId: "3652", itemName: "Lagunitas IPA - 6pk", quantity: 1, total: "11.99", deletedBy: "Cashier", date: "2026-10-16 15:58:46.732814", dateKey: "2026-10-16" },
  { id: "void-2", offlineOrderId: "262883703", shiftId: "17203", shiftName: "Shift Start-Aa's Corner 2026-09-23 21:52:57", itemId: "4848", itemName: "VINUT FRUIT JUICE APPLE", quantity: 1, total: "2.99", deletedBy: "Aa's Corner", date: "2026-10-15 14:34:02.890086", dateKey: "2026-10-15" },
  { id: "void-3", offlineOrderId: "262886460", shiftId: "15712", shiftName: "Shift Start-Cashier 2026-06-10 20:09:34", itemId: "11047", itemName: "Custom Item1", quantity: 1, total: "40", deletedBy: "Cashier", date: "2026-10-15 12:57:47.422391", dateKey: "2026-10-15" },
  { id: "void-4", offlineOrderId: "262717464", shiftId: "17323", shiftName: "Shift Start-Manager 1 2026-09-26 01:48:05", itemId: "3927", itemName: "Prime", quantity: 1, total: "3.39", deletedBy: "Manager 1", date: "2026-09-28 12:44:52.735831", dateKey: "2026-09-28" },
];

function formatVoidTimestamp(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return { date: value || "—", time: "" };
  return {
    date: date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
    time: date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true }),
  };
}

/** Store-level view for voided line items. */
function VoidItems() {
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("any");
  const [deletedByFilter, setDeletedByFilter] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selectedItem, setSelectedItem] = useState(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const rows = sampleVoidItems;
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const dateOffset = (days) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - days);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  };
  const visibleRows = useMemo(() => rows.filter((row) => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || `${row.offlineOrderId} ${row.shiftId} ${row.shiftName} ${row.itemId} ${row.itemName} ${row.deletedBy}`.toLowerCase().includes(query);
    const matchesDate = dateFilter === "today" ? row.dateKey === todayKey
      : dateFilter === "yesterday" ? row.dateKey === dateOffset(1)
        : dateFilter === "last7" ? row.dateKey >= dateOffset(6) && row.dateKey <= todayKey
          : dateFilter === "last30" ? row.dateKey >= dateOffset(29) && row.dateKey <= todayKey
            : dateFilter === "custom" ? (!from || row.dateKey >= from) && (!to || row.dateKey <= to)
              : true;
    const matchesDeletedBy = deletedByFilter === "all" || row.deletedBy === deletedByFilter;
    return matchesSearch && matchesDate && matchesDeletedBy;
  }), [search, dateFilter, deletedByFilter, from, to, todayKey]);
  const pageRows = visibleRows.slice((page - 1) * pageSize, page * pageSize);

  if (selectedItem) {
    const details = [
      ["Offline Order ID", selectedItem.offlineOrderId],
      ["Shift ID / Name", selectedItem.shiftId],
      ["Shift Name", selectedItem.shiftName],
      ["Item ID", selectedItem.itemId],
      ["Item Name", selectedItem.itemName],
      ["Item Quantity", selectedItem.quantity],
      ["Item Total", selectedItem.total],
      ["Deleted By", selectedItem.deletedBy],
      ["Date & Time", selectedItem.date],
    ];

    return <section className="sm-screen pb-4 void-items-detail" aria-label="Void item details">
      <header className="sm-detail-heading">
        <div><h1>Void Item Details</h1><p>Details for the selected voided item.</p></div>
        <button type="button" className="sm-button-outline" onClick={() => setSelectedItem(null)}><i className="bi bi-arrow-left" aria-hidden="true" /> Back to Void Items</button>
      </header>
      <section className="sm-detail-overview void-items-detail-card">
        <div className="sm-info-block">
          <h2><i className="bi bi-slash-circle" aria-hidden="true" /> Voided Item</h2>
          <dl>{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? "—"}</dd></div>)}</dl>
        </div>
      </section>
    </section>;
  }

  return <section className="sm-screen pb-4" aria-label="Void items">
    <header className="sm-page-heading">
      <div><h1>Void Items</h1><p>Review items voided from transactions at this store.</p></div>
    </header>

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
          <thead><tr><th>Offline Order ID</th><th>Shift ID / Name</th><th>Item ID / Name</th><th>Item Quantity</th><th>Item Total</th><th>Deleted By</th><th>Date &amp; Time</th></tr></thead>
          <tbody>{pageRows.length ? pageRows.map((row) => { const timestamp = formatVoidTimestamp(row.date); return <tr key={row.id} className="void-items-row" tabIndex={0} aria-label={`View void item ${row.itemName}`} onClick={() => setSelectedItem(row)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedItem(row); } }}><td>{row.offlineOrderId || "—"}</td><td><span className="void-items-truncate" data-tooltip={`Shift ID: ${row.shiftId || "—"} | Shift Name: ${row.shiftName || "—"}`}><span className="void-items-cell-label">Shift ID:</span> {row.shiftId || "—"} · <span className="void-items-cell-label">Shift Name:</span> {row.shiftName || "—"}</span></td><td><span className="void-items-truncate" data-tooltip={`Item ID: ${row.itemId || "—"} | Product Name: ${row.itemName || "—"}`}><span className="void-items-cell-label">Item ID:</span> {row.itemId || "—"} · <span className="void-items-cell-label">Product Name:</span> {row.itemName || "—"}</span></td><td>{row.quantity ?? "—"}</td><td>{row.total ?? "—"}</td><td>{row.deletedBy || "—"}</td><td data-no-tooltip="true"><span className="void-items-datetime"><strong>{timestamp.date}</strong>{timestamp.time && <small>{timestamp.time}</small>}</span></td></tr>; }) : <tr><td colSpan={7} className="sm-empty">{search || dateFilter !== "any" || deletedByFilter !== "all" || from || to ? "No void items match these filters." : "No void items found for this store."}</td></tr>}</tbody>
        </table>
      </div>
      <div className="sm-pagination-wrapper mt-4 mb-0">
        <Pagination currentPage={page} totalPages={Math.max(1, Math.ceil(visibleRows.length / pageSize))} totalItems={visibleRows.length} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} itemLabel="items" showWhenEmpty pageSizeOptions={[5, 10, 25, 50]} />
      </div>
    </div>
  </section>;
}

export default VoidItems;
