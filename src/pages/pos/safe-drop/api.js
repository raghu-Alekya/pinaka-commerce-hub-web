import { loadStorePosConfiguration, saveStorePosConfiguration } from "../storePosConfiguration";
import { ApiError } from "../../../api/http";

const NAME = "safe_and_safe_drop";

export function getPosSafeDrop(storeId) {
  return loadStorePosConfiguration(storeId, NAME);
}

export function createPosSafeDrop(storeId, payload) {
  return saveStorePosConfiguration(storeId, NAME, payload);
}

export function updatePosSafeDrop(storeId, payload) {
  return saveStorePosConfiguration(storeId, NAME, payload);
}

export async function syncPosSafeDropEnabled(storeId, safeEnabled, dropEnabled = safeEnabled) {
  let record;
  try {
    record = await getPosSafeDrop(storeId);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return;
    throw error;
  }
  if (!record || !record.id) return;
  const { id, ...configuration } = record;
  const enabled = Boolean(safeEnabled || dropEnabled);
  const safeDropEnabled = Boolean(dropEnabled) && enabled;
  await updatePosSafeDrop(storeId, { ...configuration, enabled, dropEnabled: safeDropEnabled });
}

export async function syncSafeDropFeatureEnabled(storeId, safeEnabled, dropEnabled = safeEnabled) {
  let record = {};
  try {
    record = await loadStorePosConfiguration(storeId, "functionality_settings") || {};
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 404)) throw error;
  }
  const { id, ...configuration } = record;
  const enabled = Boolean(safeEnabled || dropEnabled);
  const safeDropEnabled = Boolean(dropEnabled) && enabled;
  await saveStorePosConfiguration(storeId, "functionality_settings", {
    ...configuration,
    features: {
      ...(record.features || {}),
      safe: enabled,
      safeDrop: safeDropEnabled,
      safeAndSafeDrop: enabled && safeDropEnabled,
    },
  });
}
