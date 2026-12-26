import FilterDropdown from "./FilterDropdown";
import "../styles/list-filter-toolbar.css";

export function SearchBar({ value = "", onChange, onSubmit, placeholder = "Search...", ariaLabel = "Search", className = "", disabled = false, autoFocus = false, inputType = "text" }) {
    return (
        <div className={`filter-search ${className}`.trim()}>
            <i className="bi bi-search" aria-hidden="true" />
            <input
                type={inputType}
                aria-label={ariaLabel}
                disabled={disabled}
                autoFocus={autoFocus}
                placeholder={placeholder}
                value={value}
                onChange={(event) => onChange?.(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        onSubmit?.(value);
                    }
                }}
            />
        </div>
    );
}

export default function FiltersBar({
    searchValue = "",
    onSearchChange,
    onSearchSubmit,
    searchPlaceholder = "Search...",
    filters = [],
    onClear,
    showClear = true,
    clearLabel = "Reset",
    searchDisabled = false,
    searchAutoFocus = false,
    searchAriaLabel = "Search",
    className = "",
    trailingAction = null,
    leadingAction = null,
    leadingActionBeforeSearch = false,
    clearAfterFilters = false,
}) {
    return (
        <div className={`filters-bar ${className}`.trim()}>

    {leadingActionBeforeSearch && leadingAction}

    {onSearchChange && (
        <SearchBar
            value={searchValue}
            onChange={onSearchChange}
            onSubmit={onSearchSubmit}
            placeholder={searchPlaceholder}
            ariaLabel={searchAriaLabel}
            disabled={searchDisabled}
            autoFocus={searchAutoFocus}
        />
    )}

    <div className="filter-options">
        {!leadingActionBeforeSearch && leadingAction}

        {filters.map((filter) => (
            <div
                className="filter-select-wrapper"
                key={filter.key}
            >
                <FilterDropdown
                    aria-label={filter.label}
                    disabled={filter.disabled}
                    searchable={filter.searchable}
                    placement={filter.placement}
                    value={filter.value ?? ""}
                    onChange={(e) =>
                        filter.onChange(e.target.value)
                    }
                >
                    {filter.options.map((option) => (
                        <option
                            key={
                                typeof option === "object"
                                    ? option.value
                                    : option
                            }
                            value={
                                typeof option === "object"
                                    ? option.value
                                    : option
                            }
                        >
                            {typeof option === "object"
                                ? option.label
                                : option}
                        </option>
                    ))}
                </FilterDropdown>

                <i className="bi bi-chevron-down filter-select-arrow" />
            </div>
        ))}

        {showClear && onClear && !clearAfterFilters && (
            <button
                type="button"
                className="filter-reset-btn"
                onClick={onClear}
            >
                <i className="bi bi-arrow-counterclockwise" />
                {clearLabel}
            </button>
        )}
        {trailingAction}
    </div>
    {showClear && onClear && clearAfterFilters && (
        <button type="button" className="filter-reset-btn" onClick={onClear}>
            <i className="bi bi-arrow-counterclockwise" />
            {clearLabel}
        </button>
    )}
</div>
    );
}
