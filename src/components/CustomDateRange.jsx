import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

export function CalendarField({ label, value, onChange, min, max, showLabel = true, yearMonthSelect = false, openBelow = false }) {
  const selectedDate = value ? new Date(`${value}T00:00:00`) : null;
  const [open, setOpen] = useState(false);
  const [openAbove, setOpenAbove] = useState(false);
  const pickerRef = useRef(null);
  const [month, setMonth] = useState(() => selectedDate || new Date());
  const [calendarView, setCalendarView] = useState("days");
  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!pickerRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [open]);
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const daysInPreviousMonth = new Date(month.getFullYear(), month.getMonth(), 0).getDate();
  const dateCells = Array.from({ length: 42 }, (_, index) => {
    const dayOffset = index - firstDay + 1;
    const date = dayOffset < 1
      ? new Date(month.getFullYear(), month.getMonth() - 1, daysInPreviousMonth + dayOffset)
      : dayOffset > daysInMonth
        ? new Date(month.getFullYear(), month.getMonth() + 1, dayOffset - daysInMonth)
        : new Date(month.getFullYear(), month.getMonth(), dayOffset);
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    return { date, iso, inMonth: date.getMonth() === month.getMonth() };
  });
  const currentYear = new Date().getFullYear();
  const firstYear = min ? Number(min.slice(0, 4)) : currentYear - 120;
  const lastYear = max ? Number(max.slice(0, 4)) : currentYear + 20;
  const years = Array.from({ length: Math.max(0, lastYear - firstYear + 1) }, (_, index) => lastYear - index);
  const months = Array.from({ length: 12 }, (_, index) => ({
    index,
    label: new Date(2000, index, 1).toLocaleDateString("en-US", { month: "long" }),
  }));
  const monthWithinBounds = (year, monthIndex) => {
    const firstDate = new Date(year, monthIndex, 1);
    const first = `${firstDate.getFullYear()}-${String(firstDate.getMonth() + 1).padStart(2, "0")}-01`;
    const lastDate = new Date(firstDate.getFullYear(), firstDate.getMonth() + 1, 0);
    const last = `${lastDate.getFullYear()}-${String(lastDate.getMonth() + 1).padStart(2, "0")}-${String(lastDate.getDate()).padStart(2, "0")}`;
    return (!min || last >= min) && (!max || first <= max);
  };
  const previousMonthDisabled = !monthWithinBounds(month.getFullYear(), month.getMonth() - 1);
  const displayValue = value ? `${value.slice(5, 7)}/${value.slice(8, 10)}/${value.slice(0, 4)}` : "mm/dd/yyyy";

  return <div className="merchant-date-field">
    {showLabel && <span>{label}</span>}
    <div className="merchant-date-picker" ref={pickerRef}>
      <button type="button" className={`merchant-date-trigger${value ? " has-value" : ""}`} aria-label={`${label}: ${displayValue}`} aria-expanded={open} onClick={() => { if (!open) { if (selectedDate) setMonth(selectedDate); const rect = pickerRef.current?.getBoundingClientRect(); setOpenAbove(Boolean(!openBelow && rect && window.innerHeight - rect.bottom < 370 && rect.top > window.innerHeight - rect.bottom)); } setCalendarView("days"); setOpen(current => !current); }}>
        <span>{displayValue}</span><CalendarDays size={16} aria-hidden="true" />
      </button>
      {open && <div className={`merchant-calendar-popover${openAbove ? " open-above" : ""}`} role="dialog" aria-label={`${label} calendar`}>
        <div className="merchant-calendar-heading">
          {yearMonthSelect && calendarView !== "years" ? <button type="button" className="merchant-calendar-title" aria-label="Choose year" onClick={() => setCalendarView("years")}>
            {calendarView === "months" ? month.getFullYear() : month.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
          </button> : <strong>{calendarView === "years" ? "Choose year" : month.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</strong>}
          {calendarView === "days" && <div>
            <button type="button" aria-label="Previous month" disabled={previousMonthDisabled} onClick={() => setMonth(current => new Date(current.getFullYear(), current.getMonth() - 1, 1))}><ChevronLeft size={17} /></button>
            <button type="button" aria-label="Next month" onClick={() => setMonth(current => new Date(current.getFullYear(), current.getMonth() + 1, 1))}><ChevronRight size={17} /></button>
          </div>}
        </div>
        {calendarView === "days" ? <>
          <div className="merchant-calendar-grid merchant-calendar-weekdays" aria-hidden="true">{"Su Mo Tu We Th Fr Sa".split(" ").map(day => <span key={day}>{day}</span>)}</div>
          <div className="merchant-calendar-grid">
            {dateCells.map(({ date, iso, inMonth }) => {
              const disabled = (min && iso < min) || (max && iso > max);
              return <button key={iso} type="button" disabled={disabled} aria-pressed={value === iso} className={`${inMonth ? "" : "outside-month"}${value === iso ? " selected" : ""}`} onClick={() => { onChange(iso); setOpen(false); }}>{date.getDate()}</button>;
            })}
          </div>
        </> : calendarView === "years" ? (
          <div className="merchant-calendar-choice-grid merchant-calendar-grid merchant-calendar-year-grid">
            {years.map(year => <button key={year} type="button" aria-pressed={month.getFullYear() === year} className={month.getFullYear() === year ? "selected" : ""} onClick={() => { setMonth(current => new Date(year, current.getMonth(), 1)); setCalendarView("months"); }}>{year}</button>)}
          </div>
        ) : (
          <div className="merchant-calendar-choice-grid merchant-calendar-grid merchant-calendar-month-grid">
            {months.map(({ index, label: monthLabel }) => <button key={index} type="button" disabled={!monthWithinBounds(month.getFullYear(), index)} aria-pressed={month.getMonth() === index} className={month.getMonth() === index ? "selected" : ""} onClick={() => { setMonth(current => new Date(current.getFullYear(), index, 1)); setCalendarView("days"); }}>{monthLabel.slice(0, 3)}</button>)}
          </div>
        )}
        <div className="merchant-calendar-footer">
          <button type="button" onClick={() => { onChange(""); setOpen(false); }}>Clear</button>
          <button type="button" onClick={() => { const today = new Date(); const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`; if ((!min || iso >= min) && (!max || iso <= max)) { onChange(iso); setOpen(false); setMonth(today); } }}>Today</button>
        </div>
      </div>}
    </div>
  </div>;
}

export default function CustomDateRange({
  id,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  onApply,
  onClear,
  openBelow = true,
  ariaLabel = "Custom date range",
}) {
  const [error, setError] = useState("");

  const applyRange = () => {
    if (!startDate || !endDate) {
      setError("Select both From and To dates.");
      return;
    }
    if (startDate > endDate) {
      setError("To date must be on or after From date.");
      return;
    }
    setError("");
    onApply(startDate, endDate);
  };

  const clearRange = () => {
    setError("");
    onStartDateChange("");
    onEndDateChange("");
    onClear();
  };

  return <section id={id} className="pch-custom-date-range" aria-label={ariaLabel}>
    <div className="pch-custom-date-range-fields">
      <CalendarField label="From date" value={startDate} max={endDate || undefined} openBelow={openBelow} onChange={(value) => { onStartDateChange(value); setError(""); }} />
      <CalendarField label="To date" value={endDate} min={startDate || undefined} openBelow={openBelow} onChange={(value) => { onEndDateChange(value); setError(""); }} />
      <div className="pch-custom-date-range-actions">
        <button type="button" className="pch-custom-date-range-apply" onClick={applyRange}>Apply date range</button>
        <button type="button" className="pch-custom-date-range-clear" onClick={clearRange}>Clear dates</button>
      </div>
    </div>
    {error && <p className="pch-custom-date-range-error" role="alert">{error}</p>}
  </section>;
}
