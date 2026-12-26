import { useLocationOptions } from "../data/useLocationOptions";
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import React, { useEffect, useState } from "react";
import PhoneInputModule from "react-phone-input-2";

const PhoneInput = PhoneInputModule.default || PhoneInputModule;
import "react-phone-input-2/lib/style.css";
import {
  User,
  Camera,
  BriefcaseBusiness,
  MapPin,
  Settings,
  Upload,
  Eye,
  EyeOff,
} from "lucide-react";

import FilterDropdown from "../components/FilterDropdown";
import { BackButton, PrimaryButton, SecondaryButton } from "../components/Buttons";
import { CalendarField } from "../components/CustomDateRange";
import "../styles/add-merchant-employee.css";
import "../styles/merchant-form-shared.css";

function latestEligibleEmployeeDob() {
  const today = new Date();
  const date = new Date(today.getFullYear() - 18, today.getMonth(), today.getDate());
  date.setDate(date.getDate() - 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function AddMerchantEmployee({ onSave }) {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  const [searchParams] = useSearchParams();
  const merchantId = String(
    params.merchantId ||
      searchParams.get("merchantId") ||
      location.state?.merchantId ||
      "",
  );
  return (
    <MerchantEmployeeForm
      key={merchantId}
      merchantId={merchantId}
      initialMerchant={location.state?.merchant}
      merchantName={location.state?.merchantName || location.state?.merchant?.businessDisplayName || location.state?.merchant?.business_display_name || location.state?.merchant?.businessName || location.state?.merchant?.name || ""}
      onSave={onSave}
      onBack={() =>
        navigate(
          "/merchants" +
            (merchantId ? "?view=" + encodeURIComponent(merchantId) : ""),
        )
      }
    />
  );
}

export function MerchantEmployeeForm({
  merchantId,
  initialMerchant,
  merchantName = "",
  onSave,
  onBack,
  embedded = false,
}) {
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const contextError = merchantId
    ? ""
    : "Open Add Employee from a merchant details page.";

  // Profile image preview
  const [profileImage, setProfileImage] = useState(null);
  const [profileImageFile, setProfileImageFile] = useState(null);

  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    dob: "",
    gender: "",
    address1: "",
    address2: "",
    city: "",
    state: "",
    pinCode: "",
    country: "India",
    merchant: merchantId,
    manager: "",
    username: "",
    password: "",
    employeeLoginPin: "",
    sendCredentials: true,
  });
  const locationOptions = useLocationOptions(formData);
  const [phoneCountry, setPhoneCountry] = useState("in");
  const [phoneDialCode, setPhoneDialCode] = useState("91");


  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);

  const validateField = (name, value) => {
    const trimmed = typeof value === "string" ? value.trim() : value;

    switch (name) {
      case "firstName":
        if (!trimmed) return "First Name is required.";
        if (!/^[A-Za-z]+(?:[ '-][A-Za-z]+)*$/.test(trimmed)) {
          return "First Name can contain letters, spaces, apostrophes and hyphens only.";
        }
        if (trimmed.length < 2 || trimmed.length > 50) {
          return "First Name must be between 2 and 50 characters.";
        }
        return "";

      case "lastName":
        if (!trimmed) return "Last Name is required.";
        if (!/^[A-Za-z]+(?:[ '-][A-Za-z]+)*$/.test(trimmed)) {
          return "Last Name can contain letters, spaces, apostrophes and hyphens only.";
        }
        if (trimmed.length < 2 || trimmed.length > 50) {
          return "Last Name must be between 2 and 50 characters.";
        }
        return "";

      case "email":
        if (!trimmed) return "Email Address is required.";
        if (trimmed.length > 254) return "Email Address is too long.";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
          return "Enter a valid email address.";
        }
        return "";

      case "phone":
        {
          if (!trimmed) return "Phone Number is required.";

          const phoneDigits = trimmed.replace(/\D/g, "");

          if (phoneDigits.length < 8 || phoneDigits.length > 15) {
            return "Enter a valid phone number.";
          }
        }
        return "";

      case "dob":
        if (!trimmed) return "Date of Birth is required.";
        if (Number.isNaN(new Date(trimmed).getTime())) {
          return "Enter a valid date of birth.";
        }
        if (trimmed > latestEligibleEmployeeDob()) {
          return "Employee must be older than 18 years.";
        }
        return "";

      case "gender":
        if (!trimmed) return "Gender is required.";
        if (!["Male", "Female", "Other"].includes(trimmed)) {
          return "Select a valid gender.";
        }
        return "";

      case "address1":
        if (!trimmed) return "Address Line 1 is required.";
        if (trimmed.length < 5 || trimmed.length > 150) {
          return "Address Line 1 must be between 5 and 150 characters.";
        }
        return "";

      case "address2":
        if (trimmed && trimmed.length > 150)
          return "Address Line 2 cannot exceed 150 characters.";
        return "";

      case "city":
        if (!trimmed) return "City is required.";
        if (trimmed.length > 50) return "City cannot exceed 50 characters.";
        return "";

      case "state":
        if (!trimmed) return "State is required.";
        return "";

      case "pinCode":
        if (!trimmed) return "Postal Code is required.";
        if (!/^\d{1,20}$/.test(trimmed)) return "Postal Code must contain digits only and cannot exceed 20 digits.";
        return "";

      case "country":
        if (!trimmed) return "Country is required.";
        return "";

      case "merchant":
        if (!trimmed) return "Merchant is required.";
        return "";

      case "employeeLoginPin":
        if (!trimmed) return "";
        return /^\d{6}$/.test(trimmed)
          ? ""
          : "Employee Login PIN must be exactly 6 digits.";

      case "username":
        if (!trimmed) return "Username is required.";
        if (!/^[A-Za-z0-9_]{4,30}$/.test(trimmed)) {
          return "Username must be 4-30 characters and use only letters, numbers and underscore.";
        }
        return "";

      case "password":
        if (!trimmed) return "Temporary Password is required.";
        if (trimmed.length < 8) return "Password must be at least 8 characters.";
        if (trimmed.length > 64) return "Password cannot exceed 64 characters.";
        if (!/[A-Z]/.test(trimmed) || !/[a-z]/.test(trimmed) || !/\d/.test(trimmed) || !/[^A-Za-z0-9]/.test(trimmed)) {
          return "Password must contain uppercase, lowercase, number and special character.";
        }
        return "";

      default:
        return "";
    }
  };

  const validateForm = () => {
    const nextErrors = {};

    const requiredFields = [
      "firstName",
      "lastName",
      "email",
      "phone",
      "dob",
      "gender",
      "address1",
      "city",
      "state",
      "pinCode",
      "country",
      "merchant",
      "username",
      "password",
    ];

    requiredFields.forEach((name) => {
      const error = validateField(name, formData[name]);
      if (error) nextErrors[name] = error;
    });

    if (formData.address2) {
      const error = validateField("address2", formData.address2);
      if (error) nextErrors.address2 = error;
    }

    if (formData.employeeLoginPin) {
      const error = validateField("employeeLoginPin", formData.employeeLoginPin);
      if (error) nextErrors.employeeLoginPin = error;
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  /* =========================================================
     INPUT CHANGE
  ========================================================= */

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));

    const nextValue =
      name === "employeeLoginPin"
        ? value.replace(/\D/g, "").slice(0, 6)
        : name === "pinCode"
          ? value.replace(/\D/g, "").slice(0, 20)
        : type === "checkbox"
          ? checked
          : value;

    if (name === "country") {
      const addressCountry = locationOptions.locationRecords.find((country) => country.name === nextValue);
      if (addressCountry?.iso2) setPhoneCountry(addressCountry.iso2.toLowerCase());
    }

    setFormData((prev) => ({
      ...prev,
      [name]: nextValue,
      ...(name === "country" ? { state: "", city: "" } : name === "state" ? { city: "" } : {}),
    }));

    if (errors[name]) {
      setErrors((prev) => ({
        ...prev,
        [name]: validateField(name, nextValue),
      }));
    }
  };

  /* =========================================================
     PROFILE IMAGE UPLOAD
  ========================================================= */

  const handleProfileUpload = (e) => {
    const file = e.target.files?.[0];

    if (!file) {
      return;
    }

    // Check image type
    if (!file.type.startsWith("image/")) {
      alert("Please select a JPG or PNG image.");
      e.target.value = "";
      return;
    }

    // Maximum 2MB
    if (file.size > 2 * 1024 * 1024) {
      alert("Image size must be less than 2MB.");
      e.target.value = "";
      return;
    }

    // Create preview URL
    const imageUrl = URL.createObjectURL(file);

    setProfileImage(imageUrl);
    setProfileImageFile(file);
  };

  /* =========================================================
     CLEANUP IMAGE URL
  ========================================================= */

  useEffect(() => {
    return () => {
      if (profileImage) {
        URL.revokeObjectURL(profileImage);
      }
    };
  }, [profileImage]);

  /* =========================================================
     SAVE EMPLOYEE
  ========================================================= */

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving || contextError) return;
    setSaveError("");

    if (!validateForm()) {
      requestAnimationFrame(() => {
        const firstInvalid = document.querySelector(
          ".field-invalid, .employee-phone-invalid .form-control",
        );
        firstInvalid?.focus?.();
      });
      return;
    }

    if (typeof onSave !== "function") {
      setSaveError(
        "Employee saving is not connected. Pass your employee save handler to AddMerchantEmployee.",
      );
      return;
    }
    setSaving(true);
    try {
      await onSave({
        ...formData,
        merchant: merchantId,
        merchantId,
        profileImage,
        profileImageFile,
      });
      onBack();
    } catch (error) {
      setSaveError(error.message || "Unable to save employee.");
    } finally {
      setSaving(false);
    }
  };

  /* =========================================================
     BACK
  ========================================================= */

  const handleBack = () => {
    onBack();
  };

  return (
    <div
      className={
        embedded
          ? "add-employee-page merchant-employee-embedded pch-context-form"
          : "add-employee-page pch-context-form"
      }
    >
      {/* =====================================================
          PAGE HEADER
      ===================================================== */}

      <div className="add-employee-header">
        <div>
          <h1>Add Employee</h1>
        </div>
        {!embedded && (
          <BackButton
            disabled={saving}
            onClick={handleBack}
          >
            Back to Employees
          </BackButton>
        )}
      </div>

      {/* =====================================================
          FORM
      ===================================================== */}

      {contextError && (
        <p role="alert" className="field-error">
          {contextError}
        </p>
      )}
      {saveError && (
        <p className="field-error" role="alert">
          {saveError}
        </p>
      )}
      <form onSubmit={handleSave} autoComplete="off" noValidate>
        <fieldset
          disabled={saving || Boolean(contextError)}
          className="merchant-employee-fieldset"
        >
          <div className="add-employee-layout">
            {/* =================================================
              LEFT COLUMN
          ================================================= */}

            <div className="add-employee-left">
              {/* =================================================
                PERSONAL INFORMATION
            ================================================= */}

              <section className="employee-card">
                <CardHeader
                  icon={<User size={21} />}
                  title="Personal Information"
                  theme="blue"
                  description="Enter the basic details of the employee."
                />

                <div className="employee-form-grid two-columns">
                  <FormField
                    label="First Name"
                    required
                    name="firstName"
                    placeholder="Enter first name"
                    value={formData.firstName}
                    onChange={handleChange}
                    error={errors.firstName}
                  />

                  <FormField
                    label="Last Name"
                    required
                    name="lastName"
                    placeholder="Enter last name"
                    value={formData.lastName}
                    onChange={handleChange}
                    error={errors.lastName}
                  />

                  <FormField
                    label="Email Address"
                    required
                    name="email"
                    type="email"
                    placeholder="Enter email address"
                    value={formData.email}
                    onChange={handleChange}
                    error={errors.email}
                  />

                  {/* PHONE */}
                  <div
                    className={`employee-field employee-phone-field${errors.phone ? " employee-phone-invalid" : ""}`}
                  >
                    <label>
                      Phone Number <span className="text-red-500">*</span>
                    </label>

                    <PhoneInput
                      country={phoneCountry}
                      enableSearch
                      countryCodeEditable={false}
                      autoFormat
                      placeholder="Enter phone number"
                      value={formData.phone}
                      onChange={(value, country) => {
                        const nextCountry = country?.countryCode?.toLowerCase();
                        const nextDialCode = String(country?.dialCode || phoneDialCode).replace(/\D/g, "");
                        const dialCodeChanged = Boolean(phoneDialCode && nextDialCode && nextDialCode !== phoneDialCode);
                        const matchingCountry = locationOptions.locationRecords.find((item) => item.iso2?.toLowerCase() === nextCountry);
                        setFormData((prev) => ({
                          ...prev,
                          phone: dialCodeChanged ? "" : value,
                          ...(matchingCountry?.name ? { country: matchingCountry.name, state: "", city: "" } : country?.name ? { country: country.name, state: "", city: "" } : {}),
                        }));
                        if (nextCountry) setPhoneCountry(nextCountry);
                        setPhoneDialCode(nextDialCode);
                        setErrors((prev) => ({ ...prev, phone: "", country: "", state: "", city: "" }));
                      }}
                      inputProps={{
                        name: "phone",
                        required: true,
                        autoComplete: "tel",
                      }}
                    />
                    {errors.phone && (
                      <span className="field-error">{errors.phone}</span>
                    )}
                  </div>

                  {/* DATE OF BIRTH */}

                  <div className="employee-field">
                    <label>
                      Date of Birth
                    </label>

                    <CalendarField
                      label="Date of Birth"
                      value={formData.dob}
                      max={latestEligibleEmployeeDob()}
                      showLabel={false}
                      yearMonthSelect
                      onChange={(dob) => {
                        setFormData((current) => ({ ...current, dob }));
                        setErrors((current) => ({ ...current, dob: "" }));
                      }}
                    />
                    {errors.dob && (
                      <span className="field-error">{errors.dob}</span>
                    )}
                  </div>

                  {/* GENDER */}

                  <SelectField
                    label={
                      <>
                        Gender <span className="text-red-500">*</span>
                      </>
                    }
                    name="gender"
                    value={formData.gender}
                    onChange={handleChange}
                    error={errors.gender}
                    placeholder="Select gender"
                    options={["Male", "Female", "Other"]}
                  />
                </div>
              </section>

              {/* =================================================
                ADDRESS
            ================================================= */}

              <section className="employee-card">
                <CardHeader
                  icon={<MapPin size={21} />}
                  title="Address"
                  theme="amber"
                  description="Enter the employee's address details."
                />

                {locationOptions.error && <p role="alert" className="field-error">{locationOptions.error}</p>}
              <div className="employee-form-grid two-columns" style={{ columnGap: "28px", rowGap: "18px", marginTop: "24px" }}>
                <FormField label="Country" required name="country" value={formData.country || "India"}
                  onChange={handleChange} error={errors.country} disabled />
                <SelectField label="State" required name="state" value={formData.state}
                  onChange={handleChange} error={errors.state} options={locationOptions.states}
                  placeholder={formData.country ? "Select state" : "Select country first"} searchable />
                <FormField label="City" required name="city" placeholder="Enter city" value={formData.city}
                  onChange={handleChange} error={errors.city} />
                <FormField
                  label={<>Address Line 1 <span className="text-red-500">*</span></>}
                  name="address1"
                  placeholder="Enter address line 1"
                  value={formData.address1}
                  onChange={handleChange}
                  error={errors.address1}
                />
                <FormField
                  label="Address Line 2"
                  name="address2"
                  placeholder="Enter address line 2 (optional)"
                  value={formData.address2}
                  onChange={handleChange}
                  error={errors.address2}
                />
                <FormField label="Postal Code" required name="pinCode" placeholder="Enter postal code"
                  value={formData.pinCode} onChange={handleChange} error={errors.pinCode}
                  inputMode="numeric" maxLength={20} />
              </div>
            </section>
            </div>

            {/* =================================================
              RIGHT COLUMN
          ================================================= */}

            <div className="add-employee-right">
              {/* =================================================
                PROFILE PHOTO
            ================================================= */}

              <section className="employee-card profile-photo-card">
                <CardHeader
                  icon={<Camera size={21} />}
                  title="Profile Photo"
                  theme="purple"
                  description="Upload a profile photo for the employee."
                />

                <div className="profile-upload-area">
                  {/* PROFILE IMAGE */}

                  <div className="profile-avatar">
                    {profileImage ? (
                      <img
                        src={profileImage}
                        alt="Employee profile"
                        className="profile-avatar-image"
                      />
                    ) : (
                      <User size={39} />
                    )}
                  </div>

                  {/* UPLOAD */}

                  <div>
                    <button
                      type="button"
                      className="upload-photo-btn"
                      onClick={() =>
                        document.getElementById("employee-photo").click()
                      }
                    >
                      <Upload size={17} />

                      {profileImage ? "Change Photo" : "Upload Photo"}
                    </button>

                    <input
                      id="employee-photo"
                      type="file"
                      accept="image/jpeg,image/jpg,image/png"
                      hidden
                      onChange={handleProfileUpload}
                    />

                    <div className="upload-help">JPG, PNG (Max 2MB)</div>
                  </div>
                </div>
              </section>

              {/* =================================================
                ACCOUNT SETTINGS
            ================================================= */}

              <section className="employee-card employee-account-card">
                <CardHeader
                  icon={<Settings size={21} />}
                  title="Account Settings"
                  theme="purple"
                  description="Set login and access details."
                />

                <div className="employee-form-grid two-columns">
                  <FormField
                    label="Username"
                    required
                    name="username"
                    placeholder="Enter username"
                    value={formData.username}
                    onChange={handleChange}
                    error={errors.username}
                  />

                  <div className="employee-field">
                    <label>
                      Temporary Password <span className="text-red-500">*</span>
                    </label>
                    <div className="password-input">
                      <input
                        type={showPassword ? "text" : "password"}
                        name="password"
                        placeholder="Enter temporary password"
                        value={formData.password}
                        onChange={handleChange}
                        autoComplete="new-password"
                        className={errors.password ? "field-invalid" : ""}
                      />
                      <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide temporary password" : "Show temporary password"}>
                        {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                    {errors.password && <span className="field-error">{errors.password}</span>}
                  </div>

                  <div className="employee-login-pin-field">
                    <label htmlFor="merchant-create-employee-login-pin">Employee Login PIN</label>
                    <input
                      id="merchant-create-employee-login-pin"
                      name="employeeLoginPin"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={6}
                      value={formData.employeeLoginPin}
                      onChange={handleChange}
                      className={errors.employeeLoginPin ? "field-invalid" : ""}
                      aria-describedby="merchant-create-employee-login-pin-help"
                      placeholder="Enter 6-digit PIN"
                    />
                    <small id="merchant-create-employee-login-pin-help" className="employee-login-pin-help">
                      Optional. Enter 6 digits.
                    </small>
                    {errors.employeeLoginPin && <span className="field-error">{errors.employeeLoginPin}</span>}
                  </div>
                </div>
              </section>

              <section className="employee-card work-information-card">
                <CardHeader
                  icon={<BriefcaseBusiness size={21} />}
                  title="Work Information"
                  theme="teal"
                  description="Assign roles to one or more stores under the selected merchant."
                />

                <div className="employee-form-grid two-columns merchant-work-information-fields">
                  <div className="employee-field">
                    <label>Merchant <span className="text-red-500">*</span></label>
                    <input
                      className="employee-text-input"
                      value={merchantName || initialMerchant?.businessDisplayName || initialMerchant?.business_display_name || initialMerchant?.businessName || initialMerchant?.name || ""}
                      readOnly
                      aria-readonly="true"
                      aria-label="Merchant"
                    />
                  </div>

                  <div className="employee-field">
                    <label htmlFor="merchant-create-employee-code">Employee Code</label>
                    <input
                      id="merchant-create-employee-code"
                      name="employeeCode"
                      type="text"
                      value=""
                      placeholder="Auto Generated"
                      readOnly
                      aria-describedby="merchant-create-employee-code-help"
                    />
                    <small id="merchant-create-employee-code-help" className="employee-code-help">Generated automatically when saved.</small>
                  </div>
                </div>
              </section>
            </div>
          </div>

          {/* =====================================================
            BOTTOM ACTION BAR
        ===================================================== */}

          <div className="employee-form-actions">
            <SecondaryButton onClick={handleBack}>
              Cancel
            </SecondaryButton>

            <PrimaryButton type="submit">
              Save Employee
            </PrimaryButton>
          </div>
        </fieldset>
      </form>
    </div>
  );
}

