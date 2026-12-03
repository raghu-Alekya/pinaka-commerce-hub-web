import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { isUnrestricted } from "../auth/permissions";
import { listScopedOrders } from "../api/orders";
import FilterDropdown from "../components/FilterDropdown";
import { formatCurrency } from "../utils/currency";
import "../styles/reports.css";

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

function ReportBarChart({ title, labels, values, currency, money = false, legend, emptyMessage = "No data for this period" }) {
  const maxValue = Math.max(0, ...values);
  const magnitude = maxValue > 0 ? 10 ** Math.floor(Math.log10(maxValue)) : 1;
  const step = maxValue > 0 ? Math.ceil(maxValue / (magnitude * 4)) * magnitude : 1;
  const chartMaximum = step * 4;
  const hasData = values.some((value) => value > 0);
  const ticks = Array.from({ length: 5 }, (_, index) => chartMaximum - index * step);
  const formatTick = (value) => money ? formatCurrency(value, currency) : Number(value).toLocaleString();
  const formatAxisTick = (value) => {
    if (!money) return Number(value).toLocaleString();
    try {
      return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: currency || "INR",
        maximumFractionDigits: 0,
      }).format(value);
    } catch {
      return formatCurrency(value, currency);
    }
  };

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
              return <div className="reports-bar-column" key={`${label}-${index}`} title={`${label}: ${formatTick(value)}`}>
                <div className="reports-bar-track"><span className="reports-bar" style={{ height: `${height}%` }} /></div>
                <span className="reports-x-label">{label}</span>
              </div>;
            })}
          </div>
        </div>
      </div> : <div className="reports-empty-chart"><i className="bi bi-bar-chart" /><span>{emptyMessage}</span></div>}
    </section>
  );
}

