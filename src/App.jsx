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
    const emojiPattern = /(?:\p{Emoji_Presentation}|\p{Emoji_Modifier}|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}\uFE0F)/u;
    const emojiSegmenter = typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
      : null;
    const emojiValidationMessage = "Emojis are not allowed in this field.";
    const removeEmojis = (value) => emojiSegmenter
      ? Array.from(emojiSegmenter.segment(value))
        .filter(({ segment }) => !emojiPattern.test(segment))
        .map(({ segment }) => segment)
        .join("")
      : value.replace(new RegExp(emojiPattern.source, "gu"), "");
    const inputMetadata = (input) => {
      const labels = Array.from(input.labels || []).map((label) => label.textContent || "");
      const labelledBy = (input.getAttribute("aria-labelledby") || "")
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent || "");
      return [
        input.name,
        input.id,
        input.getAttribute("aria-label"),
        input.placeholder,
        input.autocomplete,
        ...labels,
        ...labelledBy,
      ]
        .filter(Boolean)
        .join(" ")
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/[_-]+/g, " ")
        .replace(/\s+/g, " ")
        .toLowerCase();
    };
    const isEmojiRestrictedInput = (input) => {
      if (!(input instanceof HTMLInputElement) || input.type === "search") return false;
      const metadata = inputMetadata(input);
      if (
        /\b(?:search|message|content|description|subject|heading|template|street address|address line|billing address|shipping address|store name in notification)\b/.test(metadata)
      ) return false;

      const couponCodeField = input.name === "code" &&
        input.closest(".coupon-editor-form") &&
        /\bcoupon name\b/.test(metadata);
      return (
        /\b(?:(?:first|given) name|(?:last|family) name|business (?:display |legal )?name|merchant (?:display )?name|store name|product name|category name|brand(?: name)?|vendor name|username|user name)\b/.test(metadata) ||
        /\bsku\b/.test(metadata) ||
        /\bcoupon code\b/.test(metadata) ||
        couponCodeField ||
        input.type === "email" ||
        /\bemail(?: address| recipients?)?\b/.test(metadata) ||
        /\bwebsite(?: url)?\b|\bweb url\b/.test(metadata) ||
        input.type === "tel" ||
        /\b(?:phone|telephone|mobile number)\b/.test(metadata) ||
        /\b(?:card number|credit card number|cc number|cvv|cvc|security code)\b/.test(metadata) ||
        /\bupi id\b/.test(metadata) ||
        /\b(?:postal code|zip code|pin code|postal|zip)\b/.test(metadata) ||
        /\bpin\b/.test(metadata)
      );
    };
    const showEmojiValidation = (input) => {
      input.setCustomValidity(emojiValidationMessage);
      input.reportValidity();
      input.setCustomValidity("");
    };
    const onBeforeInput = (event) => {
      const input = event.target;
      if (!isEmojiRestrictedInput(input)) return;
      const insertedText = event.data || event.dataTransfer?.getData("text/plain") || "";
      if (emojiPattern.test(insertedText)) {
        event.preventDefault();
        showEmojiValidation(input);
      } else if (input.validationMessage === emojiValidationMessage) {
        input.setCustomValidity("");
      }
    };
    const onPaste = (event) => {
      const input = event.target;
      if (!isEmojiRestrictedInput(input)) return;
      const pastedText = event.clipboardData?.getData("text") || "";
      if (!emojiPattern.test(pastedText)) return;
      event.preventDefault();
      const cleanText = removeEmojis(pastedText);
      if (cleanText) {
        const inserted = document.execCommand("insertText", false, cleanText);
        if (!inserted) {
          const start = Number.isInteger(input.selectionStart) ? input.selectionStart : input.value.length;
          const end = Number.isInteger(input.selectionEnd) ? input.selectionEnd : input.value.length;
          const nextValue = `${input.value.slice(0, start)}${cleanText}${input.value.slice(end)}`;
          const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
          valueSetter?.call(input, nextValue);
          if (Number.isInteger(input.selectionStart)) {
            input.setSelectionRange(start + cleanText.length, start + cleanText.length);
          }
          const inputEvent = typeof InputEvent === "function"
            ? new InputEvent("input", { bubbles: true, inputType: "insertFromPaste", data: cleanText })
            : new Event("input", { bubbles: true });
          input.dispatchEvent(inputEvent);
        }
      }
      showEmojiValidation(input);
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
      if (validity.customError && input.validationMessage === emojiValidationMessage) return emojiValidationMessage;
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
      const input = event.target;
      if (!(input instanceof HTMLElement)) return;
      const field = input.closest("label") || input.closest(".form-group, .field, .form-field, .coupon-form-field") || input.parentElement;
      const message = field?.querySelector(":scope > .inline-validation-error");
      if (message?.textContent === emojiValidationMessage) {
        message.remove();
        if (message.id) {
          const describedBy = new Set((input.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean));
          describedBy.delete(message.id);
          if (describedBy.size) input.setAttribute("aria-describedby", [...describedBy].join(" "));
          else input.removeAttribute("aria-describedby");
        }
      }
      if (!input.checkValidity()) return;
      field?.classList.remove("has-inline-validation-error");
      message?.remove();
      input.removeAttribute("aria-invalid");
    };
    document.addEventListener("invalid", onInvalid, true);
    document.addEventListener("input", onInput, true);
    document.addEventListener("change", onInput, true);
    document.addEventListener("beforeinput", onBeforeInput, true);
    document.addEventListener("paste", onPaste, true);
    return () => {
      autocompleteObserver.disconnect();
      document.removeEventListener("invalid", onInvalid, true);
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("change", onInput, true);
      document.removeEventListener("beforeinput", onBeforeInput, true);
      document.removeEventListener("paste", onPaste, true);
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
