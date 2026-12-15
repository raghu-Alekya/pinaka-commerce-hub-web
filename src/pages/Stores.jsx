import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { activateStore, deactivateStore, listStores } from "../api/stores";
import Pagination from "../components/Pagination";
import ListActions from "../components/ListActions";
import Permit from "../auth/Permit";
import FiltersBar from "../components/FiltersBar";
import DeleteConfirmationDialog from "../components/DeleteConfirmationDialog";
import { formatPhoneDisplay } from "../utils/formatPhoneDisplay";
import { useAuth } from "../auth/AuthContext";
import { devicesApi } from "../api/devices";

const title = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
const locationOf = (store) =>
  [store.city || store.address?.city, store.state || store.address?.state].filter(Boolean).join(", ") || (typeof store.address === "string" ? store.address : "");
const storeTypeOf = (store) => {
  const value = store.storeTypeName || store.store_type_name || store.storeType || store.store_type || store.type;
  if (value && typeof value === "object") return value.name || value.storeTypeName || value.store_type_name || value.storeTypeCode || value.code || "";
  return value || "";
};
const dateTimeParts = (value) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return {
    date: date.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" }),
    time: date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
  };
};
const initials = (name) =>
  String(name || "Store")
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
const displayStoreId = (store) =>
  [
    store.storeCode,
    store.store_code,
    store.code,
    store.storeId,
    store.storeID,
  ].find(
    (value) =>
      value &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        String(value),
      ),
  ) || "—";
const deviceCountOf = (store) =>
  store.deviceCount ?? store.device_count ?? (Array.isArray(store.devices) ? store.devices.length : "");

function attachDeviceCounts(stores, devices) {
  const countByStore = new Map();
  const storesByMerchant = new Map();
  const unassignedByMerchant = new Map();
  const storeKeys = (store) => [
    store.id, store._id, store.uuid, store.storeUUID, store.storeUuid, store.store_uuid,
    store.storeId, store.store_id, store.storeCode, store.store_code, store.code,
  ].filter(Boolean).map((value) => String(value).toLowerCase());
  const merchantKey = (value) => String(value || "").toLowerCase();

  stores.forEach((store) => {
    const merchantId = merchantKey(store.merchantId || store.merchant_id || store.merchant?.id);
    if (merchantId) storesByMerchant.set(merchantId, (storesByMerchant.get(merchantId) || 0) + 1);
  });
  devices.forEach((device) => {
    const storeValue = device.storeId || device.store_id || device.store?.id || device.store?.storeId || device.store?.store_id;
    const matchingStore = storeValue && stores.find((store) => storeKeys(store).includes(String(storeValue).toLowerCase()));
    if (matchingStore) {
      const key = storeKeys(matchingStore)[0];
      if (key) countByStore.set(key, (countByStore.get(key) || 0) + 1);
      return;
    }
    const owner = merchantKey(device.merchantId || device.merchant_id || device.merchant?.id);
    if (owner) unassignedByMerchant.set(owner, (unassignedByMerchant.get(owner) || 0) + 1);
  });

  return stores.map((store) => {
    const keys = storeKeys(store);
    const assignedCount = keys.reduce((count, key) => count + (countByStore.get(key) || 0), 0);
    if (assignedCount) return { ...store, deviceCount: assignedCount };
    const owner = merchantKey(store.merchantId || store.merchant_id || store.merchant?.id);
    const soleStoreMerchant = owner && storesByMerchant.get(owner) === 1;
    const unassignedCount = soleStoreMerchant ? unassignedByMerchant.get(owner) || 0 : 0;
    return { ...store, deviceCount: unassignedCount || deviceCountOf(store) || 0 };
  });
}

