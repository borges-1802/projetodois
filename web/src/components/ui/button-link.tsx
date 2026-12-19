import Link from "next/link";
import { buttonClasses, type ButtonSize, type ButtonVariant } from "@/components/ui/button";

// Link interno com a aparência do Button. Texto simples e destino interno: nada de className nem style.
export function ButtonLink({
  href,
  children,
  variant = "primary",
  size = "md",
  fullWidth,
}: {
  href: string;
  children: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}) {
  return (
    <Link href={href} className={buttonClasses(variant, size, fullWidth)}>
      {children}
    </Link>
  );
}
