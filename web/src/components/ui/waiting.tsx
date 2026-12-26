import styles from "./waiting.module.css";

// Os dois círculos da marca se encontrando e, embaixo, o espaço do que vem.
export function Waiting({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div className="space-y-5">
      <div role="status" className="flex items-center gap-3">
        <svg aria-hidden viewBox="0 0 80 40" className="h-10 w-20 shrink-0">
          <circle className={styles.one} cx="20" cy="20" r="16" />
          <circle className={styles.two} cx="60" cy="20" r="16" />
        </svg>
        <p>{label}</p>
      </div>
      {rows > 0 && (
        <div aria-hidden className="animate-pulse space-y-3">
          {Array.from({ length: rows }, (_, index) => (
            <div key={index} className="h-12 rounded-xs bg-surface-inset" />
          ))}
        </div>
      )}
    </div>
  );
}
