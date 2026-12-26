import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { isUnrestricted } from "../auth/permissions";
import { getSalesReport, getShiftSalesReport } from "../api/reports";
import FilterDropdown from "../components/FilterDropdown";
import { CalendarField } from "../components/CustomDateRange";
import { formatCurrency as formatFullCurrency } from "../utils/currency";
import "../styles/reports.css";

function formatCurrency(value, currency, currencySymbol) {
  const amount = Number(value) || 0;
  if (Math.abs(amount) < 1000) return formatFullCurrency(amount, currency, currencySymbol);
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      notation: "compact",
      maximumFractionDigits: 1,
    }).formatToParts(amount).map(part => part.type === "currency" && currencySymbol ? currencySymbol : part.value).join("");
  } catch {
    return formatFullCurrency(amount, currency, currencySymbol);
  }
}

const PAGE_SIZE = 100;
const MAX_REPORT_PAGES = 50;
const RANGE_OPTIONS = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
];

function merchantIdFromUser(user = {}) {
  const merchant = user.merchant || user.merchantDetails || user.merchant_details || {};
  return String(user.merchantId || user.merchant_id || user.merchantUuid || user.merchant_uuid
    || merchant.merchantId || merchant.merchant_id || merchant.id || merchant._id || "");
}

function localDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function startOfWeek(date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

function getSalesBuckets(range, now) {
  if (range === "monthly") {
    const year = now.getFullYear();
    return {
      start: new Date(year, 0, 1),
      end: new Date(year, 11, 31, 23, 59, 59, 999),
      buckets: Array.from({ length: 12 }, (_, month) => ({
        label: new Date(year, month, 1).toLocaleDateString("en-US", { month: "short" }),
        start: new Date(year, month, 1),
        end: new Date(year, month + 1, 0, 23, 59, 59, 999),
      })),
    };
  }
  if (range === "weekly") {
    const year = now.getFullYear();
    const month = now.getMonth();
    const first = new Date(year, month, 1);
    const days = new Date(year, month + 1, 0).getDate();
    const count = Math.ceil(days / 7);
    return {
      start: first,
      end: new Date(year, month + 1, 0, 23, 59, 59, 999),
      buckets: Array.from({ length: count }, (_, index) => ({
        label: `Week ${index + 1}`,
        start: new Date(year, month, index * 7 + 1),
        end: new Date(year, month, Math.min((index + 1) * 7, days), 23, 59, 59, 999),
      })),
    };
  }
  const start = startOfWeek(now);
  return {
    start,
    end: new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59, 999),
    buckets: Array.from({ length: 7 }, (_, index) => {
      const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
      return { label: day.toLocaleDateString("en-US", { weekday: "short" }), start: day, end: new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 999) };
    }),
  };
}

function getEmployeeRange(range, date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (range === "weekly") {
    const weekStart = startOfWeek(start);
    return { start: weekStart, end: new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6, 23, 59, 59, 999) };
  }
  if (range === "monthly") {
    return { start: new Date(start.getFullYear(), start.getMonth(), 1), end: new Date(start.getFullYear(), start.getMonth() + 1, 0, 23, 59, 59, 999) };
  }
  return { start, end: new Date(start.getFullYear(), start.getMonth(), start.getDate(), 23, 59, 59, 999) };
}

function orderDate(order) {
  const date = new Date(order.createdAt || "");
  return Number.isNaN(date.getTime()) ? null : date;
}

function isReportableSale(order) {
  return !/cancel|refund|fail|void/i.test(String(order.status || ""));
}

function ReportMetric({ label, value, icon, tone, detail }) {
  return <article className={`reports-metric ${tone || "blue"}`}>
    <span className="reports-metric-icon"><i className={`bi ${icon}`} /></span>
    <div className="reports-metric-copy"><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>
  </article>;
}

function ReportTypeSelect({ value, onChange }) {
  return <label className="reports-type-select"><span>Report</span>
    <FilterDropdown aria-label="Report type" className="reports-type-native-select" value={value} onChange={onChange}>
      <option value="sales">Sales</option>
      <option value="employee-sales">Employee Sales</option>
    </FilterDropdown>
  </label>;
}

