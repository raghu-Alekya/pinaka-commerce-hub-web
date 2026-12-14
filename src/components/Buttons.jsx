import { forwardRef } from "react";

const Button = forwardRef(function Button(
  { variant, className = "", type = "button", children, ...props },
  ref,
) {
  const classes = ["pch-button", `pch-button--${variant}`, className]
    .filter(Boolean)
    .join(" ");

  return (
    <button ref={ref} type={type} className={classes} {...props}>
      {children}
    </button>
  );
});

export function PrimaryButton(props) {
  return <Button variant="primary" {...props} />;
}

export function SecondaryButton(props) {
  return <Button variant="secondary" {...props} />;
}

export function BackButton({ children = "Back", ...props }) {
  return (
    <SecondaryButton {...props} className={`pch-button--back ${props.className || ""}`.trim()}>
      <i className="bi bi-arrow-left" aria-hidden="true" />
      <span>{children}</span>
    </SecondaryButton>
  );
}
