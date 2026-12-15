import { pendingStoreRead } from "../api/http";
import { loadLocations } from "../data/locations";
import { EmployeeToast } from "../components/EmployeeFeedback";
import { BackButton, PrimaryButton, SecondaryButton } from "../components/Buttons";
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import PhoneInputModule from "react-phone-input-2";

const PhoneInput = PhoneInputModule.default || PhoneInputModule;
import "react-phone-input-2/lib/style.css";
import {
  User,
  Camera,
  ImagePlus,
  BriefcaseBusiness,
  MapPin,
  Settings,
  Upload,
  ChevronDown,
  Eye,
  EyeOff,
} from "lucide-react";

import "../styles/add-employee.css";
import FilterDropdown from "../components/FilterDropdown";
import { CalendarField } from "../components/CustomDateRange";
import ImageSourcePicker from "../components/ImageSourcePicker";
import { createEmployee } from "../api/employees";
import { uploadStoreMedia } from "../api/media";
import { listMerchants } from "../api/merchants";
import { useAuth } from "../auth/AuthContext";

function latestEligibleEmployeeDob() {
  const today = new Date();
  const date = new Date(today.getFullYear() - 18, today.getMonth(), today.getDate());
  date.setDate(date.getDate() - 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const storeRoleStyles = `
  .field-error {
    display: block;
    margin-top: 5px;
    color: #dc2626;
    font-size: 12px;
    line-height: 1.3;
  }

  .field-invalid {
    border-color: #dc2626 !important;
  }

  .employee-phone-invalid .form-control {
    border-color: #dc2626 !important;
  }

  .work-information-card {
    overflow: visible;
  }

  .work-merchant-field {
    margin-top: 24px;
  }

  .employee-login-pin-help {
    display: block;
    margin-top: 6px;
    color: #7b8da8;
    font-size: 12px;
  }

  .employee-api-error {
    margin-bottom: 15px;
    padding: 11px 14px;
    border: 1px solid #fecaca;
    border-radius: 8px;
    background: #fef2f2;
    color: #b91c1c;
    font-size: 13px;
  }

  .save-employee-btn:disabled {
    opacity: .6;
    cursor: not-allowed;
  }

  @media (max-width: 900px) {
    .store-assignment-card {
      grid-template-columns: minmax(0, 1fr) 36px;
    }
  }
`;


function StoreRoleAssignmentStyles() {
  return <style>{storeRoleStyles}</style>;
}

export default function AddEmployee() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const scopedToMerchant = ["merchant", "employee"].includes(String(user?.accountType || "").toLowerCase());
  const signedInMerchantId = String(user?.merchantId || user?.merchant_id || user?.merchantUUID || user?.merchantUuid || user?.merchant_uuid || user?.merchantID || user?.merchant?.uuid || user?.merchant?.id || user?.merchant?.merchantId || user?.merchant?.merchant_id || "");
  const signedInMerchantName = user?.businessDisplayName || user?.business_display_name || user?.businessName || user?.merchantName || user?.merchant_name || user?.merchant?.businessDisplayName || user?.merchant?.business_display_name || user?.merchant?.businessName || user?.merchant?.name || user?.name || "";
  const [locations, setLocations] = useState([]);
  const [locationError, setLocationError] = useState("");
  const [locationsLoading, setLocationsLoading] = useState(true);
  useEffect(() => {
    let active = true;
    loadLocations().then(data => { if (active) setLocations(data); })
      .catch(error => { if (active) setLocationError(error.message); })
      .finally(() => { if (active) setLocationsLoading(false); });
    return () => { active = false; };
  }, []);
  const [showPassword, setShowPassword] = useState(false);

  // Profile image preview
  const [profileImage, setProfileImage] = useState(null);
  const [profileImageFile, setProfileImageFile] = useState(null);
  const [profileImageUrl, setProfileImageUrl] = useState("");

  const [formData, setFormData] = useState({
    employeeCode: "",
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
    role: "",
    merchant: "",
    store: "",
    employeeLoginPin: "",
    manager: "",
    username: "",
    password: "",
    sendCredentials: true,
  });
  const [phoneCountry, setPhoneCountry] = useState({
    iso2: "in",
    name: "India",
  });

  const selectedCountry = locations.find(country => country.name === formData.country);
  const stateOptions = selectedCountry?.states || [];
  // Store + role assignments.
  // Nothing is pre-populated: the user adds a store and then selects
  // one or more roles for that store.
  const [storeAssignments, setStoreAssignments] = useState([]);
  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [merchantOptions, setMerchantOptions] = useState([]);
  const [merchantLoadError, setMerchantLoadError] = useState("");

  useEffect(() => {
    let active = true;

    pendingStoreRead("employee-create-merchants", () => listMerchants())
      .then((merchants) => {
        if (!active) return;
        setMerchantOptions(merchants);
        if (scopedToMerchant && signedInMerchantId) {
          const selected = merchants.find((item) => [item.id, item.uuid, item.merchantId, item._raw?.merchant?.id, item._raw?.merchant?.merchant_id]
            .some((value) => value && String(value).toLowerCase() === signedInMerchantId.toLowerCase()));
          if (selected) setFormData((current) => ({ ...current, merchant: selected.id }));
          else setFormData((current) => ({ ...current, merchant: signedInMerchantId }));
        }
      })
      .catch((error) => {
        if (active)
          setMerchantLoadError(error.message || "Unable to load merchants.");
      });

    return () => {
      active = false;
    };
  }, [scopedToMerchant, signedInMerchantId]);

  const validateField = (name, value) => {
    const trimmed = typeof value === "string" ? value.trim() : value;

    switch (name) {
      case "employeeCode":
        if (!trimmed) return "Employee Code is required.";
        if (!/^[A-Za-z0-9-]{2,30}$/.test(trimmed)) {
          return "Employee Code must be 2-30 characters and use only letters, numbers and hyphens.";
        }
        return "";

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
        if (!/^\d{6}$/.test(trimmed))
          return "Employee Login PIN must be exactly 6 digits.";
        return "";

      case "username":
        if (!trimmed) return "Username is required.";
        if (!/^[A-Za-z0-9_]{4,30}$/.test(trimmed)) {
          return "Username must be 4-30 characters and use only letters, numbers and underscore.";
        }
        return "";

      case "password":
        if (!trimmed) return "Temporary Password is required.";
        if (trimmed.length < 8)
          return "Password must be at least 8 characters.";
        if (trimmed.length > 64) return "Password cannot exceed 64 characters.";
        if (
          !/[A-Z]/.test(trimmed) ||
          !/[a-z]/.test(trimmed) ||
          !/\d/.test(trimmed) ||
          !/[^A-Za-z0-9]/.test(trimmed)
        ) {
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
    return nextErrors;
  };

  // Keep these as the available master-data options used by the form.
  // The assignments themselves are never hard-coded.
  const availableStores = [
    { id: "66666666-6666-4666-8666-666666666661", name: "Banjara Hills" },
  ];

  const availableRoles = [
    { id: "543b1d7e-a021-481f-a842-4534124a8925", name: "Admin" },
  ];

  const addStoreAssignment = () => {
    const firstUnassignedStore = availableStores.find(
      (store) =>
        !storeAssignments.some((assignment) => assignment.store === store.id),
    );

    if (!firstUnassignedStore) {
      return;
    }

    setStoreAssignments((prev) => [
      ...prev,
      {
        id: Date.now(),
        store: firstUnassignedStore.id,
        roles: [],
      },
    ]);
  };

  const updateStore = (id, store) => {
    setStoreAssignments((prev) =>
      prev.map((assignment) =>
        assignment.id === id ? { ...assignment, store } : assignment,
      ),
    );

    if (errors[`store-${id}`]) {
      setErrors((prev) => ({
        ...prev,
        [`store-${id}`]: "",
      }));
    }
  };

  const updateStoreRoles = (id, roles) => {
    setStoreAssignments((prev) =>
      prev.map((assignment) =>
        assignment.id === id ? { ...assignment, roles } : assignment,
      ),
    );

    if (errors[`roles-${id}`]) {
      setErrors((prev) => ({
        ...prev,
        [`roles-${id}`]: "",
      }));
    }
  };

  const removeStoreAssignment = (id) => {
    setStoreAssignments((prev) =>
      prev.filter((assignment) => assignment.id !== id),
    );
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

    setFormData((prev) => ({
      ...prev,
      [name]: nextValue,
      ...(name === "country" ? { state: "", city: "" } : name === "state" ? { city: "" } : {}),
    }));

    if (name === "country") {
      const addressCountry = locations.find((country) => country.name === nextValue);
      if (addressCountry?.iso2) setPhoneCountry({ iso2: addressCountry.iso2.toLowerCase(), name: addressCountry.name });
      setErrors((prev) => ({
        ...prev,
        country: validateField(name, nextValue),
      }));
    } else if (errors[name]) {
      setErrors((prev) => ({
        ...prev,
        [name]: validateField(name, nextValue),
      }));
    }
  };

  /* =========================================================
     PROFILE IMAGE UPLOAD
  ========================================================= */

  const handleProfileUpload = (file) => {

    if (!file) {
      return;
    }

    // Check image type
    if (!file.type.startsWith("image/")) {
      setSubmitError("Please select a JPG or PNG image.");
      return;
    }

    // Maximum 2MB
    if (file.size > 2 * 1024 * 1024) {
      setSubmitError("Image size must be less than 2MB.");
      return;
    }

    setProfileImageFile(file);
    setProfileImageUrl("");
    // Create preview URL
    const reader = new FileReader();
    reader.onload = () => setProfileImage(reader.result);
    reader.readAsDataURL(file);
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
    setSubmitError("");
    setSuccessMessage("");

    const validationErrors = validateForm();

    if (Object.keys(validationErrors).length > 0) {
      requestAnimationFrame(() => {
        const firstInvalid = document.querySelector(
          ".field-invalid, .employee-phone-invalid .form-control",
        );
        firstInvalid?.focus?.();
        firstInvalid?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      });
      return;
    }

    try {
      setIsSaving(true);
      if (profileImageFile) {
        const validStoreAssignment = storeAssignments.find((assignment) =>
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(assignment.store || "")),
        );
        if (!validStoreAssignment) throw new Error("Assign the employee to a store before saving a profile photo to Media.");
        const media = await uploadStoreMedia(validStoreAssignment.store, profileImageFile, { caption: "Employee profile photo" });
        await createEmployee({ ...formData, profileImageUrl: media.url }, storeAssignments);
      } else if (profileImageUrl) {
        await createEmployee({ ...formData, profileImageUrl }, storeAssignments);
      } else {
        await createEmployee(formData, storeAssignments);
      }
      navigate("/employees", {
        replace: true,
        state: { employeeMessage: "Employee created successfully." },
      });
    } catch (error) {
      setSubmitError(error.message || "Unable to save employee.");
    } finally {
      setIsSaving(false);
    }
  };

  const selectLibraryPhoto = (media) => {
    if (!media?.url) return;
    setProfileImage(media.url);
    setProfileImageFile(null);
    setProfileImageUrl(media.url);
    setSubmitError("");
  };

  const profilePhotoStoreId = storeAssignments.find((assignment) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(assignment.store || "")),
  )?.store;

  /* =========================================================
     BACK
  ========================================================= */

  const handleBack = () => {
    window.history.back();
  };

  return (
    <div className="add-employee-page">
      <StoreRoleAssignmentStyles />

      {/* =====================================================
          PAGE HEADER
      ===================================================== */}

      <header className="sf-topbar add-employee-topbar">
        <BackButton className="sf-back-link" onClick={handleBack}>Employees</BackButton>
        <span>/</span>
        <strong>Add Employee</strong>
        <span className="sf-topbar-spacer" />
      </header>

      <div className="add-employee-header">
        <div>
          <h1>Add Employee</h1>
          <p>Add and configure a new employee’s details, profile, and work information.</p>
        </div>
      </div>

      {/* =====================================================
          FORM
      ===================================================== */}

      <form onSubmit={handleSave} autoComplete="off" noValidate>
        <div className="add-employee-layout">
          {/* =================================================
              LEFT COLUMN
          ================================================= */}

          <div className="add-employee-left">
            {/* =================================================
                PERSONAL INFORMATION
            ================================================= */}

            <section className="employee-card employee-personal-card">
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

                <div className="employee-field employee-phone-field">
                  <label>
                    Phone Number <span className="text-red-500">*</span>
                  </label>

                  <PhoneInput
                    containerClass={errors.phone ? "employee-phone-invalid" : ""}
                    country={phoneCountry.iso2 || "in"}
                    enableSearch
                    countryCodeEditable={false}
                    autoFormat
                    placeholder="Enter phone number"
                    value={formData.phone}
                    onChange={(value, country) => {
                      const nextPhoneCountry = {
                        iso2: country?.countryCode || "",
                        name: country?.name || "",
                      };
                      setPhoneCountry(nextPhoneCountry);
                      setFormData((prev) => ({
                        ...prev,
                        phone: value,
                        ...(nextPhoneCountry.name ? { country: nextPhoneCountry.name, state: "", city: "" } : {}),
                      }));
                      setErrors((prev) => ({ ...prev, country: "", state: "", city: "" }));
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
                  {/* <label>Date of Birth</label> */}
                  <label>
                    Date of Birth
                  </label>

                  <CalendarField value={formData.dob} onChange={(dob) => { setFormData((current) => ({ ...current, dob })); setErrors((current) => ({ ...current, dob: "" })); }} label="Date of Birth" max={latestEligibleEmployeeDob()} showLabel={false} invalid={Boolean(errors.dob)} allowManualEntry yearMonthSelect />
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

            <section className="employee-card employee-address-card">
              <CardHeader
                icon={<MapPin size={21} />}
                title="Address"
                theme="amber"
                description="Enter the employee's address details."
              />

              <div className="employee-form-grid two-columns" style={{ columnGap: "28px", rowGap: "18px", marginTop: "24px" }}>
                <FormField label="Country" required name="country" value={formData.country || phoneCountry.name}
                  onChange={handleChange} error={errors.country} disabled />
                <SelectField
                  label="State" required name="state" value={formData.state}
                  onChange={handleChange} error={errors.state}
                  searchable
                  placeholder={formData.country ? "Select state" : "Select country first"} options={stateOptions.map(state => state.name)}
                />
              </div>

              {locationError && <p role="alert" className="field-error">{locationError}</p>}
              <div className="employee-form-grid two-columns" style={{ columnGap: "28px", rowGap: "18px", marginTop: "24px" }}>
                <FormField label="City" required name="city" placeholder="Enter city" value={formData.city} onChange={handleChange} error={errors.city} />
                <FormField
                  label={
                    <>
                      Address Line 1 <span className="text-red-500">*</span>
                    </>
                  }
                  name="address1"
                  placeholder="Enter address line 1"
                  value={formData.address1}
                  onChange={handleChange}
                  error={errors.address1}
                />
              </div>

              <div className="employee-form-grid two-columns" style={{ columnGap: "28px", rowGap: "18px", marginTop: "24px" }}>
                <FormField
                  label="Address Line 2"
                  name="address2"
                  placeholder="Enter address line 2 (optional)"
                  value={formData.address2}
                  onChange={handleChange}
                  error={errors.address2}
                />
                <FormField
                  label="Postal Code" required name="pinCode" placeholder="Enter postal code"
                  value={formData.pinCode} onChange={handleChange} error={errors.pinCode}
                  inputMode="numeric" maxLength={20}
                />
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
                    <ImagePlus size={24} aria-hidden="true" />
                  )}
                </div>

                {/* UPLOAD */}

                <div>
                  <ImageSourcePicker storeId={profilePhotoStoreId} accept="image/jpeg,image/jpg,image/png" triggerClassName="upload-photo-btn" ariaLabel="Choose employee profile photo source" mediaUnavailableMessage="Assign the employee to a store before choosing a photo from its Media Library." onLocalFiles={(files) => handleProfileUpload(files[0])} onMediaSelect={selectLibraryPhoto}>
                    <Upload size={17} />{profileImage ? "Change Photo" : "Upload Photo"}
                  </ImageSourcePicker>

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
                theme="teal"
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

                {/* PASSWORD */}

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

                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                    >
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                  {errors.password && (
                    <span className="field-error">{errors.password}</span>
                  )}
                </div>

                <div className="employee-login-pin-field">
                  <label htmlFor="create-employee-login-pin">Employee Login PIN</label>
                  <input
                    id="create-employee-login-pin"
                    name="employeeLoginPin"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={formData.employeeLoginPin}
                    onChange={handleChange}
                    placeholder="Enter 6-digit PIN"
                  />
                  <small className="employee-login-pin-help">Optional. Enter 6 digits.</small>
                  {errors.employeeLoginPin && <span className="field-error">{errors.employeeLoginPin}</span>}
                </div>
              </div>
            </section>            {/* =================================================
                WORK INFORMATION
            ================================================= */}

            <section className="employee-card work-information-card">
              <CardHeader
                icon={<BriefcaseBusiness size={21} />}
                title="Work Information"
                theme="green"
                description="Assign roles to one or more stores under the selected merchant."
              />

              {/* MERCHANT */}
              <div className="employee-field work-merchant-field">
                <label>
                  Merchant <span className="text-red-500">*</span>
                </label>

                <div className="employee-select">
                  {scopedToMerchant ? (
                    <input
                      className="employee-text-input"
                      value={merchantOptions.find((item) => String(item.id) === String(formData.merchant))?.name || signedInMerchantName}
                      readOnly
                      aria-readonly="true"
                      aria-label="Merchant"
                    />
                  ) : (
                  <FilterDropdown
                    name="merchant"
                    value={formData.merchant || ""}
                    onChange={handleChange}
                    className={`${errors.merchant ? "field-invalid" : ""}${!formData.merchant ? " employee-select-placeholder" : ""}`}
                  >
                    <option value="">
                      {merchantLoadError
                        ? "Unable to load merchants"
                        : "Select merchant"}
                    </option>
                    {merchantOptions.map((merchant) => (
                      <option key={merchant.id} value={merchant.id}>
                        {merchant.name}
                      </option>
                    ))}
                  </FilterDropdown>
                  )}
                </div>
                {errors.merchant && (
                  <span className="field-error">{errors.merchant}</span>
                )}
              </div>

              <div className="employee-field" style={{ marginTop: "14px" }}>
                <label htmlFor="create-employee-code">Employee Code</label>
                <input
                  id="create-employee-code"
                  name="employeeCode"
                  type="text"
                  value=""
                  placeholder="Auto Generated"
                  readOnly
                  aria-describedby="create-employee-code-help"
                />
                <small id="create-employee-code-help" className="employee-code-help">Generated automatically when saved.</small>
              </div>

            </section>


          </div>
        </div>

        {/* =====================================================
            BOTTOM ACTION BAR
        ===================================================== */}

        <div className="employee-form-actions">
          <EmployeeToast message={submitError || successMessage} onClose={() => { setSubmitError(""); setSuccessMessage(""); }} />


          <SecondaryButton onClick={handleBack}>
            Cancel
          </SecondaryButton>

          <PrimaryButton type="submit" disabled={isSaving}>
            {isSaving ? "Saving..." : "Save Employee"}
          </PrimaryButton>
        </div>
      </form>
    </div>
  );
}

/* =========================================================
   STORE + ROLE ASSIGNMENT
========================================================= */

function StoreRoleAssignment({
  assignment,
  availableStores,
  availableRoles,
  onStoreChange,
  onRolesChange,
  onRemove,
  storeError,
  roleError,
}) {
  const [open, setOpen] = useState(false);

  const toggleRole = (role) => {
    const roles = assignment.roles.includes(role)
      ? assignment.roles.filter((item) => item !== role)
      : [...assignment.roles, role];

    onRolesChange(assignment.id, roles);
  };

  return (
    <div className="store-assignment-card">
      <div className="store-assignment-info">
        <div className="store-assignment-icon">
          <BriefcaseBusiness size={20} />
        </div>

        <div className="store-assignment-name">
          <strong>Store</strong>

          <div className="store-select-inline">
            <FilterDropdown
              value={assignment.store || ""}
              onChange={(event) =>
                onStoreChange(assignment.id, event.target.value)
              }
              aria-label="Select store"
              className={`${storeError ? "field-invalid" : ""}${!assignment.store ? " employee-select-placeholder" : ""}`}
            >
              <option value="">Select store</option>

              {availableStores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </FilterDropdown>
          </div>
        </div>
      </div>

      <div className="store-role-field">
        <label>
          Role(s) <span className="text-red-500">*</span>
        </label>

        <div className="role-multi-select-wrapper">
          <div
            className={`role-multi-select ${open ? "open" : ""} ${
              roleError ? "field-invalid" : ""
            }`}
            onClick={() => setOpen(!open)}
          >
            <span>
              {assignment.roles.length === 0
                ? "Select role(s)"
                : assignment.roles
                    .map(
                      (roleId) =>
                        availableRoles.find((role) => role.id === roleId)
                          ?.name || roleId,
                    )
                    .join(", ")}
            </span>

            <ChevronDown size={17} />
          </div>

          {open && (
            <div className="role-dropdown">
              {availableRoles.map((role) => {
                const checked = assignment.roles.includes(role.id);

                return (
                  <label key={role.id} className="role-checkbox-item">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRole(role.id)}
                    />

                    <span>{role.name}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {roleError && <span className="field-error">{roleError}</span>}
      </div>

      <button
        type="button"
        className="remove-assignment-btn"
        onClick={() => onRemove(assignment.id)}
      >
        Remove
      </button>

      {storeError && <span className="field-error">{storeError}</span>}
    </div>
  );
}

/* =========================================================
   CARD HEADER
========================================================= */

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
  className = "",
}) {
  const safeOptions = Array.isArray(options) ? options : [];
  return (
    <div className={`employee-field ${className}`.trim()}>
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
