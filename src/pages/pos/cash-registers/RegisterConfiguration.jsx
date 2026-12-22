import { useEffect, useRef, useState } from "react";
import { PrimaryButton, SecondaryButton } from "../../../components/Buttons";
import MoneyInput from "../../../components/MoneyInput";
import FilterDropdown from "../../../components/FilterDropdown";
import FiltersBar from "../../../components/FiltersBar";
import ListActions from "../../../components/ListActions";
import Pagination from "../../../components/Pagination";
import BentoDetailModal from "../../../components/BentoDetailModal";
import { ApiError } from "../../../api/http";
import {
  ConfigBadge, ConfigField, ConfigHeader, ConfigSwitch,
  DenominationRow, SettingInput,
  newRecordId, normalized, serverTaxClassId, useConfigEditor, useConfigState, usePosSettings, useSaveAction, validMoney,
} from "../shared";
import {
    getPosCashRegisters,
    createPosCashRegisters,
    updatePosCashRegisters,
} from "./api";

export function registerRows(items) {
    return (items || []).map((item) => ({
        id: item.id,
        name: item.name,
        pos: item.pos,
        maxCash: String(item.maxCash),
        safeDrop: Boolean(item.safeDrop),
        status: item.status,
    }));
}

function registerPayload(rows) {
    return {
        registers: rows.map((row) => ({
            ...(typeof row.id === "string" && serverTaxClassId.test(row.id) ? { id: row.id } : {}),
            name: row.name.trim(),
            pos: row.pos.trim(),
            maxCash: Number(row.maxCash),
            safeDrop: Boolean(row.safeDrop),
            status: row.status,
        })),
    };
}

