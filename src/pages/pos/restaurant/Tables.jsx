import { useMemo, useState } from "react";
import FiltersBar from "../../../components/FiltersBar";
import ListActions from "../../../components/ListActions";
import Pagination from "../../../components/Pagination";
import StatusBadge from "../../../components/StatusBadge";

const tables = [
  { id: "table-t1", name: "T1", zoneId: "zone-indoor", zoneName: "Indoor Dining", capacity: 4, shape: "Square", status: "Available", createdAt: "Nov 20, 2026, 12:30 PM", updatedAt: "Nov 20, 2026, 12:30 PM" },
  { id: "table-t2", name: "T2", zoneId: "zone-indoor", zoneName: "Indoor Dining", capacity: 2, shape: "Circle", status: "Occupied", createdAt: "Nov 18, 2026, 03:40 PM", updatedAt: "Nov 20, 2026, 01:30 PM" },
  { id: "table-t3", name: "T3", zoneId: "zone-outdoor", zoneName: "Outdoor Seating", capacity: 6, shape: "Rectangle", status: "Available", createdAt: "Oct 8, 2026, 11:33 PM", updatedAt: "Nov 19, 2026, 04:10 PM" },
  { id: "table-t4", name: "T4", zoneId: "zone-indoor", zoneName: "Indoor Dining", capacity: 4, shape: "Square", status: "Reserved", createdAt: "Oct 8, 2026, 02:59 PM", updatedAt: "Nov 18, 2026, 02:50 PM" },
  { id: "table-t5", name: "T5", zoneId: "zone-outdoor", zoneName: "Outdoor Seating", capacity: 2, shape: "Circle", status: "Available", createdAt: "Oct 7, 2026, 10:15 AM", updatedAt: "Nov 17, 2026, 10:20 AM" },
  { id: "table-t6", name: "T6", zoneId: "zone-private", zoneName: "Private Room", capacity: 8, shape: "Rectangle", status: "Unavailable", createdAt: "Oct 6, 2026, 01:00 PM", updatedAt: "Nov 16, 2026, 09:15 AM" },
  { id: "table-t7", name: "T7", zoneId: "zone-indoor", zoneName: "Indoor Dining", capacity: 4, shape: "Square", status: "Available", createdAt: "Oct 5, 2026, 11:25 AM", updatedAt: "Nov 15, 2026, 11:00 AM" },
  { id: "table-t8", name: "T8", zoneId: "zone-outdoor", zoneName: "Outdoor Seating", capacity: 6, shape: "Rectangle", status: "Occupied", createdAt: "Oct 4, 2026, 12:20 PM", updatedAt: "Nov 14, 2026, 12:20 PM" },
  { id: "table-t9", name: "T9", zoneId: "zone-indoor", zoneName: "Indoor Dining", capacity: 2, shape: "Circle", status: "Available", createdAt: "Oct 3, 2026, 02:10 PM", updatedAt: "Nov 13, 2026, 02:15 PM" },
  { id: "table-t10", name: "T10", zoneId: "zone-private", zoneName: "Private Room", capacity: 10, shape: "Rectangle", status: "Reserved", createdAt: "Oct 2, 2026, 09:05 AM", updatedAt: "Nov 12, 2026, 09:05 AM" },
  { id: "table-t11", name: "T11", zoneId: "zone-outdoor", zoneName: "Outdoor Seating", capacity: 4, shape: "Square", status: "Available", createdAt: "Oct 1, 2026, 04:20 PM", updatedAt: "Nov 11, 2026, 04:20 PM" },
];

function DateTimeCell({ value }) {
  const [date, year, time] = String(value || "").split(", ");
  return <div className="store-table-datetime"><strong>{date && year ? `${date}, ${year}` : "—"}</strong>{time && <small>{time}</small>}</div>;
}

const zoneOptions = [
  { value: "zone-indoor", label: "Indoor Dining" },
  { value: "zone-outdoor", label: "Outdoor Seating" },
  { value: "zone-private", label: "Private Room" },
];

export default function Tables() {
  const [search, setSearch] = useState("");
  const [zone, setZone] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const filteredTables = useMemo(() => {
    const query = search.trim().toLowerCase();
    return tables.filter((table) => {
      const matchesSearch = !query || `${table.name} ${table.zoneName}`.toLowerCase().includes(query);
      const matchesZone = !zone || table.zoneId === zone;
      const matchesStatus = !status || table.status.toLowerCase() === status.toLowerCase();
      return matchesSearch && matchesZone && matchesStatus;
    });
  }, [search, status, zone]);

  const resetFilters = () => {
    setSearch("");
    setZone("");
    setStatus("");
    setPage(1);
  };

  return (
    <div className="page-content stores-page" style={{ minHeight: 0, paddingBottom: 0 }}>
      <div className="page-header">
        <div>
          <h1>Tables</h1>
          <p>Manage restaurant tables, seating capacity and availability.</p>
        </div>
        <div className="page-actions">
          <button className="add-store-btn btn-primary" type="button" disabled>
            <i className="bi bi-plus-lg" /> Add Table
          </button>
        </div>
      </div>

      <div className="stores-card restaurant-listing-card" style={{ paddingBottom: 24 }}>
        <FiltersBar
          searchValue={search}
          onSearchChange={(value) => { setSearch(value); setPage(1); }}
          searchPlaceholder="Search tables..."
          searchAriaLabel="Search tables"
          filters={[
            {
              key: "zone",
              label: "Filter tables by zone",
              value: zone,
              onChange: (value) => { setZone(value); setPage(1); },
              options: [{ value: "", label: "All Zones" }, ...zoneOptions],
            },
            {
              key: "status",
              label: "Filter tables by status",
              value: status,
              onChange: (value) => { setStatus(value); setPage(1); },
              options: [
                { value: "", label: "All Statuses" },
                ...[...new Set(tables.map((table) => table.status))].map((value) => ({ value, label: value })),
              ],
            },
          ]}
          onClear={resetFilters}
          clearLabel="Reset"
        />

        <div className="table-responsive">
          <table className="table stores-table">
            <thead><tr><th>Table Name</th><th>Zone</th><th>Capacity</th><th>Shape</th><th>Status</th><th>Created At</th><th>Updated At</th><th>Actions</th></tr></thead>
            <tbody>
              {filteredTables.slice((page - 1) * pageSize, page * pageSize).map((table) => (
                <tr key={table.id}>
                  <td>{table.name}</td>
                  <td>{table.zoneName}</td>
                  <td>{table.capacity}</td>
                  <td>{table.shape}</td>
                  <td><StatusBadge status={table.status} /></td>
                  <td><DateTimeCell value={table.createdAt} /></td>
                  <td><DateTimeCell value={table.updatedAt} /></td>
                  <td><ListActions onEdit={() => {}} onDelete={() => {}} editDisabled deleteDisabled editLabel={`Edit table ${table.name}`} deleteLabel={`Delete table ${table.name}`} /></td>
                </tr>
              ))}
              {!filteredTables.length && <tr><td colSpan={8} style={{ textAlign: "center", padding: 40 }}>No matching tables. Try changing your search or filters.</td></tr>}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={page}
          totalPages={Math.max(1, Math.ceil(filteredTables.length / pageSize))}
          totalItems={filteredTables.length}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
          itemLabel="tables"
          showWhenEmpty
        />
      </div>
    </div>
  );
}
