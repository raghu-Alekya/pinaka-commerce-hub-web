import React, { useEffect, useMemo, useState } from "react";
 
import { useNavigate } from "react-router-dom";
 
import {
  Monitor,
  AlertCircle,
  Download,
} from "lucide-react";
 
import "../styles/devices.css";
 
import { devicesApi } from "../api/devices";
import Pagination from "../components/Pagination";
import ListActions from "../components/ListActions";
import Permit from "../auth/Permit";
import { useAuth } from "../auth/AuthContext";
import FiltersBar from "../components/FiltersBar";
import DeleteConfirmationDialog from "../components/DeleteConfirmationDialog";
 
export default function Devices() {
  const { user } = useAuth();
  const scopedToMerchant = ["merchant", "employee"].includes(String(user?.accountType || "").toLowerCase());
 
  /* ========================================================= STATE ========================================================= */ const [
 
    search,
 
    setSearch,
 
  ] = useState("");
 
  const [merchant, setMerchant] = useState("All Merchants");
 
  const [deviceType, setDeviceType] = useState("All Device Types");
 
  const [status, setStatus] = useState("All Statuses");
 
  const [currentPage, setCurrentPage] = useState(1);
 
  const [rowsPerPage, setRowsPerPage] = useState(5);
 
  const [devices, setDevices] = useState([]);

  const [deviceSummary, setDeviceSummary] = useState(null);
 
  const [loading, setLoading] = useState(true);
 
  const [apiError, setApiError] = useState("");
 
  const [deleteDevice, setDeleteDevice] = useState(null);
 
  const [deleting, setDeleting] = useState(false);

  const [restoringDeviceId, setRestoringDeviceId] = useState(null);

  const [statusNotice, setStatusNotice] = useState(null);

  useEffect(() => {
    if (!statusNotice) return undefined;
    const timeout = window.setTimeout(() => setStatusNotice(null), 1800);
    return () => window.clearTimeout(timeout);
  }, [statusNotice]);
 
  const navigate = useNavigate();
 
  /* ========================================================= LOAD DEVICES ========================================================= */ useEffect(() => {
 
    loadDevices();
 
  }, []);
 
  const loadDevices = async () => {
 
    setLoading(true);
 
    setApiError("");
 
    try {
 
      const result = await devicesApi.listWithSummary();

      setDevices(Array.isArray(result?.devices) ? result.devices : []);
      setDeviceSummary(result?.summary || null);
 
    } catch (error) {
 
      console.error("Failed to load devices:", error);
 
      setApiError(
 
        error?.message || "Failed to load devices. Please try again.",
 
      );
 
      setDevices([]);
      setDeviceSummary(null);
 
    } finally {
 
      setLoading(false);
 
    }
 
  };
 
  /* ========================================================= DYNAMIC FILTER OPTIONS ========================================================= */ const merchantOptions =
 
    useMemo(() => {
 
      const values = devices.map((device) => device.merchant).filter(Boolean);
 
      return ["All Merchants", ...new Set(values)];
 
    }, [devices]);
 
 
 
  const deviceTypeOptions = useMemo(() => {
 
    const values = devices.map((device) => device.type).filter(Boolean);
 
    return ["All Device Types", ...new Set(values)];
 
  }, [devices]);
 
  /* ========================================================= FILTER DEVICES ========================================================= */ const filteredDevices =
 
    useMemo(() => {
 
      const query = search.trim().toLowerCase();
 
      return devices.filter((device) => {
 
        const matchesSearch =
 
          !query ||
 
          device.name?.toLowerCase().includes(query) ||
 
          device.id?.toLowerCase().includes(query) ||
 
          device.type?.toLowerCase().includes(query) ||
 
          device.serial?.toLowerCase().includes(query) ||
 
          device.merchant?.toLowerCase().includes(query) ;
 
        const matchesMerchant =
 
          merchant === "All Merchants" || device.merchant === merchant;
 
 
 
        const matchesType =
 
          deviceType === "All Device Types" || device.type === deviceType;
 
        const matchesStatus =
 
          status === "All Statuses" || device.status === status;
 
        return (
 
          matchesSearch &&
 
          matchesMerchant &&
 
          matchesType &&
 
          matchesStatus
 
        );
 
      });
 
    }, [devices, search, merchant, deviceType, status]);
 
  /* ========================================================= PAGINATION ========================================================= */ const totalPages =
 
    Math.max(1, Math.ceil(filteredDevices.length / rowsPerPage));
 
  const safePage = Math.min(currentPage, totalPages);
 
  const startIndex = (safePage - 1) * rowsPerPage;
 
  const displayedDevices = filteredDevices.slice(
 
    startIndex,
 
    startIndex + rowsPerPage,
 
  );
 
  const handleFilterChange = (setter, value) => {
 
    setter(value);
 
    setCurrentPage(1);
 
  };
 
  /* ========================================================= STATS ========================================================= */ const totalDevices =
    Number(deviceSummary?.total_devices ?? devices.length);
  const onlineDevices = Number(deviceSummary?.online_devices ?? devices.filter((device) => device.status === "Online").length);
  const offlineDevices = Number(deviceSummary?.offline_devices ?? devices.filter((device) => device.status === "Offline").length);
  const inactiveDevices = Number(deviceSummary?.inactive_devices ?? devices.filter((device) => device.status === "Inactive").length);
 
  /* ========================================================= DEACTIVATE DEVICE ========================================================= */ const handleDeactivateDevice =
 
    async () => {
 
      if (!deleteDevice?.id || deleting) {
 
        return;
 
      }
 
      setDeleting(true);
 
      setApiError("");
 
      try {
 
        await devicesApi.update(deleteDevice.id, { status: "Inactive" });
 
        setDevices((current) => current.map((item) =>
          item.id === deleteDevice.id ? { ...item, status: "Inactive" } : item,
        ));

        setStatusNotice({
          message: `${deleteDevice.name || "Device"} was Inactive.`,
          type: "inactive",
        });
 
        setDeleteDevice(null);
 
        setCurrentPage(1);
 
      } catch (error) {
 
        console.error("Failed to Inactive device:", error);
 
        setApiError(
 
          error?.message || "Failed to Inactive device. Please try again.",
 
        );
 
      } finally {
 
        setDeleting(false);
 
      }
 
    };

  const handleRestoreDevice = async (device) => {
    if (!device?.id || restoringDeviceId) return;
    setRestoringDeviceId(device.id);
    setApiError("");
    try {
      await devicesApi.update(device.id, { status: "Active" });
      setDevices((current) => current.map((item) =>
        item.id === device.id ? { ...item, status: "Active" } : item,
      ));
      setStatusNotice({
        message: `${device.name || "Device"} was activated.`,
        type: "active",
      });
    } catch (error) {
      console.error("Failed to restore device:", error);
      setApiError(error?.message || "Failed to restore device. Please try again.");
    } finally {
      setRestoringDeviceId(null);
    }
  };
  /* ========================================================= RENDER ========================================================= */ return (
 
    <div className="devices-page">
 
      {" "}

      {statusNotice && (
        <div
          className={`devices-status-notice is-${statusNotice.type}`}
          role="status"
          aria-live="polite"
        >
          {statusNotice.message}
        </div>
      )}
 
      {/* ===================================================== PAGE HEADER ===================================================== */}{" "}
 
      <div className="devices-page-header">
 
        {" "}
 
        <div>
 
          {" "}
 
          <h1>Devices</h1>{" "}
 
          <p className="devices-subtitle">
 
            View and manage devices connected to your stores.
 
          </p>{" "}
 
        </div>{" "}
 
        <div className="devices-header-actions">
 
          {" "}
 
          <Permit module="devices" action="create"><button
 
            type="button"
 
            className="devices-add-btn"
 
            onClick={() => navigate("/devices/add")}
 
          >
 
            {" "}
 
            <span>+</span> Add Device{" "}
 
          </button></Permit>{" "}
 
          <button type="button" className="devices-export-btn">
 
            {" "}
 
            <Download size={18} aria-hidden="true" /> Export
 
          </button>{" "}
 
        </div>{" "}
 
      </div>{" "}
 
      {/* ===================================================== API ERROR ===================================================== */}{" "}
 
      {apiError && (
 
        <div className="devices-api-error">
 
          {" "}
 
          <AlertCircle size={17} /> <span>{apiError}</span>{" "}
 
          <button type="button" onClick={loadDevices}>
 
            {" "}
 
            Retry{" "}
 
          </button>{" "}
 
        </div>
 
      )}{" "}
 
      {/* ===================================================== STAT CARDS ===================================================== */}{" "}
 
      <div className="devices-stats">
 
        {" "}
 
        <StatCard
          icon={<i className="bi bi-laptop-fill" aria-hidden="true" />}
          title="Total Devices"
          value={totalDevices}
          description={scopedToMerchant ? "Across your stores" : "Across all stores"}
          variant="purple"
        />{" "}
        <StatCard
          icon={<i className="bi bi-check-circle-fill" aria-hidden="true" />}
          title="Online Devices"
          value={onlineDevices}
          description={`${totalDevices ? Math.round((onlineDevices / totalDevices) * 100) : 0}% of total`}
          variant="green"
        />{" "}
        <StatCard
          icon={<i className="bi bi-pause-circle-fill" aria-hidden="true" />}
          title="Offline Devices"
          value={offlineDevices}
          description={`${offlineDevices} currently`}
          variant="orange"
        />{" "}
        <StatCard
          icon={<i className="bi bi-x-circle-fill" aria-hidden="true" />}
          title="Inactive Devices"
          value={inactiveDevices}
          description={`${totalDevices ? Math.round((inactiveDevices / totalDevices) * 100) : 0}% of total`}
          variant="red"
        />{" "}
 
      </div>{" "}
 
      {/* ===================================================== FILTER CARD ===================================================== */}{" "}
 
      <div className="devices-list-card">
 
        {" "}
 
        <FiltersBar
  searchValue={search}
  onSearchChange={(value) => {
    setSearch(value);
    setCurrentPage(1);
  }}
  searchPlaceholder="Search by device name or serial number..."
  filters={[
    ...(!scopedToMerchant ? [{
      key: "merchant",
      value: merchant,
      options: [
        { label: "All Merchants", value: "All Merchants" },
        ...merchantOptions
          .filter((option) => option !== "All Merchants")
          .map((option) => ({
            label: option,
            value: option,
          })),
      ],
      onChange: (value) => {
        setMerchant(value);
        setCurrentPage(1);
      },
    }] : []),
    {
      key: "deviceType",
      value: deviceType,
      options: [
        { label: "All Device Types", value: "All Device Types" },
        ...deviceTypeOptions
          .filter((option) => option !== "All Device Types")
          .map((option) => ({
            label: option,
            value: option,
          })),
      ],
      onChange: (value) => {
        setDeviceType(value);
        setCurrentPage(1);
      },
    },
    {
      key: "status",
      value: status,
      options: [
        { label: "All Statuses", value: "All Statuses" },
        { label: "Active", value: "Active" },
        { label: "Online", value: "Online" },
        { label: "Offline", value: "Offline" },
        { label: "Inactive", value: "Inactive" },
      ],
      onChange: (value) => {
        setStatus(value);
        setCurrentPage(1);
      },
    },
  ]}
  onClear={() => {
    setSearch("");
    setMerchant("All Merchants");
    setDeviceType("All Device Types");
    setStatus("All Statuses");
    setCurrentPage(1);
  }}
/>{" "}
 
        {/* =================================================== TABLE =================================================== */}{" "}
 
        <div className="devices-table-wrap">
 
          {" "}
 
          <table className="devices-table">
 
            {" "}
 
            <thead>
 
              {" "}
 
              <tr>
 
                {" "}

 
                <th>Device Code</th> <th>Activation Key</th> <th>Device Name</th> <th>Device Type</th> <th>Serial Number</th>{" "}
 
                {!scopedToMerchant && <th>Merchant Name</th>} <th>Connection Status</th>{" "}
 
                 <th>Actions</th>{" "}
 
              </tr>{" "}
 
            </thead>{" "}
 
            <tbody>
 
              {" "}
 
              {loading ? (
 
                <tr>
 
                  {" "}
 
                  <td colSpan={scopedToMerchant ? 7 : 8} className="devices-empty">
 
                    {" "}
 
                    Loading devices...{" "}
 
                  </td>{" "}
 
                </tr>
 
              ) : displayedDevices.length > 0 ? (
 
        displayedDevices.map((device) => (
  <DeviceRow
    key={device.id}
    device={device}
    scopedToMerchant={scopedToMerchant}
    onView={(event) => {
      event?.stopPropagation();
      navigate(`/devices/${device.id}`);
    }}
    onEdit={(event) => {
      event?.stopPropagation();
      navigate(`/devices/${device.id}/edit`);
    }}
    onDelete={(event) => {
      event?.stopPropagation();
      setDeleteDevice(device);
    }}
    onActivate={(event) => {
      event?.stopPropagation();
      handleRestoreDevice(device);
    }}
    deleting={deleting}
    restoring={restoringDeviceId === device.id}
  />
))
 
              ) : (
 
                <tr>
 
                  {" "}
 
                 <td
                    colSpan={scopedToMerchant ? 7 : 8}
                    style={{
                      textAlign: "center",
                      padding: "40px",
                    }}
                  >
 
                    {" "}
 
                    No devices found{" "}
 
                  </td>{" "}
 
                </tr>
 
              )}{" "}
 
            </tbody>{" "}
 
          </table>{" "}
 
        </div>{" "}
 
        {/* =================================================== PAGINATION =================================================== */}{" "}
        <Pagination
          currentPage={safePage}
          totalPages={totalPages}
          totalItems={filteredDevices.length}
          pageSize={rowsPerPage}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => {
            setRowsPerPage(size);
            setCurrentPage(1);
          }}
          itemLabel="devices"
           showWhenEmpty={true}
        />
      </div>{" "}
      {/* ===================================================== DELETE MODAL ===================================================== */}{" "}
 
      <DeleteConfirmationDialog
        isOpen={Boolean(deleteDevice)}
        title="Inactive Device?"
        message={deleteDevice
          ? `Are you sure you want to Inactive ${deleteDevice.name || "this device"}?`
          : ""}
        busy={deleting}
        cancelLabel="Cancel"
        confirmLabel="Inactive"
        busyLabel="Inactivating..."
        onCancel={() => (deleting ? null : setDeleteDevice(null))}
        onConfirm={handleDeactivateDevice}
      />
    </div>
  );
}
 
