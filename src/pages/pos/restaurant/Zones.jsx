import { listStoreZones } from "../../../api/zones";
import { useEffect, useMemo, useState } from "react";
import { PrimaryButton } from "../../../components/Buttons";
import FiltersBar from "../../../components/FiltersBar";
import ListActions from "../../../components/ListActions";
import Pagination from "../../../components/Pagination";
import StatusBadge from "../../../components/StatusBadge";

function DateTimeCell({ value }) {
  const date = value ? new Date(value) : null;
  if (!date || !Number.isFinite(date.getTime())) return <span>—</span>;
  return <div className="store-table-datetime"><strong>{date.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" })}</strong><small>{date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })}</small></div>;
}

export default function Zones({ merchantId, storeId }) {
  const [zones, setZones] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setZones([]);
    setPage(1);
    setLoading(true);
    setError("");
    listStoreZones(merchantId, storeId, { signal: controller.signal })
      .then(rows => { if (!controller.signal.aborted) setZones(rows); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message || "Unable to load zones."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [merchantId, storeId, attempt]);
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
  }, [zones, search, status]);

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
          <PrimaryButton disabled>
            <i className="bi bi-plus-lg" /> Add Zone
          </PrimaryButton>
        </div>
      </div>

      {error && <div role="alert">{error} <button type="button" onClick={() => setAttempt(value => value + 1)}>Retry</button></div>}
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
              {!filteredZones.length && <tr><td colSpan={5} style={{ textAlign: "center", padding: 40 }}>{loading ? "Loading zones…" : error ? "Zones could not be loaded." : zones.length ? "No matching zones. Try changing your search or filters." : "No zones found for this store."}</td></tr>}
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
