import Link from "next/link";
import { buttonClasses, type ButtonSize, type ButtonVariant } from "@/components/ui/button";

// Link interno com a aparência do Button. Texto simples e destino interno: nada de className nem style.
export function ButtonLink({
  href,
  children,
  variant = "primary",
  size = "md",
  fullWidth,
  keepScroll = false,
}: {
  href: string;
  children: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  // troca só uma parte da página: não volta ao topo
  keepScroll?: boolean;
}) {
  return (
    <Link href={href} scroll={!keepScroll} className={buttonClasses(variant, size, fullWidth)}>
      {children}
    </Link>
  );
}
