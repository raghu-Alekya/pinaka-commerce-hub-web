import { Link2 } from "lucide-react";
import { listStoreTables } from "../../../api/tables";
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

const mergeDetailStyle = { display: "block", maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };

export default function Tables({ merchantId, storeId }) {
  const [tables, setTables] = useState([]);
  const [zoneOptions, setZoneOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setTables([]);
    setZoneOptions([]);
    setZone("");
    setPage(1);
    setLoading(true);
    setError("");
    listStoreTables(merchantId, storeId, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return;
        setTables(result.tables);
        setZoneOptions(result.zones.map(zone => ({ value: zone.id, label: zone.name })));
      })
      .catch(err => { if (!controller.signal.aborted) setError(err.message || "Unable to load tables."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [merchantId, storeId, attempt]);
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
  }, [tables, search, status, zone]);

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
          <PrimaryButton disabled>
            <i className="bi bi-plus-lg" /> Add Table
          </PrimaryButton>
        </div>
      </div>

      {error && <div role="alert">{error} <button type="button" onClick={() => setAttempt(value => value + 1)}>Retry</button></div>}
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
            <thead><tr><th>Table Name</th><th>Zone</th><th>Capacity</th><th>Shape</th><th>Merge Details</th><th>Status</th><th>Created At</th><th>Updated At</th><th>Actions</th></tr></thead>
            <tbody>
              {filteredTables.slice((page - 1) * pageSize, page * pageSize).map((table) => (
                <tr key={table.id}>
                  <td><div className="store-table-datetime"><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{table.name}{table.isMerged && <span title="Merged table" style={{ display: "inline-flex", color: "#6955d8", flexShrink: 0 }}><Link2 size={18} strokeWidth={2.5} role="img" aria-label="Merged table" /></span>}</span>{table.mergeRole && table.mergeRole !== "—" && <small>{table.mergeRole.charAt(0).toUpperCase() + table.mergeRole.slice(1)}</small>}</div></td>
                  <td>{table.zoneName}</td>
                  <td>{table.capacity}</td>
                  <td>{table.shape}</td>
                  <td>{table.isMerged ? <div className="store-table-datetime">
                    <strong>Merged</strong>
                    {table.hasParentTable && <small style={mergeDetailStyle} title={`Parent: ${table.parentTableName}`}>Parent: {table.parentTableName}</small>}
                    {table.childTableNames.length > 0 && <small style={mergeDetailStyle} title={`Child: ${table.childTableNames.join(", ")}`}>Child: {table.childTableNames.join(", ")}</small>}
                  </div> : "—"}</td>
                  <td><StatusBadge status={table.status} /></td>
                  <td><DateTimeCell value={table.createdAt} /></td>
                  <td><DateTimeCell value={table.updatedAt} /></td>
                  <td><ListActions onEdit={() => {}} onDelete={() => {}} editDisabled deleteDisabled editLabel={`Edit table ${table.name}`} deleteLabel={`Delete table ${table.name}`} /></td>
                </tr>
              ))}
              {!filteredTables.length && <tr><td colSpan={9} style={{ textAlign: "center", padding: 40 }}>{loading ? "Loading tables…" : error ? "Tables could not be loaded." : tables.length ? "No matching tables. Try changing your search or filters." : "No tables found for this store."}</td></tr>}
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
