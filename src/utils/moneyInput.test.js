import assert from "node:assert/strict";
import test from "node:test";
import {
  appendMoneyDigit,
  formatMoneyDigits,
  formatMoneyInputValue,
  parsePastedMoney,
  removeMoneyDigit,
} from "./moneyInput.js";

test("formats zero, decimal and existing monetary values to two places", () => {
  assert.equal(formatMoneyInputValue(0), "0.00");
  assert.equal(formatMoneyInputValue("0.5"), "0.50");
  assert.equal(formatMoneyInputValue("10"), "10.00");
  assert.equal(formatMoneyInputValue("10.5"), "10.50");
  assert.equal(formatMoneyInputValue("100.25"), "100.25");
  assert.equal(formatMoneyInputValue("$1,234.56"), "1234.56");
  assert.equal(formatMoneyInputValue("", false), "");
});

test("enters and removes digits from the right in minor units", () => {
  let value = "0.00";
  for (const [digit, expected] of [["1", "0.01"], ["2", "0.12"], ["3", "1.23"], ["4", "12.34"], ["5", "123.45"], ["6", "1234.56"]]) {
    value = appendMoneyDigit(value, digit);
    assert.equal(value, expected);
  }
  assert.equal(removeMoneyDigit(value), "123.45");
  assert.equal(formatMoneyDigits("0"), "0.00");
  assert.equal(removeMoneyDigit(""), "");
});

test("parses pasted amounts and rejects unsupported precision", () => {
  assert.equal(parsePastedMoney("0"), "0.00");
  assert.equal(parsePastedMoney("0.01"), "0.01");
  assert.equal(parsePastedMoney("1.23"), "1.23");
  assert.equal(parsePastedMoney("$1,234.56"), "1234.56");
  assert.equal(parsePastedMoney("10.5"), "10.50");
  assert.equal(parsePastedMoney("1.234"), null);
});
