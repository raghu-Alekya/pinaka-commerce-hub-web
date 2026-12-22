import { api, pendingStoreRead } from "./http";
import { endpoints } from "./endpoints";

// Use the same-origin merchant-service proxy during local development.
function deviceRequestPath(path) {
  if (import.meta.env.DEV && import.meta.env.VITE_LOCAL_SERVICES === "true") {
    return `/merchant-api/api/v1${path}`;
  }
  return path;
}

const readDevice = path => pendingStoreRead(`device-read:${path}`, () => api.get(deviceRequestPath(path)));

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Convert UI form data into the backend device payload.
 *
 * Match the local merchant-service device DTO, which uses snake-case fields.
 */
export function toDevicePayload(data, { includeMerchant = true } = {}) {
  const merchantId = data.merchantId || data.merchant_id || data.merchant || "";
  const activationKey = String(data.activationKey || data.activation_key || data.authorization_code || data.device_active_code || data.activation_code || "").trim();
  if (includeMerchant && !UUID_PATTERN.test(String(merchantId))) {
    throw new Error("Select a merchant with a valid UUID before saving the device.");
  }

  return {
    ...((data.deviceName || data.device_name || data.name)
      ? { device_name: (data.deviceName || data.device_name || data.name).trim() }
      : {}),
    ...((data.deviceType || data.device_type || data.type)
      ? { device_type: data.deviceType || data.device_type || data.type }
      : {}),
    ...((data.serialNumber || data.serial_number || data.serial)
      ? { serial_number: (data.serialNumber || data.serial_number || data.serial).trim() }
      : {}),
    ...(activationKey ? { authorization_code: activationKey } : {}),
    ...(includeMerchant ? { merchant_id: merchantId } : {}),
    status: String(data.status || "ACTIVE").toUpperCase(),
  };
}

function unwrapDevice(response) {
  let value = response;
  for (let depth = 0; depth < 3 && value && typeof value === "object"; depth += 1) {
    if (value.device) value = value.device;
    else if (value.data) value = value.data;
    else break;
  }
  return value;
}

/**
 * Normalize API response so the UI has predictable fields.
 *
 * This intentionally supports common response wrappers:
 * { device: {...} }
 * { data: {...} }
 * or direct {...}
 */
export function normalizeDevice(device) {
  if (!device) return null;

  const rawCode = device.device_code || device.deviceCode || device.code || "";
  const code = String(rawCode).replace(/^DVC-/i, "DVC_");

  const rawStatus = String(device.status || device.connection_status || "").toUpperCase();
  const status = rawStatus === "ACTIVE"
    ? "Active"
    : rawStatus === "INACTIVE"
      ? "Inactive"
      : rawStatus.charAt(0) + rawStatus.slice(1).toLowerCase();

  return {
    ...device,

    id: device.id || device.uuid || device.deviceUuid || device.device_id || device.deviceId || device.device_code || device.deviceCode || "",
    code,
    activationKey: device.device_active_code || device.authorization_code || device.activation_code || device.activationKey || device.activation_key || "",
    name: device.device_name || device.deviceName || device.name || "",
    type: device.device_type || device.deviceType || device.type || "",
    serial: device.serial_number || device.serialNumber || device.serial || "",
    merchantId: device.merchant_id || device.merchantId || "",
    merchantName: device.merchant_name || device.merchantName || device.merchant?.name || "",
    storeId: device.store_id || device.storeId || "",
    merchant:
      device.merchant_name || device.merchantName || device.merchant?.name || device.merchant || "",
    store: device.store_name || device.storeName || device.store?.name || device.store || "",
    status,
    lastSeen: device.lastSeen || device.last_seen || "-",
    notes: device.notes || "",
    enableImmediately: device.enableImmediately ?? device.enabled ?? false,
  };
}

/**
 * GET /devices
 */
export async function listDevicesWithSummary() {
  const pageLimit = 100;
  const readPage = (page) => {
    const query = new URLSearchParams({ page: String(page), limit: String(pageLimit), per_page: String(pageLimit) });
    return readDevice(`${endpoints.devices}?${query}`);
  };
  const rowsFor = (response) => {
    const unwrapped = unwrapDevice(response);
    return Array.isArray(unwrapped)
      ? unwrapped
      : unwrapped?.devices || unwrapped?.items || [];
  };
  const firstPage = await readPage(1);
  const firstRows = rowsFor(firstPage);
  const responseRoots = [firstPage, firstPage?.data, firstPage?.result, unwrapDevice(firstPage)];
  const summary = responseRoots.map((root) => root?.summary).find((value) => value && typeof value === "object") || null;
  const pagination = firstPage?.pagination ?? firstPage?.data?.pagination ?? firstPage?.meta ?? firstPage?.data?.meta ?? {};
  const totalCount = Number(firstPage?.count ?? firstPage?.total ?? firstPage?.data?.count ?? firstPage?.data?.total ?? 0);
  const declaredPages = Number(pagination.total_pages ?? pagination.totalPages ?? pagination.pages ?? 0);
  let pageCount = Number.isFinite(declaredPages) && declaredPages > 0
    ? declaredPages
    : totalCount > firstRows.length && firstRows.length > 0
      ? Math.ceil(totalCount / firstRows.length)
      : firstRows.length >= pageLimit ? 100 : 1;
  pageCount = Math.min(pageCount, 100);

  const remainingPages = pageCount > 1
    ? await Promise.all(Array.from({ length: pageCount - 1 }, (_, index) => readPage(index + 2)))
    : [];
  const pages = [firstPage, ...remainingPages];
  if (totalCount === 0 && !declaredPages && firstRows.length >= pageLimit) {
    for (let page = pages.length + 1; page <= 100; page += 1) {
      const response = await readPage(page);
      const rows = rowsFor(response);
      if (!rows.length) break;
      pages.push(response);
      if (rows.length < pageLimit) break;
    }
  }

  const items = pages.flatMap(rowsFor);
  const devices = [...new Map(items.map((item, index) => {
    const device = normalizeDevice(item);
    return [String(device?.id || `device-row-${index}`), device];
  })).values()].filter(Boolean);
  return { devices, summary, count: totalCount || devices.length };
}

