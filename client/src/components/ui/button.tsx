import { forwardRef } from "react";
import { Link, type LinkProps } from "react-router-dom";
import clsx from "clsx";
import { Spinner } from "./feedback";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "danger-solid";
const variantCls: Record<Variant, string> = {
  primary: "btn-primary",
  secondary: "btn-secondary",
  ghost: "btn-ghost",
  danger: "btn-danger",
  "danger-solid": "btn-danger-solid",
};

interface BtnProps extends React.ButtonHTMLAttributes<HTMLButtonElement> { variant?: Variant; size?: "sm" | "md"; loading?: boolean; icon?: React.ReactNode }

export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = "secondary", size = "md", loading, icon, className, children, disabled, type = "button", ...rest }, ref) {
  return (
    <button ref={ref} type={type} className={clsx("btn", variantCls[variant], size === "sm" && "btn-sm", "[&>svg]:size-4", className)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <Spinner /> : icon}
      {children}
    </button>
  );
});

export function ButtonLink({ variant = "secondary", size = "md", icon, className, children, ...rest }: LinkProps & { variant?: Variant; size?: "sm" | "md"; icon?: React.ReactNode }) {
  return (
    <Link className={clsx("btn", variantCls[variant], size === "sm" && "btn-sm", "[&>svg]:size-4", className)} {...rest}>
      {icon}
      {children}
    </Link>
  );
}

export function IconButton({ label, className, danger, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; danger?: boolean }) {
  return <button type="button" aria-label={label} title={label} className={clsx("icon-btn", danger && "hover:!bg-red-50 hover:!text-red-600", className)} {...rest} />;
}
