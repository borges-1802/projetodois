"use client";

import { saveSemester, saveSubject, type FormState } from "@/app/materias/actions";
import { ColorPicker } from "@/components/subjects/color-picker";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { NO_ANSWER_KEPT } from "@/lib/forms/guard";
import { useFormAction } from "@/lib/forms/use-form-action";
import { DEFAULT_SUBJECT_COLOR } from "@/lib/subjects/colors";

const FAILURE: NonNullable<FormState> = { message: NO_ANSWER_KEPT };

function submitLabel(pending: boolean, failed: boolean) {
  if (pending) return "Salvando";
  return failed ? "Tentar de novo" : "Salvar";
}

export function SemesterForm({
  initial,
}: {
  initial?: { id: string; name: string; starts_on: string; ends_on: string };
}) {
  const { state, pending, failed, form } = useFormAction(saveSemester, FAILURE);
  const errors = state?.fieldErrors ?? {};

  return (
    <form {...form} className="space-y-5">
      {initial && <input type="hidden" name="id" value={initial.id} />}
      {state?.message && <Notice message={state.message} />}
      <Field label="Nome" name="name" defaultValue={initial?.name} placeholder="2027.1" maxLength={60} required error={errors.name} />
      <Field label="Início" name="starts_on" type="date" defaultValue={initial?.starts_on} required error={errors.starts_on} />
      <Field label="Fim" name="ends_on" type="date" defaultValue={initial?.ends_on} required error={errors.ends_on} />
      <Button type="submit" size="lg" fullWidth disabled={pending}>
        {submitLabel(pending, failed)}
      </Button>
    </form>
  );
}

export type SemesterOption = { id: string; name: string };

export function SubjectForm({
  semesters,
  initial,
}: {
  semesters: SemesterOption[];
  initial?: {
    id?: string;
    semester_id: string;
    name: string;
    color: string;
    weekly_goal_hours: string;
    teacher: string;
  };
}) {
  const { state, pending, failed, form } = useFormAction(saveSubject, FAILURE);
  const errors = state?.fieldErrors ?? {};
  const selected = initial?.semester_id ?? semesters[0]?.id ?? "";

  return (
    <form {...form} className="space-y-5">
      {initial?.id && <input type="hidden" name="id" value={initial.id} />}
      {state?.message && <Notice message={state.message} />}

      <div className="space-y-2">
        <label htmlFor="semester_id" className="block text-label text-ink">
          Semestre
        </label>
        <select
          id="semester_id"
          name="semester_id"
          defaultValue={selected}
          required
          aria-invalid={errors.semester_id ? true : undefined}
          className="min-h-12 w-full rounded-md border border-line-strong bg-surface px-4 py-3 text-ink"
        >
          {semesters.map((semester) => (
            <option key={semester.id} value={semester.id}>
              {semester.name}
            </option>
          ))}
        </select>
        {errors.semester_id && <p className="text-caption text-danger-text">{errors.semester_id}</p>}
      </div>

      <Field label="Nome" name="name" defaultValue={initial?.name} placeholder="Álgebra linear" maxLength={80} required error={errors.name} />
      <ColorPicker name="color" defaultValue={initial?.color ?? DEFAULT_SUBJECT_COLOR} error={errors.color} />
      <Field
        label="Meta semanal (horas)"
        name="weekly_goal_hours"
        inputMode="decimal"
        defaultValue={initial?.weekly_goal_hours}
        placeholder="6"
        hint="Opcional. Pode usar vírgula: 1,5."
        error={errors.weekly_goal_hours}
      />
      <Field label="Professor" name="teacher" defaultValue={initial?.teacher} maxLength={80} hint="Opcional." error={errors.teacher} />

      <Button type="submit" size="lg" fullWidth disabled={pending}>
        {submitLabel(pending, failed)}
      </Button>
    </form>
  );
}