export async function listDevices() {
  const result = await listDevicesWithSummary();
  return result.devices;
}

/** GET /devices/available?merchant_id=:merchantId */
export async function getDevicesByMerchantId(merchantId) {
  if (!UUID_PATTERN.test(String(merchantId || ""))) {
    throw new Error("A valid merchant UUID is required to load devices.");
  }
  const response = await readDevice(
    `${endpoints.availableDevices}?merchant_id=${encodeURIComponent(merchantId)}`,
  );
  const unwrapped = unwrapDevice(response);
  const items = Array.isArray(unwrapped)
    ? unwrapped
    : unwrapped?.devices || unwrapped?.availableDevices || unwrapped?.available_devices || unwrapped?.items || [];
  return items.map(normalizeDevice).filter(Boolean);
}

/** GET /devices/merchant/:merchantId (includes devices already mapped to stores) */
export async function listAllDevicesByMerchantId(merchantId) {
  if (!UUID_PATTERN.test(String(merchantId || ""))) {
    throw new Error("A valid merchant UUID is required to load devices.");
  }
  const response = await readDevice(endpoints.merchantDevices(merchantId));
  const unwrapped = unwrapDevice(response);
  const items = Array.isArray(unwrapped)
    ? unwrapped
    : unwrapped?.devices || unwrapped?.items || [];
  return items.map(normalizeDevice).filter(Boolean);
}

/**
 * GET /devices/:deviceId
 */
export async function getDevice(deviceId) {
  if (!deviceId) {
    throw new Error("Device ID is required");
  }

  return normalizeDevice(unwrapDevice(await readDevice(endpoints.device(deviceId))));
}

/**
 * POST /devices
 */
export async function createDevice(data) {
  await ensureMerchantSerialIsUnique(data);
  const payload = toDevicePayload(data);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    return await api.post(deviceRequestPath(endpoints.devices), payload, { signal: controller.signal });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("Creating the device timed out after 30 seconds. Please try again.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * PUT /devices/:deviceId
 */
export async function updateDevice(deviceId, data) {
  if (!deviceId) {
    throw new Error("Device ID is required");
  }

  const current = await getDevice(deviceId);
  // The backend is authoritative for plan limits. Do not block activation
  // using a potentially stale/incomplete subscription or device-list response.
  const serialWasProvided = data.serialNumber !== undefined || data.serial_number !== undefined || data.serial !== undefined;
  const merchantWasProvided = data.merchantId !== undefined || data.merchant_id !== undefined || data.merchant !== undefined;
  const nextSerial = normalizedSerial(data.serialNumber || data.serial_number || data.serial || current?.serial);
  const currentSerial = normalizedSerial(current?.serial || current?.serialNumber || current?.serial_number);
  const nextMerchantId = String(data.merchantId || data.merchant_id || data.merchant || current?.merchantId || current?.merchant_id || "");
  const currentMerchantId = String(current?.merchantId || current?.merchant_id || "");

  if ((serialWasProvided && nextSerial !== currentSerial) || (merchantWasProvided && nextMerchantId !== currentMerchantId)) {
    await ensureMerchantSerialIsUnique({ ...current, ...data, id: deviceId, merchantId: nextMerchantId });
  }
  const payload = toDevicePayload(data, { includeMerchant: false });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await api.put(deviceRequestPath(endpoints.device(deviceId)), payload, { signal: controller.signal });
    if (response?.success === false) throw new Error(response.message || "Failed to update device.");
    return response;
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("Updating the device timed out after 30 seconds. Please try again.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function normalizedSerial(value) {
  return String(value || "").trim().toLocaleLowerCase();
}

async function ensureMerchantSerialIsUnique(data) {
  const serial = normalizedSerial(data.serialNumber || data.serial_number || data.serial);
  if (!serial) return;
  const merchantId = String(data.merchantId || data.merchant_id || "");
  if (!UUID_PATTERN.test(merchantId)) return;

  const existingDevices = await listDevices();
  const duplicate = existingDevices.find((device) =>
    String(device.merchantId || device.merchant_id || "") === merchantId &&
    normalizedSerial(device.serial || device.serialNumber || device.serial_number) === serial &&
    String(device.id) !== String(data.id || data.deviceId || "")
  );
  if (duplicate) {
    throw new Error("This serial number is already used by another device for this merchant.");
  }
}

/** DELETE /devices/:deviceId */
export async function deleteDevice(deviceId) {
  if (!deviceId) {
    throw new Error("Device ID is required");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await api.delete(deviceRequestPath(endpoints.device(deviceId)), { signal: controller.signal });
    if (response?.success === false) {
      throw new Error(response.message || "Failed to delete device.");
    }
    return response;
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("Deleting the device timed out after 30 seconds. Please try again.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export const devicesApi = {
  list: listDevices,
  listWithSummary: listDevicesWithSummary,
  listByMerchantId: getDevicesByMerchantId,
  listAllByMerchantId: listAllDevicesByMerchantId,
  get: getDevice,
  create: createDevice,
  update: updateDevice,
  delete: deleteDevice,
};
