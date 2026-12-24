"use client";

import { startTransition, useActionState } from "react";
import { saveSession, setSessionArchived, type HistoryState } from "@/app/hoje/sessao/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";

function Message({ state }: { state: HistoryState }) {
  if (!state) return null;
  return (
    <p role="alert" className="rounded-md bg-danger-tint px-4 py-3 text-body text-danger-text">
      {state.message}
    </p>
  );
}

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
  const [saveState, save, saving] = useActionState(saveSession, null);
  const [archiveState, archive, archiving] = useActionState(setSessionArchived, null);

  return (
    <div className="space-y-6">
      {!session.archived && (
        <form
          action={save}
          // sem isto o React limpa o formulário após o envio, e um erro apagaria o que foi digitado
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            startTransition(() => save(data));
          }}
          className="space-y-5"
        >
          <input type="hidden" name="id" value={session.id} />
          <Message state={saveState} />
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
          <Button type="submit" size="lg" fullWidth disabled={saving}>
            {saving ? "Salvando" : "Salvar"}
          </Button>
        </form>
      )}

      <form action={archive} className="space-y-2">
        <input type="hidden" name="id" value={session.id} />
        <input type="hidden" name="day" value={session.day} />
        <input type="hidden" name="archived" value={session.archived ? "0" : "1"} />
        <Message state={archiveState} />
        <Button type="submit" variant="secondary" fullWidth disabled={archiving}>
          {session.archived ? "Restaurar sessão" : "Arquivar sessão"}
        </Button>
        <p className="text-caption text-ink-muted">
          Nada é apagado: a sessão arquivada sai da lista e do total, e o outro deixa de ver.
        </p>
      </form>
    </div>
  );
}
