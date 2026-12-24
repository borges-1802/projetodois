import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "md" | "lg";

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className" | "style"> & {
  children: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
};

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-primary hover:brightness-110",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-surface-inset",
  ghost: "text-primary-text hover:bg-surface-inset",
  danger: "bg-danger-tint text-danger-text hover:brightness-110",
};

const SIZE: Record<ButtonSize, string> = {
  md: "min-h-11 px-4 py-2.5 text-body-strong",
  lg: "min-h-12 px-5 py-3 text-body-lg font-semibold",
};

// As mesmas classes servem ao botão e ao link com cara de botão (ButtonLink).
export function buttonClasses(variant: ButtonVariant = "primary", size: ButtonSize = "md", fullWidth = false) {
  return cn(
    "inline-flex items-center justify-center rounded-md transition disabled:cursor-not-allowed disabled:opacity-50",
    VARIANT[variant],
    SIZE[size],
    fullWidth && "w-full",
  );
}

export function Button({ children, variant = "primary", size = "md", fullWidth, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} {...rest} className={buttonClasses(variant, size, fullWidth)}>
      {children}
    </button>
  );
}
