import React from "react";
import { BackButton } from "./Buttons";
import "../styles/device-view.css";

export default function DeviceNavigation({ title, onBack, listLabel = "Devices" }) {
  return (
    <nav className="device-view-topbar" aria-label={`${listLabel} navigation`}>
      <BackButton className="device-view-back-link" onClick={onBack}>{listLabel}</BackButton>
      <span aria-hidden="true">/</span>
      <strong aria-current="page">{title}</strong>
    </nav>
  );
}
