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
