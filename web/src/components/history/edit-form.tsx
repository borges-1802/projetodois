"use client";

import { saveSession, setSessionArchived, type HistoryState } from "@/app/hoje/sessao/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { NO_ANSWER, NO_ANSWER_KEPT } from "@/lib/forms/guard";
import { useFormAction } from "@/lib/forms/use-form-action";

const SAVE_FAILURE: NonNullable<HistoryState> = { message: NO_ANSWER_KEPT };
const ARCHIVE_FAILURE: NonNullable<HistoryState> = { message: NO_ANSWER };

export function EditSessionForm({
  session,
}: {
  session: {
    id: string;
    subjectId: string;
    start: string;
    end: string;
    pause: number;
    day: string;
    archived: boolean;
    options: { id: string; name: string }[];
  };
}) {
  const save = useFormAction(saveSession, SAVE_FAILURE);
  const archive = useFormAction(setSessionArchived, ARCHIVE_FAILURE);

  return (
    <div className="space-y-6">
      {!session.archived && (
        <form {...save.form} className="space-y-5">
          <input type="hidden" name="id" value={session.id} />
          {save.state && <Notice>{save.state.message}</Notice>}
          <div className="space-y-2">
            <label htmlFor="subject_id" className="block text-label text-ink">
              Matéria
            </label>
            <select
              id="subject_id"
              name="subject_id"
              defaultValue={session.subjectId}
              className="min-h-12 w-full rounded-md border border-line-strong bg-surface px-4 py-3 text-ink"
            >
              {session.options.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </div>
          <Field label="Início" name="start_local" type="datetime-local" defaultValue={session.start} required />
          <Field label="Fim" name="end_local" type="datetime-local" defaultValue={session.end} required />
          <Field
            label="Pausa (minutos)"
            name="pause_minutes"
            inputMode="numeric"
            defaultValue={String(session.pause)}
            required
            hint="O tempo estudado é o fim menos o início, menos a pausa."
          />
          <Button type="submit" size="lg" fullWidth disabled={save.pending}>
            {save.pending ? "Salvando" : save.failed ? "Tentar de novo" : "Salvar"}
          </Button>
        </form>
      )}

      <form {...archive.form} className="space-y-2">
        <input type="hidden" name="id" value={session.id} />
        <input type="hidden" name="day" value={session.day} />
        <input type="hidden" name="archived" value={session.archived ? "0" : "1"} />
        {archive.state && <Notice>{archive.state.message}</Notice>}
        <Button type="submit" variant="secondary" fullWidth disabled={archive.pending}>
          {session.archived ? "Restaurar sessão" : "Arquivar sessão"}
        </Button>
        <p className="text-caption text-ink-muted">
          Nada é apagado: a sessão arquivada sai da lista e do total, e o outro deixa de ver.
        </p>
      </form>
    </div>
  );
}
