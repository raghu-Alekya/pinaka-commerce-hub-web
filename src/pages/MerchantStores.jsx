import "../styles/merchant-stores-embedded.css";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { getMerchant, isSubscriptionExpired } from "../api/merchants";
import { api, ApiError, pendingStoreRead } from "../api/http";
import { activateStore, deactivateStore } from "../api/stores";
import { endpoints } from "../api/endpoints";
import DeleteConfirmationDialog from "../components/DeleteConfirmationDialog";
import Pagination from "../components/Pagination";
import { BackButton, PrimaryButton } from "../components/Buttons";
import FiltersBar from "../components/FiltersBar";
import ListActions from "../components/ListActions";

const isUuid = (value) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));

// Status ni Title Case ("Active", "Inactive") loki marchadaniki helper
const formatStatus = (status) => {
  if (!status) return "Active";
  const str = String(status).trim();
  return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
};

function toStoreRow(store, subscription) {
  const address = store.address && typeof store.address === "object" ? store.address : null;
  const typeValue = store.storeType ?? store.store_type ?? store.type;
  const type = [
    store.storeTypeName,
    store.store_type_name,
    typeof typeValue === "object" ? typeValue.name || typeValue.storeTypeName || typeValue.store_type_name || typeValue.storeTypeCode || typeValue.store_type_code || typeValue.code : typeValue,
    store.type?.name,
    store.type?.storeTypeName,
    store.type?.code,
  ].find((value) => value && !isUuid(value)) || "Retail";
  const locationParts = [
    address?.street || (typeof store.address === "string" ? store.address : store.location),
    address?.addressLine2 || store.addressLine2,
    address?.city || store.city,
    address?.state || store.state,
    address?.zipCode || address?.postalCode || store.zip || store.postalCode,
    address?.country || store.country,
  ].flatMap((value) => String(value || "").split(",")).map((part) => part.trim()).filter(Boolean);
  const location = locationParts.filter((part, index) =>
    locationParts.findIndex((candidate) => candidate.toLowerCase() === part.toLowerCase()) === index,
  ).join(", ");
  const storeUuid = [store.id, store._id, store.storeUUID, store.storeUuid, store.store_uuid, store.uuid, store.storeId, store.storeID]
    .find(isUuid) || "";
  const storeCode = [store.storeCode, store.store_code, store.code, store.storeId, store.storeID, store.id]
    .find((value) => value && !isUuid(value)) || "";
  const status = formatStatus(store.status || "Active");
  const renewalDate = subscription?.renewalDate || subscription?.renewal_date
    || subscription?.nextBillingDate || subscription?.next_billing_date
    || subscription?.currentPeriodEnd || subscription?.current_period_end;
  return {
    ...store,
    id: storeUuid,
    uuid: storeUuid,
    storeId: storeCode,
    storeCode,
    name: store.storeName || store.store_name || store.name || store.displayName || store.display_name || "Unnamed Store",
    type,
    storeType: type,
    location: location || "—",
    city: address?.city || store.city || "",
    state: address?.state || store.state || "",
    address: typeof store.address === "string" ? store.address : address?.street || "",
    status: status === "Active" && isSubscriptionExpired(renewalDate) ? "Inactive" : status,
  };
}

function shortLocation(value, wordLimit = 8) {
  const words = String(value || "").trim().split(/\s+/).filter(Boolean);
  return words.length > wordLimit ? `${words.slice(0, wordLimit).join(" ")}…` : words.join(" ");
}

