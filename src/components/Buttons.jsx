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

export function BackButton({
  children = "Back",
  iconOnly = false,
  className = "",
  ...props
}) {
  const classes = ["pch-button--back", iconOnly && "pch-button--back-icon-only", className]
    .filter(Boolean)
    .join(" ");

  return (
    <SecondaryButton {...props} className={classes}>
      <i className="bi bi-arrow-left" aria-hidden="true" />
      {!iconOnly && children ? <span>{children}</span> : null}
    </SecondaryButton>
  );
}
