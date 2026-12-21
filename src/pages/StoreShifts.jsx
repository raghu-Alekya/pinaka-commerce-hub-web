import { useEffect, useMemo, useState } from "react";
import { listStoreShifts, normalizeShift, getShiftById } from "../api/storeShifts";
import { listStoreSafeDrops } from "../api/storeSafeDrops";
import FilterDropdown from "../components/FilterDropdown";
import { BackButton } from "../components/Buttons";
import CustomDateRange from "../components/CustomDateRange";
import Pagination from "../components/Pagination";
import ListActions from "../components/ListActions";
import StatusBadge from "../components/StatusBadge";
import { formatCurrency } from "../utils/currency";
import "../styles/store-shifts.css";

const dateLabel = (value) => !value ? "—" : new Date(`${value}T12:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const localIsoDate = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
function dateBoundsForPreset(preset) {
  const today = new Date();
  const end = localIsoDate(today);
  if (preset === "today") return [end, end];
  if (preset === "week") {
    const start = new Date(today);
    start.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    return [localIsoDate(start), end];
  }
  if (preset === "month") return [localIsoDate(new Date(today.getFullYear(), today.getMonth(), 1)), end];
  return ["", ""];
}
const timeLabel = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  return date.toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: true,
  });
};
const tableTimeLabel = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  return <span className="sm-table-datetime">
    <span>{date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</span>
    <span>{date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: true })}</span>
  </span>;
};
const count = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

function isRestaurantStore(store = {}) {
  const candidates = [
    store.storeTypeName, store.store_type_name, store.storeTypeCode, store.store_type_code,
    store.storeTypeId, store.store_type_id,
    store.type?.name, store.type?.code, store.storeType?.name, store.storeType?.code,
    store.storeType?.title, store.storeType?.label, store.store_type?.name, store.store_type?.code,
    typeof store.storeType === "string" ? store.storeType : "",
    typeof store.store_type === "string" ? store.store_type : "",
    typeof store.type === "string" ? store.type : "",
  ];
  return candidates.some(value => /\brestaurants?\b/i.test(String(value || "").replace(/[_-]+/g, " ")));
}

function shiftEmployeeEntries(values, employees) {
  return (Array.isArray(values) ? values : []).map((value, index) => {
    const item = value && typeof value === "object" ? value : {};
    const id = String(item.employeeId ?? item.employee_id ?? item.employeeUuid ?? item.employee_uuid ?? item.id ?? value ?? "").trim();
    const employee = employees.find(candidate => [candidate.id, candidate.employeeId, candidate.code].some(candidateId => candidateId && String(candidateId) === id));
    return {
      key: id || `employee-${index}`,
      label: employee?.name || item.name || item.employeeName || item.employee_name || id || `Employee ${index + 1}`,
      code: employee?.code || item.employeeCode || item.employee_code || "",
    };
  });
}
export default function StoreShifts({ merchantId, storeId, store }) {
  const money = (value) => formatCurrency(value, store?.currency, store?.currencySymbol);
  const [selectedShift, setSelectedShift] = useState(null);
  const [records, setRecords] = useState([]);
  const [devices, setDevices] = useState([]);
  const [deviceError, setDeviceError] = useState("");
  const [employees, setEmployees] = useState([]);
  const [employeeError, setEmployeeError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [shiftDetails, setShiftDetails] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setRecords([]);
    setEmployees([]);
    setDevices([]);
    setDeviceError("");
    setEmployeeError("");
    setDraft(current => ({ ...current, startedBy: "", closedBy: "", device: "" }));
    setFilters(current => ({ ...current, startedBy: "", closedBy: "", device: "" }));
    setSelectedShift(null);
    setPage(1);
    setLoading(true);
    setError("");
    listStoreShifts(merchantId, storeId, { signal: controller.signal, onEmployees: setEmployees, onEmployeeError: setEmployeeError, onDevices: setDevices, onDeviceError: setDeviceError })
      .then((shifts) => {
        if (!controller.signal.aborted) setRecords(shifts.map(normalizeShift));
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Unable to load shifts.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [merchantId, storeId, reload]);

  useEffect(() => {
  if (!selectedShift) return;

  const controller = new AbortController();
  const requestShiftId = [selectedShift.id, selectedShift.shiftid, selectedShift.shiftId, selectedShift.shift_id, selectedShift.shift_uuid, selectedShift.uuid].find(value => value && value !== "—");

  setShiftDetails(null);
  setDetailsLoading(true);
  setDetailsError("");

  getShiftById(storeId, requestShiftId, { signal: controller.signal })
    .then((data) => {
      if (!controller.signal.aborted) {
        const detail = normalizeShift(data);
        setShiftDetails({
          ...detail,
          orders: detail.orders ?? selectedShift.orders,
          voidItems: detail.voidItems ?? selectedShift.voidItems,
          cancelledOrders: detail.cancelledOrders ?? selectedShift.cancelledOrders,
          openingSafeCash: detail.openingSafeCash ?? selectedShift.openingSafeCash,
          safeDrop: detail.safeDrop ?? selectedShift.safeDrop,
          safeDrops: detail.safeDrops?.length ? detail.safeDrops : selectedShift.safeDrops || [],
          openedBy: detail.openedBy || selectedShift.openedBy,
          openedCode: detail.openedCode || selectedShift.openedCode,
          openDevice: selectedShift.openingDeviceName || selectedShift.openDevice || detail.openDevice,
          closedBy: detail.closedBy || selectedShift.closedBy,
          closedByEmployeeId: detail.closedByEmployeeId || selectedShift.closedByEmployeeId,
          closedCode: detail.closedCode || selectedShift.closedCode,
          closeDevice: selectedShift.closingDeviceName || selectedShift.closeDevice || detail.closeDevice,
        });
        listStoreSafeDrops(storeId, { signal: controller.signal })
          .then((records) => {
            if (controller.signal.aborted) return;
            const related = records.filter((record) => String(record.shift_id || record.safe_data?.shift_id || "") === String(requestShiftId));
            if (!related.length) return;
            const total = related.reduce((sum, record) => sum + Number(record.safe_data?.total_cash ?? record.total_cash ?? record.amount ?? record.total ?? 0), 0);
            setShiftDetails((current) => current ? { ...current, safeDrop: total, safeDrops: related } : current);
          })
          .catch(() => {});
      }
    })
    .catch((error) => {
      if (!controller.signal.aborted) {
        setDetailsError(
          error.message || "Unable to load shift details."
        );
      }
    })
    .finally(() => {
      if (!controller.signal.aborted) {
        setDetailsLoading(false);
      }
    });

  return () => controller.abort();
}, [selectedShift]);

  const [draft, setDraft] = useState({ from: "", to: "", status: "", startedBy: "", closedBy: "", device: "" });
  const [filters, setFilters] = useState(draft);
  const [datePreset, setDatePreset] = useState("any");
  const [showDateRange, setShowDateRange] = useState(false);
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const filtered = useMemo(() => records.filter((row) =>
    (!filters.from || row.date >= filters.from) && (!filters.to || row.date <= filters.to)
    && (!searchQuery || `${row.id} ${row.openedBy} ${row.openedCode} ${row.closedBy} ${row.closedCode} ${row.openDevice} ${row.closeDevice}`.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    && (!filters.status || row.status.toLowerCase() === filters.status)
    && (!filters.startedBy || row.openedByEmployeeId === filters.startedBy)
    && (!filters.closedBy || row.closedByEmployeeId === filters.closedBy)
    && (!filters.device || devices.find(device => device.id === filters.device)?.ids.some(id => row.deviceIds.includes(id))),
  ), [records, filters, searchQuery, devices]);
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const updateDraft = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };
  const reset = () => {
    const cleared = { from: "", to: "", status: "", startedBy: "", closedBy: "", device: "" };
    setDraft(cleared); setFilters(cleared); setDatePreset("any"); setShowDateRange(false); setCustomStart(""); setCustomEnd(""); setSearchQuery(""); setPage(1);
  };
  const chooseDatePreset = (preset) => {
    setDatePreset(preset);
    if (preset === "custom") {
      setCustomStart(draft.from);
      setCustomEnd(draft.to);
      setShowDateRange(true);
      return;
    }
    const [from, to] = dateBoundsForPreset(preset);
    setDraft((current) => ({ ...current, from, to }));
    setFilters((current) => ({ ...current, from, to }));
    setPage(1);
    setShowDateRange(false);
  };

if (selectedShift) {
  if (detailsLoading && !shiftDetails) {
    return <p>Loading shift details...</p>;
  }

  if (detailsError) {
    return (
      <section>
        <p role="alert">{detailsError}</p>
        <button
          type="button"
          onClick={() => setSelectedShift({ ...selectedShift })}
        >
          Retry
        </button>
        <BackButton
          onClick={() => {
            setSelectedShift(null);
            setShiftDetails(null);
          }}
        >
          Back to Shift Management
        </BackButton>
      </section>
    );
  }

  return (
    <ShiftDetails
      shift={shiftDetails || selectedShift}
      store={store}
      employees={employees}
      onBack={() => {
        setSelectedShift(null);
        setShiftDetails(null);
      }}
    />
  );
}
  return <section className="sm-screen pb-4" aria-label="Store shift management">
    <header className="sm-page-heading">
      <div><h1>Shift Management</h1><p>View and manage store-level shifts. A shift remains open until it is closed.</p></div>
    </header>

    <div className="sm-filter-anchor pch-date-range-anchor">
      <div className="sm-filter-card">
        <label className="sm-search-control"><i className="bi bi-search" aria-hidden="true" /><span className="sr-only">Search shifts</span><input aria-label="Search shifts" placeholder="Search shifts..." value={searchQuery} onChange={(event) => { setSearchQuery(event.target.value); setPage(1); }} /></label>
        <FilterDropdown aria-label="Filter by date" value={datePreset} onChange={(event) => chooseDatePreset(event.target.value)}><option value="any">Any Date</option><option value="today">Today</option><option value="week">This Week</option><option value="month">This Month</option><option value="custom">Custom Date Range</option></FilterDropdown>
        <FilterDropdown aria-label="Filter by status" value={draft.status} onChange={(event) => updateDraft("status", event.target.value)}><option value="">Status</option><option value="open">Open</option><option value="closed">Closed</option></FilterDropdown>
        <FilterDropdown aria-label="Filter by started by" value={draft.startedBy} onChange={(event) => updateDraft("startedBy", event.target.value)}><option value="">Started By</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}</FilterDropdown>
        <FilterDropdown aria-label="Filter by closed by" value={draft.closedBy} onChange={(event) => updateDraft("closedBy", event.target.value)}><option value="">Closed By</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}</FilterDropdown>
        <FilterDropdown aria-label="Filter by device" value={draft.device} onChange={(event) => updateDraft("device", event.target.value)}><option value="">Device</option>{devices.map((device) => <option key={device.id} value={device.id}>{device.name}</option>)}</FilterDropdown>
        <button type="button" className="sm-reset-button" onClick={reset}><i className="bi bi-arrow-counterclockwise" aria-hidden="true" /> Reset</button>
      </div>
      {showDateRange && <CustomDateRange
        startDate={customStart}
        endDate={customEnd}
        onStartDateChange={setCustomStart}
        onEndDateChange={setCustomEnd}
        openBelow
        onApply={(from, to) => { setDraft((current) => ({ ...current, from, to })); setFilters((current) => ({ ...current, from, to })); setPage(1); setDatePreset("custom"); setShowDateRange(false); }}
        onClear={() => { setDraft((current) => ({ ...current, from: "", to: "" })); setFilters((current) => ({ ...current, from: "", to: "" })); setDatePreset("any"); setShowDateRange(false); setPage(1); }}
      />}
    </div>

    {deviceError && <div role="alert">{deviceError} <button type="button" className="sm-button-outline" onClick={() => setReload(value => value + 1)}>Retry</button></div>}
    {employeeError && <div role="alert">{employeeError} <button type="button" className="sm-button-outline" onClick={() => setReload(value => value + 1)}>Retry</button></div>}
    {error && <div role="alert">{error} <button type="button" className="sm-button-outline" onClick={() => setReload((value) => value + 1)}>Retry</button></div>}

      <div className="sm-table-wrap mb-0"><table className="sm-table"><thead><tr><th>Opened By</th><th>Open Time</th><th>Closed By</th><th>Close Time</th><th>Duration</th><th>Opening Balance</th><th>Closing Balance</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{visible.map((shift) => <tr key={shift.id} style={{ cursor: "pointer" }} onClick={(event) => { if (event.target.closest('button, a, input, select, textarea, label, [role="button"], [contenteditable="true"]')) return; setSelectedShift(shift); }}><td>{shift.openedBy || "—"}{shift.openedCode && <small>({shift.openedCode})</small>}</td><td>{tableTimeLabel(shift.openTime)}</td><td>{shift.closedBy ? <>{shift.closedBy}{shift.closedCode && <small>({shift.closedCode})</small>}</> : "—"}</td><td>{tableTimeLabel(shift.closeTime)}</td><td>{shift.duration}</td><td>{money(shift.openingBalance)}</td><td>{money(shift.closingBalance)}</td><td><StatusBadge status={shift.status === "Open" ? "Active" : "Inactive"}>{shift.status}</StatusBadge></td><td><ListActions onView={() => setSelectedShift(shift)} viewLabel={`View shift ${shift.id}`} /></td></tr>)}
          {!visible.length && <tr><td colSpan={9} className="sm-empty">{loading ? "Loading shifts…" : error ? "Shift records could not be loaded." : records.length ? "No shift records match these filters." : "No shifts found for this store."}</td></tr>}
        </tbody>
      </table></div>
      <div className="sm-pagination-wrapper mt-4 mb-0">
        <Pagination
        currentPage={page}
        totalPages={Math.max(1, Math.ceil(filtered.length / pageSize))}
        totalItems={filtered.length}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
        itemLabel="items"
        showWhenEmpty
        pageSizeOptions={[5, 10, 25, 50]}
      />
      </div>
  </section>;
}

function ReadOnlyShiftField({ label, value, status }) {
  return <label className={`sm-readonly-field${status ? ` is-${String(status).toLowerCase()}` : ""}`}>
    <span>{label}</span>
    <input type="text" value={value == null || value === "" ? "—" : String(value)} readOnly aria-label={label} />
  </label>;
}

function ShiftDetails({ shift, store, employees = [], onBack }) {
  const money = (value) => formatCurrency(value, store?.currency, store?.currencySymbol);
  const restaurantStore = isRestaurantStore(store);
  const presentEmployees = shiftEmployeeEntries(shift.shiftEmp, employees);
  const absentEmployees = shiftEmployeeEntries(shift.shiftAbsentEmp, employees);
  const metrics = [
    ["Total Orders", shift.orders, "bi-file-earmark-text"],
    ["Total Sales", shift.sales, "bi-currency-rupee"],
    ["Payouts", shift.payouts, "bi-credit-card"],
    ["Cashback", shift.cashback, "bi-gift"],
    ["Refund", shift.refund, "bi-arrow-repeat"],
    ["Void Items", shift.voidItems, "bi-slash-circle"],
    ["Cancelled Orders", shift.cancelledOrders, "bi-x-circle"],
    ["Assigned Staff", shift.assignedStaff, "bi-people"],
    ["Till Amount", shift.tillAmount, "bi-cash-stack"],
    ["Opening Safe Cash", shift.openingSafeCash, "bi-safe"],
    ["Vendor Payments", shift.vendorPayments, "bi-shop"],
  ].filter(([label]) => !restaurantStore || !["Payouts", "Cashback", "Refund", "Void Items", "Assigned Staff", "Till Amount", "Opening Safe Cash", "Vendor Payments"].includes(label));
  const difference = shift.cashDifference ?? (shift.actualClosing == null || shift.expectedClosing == null ? null : shift.actualClosing - shift.expectedClosing);
  return <section className="sm-screen sm-detail-screen" aria-label="Shift details">
    <header className="sm-detail-heading"><div><h1>Shift Details</h1><p>View complete information for the selected shift.</p></div><BackButton onClick={onBack}>Back to Shift Management</BackButton></header>
    <section className="sm-detail-overview">
      <div className="sm-info-block"><h2><i className="bi bi-clock" /> Shift Information</h2><div className="sm-readonly-fields"><ReadOnlyShiftField label="Shift ID" value={shift.id} /><ReadOnlyShiftField label="Title" value={shift.title} /><ReadOnlyShiftField label="Shift Date" value={`${dateLabel(shift.date)} ${shift.date ? `(${new Date(`${shift.date}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long" })})` : ""}`} /><ReadOnlyShiftField label="Status" value={shift.status} status={shift.status} /><ReadOnlyShiftField label="Duration" value={shift.duration} /><ReadOnlyShiftField label="Store" value={store?.name || store?.storeName} /></div></div>
      <div className="sm-info-block"><h2><i className="bi bi-person-circle" /> Opened By</h2><div className="sm-readonly-fields"><ReadOnlyShiftField label="Employee" value={`${shift.openedBy || "—"}${shift.openedCode ? ` (${shift.openedCode})` : ""}`} /><ReadOnlyShiftField label="Device" value={shift.openDevice} /><ReadOnlyShiftField label="Open Time" value={timeLabel(shift.openTime)} /><ReadOnlyShiftField label="Opening Balance" value={money(shift.openingBalance)} /></div></div>
      <div className="sm-info-block"><h2><i className="bi bi-person-circle" /> Closed By</h2><div className="sm-readonly-fields"><ReadOnlyShiftField label="Employee" value={shift.closedBy ? `${shift.closedBy}${shift.closedCode ? ` (${shift.closedCode})` : ""}` : "—"} /><ReadOnlyShiftField label="Device" value={shift.closeDevice} /><ReadOnlyShiftField label="Close Time" value={timeLabel(shift.closeTime)} /><ReadOnlyShiftField label="Closing Balance" value={money(shift.closingBalance)} /></div></div>
    </section>
    <section className="sm-detail-data-card"><div className={`sm-metric-grid ${restaurantStore ? "sm-metric-grid-restaurant" : ""}`}>{metrics.map(([label, value, icon]) => <div className="sm-metric" key={label}><span className="sm-metric-icon"><i className={`bi ${icon}`} aria-hidden="true" /></span><span className="sm-metric-copy"><span>{label}</span><strong>{value == null ? "—" : ["Total Orders", "Void Items", "Cancelled Orders", "Assigned Staff"].includes(label) ? count(value) : money(value)}</strong></span></div>)}</div>
      {restaurantStore && <div className="sm-restaurant-attendance">
        {[
          { title: "Present Employees", state: "present", icon: "bi-person-check-fill", emptyIcon: "bi-people", entries: presentEmployees },
          { title: "Absent Employees", state: "absent", icon: "bi-person-x-fill", emptyIcon: "bi-person-dash", entries: absentEmployees },
        ].map(group => <section className={`sm-attendance-card sm-attendance-card-${group.state}`} key={group.state}>
          <header className="sm-attendance-card-header">
            <span className="sm-attendance-icon"><i className={`bi ${group.icon}`} aria-hidden="true" /></span>
            <div className="sm-attendance-heading-copy"><h3>{group.title}</h3><p>{group.entries.length === 1 ? "1 employee" : `${group.entries.length} employees`}</p></div>
            <span className="sm-attendance-count">{group.entries.length}</span>
          </header>
          {group.entries.length ? <ul className="sm-attendance-list">{group.entries.map(employee => <li key={employee.key}>
            <span className="sm-attendance-avatar" aria-hidden="true">{employee.label.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase()}</span>
            <span className="sm-attendance-employee"><strong>{employee.label}</strong>{employee.code && <small>{employee.code}</small>}</span>
            <i className={`bi ${group.state === "present" ? "bi-check-circle-fill" : "bi-dash-circle"} sm-attendance-status-icon`} aria-hidden="true" />
          </li>)}</ul> : <div className="sm-attendance-empty"><i className={`bi ${group.emptyIcon}`} aria-hidden="true" /><span>No {group.state} employees recorded for this shift.</span></div>}
        </section>)}
      </div>}
      {!restaurantStore && (
            <div className="sm-detail-tables"><section><h3><i className="bi bi-file-earmark-text" /> Transaction Summary</h3><table><thead><tr><th>Payment Method</th><th>Amount</th></tr></thead><tbody>{["Cash", "Card", "EBT", "Pay Later"].map((method) => { const value = method === "Cash" ? shift.cashSales : method === "Card" ? shift.cardSales : method === "EBT" ? shift.ebtSales : shift.payLater; return <tr key={method}><td>{method}</td><td>{value == null ? "—" : money(value)}</td></tr>; })}<tr className="sm-total-row"><td>Total Sales</td><td>{shift.sales == null ? "—" : money(shift.sales)}</td></tr></tbody></table></section><section><h3><i className="bi bi-cash-stack" /> Cash Details</h3><table><thead><tr><th>Cash Details</th><th>Amount</th></tr></thead><tbody><tr><td>Opening Balance</td><td>{shift.openingBalance == null ? "—" : money(shift.openingBalance)}</td></tr><tr><td>Safe Drop Total</td><td>{shift.safeDrop == null ? "—" : money(shift.safeDrop)}</td></tr><tr><td>Closing Balance</td><td>{shift.closingBalance == null ? "—" : money(shift.closingBalance)}</td></tr><tr className="sm-difference-row"><td>Over/Short</td><td>{difference == null ? "—" : money(difference)}</td></tr></tbody></table></section></div>
      )}
      {!restaurantStore && (shift.notes || shift.shiftClosingNotes) && <div className="sm-detail-tables"><section>{shift.notes && <><h3>Shift Notes</h3><p>{shift.notes}</p></>}{shift.shiftClosingNotes && <><h3>Closing Notes</h3><p>{shift.shiftClosingNotes}</p></>}</section></div>}
    </section>
  </section>;
}
