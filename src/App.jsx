import { useEffect, useState } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "./auth/ProtectedRoute";
import GuestRoute from "./auth/GuestRoute";
import AppLayout from "./layouts/AppLayout";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import MerchantDashboard from "./pages/MerchantDashboard";
import AccessPermissions from "./pages/AccessPermissions";
import Merchants from "./pages/Merchants";
import MerchantStores from "./pages/MerchantStores";
import { useParams } from "react-router-dom";

function MerchantStoresRedirect() {
  const { merchantId } = useParams();
  return <Navigate to={`/merchants?view=${encodeURIComponent(merchantId || "")}&tab=stores`} replace />;
}
import Subscriptions from "./pages/Subscriptions";
import Stores from "./pages/Stores";
import Users from "./pages/Users";
import PchUsers from "./pages/PchUsers";
import PosConfiguration from "./pages/pos/PosConfiguration";
import AddMerchant from "./pages/AddMerchant";
import AddStore from "./pages/AddStore";
import StoreConfiguration from "./pages/StoreConfiguration";
import Placeholder from "./pages/Placeholder";
import Legal from "./pages/Legal";
import Employees from "./pages/Employees";
import AddEmployee from "./pages/AddEmployee";
import EditEmployee from "./pages/EditEmployee";
import EmployeeView from "./pages/EmployeeView";
import Devices from "./pages/Devices";
import AddDevice from "./pages/AddDevice";
import DeviceView from "./pages/DeviceView";
import EditDevice from "./pages/EditDevice";
import Products from "./pages/Products";
import Coupons from "./pages/Coupons";
import Orders from "./pages/Orders";
import OrderDetail from "./pages/OrderDetail";
import OrderView from "./pages/OrderView";
import VendorView from "./pages/VendorView";
import CreateStoreType from "./pages/CreateStoreType";
import CreatePlan from "./pages/CreatePlan";
import StoreTypeDetails from "./pages/StoreTypeDetails";
import StoreTypeFeatures from "./pages/StoreTypeFeatures";
import StoreTypeRoleTemplates from "./pages/StoreTypeRoleTemplates";
import Features from "./pages/Features";
import FeaturePermissions from "./pages/FeaturePermissions";
import FeaturePermissionsOverview from "./pages/FeaturePermissionsOverview";
import FeatureOverview from "./pages/FeatureOverview";
import FeatureStoreTypes from "./pages/FeatureStoreTypes";
import FeaturePermissionDetails from "./pages/FeaturePermissionDetails";
import RoleTemplates from "./pages/Roletemplates";
import Vendors from "./pages/Vendors";
import Tenders from "./pages/Tenders";
import TenderDetails from "./pages/TenderDetails";
import ViewRoleTemplateOverview from "./pages/ViewRoleTemplateDetails";
import ViewRoleTemplateStoreTypes from "./pages/ViewRoleTemplateStoreTypes";
import ViewRoleTemplateAccess from "./pages/ViewRoleTemplateAccess";
import ViewPlanOverview from "./pages/ViewPlanOverview";
import ViewPlanPricing from "./pages/ViewPlanPricing";
import ViewPlanFeaturesLimits from "./pages/ViewPlanFeaturesLimits";
import CashManagement from "./pages/CashManagement";
import AddMerchantEmployee from "./pages/AddMerchantEmployee";
import { createEmployee } from "./api/employees";

const placeholders = [
  "Cash Management",
  "Shifts",
  "Attendance",
  "Integrations",
  "Synchronization",
  "Reconciliation",
  "Notifications",
  "Audit Logs",
  "Settings",
];