function ReportBarChart({ title, labels, values, salesValues = [], orderValues = [], currency, currencySymbol, money = false, legend, emptyMessage = "No data for this period" }) {
  const maxValue = Math.max(0, ...values);
  const magnitude = maxValue > 0 ? 10 ** Math.floor(Math.log10(maxValue)) : 1;
  const step = maxValue > 0 ? Math.ceil(maxValue / (magnitude * 4)) * magnitude : 1;
  const chartMaximum = step * 4;
  const hasData = values.some((value) => value > 0);
  const ticks = Array.from({ length: 5 }, (_, index) => chartMaximum - index * step);
  const formatTick = (value) => money ? formatCurrency(value, currency, currencySymbol) : Number(value).toLocaleString();
  const formatAxisTick = (value) => money
    ? formatCurrency(value, currency, currencySymbol)
    : Number(value).toLocaleString();

  return (
    <section className="reports-card reports-chart-card">
      <div className="reports-card-heading">
        <h2>{title}</h2>
        {hasData && legend && <span className="reports-legend"><i />{legend}</span>}
      </div>
      {hasData ? <div className="reports-chart" role="img" aria-label={`${title}: ${labels.map((label, index) => `${label} ${formatTick(values[index])}`).join(", ")}`}>
        <div className="reports-y-axis">{ticks.map((tick, index) => <span key={`${tick}-${index}`}>{formatAxisTick(tick)}</span>)}</div>
        <div className="reports-chart-main">
          <div className="reports-grid-lines">{ticks.map((tick, index) => <span key={`${tick}-${index}`} />)}</div>
          <div className="reports-bars" style={{ "--report-bar-count": labels.length }}>
            {labels.map((label, index) => {
              const value = values[index] || 0;
              const height = chartMaximum ? Math.max(value > 0 ? 1 : 0, value / chartMaximum * 100) : 0;
              return <div className="reports-bar-column" key={`${label}-${index}`} tabIndex={0} aria-label={`${label}: ${money ? "Sales" : "Orders"} ${formatTick(value)}`}>
                <div className="reports-bar-track"><span className="reports-bar" style={{ height: `${height}%` }} /></div>
                <span className="reports-bar-tooltip" role="tooltip">
                  <span>{money ? "Sales" : "Orders"}: {formatTick(value)}</span>
                </span>
                <span className="reports-x-label">{label}</span>
              </div>;
            })}
          </div>
        </div>
      </div> : <div className="reports-empty-chart"><i className="bi bi-bar-chart" /><span>{emptyMessage}</span></div>}
    </section>
  );
}