export default function MerchantStores({
  merchantId: selectedMerchantId,
  embedded = false,
  merchantDetails = null,
  subscription: providedSubscription = null,
  onStoresLoaded,
}) {
  const params = useParams();
  const merchantId = selectedMerchantId ?? params.merchantId;
  const nav = useNavigate();

  const [merchant, setMerchant] = useState(null);
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [activatingStoreId, setActivatingStoreId] = useState("");
  const [statusNotice, setStatusNotice] = useState("");
  const [statusNoticeType, setStatusNoticeType] = useState("success");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  useEffect(() => {
    if (!statusNotice) return undefined;
    const timeout = window.setTimeout(() => setStatusNotice(""), 1800);
    return () => window.clearTimeout(timeout);
  }, [statusNotice]);

  useEffect(() => {
    let cancelled = false;

    async function loadMerchant() {
      setLoading(true);
      setError("");

      try {
        if (!merchantId) {
          throw new Error("A merchant must be selected.");
        }

        const [result, storesResult] = await Promise.all([
          merchantDetails ? Promise.resolve({ merchant: merchantDetails }) : pendingStoreRead(`merchant:${merchantId}`, () => getMerchant(merchantId)),
          pendingStoreRead(`merchant-stores:${merchantId}`, () => api.get(endpoints.merchantStores(merchantId))),
        ]);

        if (!cancelled) {
          if (!result?.merchant) {
            throw new Error("Merchant details were not returned.");
          }

          const listed = storesResult?.stores ?? storesResult?.data?.stores ?? result.stores ?? [];
          const subscription = providedSubscription || result.subscription || result.merchant?.subscription || merchantDetails?.subscription || null;
          setMerchant(result.merchant);
          const storeRows = (Array.isArray(listed) ? listed : []).map((store) => toStoreRow(store, subscription));
          setStores(storeRows);
          onStoresLoaded?.(storeRows);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Unable to load this merchant."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadMerchant();

    return () => {
      cancelled = true;
    };
  }, [merchantId, attempt]);

  /* =========================
      SEARCH
  ========================== */

  const filteredStores = useMemo(() => {
    const query = search.trim().toLowerCase();

    return stores.filter((store) => {
      if (statusFilter && store.status.toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }
      if (!query) return true;
      const searchableText = [
        store.name,
        store.id,
        store.storeId,
        store.type,
        store.storeType,
        store.location,
        store.address,
        store.city,
        store.state,
        store.status,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return searchableText.includes(query);
    });
  }, [stores, search, statusFilter]);

  /* =========================
      PAGINATION
  ========================== */

  const totalPages = Math.max(
    1,
    Math.ceil(filteredStores.length / pageSize)
  );

  const currentPage = Math.min(page, totalPages);

  const visibleStores = filteredStores.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter]);

  const handleReset = () => {
    setSearch("");
    setStatusFilter("");
    setPage(1);
  };

  /* =========================
      HELPERS
  ========================== */

  const getStoreId = (store) =>
    [store.uuid, store.id, store._id, store.storeUUID, store.storeUuid, store.store_uuid]
      .find(isUuid) || "";

  const getStoreName = (store) =>
    store.name ??
    store.storeName ??
    "Unnamed Store";

  const getStoreType = (store) =>
    store.type ??
    store.storeType ??
    store.store_type ??
    "Retail";

  const getStoreLocation = (store) => {
    if (store.location) {
      return store.location;
    }

    if (store.address) {
      return store.address;
    }

    return [
      store.addressLine1,
      store.addressLine2,
      store.city,
      store.state,
      store.country,
    ]
      .filter(Boolean)
      .join(", ") || "—";
  };

  const getStoreStatus = (store) =>
    formatStatus(store.status ?? "Active");

  const getStatusClass = (status) =>
    String(status || "active")
      .toLowerCase()
      .replace(/\s+/g, "-");

  /* =========================
      NAVIGATION
  ========================== */

  const handleNewStore = () => {
    const targetId = merchantId || merchant?.merchantId || merchant?.merchantCode || merchant?.id;
    nav(`/merchants/${encodeURIComponent(targetId)}/stores/new`);
  };

  const handleStoreOverview = (store) => {
    const storeUuid = getStoreId(store);
    if (!storeUuid) {
      setError("This store record does not include a valid UUID.");
      return;
    }
    const targetMerchantId = merchantId || merchant?.merchantId || merchant?.merchantCode || merchant?.id;
    nav(`/merchants/${encodeURIComponent(targetMerchantId)}/stores/${encodeURIComponent(storeUuid)}`);
  };

  const handleEdit = (store) => {
    const targetId = merchantId || merchant?.merchantId || merchant?.merchantCode || merchant?.id;
    const storeUuid = getStoreId(store);
    if (!storeUuid) {
      setError("This store record does not include a valid UUID.");
      return;
    }
    nav(`/merchants/${encodeURIComponent(targetId)}/stores/edit/${storeUuid}`);
  };

  return (
    <div
      className={
        embedded
          ? "merchant-store-page merchant-stores-embedded"
          : "page-content merchant-store-page"
      }
    >
      {/* =====================================
          BREADCRUMB
      ====================================== */}

      {!embedded && (
        <div className="breadcrumb-area">
          <BackButton
            className="link-button"
            onClick={() => nav(`/merchants?view=${encodeURIComponent(merchantId || '')}&tab=stores`)}
          >
            Merchants
          </BackButton>

          <span>/</span>

          <span>Merchant Stores</span>
        </div>
      )}

      {/* =====================================
          LOADING
      ====================================== */}

      {loading ? (
        <section className="merchant-summary-card">
          Loading merchant details...
        </section>
      ) : error ? (
        <section
          className="merchant-summary-card"
          role="alert"
        >
          {error}

          <button
            type="button"
            onClick={() =>
              setAttempt((value) => value + 1)
            }
          >
            Retry
          </button>
        </section>
      ) : (
        <div className="merchant-stores-layout">
          {statusNotice && (
            <div
              className={`merchant-stores-toast ${statusNoticeType === "inactive" ? "is-inactive" : "is-success"}`}
              role="status"
            >
              {statusNotice}
            </div>
          )}
          {/* =====================================
              STORE LIST
          ====================================== */}

          <section className="stores-card store-list-card">
            {actionError && <p className="store-action-error" role="alert">{actionError}</p>}

            <div className="store-list-heading">
              <div className="store-list-heading-content">
                <h2>Store List</h2>
                <p> Manage the store locations for this merchant. </p>
              </div>
              <PrimaryButton
                onClick={handleNewStore}
              >
                <i className="bi bi-plus-lg" />
                New Store
              </PrimaryButton>
            </div>

            {/* SEARCH + FILTERS */}
            <FiltersBar
              searchValue={search}
              onSearchChange={(value) => setSearch(value)}
              searchPlaceholder="Search stores by name, type or location..."
              filters={[
                {
                  key: "status",
                  label: "Status",
                  value: statusFilter,
                  options: [
                    { label: "All Statuses", value: "" },
                    { label: "Active", value: "Active" },
                    { label: "Inactive", value: "Inactive" },
                  ],
                  onChange: setStatusFilter,
                },
              ]}
              onClear={handleReset}
              showClear={true}
            />

            {/* =====================================
                TABLE
            ====================================== */}

            <div className="store-table-wrapper">
              <table className="store-table">
                <thead>
                  <tr>
                    <th>Store </th>
                    <th>Type </th>
                    <th>Location </th>
                    <th>Status </th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {visibleStores.length === 0 ? (
                    <tr>
                      <td
                        colSpan="5"
                        className="store-empty-row"
                      >
                        No stores found for this merchant.
                      </td>
                    </tr>
                  ) : (
                    visibleStores.map((store, index) => {
                      const storeId = store.storeId || store.storeCode || "—";
                      const storeName = getStoreName(store);
                      const storeType = getStoreType(store);
                      const location = getStoreLocation(store);
                      const status = getStoreStatus(store);
                      const isInactive = String(status).trim().toLowerCase() === "inactive";

                      return (
                        <tr
                          style={{ cursor: "pointer" }}
                          onClick={(event) => {
                            if (event.target.closest('button, a, input, select, textarea, label, [role="button"], [contenteditable="true"]')) {
                              return;
                            }
                            handleStoreOverview(store);
                          }}
                          key={
                            store.id ??
                            store.storeId ??
                            `store-${index}`
                          }
                        >
                          {/* STORE */}
                          <td>
                            <button
                              type="button"
                              className="store-name-cell store-name-link"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStoreOverview(store);
                              }}
                            >
                              <div className="store-name-info">
                                <strong>{storeName}</strong>
                                <span> {storeId}</span>
                              </div>
                            </button>
                          </td>

                          {/* TYPE */}
                          <td>
                            <span className="store-type">{storeType}</span>
                          </td>

                          {/* LOCATION */}
                          <td>
                            <span
                              className="store-location"
                              data-tooltip={location}
                              aria-label={`Address: ${location}`}
                            >
                              {shortLocation(location)}
                            </span>
                          </td>

                          {/* STATUS */}
                          <td>
                            <span
                              className={`store-status-badge ${getStatusClass(
                                status
                              )}`}
                            >
                              {formatStatus(status)}
                            </span>
                          </td>

                          {/* ACTIONS */}
                          <td>
                            <ListActions
                              onView={() => handleStoreOverview(store)}
                              viewLabel={`View ${storeName}`}
                              onEdit={() => handleEdit(store)}
                              editLabel={`Edit ${storeName}`}
                              onActivate={
                                isInactive
                                  ? async () => {
                                      const storeUuid = getStoreId(store);
                                      setActivatingStoreId(storeUuid);
                                      setActionError("");
                                      setStatusNotice("");
                                      try {
                                        await activateStore(
                                          store.storeCode || storeUuid,
                                          store
                                        );
                                        setStores((current) =>
                                          current.map((item) =>
                                            item.uuid === storeUuid
                                              ? { ...item, status: "Active" }
                                              : item
                                          )
                                        );
                                        setStatusNoticeType("success");
                                        setStatusNotice(`${storeName} was activated.`);
                                      } catch (failure) {
                                        const message = failure.message || "Unable to activate store.";
                                        if (/merchant\s+is\s+inactive/i.test(message)) {
                                          setStatusNoticeType("inactive");
                                          setStatusNotice("Merchant is inactive");
                                        } else {
                                          setActionError(message);
                                        }
                                      } finally {
                                        setActivatingStoreId("");
                                      }
                                    }
                                  : undefined
                              }
                              activateLabel={`Activate ${storeName}`}
                              activateDisabled={Boolean(activatingStoreId)}
                              onDelete={
                                isInactive
                                  ? undefined
                                  : () => {
                                      setDeleteError("");
                                      setDeleteTarget(store);
                                    }
                              }
                              deleteLabel={`Inactive ${storeName}`}
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* =====================================
                PAGINATION
            ====================================== */}
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={filteredStores.length}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
              itemLabel="stores"
              showWhenEmpty={true}
            />
          </section>
        </div>
      )}

      <DeleteConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        title="Inactive Store?"
        message={`Are you sure you want to Inactive ${
          getStoreName(deleteTarget || {})
        }? The store will remain in the system with inactive status.`}
        cancelLabel="Cancel"
        confirmLabel="Inactive"
        busyLabel="Deactivating..."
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
              deleteTarget.storeCode || getStoreId(deleteTarget),
              deleteTarget
            );

            const targetUuid = getStoreId(deleteTarget);

            setStores((current) =>
              current.map((store) =>
                store.uuid === targetUuid
                  ? { ...store, status: "Inactive" }
                  : store
              )
            );

            setStatusNoticeType("inactive");
            setStatusNotice(`${getStoreName(deleteTarget)} was Inactive.`);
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
