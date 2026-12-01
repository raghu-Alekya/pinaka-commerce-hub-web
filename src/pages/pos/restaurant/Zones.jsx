import { useMemo, useState } from "react";
import FiltersBar from "../../../components/FiltersBar";
import ListActions from "../../../components/ListActions";
import Pagination from "../../../components/Pagination";
import StatusBadge from "../../../components/StatusBadge";

const zones = [
  { id: "zone-indoor", name: "Indoor Dining", status: "Active", createdAt: "Apr 28, 2025, 10:30 AM", updatedAt: "May 02, 2025, 11:45 AM" },
  { id: "zone-outdoor", name: "Outdoor Seating", status: "Active", createdAt: "Apr 25, 2025, 02:15 PM", updatedAt: "Apr 29, 2025, 03:20 PM" },
  { id: "zone-private", name: "Private Room", status: "Inactive", createdAt: "Apr 20, 2025, 11:20 AM", updatedAt: "Apr 22, 2025, 01:10 PM" },
];

function DateTimeCell({ value }) {
  const [date, year, time] = String(value || "").split(", ");
  return <div className="store-table-datetime"><strong>{date && year ? `${date}, ${year}` : "—"}</strong>{time && <small>{time}</small>}</div>;
}

export default function Zones() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const filteredZones = useMemo(() => {
    const query = search.trim().toLowerCase();
    return zones.filter((zone) => {
      const matchesSearch = !query || zone.name.toLowerCase().includes(query);
      return matchesSearch && (!status || zone.status.toLowerCase() === status.toLowerCase());
    });
  }, [search, status]);

  const resetFilters = () => {
    setSearch("");
    setStatus("");
    setPage(1);
  };

  return (
    <div className="page-content stores-page" style={{ minHeight: 0, paddingBottom: 0 }}>
      <div className="page-header">
        <div>
          <h1>Zones</h1>
          <p>Manage restaurant dining zones.</p>
        </div>
        <div className="page-actions">
          <button className="add-store-btn btn-primary" type="button" disabled>
            <i className="bi bi-plus-lg" /> Add Zone
          </button>
        </div>
      </div>

      <div className="stores-card restaurant-listing-card restaurant-zones-listing-card" style={{ paddingBottom: 24 }}>
        <FiltersBar
          searchValue={search}
          onSearchChange={(value) => { setSearch(value); setPage(1); }}
          searchPlaceholder="Search zones..."
          searchAriaLabel="Search zones"
          filters={[{
            key: "status",
            label: "Filter zones by status",
            value: status,
            onChange: (value) => { setStatus(value); setPage(1); },
            options: [
              { label: "All Statuses", value: "" },
              { label: "Active", value: "Active" },
              { label: "Inactive", value: "Inactive" },
            ],
          }]}
          onClear={resetFilters}
          clearLabel="Reset"
        />

        <div className="table-responsive">
          <table className="table stores-table">
            <thead><tr><th>Zone Name</th><th>Status</th><th>Created At</th><th>Updated At</th><th>Actions</th></tr></thead>
            <tbody>
              {filteredZones.slice((page - 1) * pageSize, page * pageSize).map((zone) => (
                <tr key={zone.id}>
                  <td>{zone.name}</td>
                  <td><StatusBadge status={zone.status} /></td>
                  <td><DateTimeCell value={zone.createdAt} /></td>
                  <td><DateTimeCell value={zone.updatedAt} /></td>
                  <td><ListActions onEdit={() => {}} onDelete={() => {}} editDisabled deleteDisabled editLabel={`Edit zone ${zone.name}`} deleteLabel={`Delete zone ${zone.name}`} /></td>
                </tr>
              ))}
              {!filteredZones.length && <tr><td colSpan={5} style={{ textAlign: "center", padding: 40 }}>No matching zones. Try changing your search or filters.</td></tr>}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={page}
          totalPages={Math.max(1, Math.ceil(filteredZones.length / pageSize))}
          totalItems={filteredZones.length}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
          itemLabel="zones"
          showWhenEmpty
        />
      </div>
    </div>
  );
}
