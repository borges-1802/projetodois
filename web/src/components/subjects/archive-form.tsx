"use client";

import { archiveSemester, archiveSubject } from "@/app/materias/actions";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { NO_ANSWER } from "@/lib/forms/guard";
import { useFormAction } from "@/lib/forms/use-form-action";

const KIND = {
  subject: { action: archiveSubject, noun: "matéria", note: "Nada é apagado: a matéria sai das listas, mas o histórico fica." },
  semester: { action: archiveSemester, noun: "semestre", note: "Nada é apagado: o semestre sai das listas, mas o histórico fica." },
};

const FAILURE = { message: NO_ANSWER };

export function ArchiveForm({ kind, id, archived }: { kind: keyof typeof KIND; id: string; archived: boolean }) {
  const { action, noun, note } = KIND[kind];
  // as duas ações sempre redirecionam: só sobra estado quando o servidor não responde
  const { state, pending, form } = useFormAction<typeof FAILURE>(async (_previous, data) => {
    await action(data);
    return null;
  }, FAILURE);

  return (
    <form {...form} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="archived" value={archived ? "0" : "1"} />
      {state && <Notice>{state.message}</Notice>}
      <Button type="submit" variant="secondary" fullWidth disabled={pending}>
        {`${archived ? "Desarquivar" : "Arquivar"} ${noun}`}
      </Button>
      <p className="text-caption text-ink-muted">{note}</p>
    </form>
  );
}