function exportStores(rows, merchants) {
  if (!rows.length) {
    alert("There are no stores to export.");
    return;
  }
  const header = ["Store", "Store ID", "Merchant", "Store Type", "Address Line 1", "Address Line 2", "City", "State", "ZIP / Postal Code", "Country", "Phone", "Email", "Store URL", "Currency", "Time Zone", "Default Language", "POS Devices", "Status", "Connection", "Sync", "Created At", "Updated At"];
  const data = rows.map((store) => [
    store.storeName,
    displayStoreId(store),
    merchantNameOf(store, merchants),
    store.storeTypeName || store.type,
    store.addressLine1,
    store.addressLine2,
    store.city,
    store.state,
    store.zip,
    store.country,
    store.phone,
    store.email,
    store.url,
    store.currency,
    store.timezone,
    store.defaultLanguage,
    deviceCountOf(store),
    store.status,
    store.connectionStatus,
    store.syncStatus,
    store.createdAt,
    store.updatedAt,
  ]);
  const csv = [header, ...data]
    .map((row) => row.map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "pch-stores.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

const merchantNameOf = (store, merchants) => {
  const merchant = merchants.find(
    (m) => [m.id, m.merchantId, m.merchantCode].some((id) => String(id || "") === String(store.merchantId || "")),
  );
  return (
    store.merchantName ||
    merchant?.name ||
    merchant?.merchantName ||
    store.merchantId ||
    "—"
  );
};

export default function Stores() {
  const nav = useNavigate();
  const { user } = useAuth();
  const scopedToMerchant = user?.accountType === 'merchant' || user?.accountType === 'employee';
  const ownMerchantId = user?.merchantId || user?.merchant_id || user?.merchantUUID || user?.merchantUuid || user?.merchant_uuid || user?.merchant?.id || user?.merchant?.uuid;
  const openView = (store) => nav(`/stores/${encodeURIComponent(store.id)}`);

  const [stores, setStores] = useState([]);
  const [query, setQuery] = useState(""),
    [merchant, setMerchant] = useState(""),
    [storeType, setStoreType] = useState(""),
    [status, setStatus] = useState(""),
    [location, setLocation] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
const [pageSize, setPageSize] = useState(5);

const handlePageSizeChange = (size) => {
  setPageSize(size);
  setCurrentPage(1);
};
  const [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [activatingStoreId, setActivatingStoreId] = useState("");
  const [statusActionError, setStatusActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeType, setNoticeType] = useState("success");
  useEffect(() => {
    if (!notice) return undefined;
    const timeout = window.setTimeout(() => setNotice(""), 1800);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const storesRequest = listStores();
    const devicesRequest = scopedToMerchant && ownMerchantId
      ? devicesApi.listAllByMerchantId(ownMerchantId)
      : devicesApi.listWithSummary().then((result) => result?.devices || []);
    Promise.allSettled([storesRequest, devicesRequest])
      .then(([storesResult, devicesResult]) => {
        if (storesResult.status === "rejected") throw storesResult.reason;
        const data = storesResult.value;
        const devices = devicesResult.status === "fulfilled" && Array.isArray(devicesResult.value)
          ? devicesResult.value
          : [];
        if (active) {
          const ownMerchantIds = scopedToMerchant
            ? [user.merchantId, user.merchant_id, user.merchantUUID, user.merchantUuid, user.merchant_uuid, user.merchantCode].filter(Boolean).map(String)
            : [];
          const storeRows = (Array.isArray(data.stores) ? data.stores : []).filter((store) => (
            !scopedToMerchant || ownMerchantIds.includes(String(store.merchantId || ""))
          ));
          setStores(attachDeviceCounts(storeRows, devices));
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scopedToMerchant, ownMerchantId, user?.merchantId, user?.merchant_id, user?.merchantUUID, user?.merchantUuid, user?.merchant_uuid, user?.merchantCode]);
  const merchants = [...new Map(stores.map((store) => {
    const id = store.merchantId || store.merchant_id || store.merchant?.id || store.merchant?.merchantId;
    if (!id) return null;
    const embedded = store.merchant && typeof store.merchant === "object" ? store.merchant : {};
    return [String(id), {
      id,
      merchantId: id,
      merchantCode: embedded.merchantCode || embedded.merchant_code || store.merchantCode || store.merchant_code || id,
      name: store.merchantName || embedded.name || embedded.businessDisplayName || embedded.business_display_name || embedded.businessName || String(id),
      status: embedded.status || store.merchantStatus || store.merchant_status || "",
    }];
  }).filter(Boolean)).values()];
  const rows = stores.filter(
    (s) =>
      (!query ||
        `${s.storeName} ${displayStoreId(s)}`
          .toLowerCase()
          .includes(query.toLowerCase())) &&
      (!merchant || String(s.merchantId) === String(merchant)) &&
      (!storeType || storeTypeOf(s).toLowerCase() === storeType.toLowerCase()) &&
      (!status || s.status === status) &&
      (!location || locationOf(s) === location),
  );

 const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));

const safeCurrentPage = Math.min(currentPage, totalPages);

const startIndex = (safeCurrentPage - 1) * pageSize;

const paginatedRows = rows.slice(
  startIndex,
  startIndex + pageSize
);

useEffect(() => {
  setCurrentPage(1);
}, [query, merchant, storeType, status, location]);

useEffect(() => {
  setCurrentPage((previous) =>
    Math.min(previous, totalPages)
  );
}, [totalPages]);
  const activeCount = stores.filter((s) => String(s.status).toUpperCase() === "ACTIVE").length;
  const inactiveCount = stores.filter((s) => String(s.status).toUpperCase() === "INACTIVE").length;
  const recent = stores.filter(
    (s) => new Date(s.createdAt).getTime() >= Date.now() - 7 * 86400000,
  ).length;
  const hasSync =
    stores.length > 0 && stores.every((s) => s.syncStatus != null);
  const syncIssues = hasSync
    ? stores.filter((s) => ["ERROR", "FAILED"].includes(s.syncStatus)).length
    : null;
  const stats = [
    [
      "purple",
      "bi-building-fill",
      "Total Stores",
      stores.length,
      `${recent} added this week`,
    ],
    [
      "green",
      "bi-check-circle-fill",
      "Active Stores",
      activeCount,
      `${stores.length ? ((activeCount / stores.length) * 100).toFixed(1) : "0.0"}% of total`,
    ],
    [
      "red",
      "bi-x-circle-fill",
      "Inactive Stores",
      inactiveCount,
      `${stores.length ? ((inactiveCount / stores.length) * 100).toFixed(1) : "0.0"}% of total`,
    ],
    [
      "orange",
      "bi-exclamation-triangle-fill",
      "Sync Issues",
      syncIssues ?? "—",
      syncIssues === null
        ? "Not available"
        : `${stores.length ? ((syncIssues / stores.length) * 100).toFixed(1) : "0.0"}% of stores`,
    ],
  ];
  const statuses = [
    ...new Set([
      ...["ACTIVE", "INACTIVE"],
      ...stores.map((s) => s.status),
    ]),
  ];
  return (
    <div className="page-content stores-page">
      {notice && <div className={`alert stores-notice ${noticeType === "Inactive" ? "stores-notice-deactivated" : "alert-success"}`} role="status">{notice}</div>}
      <div className="page-header">
        <div>
          <h1>Stores</h1>
          <p>{scopedToMerchant ? 'Manage and monitor your stores' : 'Manage and monitor all stores connected to Pinaka Commerce Hub'}</p>
        </div>
        <div className="page-actions">
          <Permit module="stores" action="create">
          <button className="add-store-btn btn-primary" onClick={() => nav("/stores/new")}>
            <i className="bi bi-plus-lg" /> Add Store
          </button>
          </Permit>
          <button
            className="stores-export-btn btn-secondary"
            type="button"
            onClick={() => exportStores(rows, merchants)}
          >
            <Download size={20} aria-hidden="true" /> Export
          </button>
        </div>
      </div>
      <div className="row g-3 summary-row">
        {stats.map(([color, icon, label, value, detail]) => (
          <div className="col-xl-3 col-md-6" key={label}>
            <div className="summary-card">
              <div className={`summary-icon ${color}`}>
                <i className={`bi ${icon}`} />
              </div>
              <div>
                <span>{label}</span>
                <strong>{loading || error ? "—" : value}</strong>
                <small className={`${color}-text`}>
                  {loading ? "Loading…" : error ? "Unavailable" : detail}
                </small>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="stores-card">
        {statusActionError && <p className="stores-feedback" role="alert">{statusActionError}</p>}
        <FiltersBar
    searchValue={query}
    onSearchChange={(value) => {
        setQuery(value);
        setCurrentPage(1);
    }}
    searchPlaceholder="Search stores..."
    filters={[
        ...(!scopedToMerchant ? [{
            key: "merchant",
            label: "Merchant",
            value: merchant,
            options: [
                {
                    label: "All Merchants",
                    value: "",
                },
                ...merchants.map((m) => ({
                    label: m.name,
                    value: m.id,
                })),
            ],
            onChange: (value) => {
                setMerchant(value);
                setCurrentPage(1);
            },
        }] : []),

        {
            key: "storeType",
            label: "Store Type",
            value: storeType,
            options: [
                { label: "All Store Types", value: "" },
                ...[...new Set(stores.map(storeTypeOf).filter(Boolean))].sort((a, b) => a.localeCompare(b)).map((value) => ({ label: value, value })),
            ],
            onChange: (value) => {
                setStoreType(value);
                setCurrentPage(1);
            },
        },

        {
            key: "status",
            label: "Status",
            value: status,
            options: [
                {
                    label: "All Status",
                    value: "",
                },
                ...statuses
                    .filter(Boolean)
                    .map((s) => ({
                        label: title(s),
                        value: s,
                    })),
            ],
            onChange: (value) => {
                setStatus(value);
                setCurrentPage(1);
            },
        },

        {
            key: "location",
            label: "Location",
            value: location,
            options: [
                {
                    label: "All Locations",
                    value: "",
                },
                ...[
                    ...new Set(
                        stores
                            .map(locationOf)
                            .filter(Boolean)
                    ),
                ]
                    .sort()
                    .map((l) => ({
                        label: l,
                        value: l,
                    })),
            ],
            onChange: (value) => {
                setLocation(value);
                setCurrentPage(1);
            },
        },
    ]}
    onClear={() => {
        setQuery("");
        setMerchant("");
        setStoreType("");
        setStatus("");
        setLocation("");
        setCurrentPage(1);
    }}
/>
        <div className="table-responsive">
          <table className="table stores-table">
            <thead>
              <tr>
                {[
                  "Store",
                  "Merchant Name",
                  "Store Type",
                  "Location",
                  "Contact Information",
                  "Devices Count",
                  "Status",
                  "Created At",
                  "Updated At",
                  "Actions",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={10} role="status">
                    Loading stores…
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={10} role="alert">
                    {error}
                  </td>
                </tr>
              ) : paginatedRows.length ? (
                paginatedRows.map((s) => (
                  <tr
                    key={s.id}
                    tabIndex={0}
                    aria-label={`View ${s.storeName}`}
                    style={{ cursor: "pointer" }}
                    onClick={(event) => {
                      if (event.target.closest('button, a, input, select, textarea, label, [role="button"], [contenteditable="true"]')) {
                        event.stopPropagation();
                        return;
                      }
                      openView(s);
                    }}
                    onKeyDown={(event) => {
                      if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                        event.preventDefault();
                        openView(s);
                      }
                    }}
                  >
                    <td>
                      <button
                        type="button"
                        className="store-cell stores-name-button"
                        aria-label={`View ${s.storeName}`}
                        data-tooltip="View store"
                        onClick={() => openView(s)}
                      >
                  
                        <div>
                          <strong>{s.storeName}</strong>
                          <small>{displayStoreId(s)}</small>
                        </div>
                      </button>
                    </td>
                    <td>
                      <div className="store-cell merchant-name-cell">
                        <div>
                          <strong>{merchantNameOf(s, merchants)}</strong>
                        </div>
                      </div>
                    </td>
                    <td>{s.storeTypeName || s.type || "—"}</td>
                    <td>
                      <div className="store-table-details">
                        <span>{s.state || s.address?.state || "—"}</span>
                        <small>{s.country || s.address?.country || "—"}</small>
                      </div>
                    </td>
                    <td>
                      <div className="store-table-details">
                        <span>{formatPhoneDisplay(s.phone, s.country || s.address?.country) || "—"}</span>
                        <small>{s.email || "—"}</small>
                      </div>
                    </td>
                    <td>{deviceCountOf(s) || 0}</td>
                    <td>
                      <span
                        className={`store-status ${String(s.status).toLowerCase()}`}
                      >
                        <i className="bi bi-circle-fill" /> {title(s.status)}
                      </span>
                    </td>
                    {[s.createdAt, s.updatedAt].map((value, index) => {
                      const parts = dateTimeParts(value);
                      return (
                        <td key={index}>
                          {parts ? (
                            <div className="store-table-details store-table-datetime">
                              <strong>{parts.date}</strong>
                              <small>{parts.time}</small>
                            </div>
                          ) : "—"}
                        </td>
                      );
                    })}
                    <td>
                      <ListActions
                         module="stores"
                         onView={() => openView(s)}
                         onEdit={() =>
                             nav(`/stores/${encodeURIComponent(s.id)}/edit`)}
                         onActivate={String(s.status).toUpperCase() === "INACTIVE" ? async () => {
                           const owner = merchants.find((item) =>
                             [item.id, item.merchantId, item.merchantCode].some((id) => String(id || "") === String(s.merchantId || "")),
                           );
                           const ownerStatus = String(owner?.status || s.merchantStatus || s.merchant_status || "").trim().toUpperCase();
                           if (ownerStatus && ownerStatus !== "ACTIVE") {
                             setNoticeType("Inactive");
                             setNotice("Merchant is inactive");
                             return;
                           }
                           setNotice("");
                           const rowId = String(s.id);
                           const key = s.storeCode || s.code || s.id;
                           setActivatingStoreId(rowId);
                           setStatusActionError("");
                           try {
                             await activateStore(key, s);
                             const refreshed = await listStores();
                             setStores(refreshed.stores);
                             const updated = refreshed.stores.find((store) =>
                               String(store.id) === rowId ||
                               String(store.storeCode || store.code || "") === String(key),
                             );
                             if (String(updated?.status).toUpperCase() !== "ACTIVE") {
                               throw new Error("The API did not confirm that the store is active. Please try again or check the store API.");
                             }
                            setNoticeType("success");
                            setNotice(`${s.storeName || "Store"} was activated.`);
                           } catch (failure) {
                             setStatusActionError(failure.message || "Unable to activate store.");
                           } finally {
                             setActivatingStoreId("");
                           }
                         } : undefined}
                         activateDisabled={Boolean(activatingStoreId)}
                         onDelete={String(s.status).toUpperCase() === "INACTIVE" ? undefined : () => {
                             setDeleteError("");
                             setDeleteTarget(s); }}
                         viewLabel={`View ${s.storeName}`}
                         editLabel={`Edit ${s.storeName}`}
                         deleteLabel={`Inactive ${s.storeName}`}
                         activateLabel={activatingStoreId === String(s.id) ? "Activating…" : `Activate ${s.storeName}`}
                           />
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan="10"
                    style={{
                      textAlign: "center",
                      padding: "40px",
                    }}
                  >No stores found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

    <Pagination
  currentPage={safeCurrentPage}
  totalPages={totalPages}
  totalItems={rows.length}
  pageSize={pageSize}
  onPageChange={setCurrentPage}
  onPageSizeChange={handlePageSizeChange}
  itemLabel="stores"
  showWhenEmpty={true}
/>

      </div>

            <DeleteConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        title="Inactive Store?"
        message={`Are you sure you want to Inactive ${
          deleteTarget?.storeName ||
          deleteTarget?.name ||
          "this store"
        }?`}
        cancelLabel="Cancel"
        confirmLabel="Inactive"
        busyLabel="Inactivating..."
        busy={deleting}
        error={deleteError}
        iconClassName="bi bi-trash3"
        onCancel={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setDeleteError("");
          }
        }}
        onConfirm={async () => {
          if (!deleteTarget || deleting) return;

          setDeleting(true);
          setDeleteError("");

          try {
            await deactivateStore(
              deleteTarget.storeCode || deleteTarget.id,
              deleteTarget
            );

            setStores((current) =>
              current.map((store) =>
                String(store.id) === String(deleteTarget.id)
                  ? { ...store, status: "INACTIVE" }
                  : store
              )
            );

            setNoticeType("Inactive");
            setNotice(`${deleteTarget.storeName || deleteTarget.name || "Store"} was Inactive.`);
            setDeleteTarget(null);
          } catch (failure) {
            setDeleteError(
              failure.message || "Unable to Inactive store."
            );
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
