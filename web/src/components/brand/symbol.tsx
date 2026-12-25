import { cn } from "@/lib/cn";
import styles from "./symbol.module.css";

export function BrandSymbol({ joining = false }: { joining?: boolean }) {
  return (
    <div aria-hidden className={cn(styles.symbol, joining && styles.joining)}>
      <span className={styles.two} />
      <span className={styles.one}>
        <span className={styles.both} />
      </span>
    </div>
  );
}
