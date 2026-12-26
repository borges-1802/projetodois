import type { InputHTMLAttributes } from "react";

type ChoiceProps = Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "style" | "type" | "children"> & {
  type: "radio" | "checkbox";
};

// Controle nativo (teclado e leitor de tela), desenhado como círculo. O rótulo fica por conta de quem usa.
export function Choice({ type, ...input }: ChoiceProps) {
  return (
    <span className="grid size-6 shrink-0 place-items-center *:col-start-1 *:row-start-1">
      <input
        type={type}
        {...input}
        className="peer size-6 cursor-pointer appearance-none rounded-pill border-2 border-line-strong checked:border-primary checked:bg-primary disabled:opacity-50"
      />
      {type === "radio" ? (
        <span aria-hidden className="pointer-events-none size-2 rounded-pill bg-on-primary opacity-0 peer-checked:opacity-100" />
      ) : (
        <svg
          aria-hidden
          viewBox="0 0 16 16"
          strokeWidth="2.25"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="pointer-events-none size-4 fill-none stroke-on-primary opacity-0 peer-checked:opacity-100"
        >
          <path d="M3.5 8.5l3 3 6-7" />
        </svg>
      )}
    </span>
  );
}