/* ========================================================= STAT CARD ========================================================= */ function StatCard({
 
  icon,
 
  title,
 
  value,

  description,
 
  variant,
 
}) {
 
  return (
 
    <div className="device-stat-card">
 
      {" "}
 
      <div className={`device-stat-icon ${variant}`}> {icon} </div>{" "}
 
      <div className="device-stat-content">
 
        {" "}
 
        <div className="device-stat-title"> {title} </div>{" "}
 
        <div className="device-stat-value"> {value} </div>{" "}
        <div className={`device-stat-description ${variant}`}><i className="bi bi-circle-fill" aria-hidden="true" />{description}</div>
 
      </div>{" "}
 
    </div>
 
  );
 
}
 
/* ========================================================= FILTER SELECT ========================================================= */ function FilterSelect({
 
  value,
 
  onChange,
 
  options,
 
}) {
 
  return (
 
    <div className="device-filter-select">
 
      {" "}
 
      <select value={value} onChange={(e) => onChange(e.target.value)}>
 
        {" "}
 
        {options.map((option) => (
 
          <option key={option} value={option}>
 
            {" "}
 
            {option}{" "}
 
          </option>
 
        ))}{" "}
 
      </select>{" "}
 
      <ChevronDown size={15} className="device-filter-arrow" />{" "}
 
    </div>
 
  );
 
}
 
