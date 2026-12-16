export function formatMoneyInputValue(value, emptyAsZero = true) {
  if (value === "" || value == null) return emptyAsZero ? "0.00" : "";
  const amount = Number(String(value).replace(/,/g, ""));
  if (Number.isFinite(amount)) return amount.toFixed(2);
  return parsePastedMoney(value) ?? "";
}

export function formatMoneyDigits(digits) {
  const normalized = String(digits).replace(/\D/g, "").replace(/^0+(?=\d)/, "") || "0";
  const padded = normalized.padStart(3, "0");
  return `${padded.slice(0, -2)}.${padded.slice(-2)}`;
}

export function appendMoneyDigit(value, digit, replace = false) {
  const digits = replace ? "" : String(value).replace(/\D/g, "");
  return formatMoneyDigits(`${digits}${digit}`);
}

export function removeMoneyDigit(value) {
  if (value === "") return "";
  const digits = String(value).replace(/\D/g, "");
  return formatMoneyDigits(digits.slice(0, -1));
}

export function parsePastedMoney(value) {
  let normalized = String(value).trim().replace(/,/g, "").replace(/[^\d.+()-]/g, "");
  const negative = normalized.startsWith("(") && normalized.endsWith(")");
  if (negative) normalized = `-${normalized.slice(1, -1)}`;
  if (normalized.startsWith("+")) normalized = normalized.slice(1);
  if (!/^-?\d*(?:\.\d{0,2})?$/.test(normalized) || !/\d/.test(normalized)) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount.toFixed(2) : null;
}
