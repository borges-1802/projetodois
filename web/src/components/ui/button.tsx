import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "md" | "lg";

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className" | "style"> & {
  children: string;
  variant?: Variant;
  size?: Size;
  fullWidth?: boolean;
};

const VARIANT: Record<Variant, string> = {
  primary: "bg-primary text-on-primary hover:brightness-110",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-surface-inset",
  ghost: "text-primary-text hover:bg-surface-inset",
  danger: "bg-danger-tint text-danger-text hover:brightness-110",
};

const SIZE: Record<Size, string> = {
  md: "min-h-11 px-4 py-2.5 text-body-strong",
  lg: "min-h-12 px-5 py-3 text-body-lg font-semibold",
};

export function Button({ children, variant = "primary", size = "md", fullWidth, type = "button", ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      {...rest}
      className={cn(
        "inline-flex items-center justify-center rounded-md transition disabled:cursor-not-allowed disabled:opacity-50",
        VARIANT[variant],
        SIZE[size],
        fullWidth && "w-full",
      )}
    >
      {children}
    </button>
  );
}
