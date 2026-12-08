import { api } from "./http";
import { endpoints } from "./endpoints";

export function shiftSettingsPayload(storeId, settings) {
  if (!storeId) throw new Error("Store is required to save shifts.");
  const count = Number(settings.shift_count);
  const hours = Number(settings.total_hours);
  if (!Number.isInteger(count) || count < 1 || count > 24 || !Number.isFinite(hours) || hours < 1 || hours > 24) throw new Error("Enter 1–24 shifts and total hours between 1 and 24.");
  const shifts = settings.shifts.slice(0, count);
  if (shifts.length !== count || shifts.some(shift => !shift.name.trim() || !/^([01]\d|2[0-3]):[0-5]\d$/.test(shift.start) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(shift.end))) throw new Error("Enter a name, start time, and end time for every shift.");
  return {
    storeId,
    configurationName: "manage_shifts",
    configurationValue: {
      shift_count: count,
      total_hours: hours,
      manage_shifts: shifts.map((shift, index) => ({ shift_num: index + 1, name: shift.name.trim(), start: shift.start, end: shift.end })),
    },
  };
}

export async function saveShiftSettings(storeId, settings, existing = false) {
  const payload = shiftSettingsPayload(storeId, settings);
  const response = existing
    ? await api.post(`${endpoints.storePosConfiguration}/${encodeURIComponent(storeId)}/manage_shifts`, { configurationValue: payload.configurationValue })
    : await api.post(endpoints.storePosConfiguration, payload);
  if (response?.success === false) throw new Error(response.message || "Unable to save shift settings.");
  return response;
}

export function normalizeShiftTime(value) {
  const text = String(value ?? "").trim();
  const twelve = text.match(/^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(am|pm)$/i);
  if (twelve) {
    const hour = Number(twelve[1]);
    const minute = Number(twelve[2] || 0);
    if (hour < 1 || hour > 12 || minute > 59) return "";
    return `${String(hour % 12 + (twelve[3].toLowerCase() === "pm" ? 12 : 0)).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }
  const time = text.match(/^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/);
  if (time && Number(time[1]) <= 23 && Number(time[2]) <= 59) return `${time[1].padStart(2, "0")}:${time[2]}`;
  return "";
}