export function RegisterConfiguration({ value, mappings, onSave, onBack }) {
    const settings = usePosSettings();
    const savedId = useRef(null);
    const currency = settings.currency;
    
    const [rows, setRows] = useConfigState("rows", () => value.map((row) => ({ ...row })));
    const [editor, setEditor] = useConfigEditor();
    const [viewingRegister, setViewingRegister] = useState(null);
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(5);
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [safeDropFilter, setSafeDropFilter] = useState("");
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const filteredRows = rows.filter((row) => {
        const query = search.trim().toLowerCase();
        return (!query || `${row.name} ${row.pos} ${row.maxCash}`.toLowerCase().includes(query))
            && (!statusFilter || row.status === statusFilter)
            && (!safeDropFilter || String(row.safeDrop) === safeDropFilter);
    });
    const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
    const paginatedRows = filteredRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

    useEffect(() => {
        setCurrentPage((page) => Math.min(page, totalPages));
    }, [totalPages]);

    const update = (field, next) => setEditor((row) => ({ ...row, [field]: next }));
    const openEditor = (row) => { setEditor({ ...row }); setError(""); setMessage(""); };
    const apply = (event) => {
        event?.preventDefault();
        const row = { ...editor, name: editor.name.trim(), pos: editor.pos.trim() };
        if (!row.name || !row.pos || !validMoney(row.maxCash)) {
            setError("Enter a register name, assigned POS and a positive maximum cash amount (up to two decimal places)."); return;
        }
        if (rows.some((other) => other.id !== row.id &&
            (normalized(other.name) === normalized(row.name) || normalized(other.pos) === normalized(row.pos)))) {
            setError("Register names and assigned POS devices must be unique."); return;
        }
        if (row.status === "Inactive" && mappings.some((mapping) => mapping.registerId === row.id && mapping.status === "Active")) {
            setError("Set this register's active mapping to Inactive or Setup before deactivating the register."); return;
        }
        const nextRows = rows.some((item) => item.id === row.id)
            ? rows.map((item) => item.id === row.id ? row : item) : [...rows, row];
        setRows(nextRows);
        setEditor(null); setError(""); setMessage("Register updated in the draft. Save Changes to keep it for this session.");
        return nextRows;
    };
    const remove = (row) => {
        if (mappings.some((mapping) => mapping.registerId === row.id)) {
            setError("Remove this register's terminal mapping before deleting the register."); return;
        }
        setRows((current) => current.filter((item) => item.id !== row.id));
        setError(""); setMessage("Register removed from the draft. Save Changes to keep this change.");
    };

    const applyRegisters = (record) => {
        const savedRows = registerRows(record.registers);
        savedId.current = record.id;
        setRows(savedRows);
        onSave(savedRows);
        settings.session.baseline = { ...settings.session.draft };
    };

    useEffect(() => {
        if (!settings.storeId) return undefined;
        let active = true;
        getPosCashRegisters(settings.storeId)
            .then((record) => {
                if (active && record?.id) applyRegisters(record);
            })
            .catch((error) => {
                if (error instanceof ApiError && error.status === 404) return;
                if (active) setError(error?.message || "Unable to load cash register settings.");
            });
        return () => { active = false; };
    }, [settings.storeId]);

    const saveChanges = useSaveAction(async () => {
        if (!settings.storeId) {
            setError("Open Cash Register Settings from a store before saving.");
            return false;
        }
        const nextRows = editor ? apply() : rows;
        if (!nextRows) return false;
        const record = savedId.current
            ? await updatePosCashRegisters(settings.storeId, registerPayload(nextRows))
            : await createPosCashRegisters(settings.storeId, registerPayload(nextRows));
        applyRegisters(record);
        setError("");
        setMessage("Changes are saved.");
        return true;
    });
    return <section className="pc-screen">
        <ConfigHeader icon="cash-register" title="Cash Register Settings" description="Configure registers, assigned POS devices and cash limits.">
            <PrimaryButton disabled={!!editor}
                onClick={() => openEditor({ id: newRecordId(), name: "", pos: "", maxCash: "", safeDrop: true, status: "Active" })}>+ Add Register</PrimaryButton>
        </ConfigHeader>
        {editor && <form className="pc-editor cash-register-editor" onSubmit={apply} autoComplete="off">
            <div className="cash-register-editor-heading">
                <div>
                    <h3>{rows.some((row) => row.id === editor.id) ? "Edit Register" : "Add Register"}</h3>
                    <p>Enter the register details.</p>
                </div>
            </div>
            <div className="pc-form-grid">
                <ConfigField label="Register"><input autoFocus required value={editor.name} onChange={(e) => update("name", e.target.value)} placeholder="REG-04" /></ConfigField>
                <ConfigField label="Assigned POS"><input required value={editor.pos} onChange={(e) => update("pos", e.target.value)} placeholder="SUNMI-D3-004" /></ConfigField>
                <ConfigField label={`Maximum Cash (${currency})`}><MoneyInput required min="0.01" step="0.01" value={editor.maxCash} onChange={(e) => update("maxCash", e.target.value)} /></ConfigField>
                <ConfigField label="Status"><FilterDropdown value={editor.status} onChange={(e) => update("status", e.target.value)}><option>Active</option><option>Inactive</option></FilterDropdown></ConfigField>
                <ConfigSwitch label="Safe Drop Enabled" checked={editor.safeDrop} onChange={(next) => update("safeDrop", next)} />
            </div>
            <div className="pc-editor-actions cash-register-editor-actions"><SecondaryButton onClick={() => { setEditor(null); setError(""); setMessage(""); }}>Cancel</SecondaryButton><PrimaryButton type="submit">{rows.some((row) => row.id === editor.id) ? "Update Register" : "Save Register"}</PrimaryButton></div>
        </form>}
        {error && <p className="pc-error" role="alert">{error}</p>}
        <FiltersBar
            className="pc-list-filters"
            searchValue={search}
            onSearchChange={(value) => { setSearch(value); setCurrentPage(1); }}
            searchPlaceholder="Search registers..."
            searchAriaLabel="Search registers"
            filters={[
                {
                    key: "status",
                    label: "Filter registers by status",
                    value: statusFilter,
                    onChange: (value) => { setStatusFilter(value); setCurrentPage(1); },
                    options: [
                        { label: "All Statuses", value: "" },
                        { label: "Active", value: "Active" },
                        { label: "Inactive", value: "Inactive" },
                    ],
                },
                {
                    key: "safe-drop",
                    label: "Filter registers by safe drop",
                    value: safeDropFilter,
                    onChange: (value) => { setSafeDropFilter(value); setCurrentPage(1); },
                    options: [
                        { label: "All Safe Drops", value: "" },
                        { label: "Enabled", value: "true" },
                        { label: "Disabled", value: "false" },
                    ],
                },
            ]}
            onClear={() => { setSearch(""); setStatusFilter(""); setSafeDropFilter(""); setCurrentPage(1); }}
            clearLabel="Reset"
        />
        <div className="pc-table-wrap"><table className="pc-table"><caption className="pc-sr-only">Configured cash registers</caption>
            <thead><tr>{["Register", "Assigned POS", "Max Cash", "Safe Drop", "Status", "Actions"].map((heading) => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
            <tbody>{paginatedRows.map((row) => <tr key={row.id}><td><strong>{row.name}</strong></td><td>{row.pos}</td><td><strong>{new Intl.NumberFormat("en-US", { style: "currency", currency }).format(Number(row.maxCash))}</strong></td><td>{row.safeDrop ? "Enabled" : "Disabled"}</td><td><ConfigBadge>{row.status}</ConfigBadge></td><td><ListActions
                onView={() => setViewingRegister(row)}
                onEdit={() => openEditor(row)}
                onDelete={() => remove(row)}
                viewLabel={`View ${row.name}`}
                editLabel={`Edit ${row.name}`}
                deleteLabel={`Remove ${row.name}`}
                viewDisabled={!!editor}
                editDisabled={!!editor}
                deleteDisabled={!!editor}
            /></td></tr>)}
            {!filteredRows.length && <tr><td colSpan="6" className="pc-empty">{rows.length ? "No registers match these filters." : "No registers yet. Add your first register."}</td></tr>}</tbody>
        </table></div>
        <Pagination currentPage={currentPage} totalPages={totalPages} totalItems={filteredRows.length}
            pageSize={pageSize} onPageChange={setCurrentPage}
            onPageSizeChange={(size) => { setPageSize(size); setCurrentPage(1); }}
            itemLabel="registers" showWhenEmpty />
        <BentoDetailModal
            open={Boolean(viewingRegister)}
            onClose={() => setViewingRegister(null)}
            headerIcon="cash-stack"
            title="Cash Register Details"
            code={viewingRegister?.name || ""}
            compactSpacing
            fields={viewingRegister ? [
                { label: "Register", value: viewingRegister.name },
                { label: "Assigned POS", value: viewingRegister.pos },
                { label: `Maximum Cash (${currency})`, value: new Intl.NumberFormat("en-US", { style: "currency", currency }).format(Number(viewingRegister.maxCash)) },
                { label: "Safe Drop Enabled", value: viewingRegister.safeDrop ? "Enabled" : "Disabled" },
                { label: "Status", value: viewingRegister.status, isStatus: true },
            ] : []}
        />
    </section>;
}
