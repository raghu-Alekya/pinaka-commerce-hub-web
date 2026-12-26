import { useEffect, useRef, useState } from "react";
import { PrimaryButton, SecondaryButton } from "../../../components/Buttons";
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
    getPosTerminalMappings,
    createPosTerminalMappings,
    updatePosTerminalMappings,
} from "./api";

export function mappingRows(items) {
    return (items || []).map((item) => ({
        id: item.id,
        registerId: item.registerId,
        terminal: item.terminal || "",
        printer: item.printer || "",
        drawer: item.drawer || "",
        status: item.status,
    }));
}

function mappingPayload(rows) {
    return {
        mappings: rows.map((row) => ({
            ...(typeof row.id === "string" && serverTaxClassId.test(row.id) ? { id: row.id } : {}),
            registerId: row.registerId,
            terminal: (row.terminal || "").trim(),
            printer: (row.printer || "").trim(),
            drawer: (row.drawer || "").trim(),
            status: row.status,
        })),
    };
}

export function MappingConfiguration({ value, registers, onSave, onBack, onManageRegisters }) {
    const settings = usePosSettings();
    const savedId = useRef(null);
    
    
    const [rows, setRows] = useConfigState("rows", () => value.map((row) => ({ ...row })));
    const [editor, setEditor] = useConfigEditor();
    const [viewingMapping, setViewingMapping] = useState(null);
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(5);
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [registerFilter, setRegisterFilter] = useState("");
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const filteredRows = rows.filter((row) => {
        const register = registers.find((item) => String(item.id) === String(row.registerId));
        const query = search.trim().toLowerCase();
        return (!query || `${register?.name || ""} ${register?.pos || ""} ${row.terminal} ${row.printer} ${row.drawer}`.toLowerCase().includes(query))
            && (!statusFilter || row.status === statusFilter)
            && (!registerFilter || String(row.registerId) === registerFilter);
    });
    const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
    const paginatedRows = filteredRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

    useEffect(() => {
        setCurrentPage((page) => Math.min(page, totalPages));
    }, [totalPages]);

    const update = (field, next) => setEditor((row) => ({ ...row, [field]: next }));
    const apply = (event) => {
        event?.preventDefault();
        const row = { ...editor, terminal: editor.terminal.trim(), printer: editor.printer.trim(), drawer: editor.drawer.trim() };
        const register = registers.find((item) => item.id === row.registerId);
        if (!register) { setError("Choose an existing register."); return; }
        if (row.status === "Active" && (register.status !== "Active" || !row.terminal || !row.printer || !row.drawer)) {
            setError("Active mappings require an active register, card terminal, printer and cash drawer. Use Setup for incomplete mappings."); return;
        }
        if (rows.some((other) => other.id !== row.id && (other.registerId === row.registerId ||
            (row.terminal && normalized(other.terminal) === normalized(row.terminal)) ||
            (row.drawer && normalized(other.drawer) === normalized(row.drawer))))) {
            setError("A register, card terminal or cash drawer cannot be assigned to more than one mapping."); return;
        }
        const nextRows = rows.some((item) => item.id === row.id)
            ? rows.map((item) => item.id === row.id ? row : item) : [...rows, row];
        setRows(nextRows);
        setEditor(null); setError(""); setMessage("Mapping applied to the draft. Save Changes to keep it for this session.");
        return nextRows;
    };

    const applyMappings = (record) => {
        const savedRows = mappingRows(record.mappings);
        savedId.current = record.id;
        setRows(savedRows);
        onSave(savedRows);
        settings.session.baseline = { ...settings.session.draft };
    };

    useEffect(() => {
        if (!settings.storeId) return undefined;
        let active = true;
        getPosTerminalMappings(settings.storeId)
            .then((record) => {
                if (active && record?.id) applyMappings(record);
            })
            .catch((error) => {
                if (error instanceof ApiError && error.status === 404) return;
                if (active) setError(error?.message || "Unable to load terminal mappings.");
            });
        return () => { active = false; };
    }, [settings.storeId]);

    const saveChanges = useSaveAction(async () => {
        if (!settings.storeId) {
            setError("Open Terminals & Registers from a store before saving.");
            return false;
        }
        const nextRows = editor ? apply() : rows;
        if (!nextRows) return false;
        const record = savedId.current
            ? await updatePosTerminalMappings(settings.storeId, mappingPayload(nextRows))
            : await createPosTerminalMappings(settings.storeId, mappingPayload(nextRows));
        applyMappings(record);
        setError("");
        setMessage("Changes are saved.");
        return true;
    });
    return <section className="pc-screen">
        <ConfigHeader icon="display" title="Terminals & Registers" description="Map POS devices and peripherals to registers.">
            <PrimaryButton disabled={!!editor}
                onClick={() => { setEditor({ id: newRecordId(), registerId: registers.find((register) => !rows.some((row) => row.registerId === register.id))?.id || "", terminal: "", printer: "", drawer: "", status: "Setup" }); setError(""); setMessage(""); }}>+ Add Mapping</PrimaryButton>
        </ConfigHeader>
        {editor && <form className="pc-editor cash-register-editor" onSubmit={apply} autoComplete="off">
            <div className="cash-register-editor-heading">
                <div>
                    <h3>{rows.some((row) => row.id === editor.id) ? "Edit Mapping" : "Add Mapping"}</h3>
                    <p>Enter the terminal and register details.</p>
                </div>
            </div>
            {!registers.some((register) => !rows.some((row) => row.id !== editor.id && row.registerId === register.id)) && <div className="pc-mapping-notice" role="status">
                <p>{registers.length ? "All registers already have a mapping. Cancel to edit an existing mapping, or add and save a new register first." : "Add and save a register before creating its device mapping."}</p>
                <SecondaryButton onClick={onManageRegisters}>Open Cash Register Settings</SecondaryButton>
            </div>}
           <div className="pc-form-grid">
                <ConfigField label="Register">
                    <FilterDropdown required value={editor.registerId || ""} onChange={(event) => update("registerId", event.target.value)}>
                        <option value="">Select a register</option>
                        {registers.map((register) => (
                            <option key={register.id} value={register.id}>{register.name} · {register.pos}</option>
                        ))}
                    </FilterDropdown>
                </ConfigField>
                <ConfigField label="Card Terminal"><input value={editor.terminal || ""} onChange={(event) => update("terminal", event.target.value)} placeholder="LANE3000-001" /></ConfigField>
                <ConfigField label="Printer"><input value={editor.printer || ""} onChange={(event) => update("printer", event.target.value)} placeholder="STAR-01" /></ConfigField>
                <ConfigField label="Cash Drawer"><input value={editor.drawer || ""} onChange={(event) => update("drawer", event.target.value)} placeholder="DRAWER-01" /></ConfigField>
                <ConfigField label="Status">
                    <FilterDropdown value={editor.status} onChange={(event) => update("status", event.target.value)}>
                        <option>Active</option>
                        <option>Inactive</option>
                        <option>Setup</option>
                    </FilterDropdown>
                </ConfigField>
            </div>
        <div className="pc-editor-actions cash-register-editor-actions"><SecondaryButton onClick={() => { setEditor(null); setError(""); setMessage(""); }}>Cancel</SecondaryButton><PrimaryButton type="submit" disabled={!editor.registerId}>{rows.some((row) => row.id === editor.id) ? "Update Mapping" : "Save Mapping"}</PrimaryButton></div></form>}
        {error && <p className="pc-error" role="alert">{error}</p>}
            <FiltersBar
                className="pc-list-filters"
                searchValue={search}
                onSearchChange={(value) => { setSearch(value); setCurrentPage(1); }}
                searchPlaceholder="Search terminals and registers..."
                searchAriaLabel="Search terminal and register mappings"
                filters={[
                    {
                        key: "status",
                        label: "Filter mappings by status",
                        value: statusFilter,
                        onChange: (value) => { setStatusFilter(value); setCurrentPage(1); },
                        options: [
                            { label: "All Statuses", value: "" },
                            { label: "Active", value: "Active" },
                            { label: "Inactive", value: "Inactive" },
                            { label: "Setup", value: "Setup" },
                        ],
                    },
                    {
                        key: "register",
                        label: "Filter mappings by register",
                        value: registerFilter,
                        onChange: (value) => { setRegisterFilter(value); setCurrentPage(1); },
                        options: [
                            { label: "All Registers", value: "" },
                            ...registers.map((register) => ({ label: register.name, value: String(register.id) })),
                        ],
                    },
                ]}
                onClear={() => { setSearch(""); setStatusFilter(""); setRegisterFilter(""); setCurrentPage(1); }}
                clearLabel="Reset"
            />
        <div className="pc-table-wrap"><table className="pc-table"><caption className="pc-sr-only">Terminal and register mappings</caption><thead><tr>{["Register", "POS Device", "Card Terminal", "Printer", "Cash Drawer", "Status", "Actions"].map((heading) => <th key={heading} scope="col">{heading}</th>)}</tr></thead><tbody>
            {paginatedRows.map((row) => { const register = registers.find((item) => item.id === row.registerId); return <tr key={row.id}><td><strong>{register?.name || "Missing register"}</strong></td><td>{register?.pos || "—"}</td><td>{row.terminal || "—"}</td><td>{row.printer || "—"}</td><td>{row.drawer || "—"}</td><td><ConfigBadge>{row.status}</ConfigBadge></td><td><ListActions
                onView={() => setViewingMapping({ ...row, registerName: register?.name || "Missing register", pos: register?.pos || "—" })}
                onEdit={() => { setEditor({ ...row }); setError(""); setMessage(""); }}
                onDelete={() => { setRows((current) => current.filter((item) => item.id !== row.id)); setError(""); setMessage("Mapping removed from the draft. Save Changes to keep this change."); }}
                viewLabel={`View mapping for ${register?.name || "register"}`}
                editLabel={`Edit mapping for ${register?.name || "register"}`}
                deleteLabel={`Remove mapping for ${register?.name || "register"}`}
                viewDisabled={!!editor}
                editDisabled={!!editor}
                deleteDisabled={!!editor}
            /></td></tr>; })}
            {!filteredRows.length && <tr><td colSpan="7" className="pc-empty">{rows.length ? "No mappings match these filters." : "No mappings yet. Add a mapping to connect your devices."}</td></tr>}
        </tbody></table></div>
        <Pagination currentPage={currentPage} totalPages={totalPages} totalItems={filteredRows.length}
            pageSize={pageSize} onPageChange={setCurrentPage}
            onPageSizeChange={(size) => { setPageSize(size); setCurrentPage(1); }}
            itemLabel="mappings" showWhenEmpty />
        <BentoDetailModal
            open={Boolean(viewingMapping)}
            onClose={() => setViewingMapping(null)}
            headerIcon="display"
            title="Terminal Mapping Details"
            code={viewingMapping?.registerName || ""}
            compactSpacing
            fields={viewingMapping ? [
                { label: "Register", value: viewingMapping.registerName },
                { label: "POS Device", value: viewingMapping.pos },
                { label: "Card Terminal", value: viewingMapping.terminal },
                { label: "Printer", value: viewingMapping.printer },
                { label: "Cash Drawer", value: viewingMapping.drawer },
                { label: "Status", value: viewingMapping.status, isStatus: true },
            ] : []}
        />
    </section>;
}