/* =========================================================
   TABLE ROW
========================================================= */
function DeviceRow({
  device,
  scopedToMerchant,
  onView,
  onEdit,
  onDelete,
  onActivate,
  deleting,
  restoring,
}) {
  const normalizedStatus =
    device.status?.toLowerCase().replace(/\s+/g, "-") || "unknown";

  return (
    <tr
      className="device-row-clickable"
      role="link"
      tabIndex={0}
      aria-label={`View ${device.name || "device"}`}
      onClick={onView}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) {
          return;
        }
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onView();
        }
      }}
    >
      {/* DEVICE CODE */}
      <td>{device.code || device.deviceCode || "-"}</td>

      {/* ACTIVATION KEY */}
      <td>{device.activationKey || device.device_active_code || device.authorization_code || device.activation_code || "-"}</td>
  
     {/* DEVICE NAME */}
      <td>
        <div className="device-name-cell">
          <div>
            <div className="device-name">
              <span title={device.name || "-"}>{device.name || "-"}</span>
            </div>

          </div>
        </div>
      </td>

      {/* DEVICE TYPE */}
      <td>
        {device.type || "-"}
      </td>

      {/* SERIAL NUMBER */}
      <td>
        {device.serial || "-"}
      </td>

      {/* MERCHANT NAME */}
      {!scopedToMerchant && <td>
        {device.merchant || "-"}
      </td>}

      {/* CONNECTION STATUS */}
      <td>
        <span className={`device-status ${normalizedStatus}`}>
          {device.status || "-"}
        </span>
      </td>

      {/* ACTIONS */}
      <td onClick={(event) => event.stopPropagation()}>
        <ListActions
          module="devices"
          onView={onView}
          onEdit={onEdit}
          onDelete={device.status === "Inactive" ? undefined : onDelete}
          onActivate={device.status === "Inactive" ? onActivate : undefined}
          viewLabel={`View ${device.name || "device"}`}
          editLabel={`Edit ${device.name || "device"}`}
          activateLabel={`Restore ${device.name || "device"}`}
          deleteLabel={`Inactive ${device.name || "device"}`}
          deleteDisabled={deleting}
          activateDisabled={restoring}
        />
      </td>
    </tr>
  );
}