function CardHeader({ icon, title, description, theme }) {
  return (
    <div className={`employee-card-header employee-card-header-${theme}`}>
      <div className="employee-card-icon">{icon}</div>

      <div>
        <h2>{title}</h2>

        <p>{description}</p>
      </div>
    </div>
  );
}

/* =========================================================
   FORM FIELD
========================================================= */

function FormField({
  label,
  required,
  name,
  type = "text",
  placeholder,
  value,
  onChange,
  error,
  disabled = false,
}) {
  return (
    <div className="employee-field">
      <label>
        {label} {required && <span className="text-red-500">*</span>}
      </label>

      <input
        type={type}
        name={name}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        disabled={disabled}
        className={error ? "field-invalid" : ""}
      />

      {error && <span className="field-error">{error}</span>}
    </div>
  );
}

/* =========================================================
   SELECT FIELD
========================================================= */

function SelectField({
  label,
  required,
  name,
  value,
  onChange,
  options = [],
  placeholder,
  error,
  disabled = false,
  searchable = false,
}) {
  const safeOptions = Array.isArray(options) ? options : [];
  return (
    <div className="employee-field">
      <label>
        {label} {required && <span className="text-red-500">*</span>}
      </label>

      <div className="employee-select">
        <FilterDropdown
          name={name}
          disabled={disabled}
          searchable={searchable}
          value={value || ""}
          onChange={onChange}
          className={`${error ? "field-invalid" : ""}${!value ? " employee-select-placeholder" : ""}`}
        >
          <option value="">{placeholder}</option>

          {safeOptions.map((opt) => {
            const optVal =
              typeof opt === "object" && opt !== null
                ? (opt.value ?? opt.name ?? opt.id)
                : opt;
            const optLabel =
              typeof opt === "object" && opt !== null
                ? (opt.label ?? opt.name ?? opt.value)
                : opt;
            return (
              <option key={optVal} value={optVal}>
                {optLabel}
              </option>
            );
          })}
        </FilterDropdown>
      </div>

      {error && <span className="field-error">{error}</span>}
    </div>
  );
}
