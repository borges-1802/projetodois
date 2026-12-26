import { cn } from "@/lib/cn";
import styles from "./waiting.module.css";

const BONE = "rounded-xs bg-surface-inset";

const text = (...sizes: string[]) => sizes.map((size, index) => <div key={index} className={cn(BONE, size)} />);

const lines = (count: number) =>
  Array.from({ length: count }, (_, index) => (
    <div key={index} className="ml-12 space-y-2 border-l-2 border-line py-3 pl-4">
      {text("h-5 w-3/4", "h-3.5 w-1/3")}
    </div>
  ));

// O espaço do que vem, na forma de cada tela.
const SHAPE = {
  none: null,
  rows: text("h-12", "h-12", "h-12"),
  timer: <div className="ml-12 space-y-5 border-l-[0.375rem] border-line pl-5">{text("h-3.5 w-2/5", "h-7 w-4/5", "h-12")}</div>,
  sessions: (
    <>
      {text("h-5 w-1/2")}
      {lines(2)}
    </>
  ),
  subject: text("h-7 w-3/4", "h-4 w-2/5", "mt-8 h-5 w-1/3", "h-6", "mt-8 h-5 w-1/2", "h-12"),
  plan: (
    <>
      {text("h-6 w-3/4", "h-6")}
      {lines(5)}
    </>
  ),
  together: <div className="mx-auto flex aspect-2/1 w-full max-w-sm">{text("aspect-square w-1/2 rounded-pill", "aspect-square w-1/2 rounded-pill")}</div>,
};

// Os dois círculos da marca se encontrando e, embaixo, o espaço do que vem.
export function Waiting({ label, shape = "rows" }: { label: string; shape?: keyof typeof SHAPE }) {
  return (
    <div className="space-y-5">
      <div role="status" className="flex items-center gap-3">
        <svg aria-hidden viewBox="0 0 80 40" className="h-10 w-20 shrink-0">
          <circle className={styles.one} cx="20" cy="20" r="16" />
          <circle className={styles.two} cx="60" cy="20" r="16" />
        </svg>
        <p>{label}</p>
      </div>
      {SHAPE[shape] && (
        <div aria-hidden className="animate-pulse space-y-3">
          {SHAPE[shape]}
        </div>
      )}
    </div>
  );
}
