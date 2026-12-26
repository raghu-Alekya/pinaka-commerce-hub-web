import { forwardRef, useCallback, useLayoutEffect, useRef } from "react";
import {
  appendMoneyDigit,
  formatMoneyInputValue,
  parsePastedMoney,
  removeMoneyDigit,
} from "../utils/moneyInput";

const MoneyInput = forwardRef(function MoneyInput({
  value,
  onChange,
  min,
  max,
  onBlur,
  onPaste,
  onKeyDown,
  showZeroWhenEmpty = false,
  ...props
}, ref) {
  const inputRef = useRef(null);
  const displayValue = formatMoneyInputValue(value, showZeroWhenEmpty);
  const setInputRef = useCallback((input) => {
    inputRef.current = input;
    if (typeof ref === "function") ref(input);
    else if (ref) ref.current = input;
  }, [ref]);

  const emitChange = (nextValue) => {
    const input = inputRef.current;
    if (input) input.value = nextValue;
    onChange?.({ target: input, currentTarget: input });
  };

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    const hasValue = value !== "" && value != null;
    const amount = Number(displayValue);
    const minimum = min == null || min === "" ? null : Number(min);
    const maximum = max == null || max === "" ? null : Number(max);
    let message = "";
    if (!hasValue && props.required) {
      message = "Please enter a value.";
    } else if (hasValue && displayValue !== "" && Number.isFinite(amount)) {
      if (minimum !== null && amount < minimum) message = `Value must be at least ${minimum}.`;
      else if (maximum !== null && amount > maximum) message = `Value must be no more than ${maximum}.`;
    }
    input.setCustomValidity(message);

    if (document.activeElement === input) {
      input.setSelectionRange(displayValue.length, displayValue.length);
    }
  }, [displayValue, min, max, props.required, value]);

  const handleKeyDown = (event) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;

    if (/^\d$/.test(event.key)) {
      event.preventDefault();
      const selectedAll = event.currentTarget.selectionStart === 0 &&
        event.currentTarget.selectionEnd === event.currentTarget.value.length;
      emitChange(appendMoneyDigit(displayValue, event.key, selectedAll));
      return;
    }

    if (event.key === "Backspace") {
      event.preventDefault();
      const selectedAll = event.currentTarget.selectionStart === 0 &&
        event.currentTarget.selectionEnd === event.currentTarget.value.length;
      emitChange(selectedAll ? "" : removeMoneyDigit(displayValue));
      return;
    }

    if (event.key === "Delete") {
      event.preventDefault();
      emitChange("");
      return;
    }

    if (event.key === "." || event.key === ",") event.preventDefault();
    if (event.key === "ArrowLeft" || event.key === "Home") event.preventDefault();
    if (event.key === "ArrowRight" || event.key === "End") {
      event.preventDefault();
      requestAnimationFrame(() => {
        const input = inputRef.current;
        input?.setSelectionRange(input.value.length, input.value.length);
      });
    }
  };

  const handleChange = (event) => {
    const { inputType, data } = event.nativeEvent || {};
    if (inputType === "insertText" && /^\d$/.test(data || "")) {
      emitChange(appendMoneyDigit(displayValue, data));
      return;
    }
    if (inputType === "deleteContentBackward") {
      emitChange(removeMoneyDigit(displayValue));
      return;
    }
    const pasted = parsePastedMoney(event.currentTarget.value);
    if (pasted !== null) emitChange(pasted);
    else event.currentTarget.value = displayValue;
  };

  const handlePaste = (event) => {
    onPaste?.(event);
    if (event.defaultPrevented) return;
    event.preventDefault();
    const pasted = parsePastedMoney(event.clipboardData.getData("text"));
    if (pasted !== null) emitChange(pasted);
  };

  return (
    <input
      {...props}
      ref={setInputRef}
      className={`money-input${props.className ? ` ${props.className}` : ""}`}
      type="text"
      inputMode="decimal"
      placeholder="0.00"
      value={displayValue}
      min={min}
      max={max}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      onBlur={onBlur}
    />
  );
});

export default MoneyInput;