export default function Reports({ merchantId: scopedMerchantId, storeId: scopedStoreId, embedded = false } = {}) {
  const { user } = useAuth();
  const [reportType, setReportType] = useState("sales");
  const [range, setRange] = useState("daily");
  const [selectedDate, setSelectedDate] = useState(() => localDateKey(new Date()));
  const [orders, setOrders] = useState([]);
  const [currency, setCurrency] = useState("INR");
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

  useEffect(() => {
    let active = true;
    const startDate = reportType === "employee-sales" ? reportDate : salesPeriod.start;
    setLoading(true);
    setError("");
    setTruncated(false);
    (async () => {
      const firstPage = await listScopedOrders({
        merchantId: scopedMerchantId || (adminView ? undefined : merchantId || undefined),
        storeId: scopedStoreId || undefined,
        page: 1,
        perPage: PAGE_SIZE,
        createdAfter: startDate.toISOString(),
      });
      const pageCount = Math.min(Math.max(1, Math.ceil(firstPage.total / PAGE_SIZE)), MAX_REPORT_PAGES);
      const pages = [];
      for (let start = 2; start <= pageCount; start += 5) {
        const batch = Array.from({ length: Math.min(5, pageCount - start + 1) }, (_, index) => start + index);
        pages.push(...await Promise.all(batch.map((page) => listScopedOrders({
          merchantId: scopedMerchantId || (adminView ? undefined : merchantId || undefined),
          storeId: scopedStoreId || undefined,
          page,
          perPage: PAGE_SIZE,
          createdAfter: startDate.toISOString(),
        }))));
      }
      if (!active) return;
      const rows = [firstPage, ...pages].flatMap((page) => page.orders);
      setOrders(rows);
      setCurrency(rows.find((order) => order.currency)?.currency || "INR");
      setTruncated(firstPage.total > pageCount * PAGE_SIZE);
    })().catch((loadError) => {
      if (active) {
        setOrders([]);
        setError(loadError?.message || "Unable to load report data.");
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [adminView, merchantId, reportDate, reportType, salesPeriod.start, scopedMerchantId, scopedStoreId]);

  const employeeRows = useMemo(() => {
    const totals = new Map();
    for (const order of orders) {
      const date = orderDate(order);
      if (!date || localDateKey(date) !== selectedDate || !isReportableSale(order)) continue;
      const employee = String(order.employeeName || "Unassigned").trim() || "Unassigned";
      const current = totals.get(employee) || { name: employee, sales: 0, orders: 0 };
      current.sales += Number(order.totalValue) || 0;
      current.orders += 1;
      totals.set(employee, current);
    }
    return [...totals.values()].sort((a, b) => b.sales - a.sales);
  }, [orders, selectedDate]);

  const periodValues = useMemo(() => {
    const values = salesPeriod.buckets.map(() => 0);
    const counts = salesPeriod.buckets.map(() => 0);
    for (const order of orders) {
      const date = orderDate(order);
      if (!date || !isReportableSale(order) || date < salesPeriod.start || date > salesPeriod.end) continue;
      const index = salesPeriod.buckets.findIndex((bucket) => date >= bucket.start && date <= bucket.end);
      if (index < 0) continue;
      values[index] += Number(order.totalValue) || 0;
      counts[index] += 1;
    }
    return { values, counts };
  }, [orders, salesPeriod]);

  const salesTotal = reportType === "employee-sales"
    ? employeeRows.reduce((sum, employee) => sum + employee.sales, 0)
    : periodValues.values.reduce((sum, value) => sum + value, 0);
  const orderTotal = reportType === "employee-sales"
    ? employeeRows.reduce((sum, employee) => sum + employee.orders, 0)
    : periodValues.counts.reduce((sum, value) => sum + value, 0);
  const employeeLabels = employeeRows.slice(0, 10).map((employee) => employee.name);
  const employeeSales = employeeRows.slice(0, 10).map((employee) => employee.sales);
  const employeeOrders = employeeRows.slice(0, 10).map((employee) => employee.orders);
  const averageOrderValue = orderTotal ? salesTotal / orderTotal : 0;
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
        <div className="reports-toolbar-controls">
          <div className="reports-period-tabs" role="group" aria-label="Sales report period">
            {RANGE_OPTIONS.map((option) => <button key={option.value} type="button" className={range === option.value ? "active" : ""} aria-pressed={range === option.value} onClick={() => setRange(option.value)}>{option.label}</button>)}
          </div>
          <ReportTypeSelect value={reportType} onChange={(event) => setReportType(event.target.value)} />
        </div>
      </section>
      <div className="reports-metrics-grid">
        <ReportMetric label="Total sales" value={loading ? "…" : formatCurrency(salesTotal, currency)} icon="bi-currency-rupee" tone="purple" detail={periodDescription} />
        <ReportMetric label="Orders" value={loading ? "…" : orderTotal.toLocaleString()} icon="bi-receipt" tone="blue" detail={periodDescription} />
        <ReportMetric label="Average order" value={loading ? "…" : formatCurrency(averageOrderValue, currency)} icon="bi-graph-up-arrow" tone="green" detail="Per completed order" />
        <ReportMetric label="Reporting period" value={range === "monthly" ? String(new Date().getFullYear()) : range === "weekly" ? new Date().toLocaleDateString("en-US", { month: "long" }) : "Current week"} icon="bi-calendar3" tone="orange" detail={range === "daily" ? "Monday to Sunday" : range === "weekly" ? "Week by week" : "Month by month"} />
      </div>
      {loading ? <div className="reports-loading"><span className="sync-spinner" />Loading sales report…</div> : <div className="reports-chart-grid">
        <ReportBarChart title="Sales trend" labels={salesPeriod.buckets.map((bucket) => bucket.label)} values={periodValues.values} currency={currency} money emptyMessage="No sales data for this period" />
        <ReportBarChart title="Orders trend" labels={salesPeriod.buckets.map((bucket) => bucket.label)} values={periodValues.counts} currency={currency} emptyMessage="No orders for this period" />
      </div>}
    </> : <>
      <section className="reports-toolbar reports-employee-toolbar">
        <div><h2>Employee sales</h2><p>Compare sales and order volume by employee.</p></div>
        <div className="reports-toolbar-controls">
          <ReportTypeSelect value={reportType} onChange={(event) => setReportType(event.target.value)} />
          <label className="reports-date-filter"><i className="bi bi-calendar3" /><span>Date</span><input type="date" value={selectedDate} max={localDateKey(new Date())} onChange={(event) => setSelectedDate(event.target.value)} /></label>
        </div>
      </section>
      <div className="reports-metrics-grid">
        <ReportMetric label="Total sales" value={loading ? "…" : formatCurrency(salesTotal, currency)} icon="bi-currency-rupee" tone="purple" detail={selectedDate} />
        <ReportMetric label="Orders" value={loading ? "…" : orderTotal.toLocaleString()} icon="bi-receipt" tone="blue" detail="Selected date" />
        <ReportMetric label="Employees with sales" value={loading ? "…" : employeeRows.length.toLocaleString()} icon="bi-people" tone="green" detail="Selected date" />
        <ReportMetric label="Top employee" value={loading ? "…" : topEmployee?.name || "—"} icon="bi-award" tone="orange" detail={topEmployee ? formatCurrency(topEmployee.sales, currency) : "No sales yet"} />
      </div>
      {loading ? <div className="reports-loading"><span className="sync-spinner" />Loading employee report…</div> : <>
        <div className="reports-chart-grid reports-employee-charts">
          <ReportBarChart title="Sales by employee" labels={employeeLabels} values={employeeSales} currency={currency} money emptyMessage="No sales data for this date" />
          <ReportBarChart title="Orders by employee" labels={employeeLabels} values={employeeOrders} currency={currency} emptyMessage="No orders for this date" />
        </div>
        {employeeRows.length > 0 && <section className="reports-card reports-employee-table-card">
          <div className="reports-card-heading"><div><h2>Employee breakdown</h2><p>Sales totals for {reportDate.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</p></div><span>{employeeRows.length} employees</span></div>
          <div className="reports-table-wrap"><table className="reports-table"><thead><tr><th>Employee</th><th>Orders</th><th>Average order</th><th>Total sales</th></tr></thead><tbody>
            {employeeRows.map((employee) => <tr key={employee.name}><td><span className="reports-employee-avatar">{employee.name.slice(0, 1).toUpperCase()}</span><strong>{employee.name}</strong></td><td>{employee.orders.toLocaleString()}</td><td>{formatCurrency(employee.orders ? employee.sales / employee.orders : 0, currency)}</td><td><strong>{formatCurrency(employee.sales, currency)}</strong></td></tr>)}
          </tbody></table></div>
        </section>}
      </>}
    </>}
  </div>;
}