export default function App() {
  const [localMerchants, setLocalMerchants] = useState([]);

  useEffect(() => {
    const emojiPattern = /(?:\p{Emoji_Presentation}|\p{Emoji_Modifier}|\p{Regional_Indicator}|[#*0-9]\uFE0F?\u20E3|(?![\u00A9\u00AE\u2122](?!\uFE0F))\p{Extended_Pictographic})/u;
    const emojiStripFallback = /(?:\p{Regional_Indicator}+|[#*0-9]\uFE0F?\u20E3|(?![\u00A9\u00AE\u2122](?!\uFE0F))\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*(?:[\u{E0020}-\u{E007F}]+|\u200D(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|[\u2640\u2642\u2695\u2696\u26A7\u2708\u2764])(?:\uFE0F|\p{Emoji_Modifier})*)*)/gu;
    const emojiSegmenter = typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
      : null;
    const nonEditableInputTypes = new Set([
      "hidden",
      "checkbox",
      "radio",
      "file",
      "button",
      "submit",
      "reset",
      "image",
      "range",
      "color",
      "date",
      "datetime-local",
      "month",
      "week",
      "time",
      "number",
    ]);
    const knownValues = new WeakMap();
    const compositionValues = new WeakMap();
    const composingTargets = new WeakSet();
    const syntheticInputs = new WeakSet();

    const toGraphemes = (value) => emojiSegmenter
      ? Array.from(emojiSegmenter.segment(value), ({ segment }) => segment)
      : Array.from(value);

    const removeEmojis = (value) => {
      if (!value || !emojiPattern.test(value)) return value;
      return emojiSegmenter
        ? toGraphemes(value).filter((segment) => !emojiPattern.test(segment)).join("")
        : value.replace(emojiStripFallback, "");
    };

    const getChangedGraphemeWindow = (previousValue, nextValue) => {
      if (typeof previousValue !== "string") {
        return {
          prefix: "",
          middle: nextValue,
          suffix: "",
          prefixLength: 0,
          dirtyEndLength: nextValue.length,
        };
      }
      const prev = toGraphemes(previousValue);
      const next = toGraphemes(nextValue);
      let prefixCount = 0;
      const maxPrefix = Math.min(prev.length, next.length);
      while (prefixCount < maxPrefix && prev[prefixCount] === next[prefixCount]) {
        prefixCount += 1;
      }
      let suffixCount = 0;
      const maxSuffix = Math.min(prev.length - prefixCount, next.length - prefixCount);
      while (
        suffixCount < maxSuffix &&
        prev[prev.length - 1 - suffixCount] === next[next.length - 1 - suffixCount]
      ) {
        suffixCount += 1;
      }
      const prefix = next.slice(0, prefixCount).join("");
      const middle = next.slice(prefixCount, next.length - suffixCount).join("");
      const suffix = next.slice(next.length - suffixCount).join("");
      return {
        prefix,
        middle,
        suffix,
        prefixLength: prefix.length,
        dirtyEndLength: prefix.length + middle.length,
      };
    };

    const stripNewEmojis = (previousValue, nextValue, caretOffset = null) => {
      if (!nextValue || !emojiPattern.test(nextValue)) {
        return { value: nextValue, caret: caretOffset };
      }
      const {
        prefix,
        middle,
        suffix,
        prefixLength,
        dirtyEndLength,
      } = getChangedGraphemeWindow(previousValue, nextValue);
      if (!emojiPattern.test(middle)) {
        return { value: nextValue, caret: caretOffset };
      }
      const cleanMiddle = removeEmojis(middle);
      const cleanValue = `${prefix}${cleanMiddle}${suffix}`;
      if (!Number.isInteger(caretOffset)) {
        return { value: cleanValue, caret: null };
      }
      if (caretOffset <= prefixLength) {
        return { value: cleanValue, caret: caretOffset };
      }
      if (caretOffset >= dirtyEndLength) {
        return { value: cleanValue, caret: Math.max(0, caretOffset - (nextValue.length - cleanValue.length)) };
      }
      const middleBeforeCaret = nextValue.slice(prefixLength, caretOffset);
      return { value: cleanValue, caret: prefixLength + removeEmojis(middleBeforeCaret).length };
    };

    const resolveEditableTarget = (rawTarget) => {
      const element = rawTarget instanceof HTMLElement
        ? rawTarget
        : rawTarget instanceof Node
          ? rawTarget.parentElement
          : null;
      if (!element) return null;
      if (element instanceof HTMLInputElement) {
        if (element.disabled || element.readOnly) return null;
        return nonEditableInputTypes.has((element.type || "text").toLowerCase()) ? null : element;
      }
      if (element instanceof HTMLTextAreaElement) {
        return element.disabled || element.readOnly ? null : element;
      }
      if (!element.isContentEditable) return null;
      let host = element;
      while (host.parentElement?.isContentEditable) {
        host = host.parentElement;
      }
      return host;
    };

    const isTextControl = (target) => target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

    const supportsTextSelection = (target) => target instanceof HTMLTextAreaElement || (
      target instanceof HTMLInputElement && /^(?:text|search|password|tel|url)$/i.test(target.type || "text")
    );

    const readEditableText = (target) => (
      isTextControl(target) ? target.value : (target.textContent || "")
    );

    const dispatchSyntheticInput = (target, inputType = "insertText", data = "") => {
      const inputEvent = typeof InputEvent === "function"
        ? new InputEvent("input", { bubbles: true, inputType, data })
        : new Event("input", { bubbles: true });
      syntheticInputs.add(inputEvent);
      target.dispatchEvent(inputEvent);
    };

    const setTextControlValue = (target, nextValue, caret = null) => {
      const prototype = target instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
      const valueSetter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
      valueSetter?.call(target, nextValue);
      if (
        Number.isInteger(caret) &&
        supportsTextSelection(target) &&
        document.activeElement === target
      ) {
        const clamped = Math.max(0, Math.min(nextValue.length, caret));
        target.setSelectionRange(clamped, clamped);
      }
    };

    const sanitizeContentEditableHost = (host, previousText) => {
      const currentText = host.textContent || "";
      if (!emojiPattern.test(currentText)) return false;
      const {
        middle,
        prefixLength,
        dirtyEndLength,
      } = getChangedGraphemeWindow(previousText, currentText);
      if (!emojiPattern.test(middle)) return false;

      const selection = typeof window.getSelection === "function" ? window.getSelection() : null;
      const activeRange = selection?.rangeCount ? selection.getRangeAt(0) : null;
      let anchorNode = activeRange && host.contains(activeRange.startContainer) ? activeRange.startContainer : null;
      let anchorOffset = anchorNode ? activeRange.startOffset : 0;
      let focusNode = activeRange && host.contains(activeRange.endContainer) ? activeRange.endContainer : null;
      let focusOffset = focusNode ? activeRange.endOffset : 0;

      const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      let cursor = 0;
      let changed = false;
      let selectionAffected = false;
      let node = walker.nextNode();
      while (node) {
        const text = node.nodeValue || "";
        const nodeStart = cursor;
        const nodeEnd = cursor + text.length;
        cursor = nodeEnd;
        if (nodeEnd > prefixLength && nodeStart < dirtyEndLength && emojiPattern.test(text)) {
          const localStart = Math.max(0, prefixLength - nodeStart);
          const localEnd = Math.min(text.length, dirtyEndLength - nodeStart);
          const before = text.slice(0, localStart);
          const targetSlice = text.slice(localStart, localEnd);
          const after = text.slice(localEnd);
          const cleanedSlice = removeEmojis(targetSlice);
          const nextNodeValue = `${before}${cleanedSlice}${after}`;
          if (nextNodeValue !== text) {
            if (node === anchorNode) {
              selectionAffected = true;
              if (anchorOffset > localStart) {
                const deltaOffset = Math.min(anchorOffset, localEnd) - localStart;
                const cleanedBeforeCaret = removeEmojis(targetSlice.slice(0, deltaOffset));
                anchorOffset = anchorOffset >= localEnd
                  ? Math.max(0, anchorOffset - (targetSlice.length - cleanedSlice.length))
                  : localStart + cleanedBeforeCaret.length;
              }
            }
            if (node === focusNode) {
              selectionAffected = true;
              if (focusOffset > localStart) {
                const deltaOffset = Math.min(focusOffset, localEnd) - localStart;
                const cleanedBeforeCaret = removeEmojis(targetSlice.slice(0, deltaOffset));
                focusOffset = focusOffset >= localEnd
                  ? Math.max(0, focusOffset - (targetSlice.length - cleanedSlice.length))
                  : localStart + cleanedBeforeCaret.length;
              }
            }
            node.nodeValue = nextNodeValue;
            changed = true;
          }
        }
        node = walker.nextNode();
      }
      if (changed && selectionAffected && selection && anchorNode && focusNode) {
        const maxOffsetFor = (targetNode) => (
          targetNode.nodeType === Node.TEXT_NODE
            ? (targetNode.nodeValue || "").length
            : targetNode.childNodes.length
        );
        const nextRange = document.createRange();
        nextRange.setStart(anchorNode, Math.min(anchorOffset, maxOffsetFor(anchorNode)));
        nextRange.setEnd(focusNode, Math.min(focusOffset, maxOffsetFor(focusNode)));
        selection.removeAllRanges();
        selection.addRange(nextRange);
      }
      return changed;
    };

    const sanitizeEditableTarget = (target, { dispatchInputIfChanged = false, inputType = "insertText" } = {}) => {
      if (!isTextControl(target)) {
        const prevText = knownValues.get(target);
        const changed = sanitizeContentEditableHost(target, prevText);
        knownValues.set(target, readEditableText(target));
        if (changed && dispatchInputIfChanged) {
          dispatchSyntheticInput(target, inputType, "");
        }
        return changed;
      }
      const currentValue = target.value;
      const prevValue = knownValues.get(target);
      if (!emojiPattern.test(currentValue)) {
        knownValues.set(target, currentValue);
        return false;
      }
      const rawCaret = supportsTextSelection(target) && Number.isInteger(target.selectionStart)
        ? target.selectionStart
        : null;
      const { value: cleanValue, caret } = stripNewEmojis(prevValue, currentValue, rawCaret);
      if (cleanValue === currentValue) {
        knownValues.set(target, currentValue);
        return false;
      }
      knownValues.set(target, cleanValue);
      setTextControlValue(target, cleanValue, caret);
      if (dispatchInputIfChanged) {
        dispatchSyntheticInput(target, inputType, "");
      }
      return true;
    };

    const cleanHtmlStringForPaste = (html) => {
      if (!html || typeof DOMParser !== "function") return null;
      const doc = new DOMParser().parseFromString(html, "text/html");
      const stack = [doc.body];
      while (stack.length) {
        const current = stack.pop();
        if (!current) continue;
        Array.from(current.childNodes).forEach((child) => {
          if (child.nodeType === Node.TEXT_NODE) {
            if (emojiPattern.test(child.nodeValue || "")) {
              child.nodeValue = removeEmojis(child.nodeValue || "");
            }
          } else if (child.nodeType === Node.ELEMENT_NODE) {
            const tag = child.tagName?.toUpperCase();
            if (tag === "SCRIPT" || tag === "STYLE") {
              child.remove();
            } else if (tag === "IMG" && emojiPattern.test(child.getAttribute("alt") || "")) {
              const fallbackText = removeEmojis(child.getAttribute("alt") || "");
              if (fallbackText) child.replaceWith(doc.createTextNode(fallbackText));
              else child.remove();
            } else {
              stack.push(child);
            }
          }
        });
      }
      return doc.body.textContent ? doc.body.innerHTML : "";
    };

    const insertCleanText = (target, cleanText, inputType = "insertFromPaste") => {
      if (!cleanText) return;
      if (document.activeElement !== target) {
        target.focus?.({ preventScroll: true });
      }
      const inserted = typeof document.execCommand === "function" &&
        document.execCommand("insertText", false, cleanText);
      if (inserted) return;
      if (isTextControl(target)) {
        const canSelect = supportsTextSelection(target) && Number.isInteger(target.selectionStart);
        const start = canSelect ? target.selectionStart : target.value.length;
        const end = canSelect && Number.isInteger(target.selectionEnd) ? target.selectionEnd : target.value.length;
        const nextValue = `${target.value.slice(0, start)}${cleanText}${target.value.slice(end)}`;
        setTextControlValue(target, nextValue, start + cleanText.length);
        dispatchSyntheticInput(target, inputType, cleanText);
        return;
      }
      const selection = typeof window.getSelection === "function" ? window.getSelection() : null;
      if (selection?.rangeCount) {
        const range = selection.getRangeAt(0);
        if (target.contains(range.commonAncestorContainer)) {
          range.deleteContents();
          const textNode = document.createTextNode(cleanText);
          range.insertNode(textNode);
          range.setStartAfter(textNode);
          range.collapse(true);
          selection.removeAllRanges();
          selection.addRange(range);
          dispatchSyntheticInput(target, inputType, cleanText);
          return;
        }
      }
      target.append(document.createTextNode(cleanText));
      dispatchSyntheticInput(target, inputType, cleanText);
    };

    const placeDropCaretIfPossible = (target, event) => {
      if (isTextControl(target) || typeof document.caretRangeFromPoint !== "function") return;
      const range = document.caretRangeFromPoint(event.clientX, event.clientY);
      const selection = typeof window.getSelection === "function" ? window.getSelection() : null;
      if (range && target.contains(range.startContainer) && selection) {
        selection.removeAllRanges();
        selection.addRange(range);
      }
    };

    const onFocusIn = (event) => {
      const target = resolveEditableTarget(event.target);
      if (!target || composingTargets.has(target)) return;
      knownValues.set(target, readEditableText(target));
    };

    const onCompositionStart = (event) => {
      const target = resolveEditableTarget(event.target);
      if (!target) return;
      const current = readEditableText(target);
      composingTargets.add(target);
      knownValues.set(target, current);
      compositionValues.set(target, current);
    };

    const onCompositionEnd = (event) => {
      const target = resolveEditableTarget(event.target);
      if (!target) return;
      composingTargets.delete(target);
      const baseline = compositionValues.get(target);
      compositionValues.delete(target);
      const changed = sanitizeEditableTarget(target, {
        dispatchInputIfChanged: true,
        inputType: "insertCompositionText",
      });
      if (
        !changed &&
        target instanceof HTMLInputElement &&
        target.type === "email" &&
        typeof baseline === "string" &&
        emojiPattern.test(event.data || "") &&
        target.value !== baseline
      ) {
        const cleanData = removeEmojis(event.data || "");
        const nextValue = cleanData ? `${baseline}${cleanData}` : baseline;
        knownValues.set(target, nextValue);
        setTextControlValue(target, nextValue);
        dispatchSyntheticInput(target, "insertCompositionText", cleanData);
      }
    };

    const onBeforeInput = (event) => {
      const target = resolveEditableTarget(event.target);
      if (!target) return;
      if (!event.isComposing && !composingTargets.has(target)) {
        knownValues.set(target, readEditableText(target));
      }
      if (event.isComposing) return;
      const insertedText = event.data || event.dataTransfer?.getData("text/plain") || "";
      if (!insertedText || !emojiPattern.test(insertedText)) return;
      event.preventDefault();
      if (target instanceof HTMLInputElement && target.classList.contains("money-input")) return;
      const cleanText = removeEmojis(insertedText);
      if (cleanText) {
        insertCleanText(target, cleanText, event.inputType || "insertText");
        knownValues.set(target, readEditableText(target));
      }
    };

    const handleTransferredText = (event, dataTransfer, inputType) => {
      const target = resolveEditableTarget(event.target);
      if (!target || !dataTransfer) return;
      knownValues.set(target, readEditableText(target));
      const plainText = dataTransfer.getData("text/plain") || dataTransfer.getData("text") || "";
      const isRichEditable = !isTextControl(target);
      const htmlText = isRichEditable ? (dataTransfer.getData("text/html") || "") : "";
      const hasPlainEmoji = emojiPattern.test(plainText);
      const hasHtmlEmoji = isRichEditable && Boolean(htmlText) && emojiPattern.test(htmlText);
      if (!hasPlainEmoji && !hasHtmlEmoji) return;

      if (target instanceof HTMLInputElement && target.classList.contains("money-input")) {
        const cleanMoney = removeEmojis(plainText);
        if (!/\d/.test(cleanMoney)) event.preventDefault();
        return;
      }

      event.preventDefault();
      if (inputType === "insertFromDrop") {
        target.focus?.({ preventScroll: true });
        placeDropCaretIfPossible(target, event);
      }

      if (isRichEditable && htmlText) {
        const cleanHtml = cleanHtmlStringForPaste(htmlText);
        if (cleanHtml && typeof document.execCommand === "function" && document.activeElement === target) {
          if (document.execCommand("insertHTML", false, cleanHtml)) {
            knownValues.set(target, readEditableText(target));
            return;
          }
        }
      }

      const cleanText = removeEmojis(plainText);
      if (cleanText) {
        insertCleanText(target, cleanText, inputType);
      }
      knownValues.set(target, readEditableText(target));
    };

    const onPaste = (event) => {
      handleTransferredText(event, event.clipboardData, "insertFromPaste");
    };

    const onDrop = (event) => {
      handleTransferredText(event, event.dataTransfer, "insertFromDrop");
    };

    const suppressFormSuggestions = (form) => {
      if (!(form instanceof HTMLFormElement) || form.getAttribute("autocomplete")?.toLowerCase() !== "off") return;
      form.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="file"])').forEach((input) => {
        const autocomplete = input.dataset.autocomplete === "off" ? "off" : "new-password";
        if (input.getAttribute("autocomplete") !== autocomplete) input.setAttribute("autocomplete", autocomplete);
      });
    };
    document.querySelectorAll('form[autocomplete="off"]').forEach(suppressFormSuggestions);
    const autocompleteObserver = new MutationObserver((records) => {
      records.forEach((record) => {
        if (record.type === "attributes") {
          suppressFormSuggestions(record.target instanceof HTMLFormElement ? record.target : record.target.form);
          return;
        }
        record.addedNodes.forEach((node) => {
          if (!(node instanceof Element)) return;
          if (node.matches("form[autocomplete='off']")) suppressFormSuggestions(node);
          node.querySelectorAll?.("form[autocomplete='off']").forEach(suppressFormSuggestions);
          const parentForm = node.closest("form[autocomplete='off']");
          if (parentForm) suppressFormSuggestions(parentForm);
          if (node instanceof HTMLInputElement && node.form?.getAttribute("autocomplete")?.toLowerCase() === "off") suppressFormSuggestions(node.form);
        });
      });
    });
    autocompleteObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["autocomplete"] });
    const messageFor = (input) => {
      const validity = input.validity;
      const labelNode = input.labels?.[0]?.cloneNode(true);
      labelNode?.querySelectorAll(".inline-validation-error").forEach((node) => node.remove());
      const label = labelNode?.textContent
        ?.replace(/\s+/g, " ")
        .replace(/\*|required/gi, "")
        .trim();
      const field = label || String(input.name || input.id || "This field")
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/[_-]+/g, " ")
        .replace(/^./, (character) => character.toUpperCase());
      if (validity.valueMissing) return `${field} is required.`;
      if (validity.typeMismatch && input.type === "email") return "Enter a valid email address.";
      if (validity.typeMismatch && input.type === "url") return "Enter a valid URL.";
      if (validity.rangeUnderflow) return `Enter a value of at least ${input.min}.`;
      if (validity.rangeOverflow) return `Enter a value no greater than ${input.max}.`;
      if (validity.stepMismatch) return "Enter a valid value.";
      if (validity.tooShort) return `Enter at least ${input.minLength} characters.`;
      if (validity.tooLong) return `Enter no more than ${input.maxLength} characters.`;
      return input.validationMessage || "Check this field.";
    };
    const onInvalid = (event) => {
      const input = event.target;
      if (!(input instanceof HTMLElement) || input.dataset.noInlineValidation === "true") return;
      event.preventDefault();
      const field = input.closest("label") || input.closest(".form-group, .field, .form-field, .coupon-form-field") || input.parentElement;
      if (!field) return;
      field.classList.add("has-inline-validation-error");
      input.setAttribute("aria-invalid", "true");
      let message = field.querySelector(":scope > .inline-validation-error");
      if (!message) {
        message = document.createElement("small");
        message.className = "inline-validation-error";
        message.setAttribute("role", "alert");
        field.append(message);
      }
      message.textContent = messageFor(input);
      if (!input.id) input.id = `inline-validation-${Math.random().toString(36).slice(2)}`;
      const describedBy = new Set((input.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean));
      describedBy.add(message.id || (message.id = `${input.id}-error`));
      input.setAttribute("aria-describedby", [...describedBy].join(" "));
    };
    const onInput = (event) => {
      const editableTarget = resolveEditableTarget(event.target);
      let emojiRevertedToEmpty = false;
      if (editableTarget && !syntheticInputs.has(event) && !event.isComposing && !composingTargets.has(editableTarget)) {
        const didSanitize = sanitizeEditableTarget(editableTarget, {
          dispatchInputIfChanged: event.type === "change",
          inputType: event.inputType || "insertText",
        });
        emojiRevertedToEmpty = didSanitize && readEditableText(editableTarget) === "";
      } else if (syntheticInputs.has(event) && editableTarget && readEditableText(editableTarget) === "") {
        emojiRevertedToEmpty = true;
      }
      const input = event.target;
      if (!(input instanceof HTMLElement)) return;
      const field = input.closest("label") || input.closest(".form-group, .field, .form-field, .coupon-form-field") || input.parentElement;
      const message = field?.querySelector(":scope > .inline-validation-error");
      if (emojiRevertedToEmpty && !field?.classList.contains("has-inline-validation-error")) return;
      if (typeof input.checkValidity !== "function" || !input.checkValidity()) return;
      field?.classList.remove("has-inline-validation-error");
      message?.remove();
      input.removeAttribute("aria-invalid");
    };
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("compositionstart", onCompositionStart, true);
    document.addEventListener("compositionend", onCompositionEnd, true);
    document.addEventListener("invalid", onInvalid, true);
    document.addEventListener("input", onInput, true);
    document.addEventListener("change", onInput, true);
    document.addEventListener("beforeinput", onBeforeInput, true);
    document.addEventListener("paste", onPaste, true);
    document.addEventListener("drop", onDrop, true);
    return () => {
      autocompleteObserver.disconnect();
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("compositionstart", onCompositionStart, true);
      document.removeEventListener("compositionend", onCompositionEnd, true);
      document.removeEventListener("invalid", onInvalid, true);
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("change", onInput, true);
      document.removeEventListener("beforeinput", onBeforeInput, true);
      document.removeEventListener("paste", onPaste, true);
      document.removeEventListener("drop", onDrop, true);
    };
  }, []);

  function saveLocalMerchant(merchant) {
    if (!merchant?.id) {
      throw new Error("Merchant ID is required before saving.");
    }

    setLocalMerchants((previous) => {
      const exists = previous.some(
        (item) => String(item.id) === String(merchant.id),
      );

      if (exists) {
        return previous.map((item) =>
          String(item.id) === String(merchant.id)
            ? { ...item, ...merchant }
            : item,
        );
      }

      return [merchant, ...previous];
    });
  }

  function removeLocalMerchant(merchantId) {
    setLocalMerchants((previous) =>
      previous.filter((item) => String(item.id) !== String(merchantId)),
    );
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={
          <GuestRoute>
            <Login />
          </GuestRoute>
        }
      />

      <Route path="/privacy" element={<Legal privacy />} />
      <Route path="/terms" element={<Legal />} />

      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/merchant-dashboard" element={<MerchantDashboard />} />
        {/* Merchant list, creation, and editing */}
        <Route
          path="/merchants"
          element={
            <Merchants
              onSaveEmployee={createEmployee}
              localMerchants={localMerchants}
              onLocalDelete={removeLocalMerchant}
            />
          }
        />
        <Route
          path="/merchants/new"
          element={
            <AddMerchant
              localMerchants={localMerchants}
              onSave={saveLocalMerchant}
            />
          }
        />
        <Route
          path="/merchants/:merchantId/edit"
          element={
            <AddMerchant
              localMerchants={localMerchants}
              onSave={saveLocalMerchant}
            />
          }
        />
        {/* Merchant stores */}
        <Route
          path="/merchants/:merchantId/stores"
          element={<MerchantStores />}
        />
        <Route
          path="/merchants/:merchantId/stores/new"
          element={<AddStore />}
        />
        <Route
          path="/merchants/:merchantId/stores/edit/:storeId"
          element={<AddStore />}
        />
        <Route path="/merchants/:merchantId/users" element={<Users />} />
        <Route
          path="/merchants/:merchantId/stores/:storeId/configuration"
          element={<StoreConfiguration />}
        />
        <Route
          path="/merchants/:merchantId/stores/:storeId/configuration/:section"
          element={<StoreConfiguration />}
        />
        <Route path="/cash-management" element={<CashManagement />} />
        {/* Subscriptions */}
        <Route path="/subscriptions" element={<Subscriptions />} />
        <Route path="/merchant-subscriptions" element={<Subscriptions />} />
        <Route
          path="/merchants/:merchantId/employees/new"
          element={<AddMerchantEmployee />}
        />
        {/* Stores */}
        <Route path="/stores" element={<Stores />} />
        <Route path="/stores/new" element={<AddStore />} />
        <Route path="/stores/:storeId" element={<StoreConfiguration />} />
        <Route path="/merchants/:merchantId/stores/:storeId" element={<StoreConfiguration />} />
        <Route path="/stores/:storeId/edit" element={<AddStore />} />
        <Route
          path="/stores/:storeId/configuration"
          element={<StoreConfiguration />}
        />
        <Route
          path="/stores/:storeId/configuration/:section"
          element={<StoreConfiguration />}
        />
        {/* Products and orders */}
        <Route path="/products" element={<Products />} />
        <Route path="/coupons" element={<Coupons />} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/orders/:orderId" element={<OrderDetail />} />
        {/* Users and POS */}
        <Route path="/users" element={<Users />} />
        <Route path="/pch-users" element={<PchUsers />} />
        <Route path="/pos-configuration" element={<PosConfiguration />} />
        {/* Employees */}
        <Route path="/employees" element={<Employees />} />
        <Route path="/employees/add" element={<AddEmployee />} />
        <Route path="/employees/edit" element={<EditEmployee />} />
        <Route path="/employees/:employeeId" element={<EmployeeView />} />
        <Route path="/editemployee" element={<EditEmployee />} />
        {/* Devices */}
        <Route path="/devices" element={<Devices />} />
        <Route path="/devices/add" element={<AddDevice />} />
        <Route path="/devices/:deviceId/edit" element={<EditDevice />} />
        <Route path="/devices/:deviceId" element={<DeviceView />} />
        {/* Remaining sections */}
        {placeholders.map((title) => (
          <Route
            key={title}
            path={`/${title.toLowerCase().replaceAll(" ", "-")}`}
            element={<Placeholder title={title} />}
          />
        ))}
        {/* Features */}
        <Route path="/features" element={<Features />} />
        <Route
          path="/features/:featureId/overview"
          element={<FeatureOverview />}
        />
        <Route
          path="/features/:featureId/store-types"
          element={<FeatureStoreTypes />}
        />
        <Route
          path="/features/:featureId/permissions"
          element={<FeaturePermissionDetails />}
        />
      
        
      
        {/* Master Setup */}
        <Route path="/vendors/add" element={<Vendors formOnly />} />
        <Route path="/vendors" element={<Vendors />} />
        <Route path="/vendors/:vendorId" element={<VendorView />} />
        <Route path="/tenders" element={<Tenders />} />
        <Route path="/tenders/:tenderId" element={<TenderDetails />} />
        <Route path="/role-templates" element={<RoleTemplates />} />
        <Route path="/plans/new" element={<CreatePlan />} />
        <Route path="/store-types" element={<CreateStoreType />} />
        <Route path="/store-types/new" element={<CreateStoreType />} />
        <Route path="/store-types/:storeTypeId"  element={<StoreTypeDetails />} />
        <Route path="/store-types/:storeTypeId/features"element={<StoreTypeFeatures />} />
        <Route path="/store-types/:storeTypeId/role-templates" element={<StoreTypeRoleTemplates />} />
        <Route path="/feature-permissions" element={<FeaturePermissions />} />
        <Route path="/features/:featureId/permissions/:permissionId"element={<FeaturePermissionsOverview />}/>
        <Route path="/role-templates/:roleId" element={<ViewRoleTemplateOverview />} />
        <Route path="/role-templates/:roleId/store-types"element={<ViewRoleTemplateStoreTypes />}/>
        <Route path="/role-templates/:roleId/access" element={<ViewRoleTemplateAccess />} />
        <Route path="/plans/:planId" element={<ViewPlanOverview />} />
        <Route path="/plans/:planId/pricing" element={<ViewPlanPricing />} />
        <Route path="/plans/:planId/features-limits" element={<ViewPlanFeaturesLimits />} />
        </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}
