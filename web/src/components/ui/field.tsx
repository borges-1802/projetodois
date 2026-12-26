import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { useId } from "react";
import { cn } from "@/lib/cn";

type Texts = { label: string; hint?: string; error?: string };

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "style" | "id" | "children"> &
  Texts & {
    // número curto: o valor fica ao lado do rótulo
    inline?: boolean;
  };

type SelectFieldProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, "className" | "style" | "id" | "children"> &
  Texts & { options: { id: string; name: string }[] };

type TextAreaFieldProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "className" | "style" | "id" | "children"> &
  Omit<Texts, "error"> & {
    // o aviso do erro fica fora do campo; aqui entra só o id dele
    errorId?: string;
  };

// Sem caixa: a linha pontilhada mostra onde escrever, fica cheia com o foco e vermelha com erro.
function controlClasses(error?: string) {
  return cn(
    "min-h-12 w-full min-w-0 rounded-none border-0 border-b-2 bg-transparent py-2.5 font-semibold text-ink",
    "placeholder:font-normal placeholder:text-ink-muted disabled:opacity-50",
    error ? "border-solid border-danger-text" : "border-dotted border-line-strong focus:border-solid focus:border-focus",
  );
}

function useField({ hint, error }: Texts) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const control = {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": [hint && hintId, error && errorId].filter(Boolean).join(" ") || undefined,
  } as const;
  return { control, hintId, errorId };
}

function Frame({
  label,
  hint,
  error,
  inline,
  ids,
  children,
}: Texts & { inline?: boolean; ids: { control: { id: string }; hintId: string; errorId: string }; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className={inline ? "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3" : undefined}>
        <label htmlFor={ids.control.id} className="block text-label text-ink">
          {label}
        </label>
        {children}
      </div>
      {hint && (
        <p id={ids.hintId} className="text-caption text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={ids.errorId} className="text-caption text-danger-text">
          {error}
        </p>
      )}
    </div>
  );
}

export function Field({ label, hint, error, inline, ...input }: FieldProps) {
  const ids = useField({ label, hint, error });
  return (
    <Frame label={label} hint={hint} error={error} inline={inline} ids={ids}>
      <input {...input} {...ids.control} className={cn(controlClasses(error), inline && "text-right")} />
    </Frame>
  );
}

export function SelectField({ label, hint, error, options, ...select }: SelectFieldProps) {
  const ids = useField({ label, hint, error });
  return (
    <Frame label={label} hint={hint} error={error} ids={ids}>
      <select {...select} {...ids.control} className={controlClasses(error)}>
        {options.map((option) => (
          <option key={option.id} value={option.id} className="bg-surface">
            {option.name}
          </option>
        ))}
      </select>
    </Frame>
  );
}

// Texto comprido e técnico: a única entrada com caixa, para mostrar onde o texto rola.
export function TextAreaField({ label, hint, errorId, ...textarea }: TextAreaFieldProps) {
  const ids = useField({ label, hint });
  return (
    <Frame label={label} hint={hint} ids={ids}>
      <textarea
        {...textarea}
        {...ids.control}
        aria-invalid={errorId ? true : undefined}
        aria-describedby={[errorId, ids.control["aria-describedby"]].filter(Boolean).join(" ") || undefined}
        className={cn(
          "mt-2 block w-full resize-y rounded-md border-2 bg-transparent p-3 font-mono text-label font-normal wrap-anywhere text-ink",
          "placeholder:font-sans placeholder:text-ink-muted read-only:opacity-50",
          errorId ? "border-danger-text" : "border-line-strong focus:border-focus",
        )}
      />
    </Frame>
  );
}
