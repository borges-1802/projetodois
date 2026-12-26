import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "danger" | "nudge";
export type ButtonSize = "md" | "lg";

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className" | "style"> & {
  children: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
};

// Um botão cheio por tela. Os outros são texto sublinhado, e a cor da linha diz o tipo.
const TEXT = "text-body-strong underline decoration-2 underline-offset-6 hover:decoration-4";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "rounded-md bg-primary text-on-primary hover:brightness-110 active:brightness-80",
  secondary: cn(TEXT, "text-ink decoration-primary-text"),
  danger: cn(TEXT, "text-danger-text decoration-danger-text"),
  nudge: cn(TEXT, "text-ink decoration-accent"),
};

const SIZE: Record<ButtonSize, string> = {
  md: "min-h-11 px-4 py-2.5 text-body-strong",
  lg: "min-h-12 px-5 py-3 text-body-lg font-semibold",
};

// As mesmas classes servem ao botão e ao link com cara de botão (ButtonLink).
export function buttonClasses(variant: ButtonVariant = "primary", size: ButtonSize = "md", fullWidth = false) {
  return cn(
    "inline-flex items-center justify-center transition disabled:cursor-not-allowed disabled:opacity-50",
    VARIANT[variant],
    variant === "primary" ? cn(SIZE[size], fullWidth && "w-full") : "min-h-11 min-w-11 w-fit justify-start rounded-xs text-left",
  );
}

export function Button({ children, variant = "primary", size = "md", fullWidth, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} {...rest} className={buttonClasses(variant, size, fullWidth)}>
      {children}
    </button>
  );
}
