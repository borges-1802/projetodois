import { cn } from "@/lib/cn";
import { SUBJECT_COLORS } from "@/lib/subjects/colors";

// Escolha de cor da matéria: radios de verdade (teclado e leitor de tela), com o nome da cor como texto escondido.
// A cor nunca é o único sinal: o item marcado ganha anel e o nome fica no rótulo.
export function ColorPicker({ name, defaultValue, error }: { name: string; defaultValue: string; error?: string }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-label text-ink">Cor</legend>
      <div className="flex flex-wrap gap-3">
        {SUBJECT_COLORS.map((color) => (
          <label key={color.hex} className="relative cursor-pointer">
            <input type="radio" name={name} value={color.hex} defaultChecked={color.hex === defaultValue} className="peer sr-only" />
            <span
              className={cn(
                "block size-11 rounded-pill",
                color.fill,
                "peer-checked:border-4 peer-checked:border-surface-page peer-checked:ring-2 peer-checked:ring-ink peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus",
              )}
            />
            <span className="sr-only">{color.label}</span>
          </label>
        ))}
      </div>
      {error && <p className="text-caption text-danger-text">{error}</p>}
    </fieldset>
  );
}
