const PHONE_RULES = {
  India: { callingCode: "91", minDigits: 10, maxDigits: 10, trunkPrefix: "0" },
  "United States": { callingCode: "1", minDigits: 10, maxDigits: 10 },
  Canada: { callingCode: "1", minDigits: 10, maxDigits: 10 },
  "United Kingdom": { callingCode: "44", minDigits: 7, maxDigits: 10, trunkPrefix: "0" },
  Australia: { callingCode: "61", minDigits: 9, maxDigits: 9, trunkPrefix: "0" },
};

export function phoneDigitLimitForCountry(country, nationalDigits = "", callingCode = "", countryFormat = "") {
  const rule = PHONE_RULES[country];
  if (rule) {
    const localTrunkDigit = rule.trunkPrefix && String(nationalDigits).startsWith(rule.trunkPrefix) ? 1 : 0;
    return rule.maxDigits + localTrunkDigit;
  }
  const nationalFormat = String(countryFormat).replace(/^\+\s*(?:\d|\.)+\s*/, "");
  const formatDigitLimit = (nationalFormat.match(/\./g) || []).length;
  if (formatDigitLimit) return formatDigitLimit;
  const dialCode = String(callingCode || "").replace(/\D/g, "");
  return Math.max(0, 15 - dialCode.length);
}

export function validatePhoneForCountry(value, country, callingCode = "") {
  const phone = String(value || "").trim();
  if (!phone) return "";
  const rule = PHONE_RULES[country];
  const expectedCallingCode = String(callingCode || rule?.callingCode || "").replace(/\D/g, "");
  if (!/^\+?[\d\s().-]+$/.test(phone))
    return `Enter a valid ${country || "country"} phone number.`;

  const hasInternationalPrefix = phone.startsWith("+") || phone.startsWith("00");
  let digits = phone.replace(/\D/g, "");
  if (phone.startsWith("00")) digits = digits.slice(2);
  if (hasInternationalPrefix && expectedCallingCode) {
    if (!digits.startsWith(expectedCallingCode))
      return `The phone number country code does not match ${country}.`;
    digits = digits.slice(expectedCallingCode.length);
  } else if (!rule) {
    return digits.length >= 7 && digits.length <= 15
      ? ""
      : `Enter a valid ${country || "country"} phone number.`;
  }

  if (rule && !hasInternationalPrefix) {
    if (digits.length > rule.maxDigits && digits.startsWith(rule.callingCode))
      digits = digits.slice(rule.callingCode.length);
  } else if (!rule && expectedCallingCode && !hasInternationalPrefix && digits.startsWith(expectedCallingCode)) {
    digits = digits.slice(expectedCallingCode.length);
  }
  if (rule) {
    if (rule.trunkPrefix && digits.length > rule.maxDigits && digits.startsWith(rule.trunkPrefix))
      digits = digits.slice(rule.trunkPrefix.length);
    if (digits.length < rule.minDigits || digits.length > rule.maxDigits) {
      const expectedLength = rule.minDigits === rule.maxDigits
        ? `${rule.minDigits} digits`
        : `${rule.minDigits}–${rule.maxDigits} digits`;
      return `Enter a valid ${country} phone number using ${expectedLength}${expectedCallingCode ? ` after +${expectedCallingCode}` : ""}.`;
    }
  } else if (digits.length < 7 || digits.length > 15) {
    return `Enter a valid ${country || "country"} phone number.`;
  }
  return "";
}