export default function Reports({ merchantId: scopedMerchantId, storeId: scopedStoreId, store, embedded = false } = {}) {
  const { user } = useAuth();
  const [reportType, setReportType] = useState("sales");
  const [range, setRange] = useState("daily");
  const [selectedDate, setSelectedDate] = useState(() => localDateKey(new Date()));
  const [employeeReport, setEmployeeReport] = useState({ totalSales: 0, totalOrders: 0, shifts: [] });
  const [salesReport, setSalesReport] = useState({ totalSales: 0, totalOrders: 0, chart: [] });
  const [reportCurrency, setReportCurrency] = useState();
  const currency = store?.currency || reportCurrency;
  const currencySymbol = store?.currencySymbol;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [truncated, setTruncated] = useState(false);
  const adminView = isUnrestricted(user);
  const merchantId = scopedMerchantId || merchantIdFromUser(user);
  const reportDate = useMemo(() => {
    const date = new Date(`${selectedDate}T00:00:00`);
    return Number.isNaN(date.getTime()) ? new Date() : date;
  }, [selectedDate]);
  const salesPeriod = useMemo(() => getSalesBuckets(range, new Date()), [range]);
  const employeePeriod = useMemo(() => getEmployeeRange(range, reportDate), [range, reportDate]);
  const employeePeriodDescription = reportDate.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setTruncated(false);
    (async () => {
      if (reportType === "sales") {
        const report = await getSalesReport({ type: range, merchantId: scopedMerchantId || (adminView ? undefined : merchantId || undefined), storeId: scopedStoreId || undefined });
        if (active) {
          setSalesReport(report);
          setReportCurrency(report.currency);
        }
        return;
      }
      const report = await getShiftSalesReport({ date: selectedDate, merchantId: scopedMerchantId || (adminView ? undefined : merchantId || undefined), storeId: scopedStoreId || undefined });
      if (active) {
        setEmployeeReport(report);
        setReportCurrency(report.currency);
      }
    })().catch((loadError) => {
      if (active) {
        setEmployeeReport({ totalSales: 0, totalOrders: 0, shifts: [] });
        setSalesReport({ totalSales: 0, totalOrders: 0, chart: [] });
        setError(loadError?.message || "Unable to load report data.");
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [range, adminView, employeePeriod.start, merchantId, reportDate, reportType, salesPeriod.start, scopedMerchantId, scopedStoreId]);

  const employeeRows = employeeReport.shifts;

  const periodValues = {
    values: salesReport.chart.map(row => row.sales),
    counts: salesReport.chart.map(row => row.orders),
  };

  const salesTotal = reportType === "employee-sales"
    ? employeeReport.totalSales
    : salesReport.totalSales;
  const orderTotal = reportType === "employee-sales"
    ? employeeReport.totalOrders
    : salesReport.totalOrders;
  const employeeLabels = employeeRows.slice(0, 10).map((employee) => employee.name);
  const employeeSales = employeeRows.slice(0, 10).map((employee) => employee.sales);
  const employeeOrders = employeeRows.slice(0, 10).map((employee) => employee.orders);
  const topEmployee = employeeRows[0];
  const periodDescription = range === "monthly" ? "Year to date" : range === "weekly" ? "This month" : "This week";

  return <div className={`page-content reports-page${embedded ? " is-embedded" : ""}`}>
    <header className="reports-page-header">
      <div className="reports-heading-main">
        <div><h1>Reports</h1><p>Review sales performance and employee results.</p></div>
      </div>
    </header>

    {error && <div className="reports-message is-error" role="alert"><i className="bi bi-exclamation-circle" />{error}</div>}
    {truncated && <div className="reports-message"><i className="bi bi-info-circle" />Showing the latest {(MAX_REPORT_PAGES * PAGE_SIZE).toLocaleString()} orders for this period.</div>}

    {reportType === "sales" ? <>
      <section className="reports-toolbar">
        <div><h2>Sales overview</h2></div>
      </section>
      <div className="reports-metrics-grid reports-sales-controls-grid">
        <div className="reports-metric-slot reports-type-slot">
          <ReportTypeSelect value={reportType} onChange={(event) => setReportType(event.target.value)} />
        </div>
        <div className="reports-metric-slot reports-period-slot">
          <span className="reports-control-label">Period</span>
          <div className="reports-period-tabs" role="group" aria-label="Sales report period">
            {RANGE_OPTIONS.map((option) => <button key={option.value} type="button" className={range === option.value ? "active" : ""} aria-pressed={range === option.value} onClick={() => setRange(option.value)}>{option.label}</button>)}
          </div>
        </div>
      </div>
      {loading ? <div className="reports-loading"><span className="sync-spinner" />Loading sales report…</div> : <div className="reports-chart-grid">
        <ReportBarChart title="Sales trend" labels={salesReport.chart.map(row => row.label)} values={periodValues.values} salesValues={periodValues.values} orderValues={periodValues.counts} currency={currency} currencySymbol={currencySymbol} money emptyMessage="No sales data for this period" />
        <ReportBarChart title="Orders trend" labels={salesReport.chart.map(row => row.label)} values={periodValues.counts} salesValues={periodValues.values} orderValues={periodValues.counts} currency={currency} currencySymbol={currencySymbol} emptyMessage="No orders for this period" />
      </div>}
    </> : <>
      <section className="reports-toolbar reports-employee-toolbar">
        <div><h2>Employee sales</h2></div>
      </section>
      <div className="reports-metrics-grid reports-sales-controls-grid reports-employee-controls-grid">
        <div className="reports-metric-slot reports-type-slot">
          <ReportTypeSelect value={reportType} onChange={(event) => setReportType(event.target.value)} />
        </div>
        <div className="reports-metric-slot reports-date-slot">
          <div className="reports-date-control"><span className="reports-control-label">Date</span><CalendarField label="Date" value={selectedDate} max={localDateKey(new Date())} showLabel={false} onChange={setSelectedDate} /></div>
        </div>
      </div>
      {loading ? <div className="reports-loading"><span className="sync-spinner" />Loading employee report…</div> : <>
        <div className="reports-chart-grid reports-employee-charts">
          <ReportBarChart title="Sales by employee" labels={employeeLabels} values={employeeSales} salesValues={employeeSales} orderValues={employeeOrders} currency={currency} currencySymbol={currencySymbol} money emptyMessage="No sales data for this period" />
          <ReportBarChart title="Orders by employee" labels={employeeLabels} values={employeeOrders} salesValues={employeeSales} orderValues={employeeOrders} currency={currency} currencySymbol={currencySymbol} emptyMessage="No orders for this period" />
        </div>
        {employeeRows.length > 0 && <section className="reports-card reports-employee-table-card">
          <div className="reports-card-heading"><div><h2>Employee breakdown</h2><p>Sales totals for {employeePeriodDescription}</p></div><span>{employeeRows.length} employees</span></div>
          <div className="reports-table-wrap"><table className="reports-table"><thead><tr><th>Employee</th><th>Orders</th><th>Average order</th><th>Total sales</th></tr></thead><tbody>
            {employeeRows.map((employee) => <tr key={employee.id}><td><strong>{employee.name}</strong></td><td>{employee.orders.toLocaleString()}</td><td>{formatCurrency(employee.orders ? employee.sales / employee.orders : 0, currency, currencySymbol)}</td><td><strong>{formatCurrency(employee.sales, currency, currencySymbol)}</strong></td></tr>)}
          </tbody></table></div>
        </section>}
      </>}
    </>}
  </div>;
}
