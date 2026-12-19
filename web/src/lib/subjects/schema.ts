import { z } from "zod";
import { SUBJECT_COLOR_HEXES } from "./colors";

// UC03 (#30): validação de semestres e matérias no servidor. O formulário também valida, mas só esta vale.
// Campos que não estão aqui (user_id, id, datas de criação...) são descartados: o dono vem sempre da sessão.

const CONTROL = /\p{Cc}/u;

const text = (what: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `Informe ${what}.`)
    .max(max, `Use até ${max} caracteres.`)
    .refine((value) => !CONTROL.test(value), "Use só texto simples.");

// Mesmos limites do banco (2000 a 2100) e conferência de data real (31/02 não existe).
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida.")
  .refine((value) => {
    const [y, m, d] = value.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d && y >= 2000 && y <= 2100;
  }, "Informe uma data válida.");

export const semesterSchema = z
  .object({
    name: text("o nome", 60),
    starts_on: isoDate,
    ends_on: isoDate,
  })
  .refine((value) => value.ends_on >= value.starts_on, {
    path: ["ends_on"],
    message: "O fim precisa ser no mesmo dia do início ou depois.",
  });

const GOAL_MESSAGE = "Use um número de horas entre 0 e 168.";

// A tela pede horas (6 ou 1,5); o banco guarda minutos. Vazio = sem meta.
const goalHours = z
  .string()
  .trim()
  // Só dígitos com vírgula ou ponto decimal: Number() aceitaria "0x10" (16) ou "1e2" (100).
  .transform((value) => (value === "" ? null : /^\d{1,3}([.,]\d{1,2})?$/.test(value) ? Number(value.replace(",", ".")) : Number.NaN))
  .pipe(z.number({ error: GOAL_MESSAGE }).min(0, GOAL_MESSAGE).max(168, GOAL_MESSAGE).nullable())
  .transform((hours) => (hours === null ? null : Math.round(hours * 60)));

const teacher = z
  .string()
  .trim()
  .transform((value) => (value === "" ? null : value))
  .pipe(
    z
      .string()
      .max(80, "Use até 80 caracteres.")
      .refine((value) => !CONTROL.test(value), "Use só texto simples.")
      .nullable(),
  );

export const subjectSchema = z.object({
  semester_id: z.uuid("Escolha o semestre."),
  name: text("o nome", 80),
  color: z.enum(SUBJECT_COLOR_HEXES, "Escolha uma cor."),
  weekly_goal_minutes: goalHours,
  teacher,
});

export type SemesterInput = z.output<typeof semesterSchema>;
export type SubjectInput = z.output<typeof subjectSchema>;

export type FieldErrors = Record<string, string>;
export type Parsed<T> = { ok: true; data: T } | { ok: false; fieldErrors: FieldErrors };

function firstErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}

export function parseSemester(raw: Record<string, string>): Parsed<SemesterInput> {
  const result = semesterSchema.safeParse(raw);
  return result.success ? { ok: true, data: result.data } : { ok: false, fieldErrors: firstErrors(result.error) };
}

export function parseSubject(raw: Record<string, string>): Parsed<SubjectInput> {
  // A tela manda "weekly_goal_hours"; o banco guarda minutos.
  const result = subjectSchema.safeParse({
    semester_id: raw.semester_id,
    name: raw.name,
    color: raw.color,
    weekly_goal_minutes: raw.weekly_goal_hours ?? "",
    teacher: raw.teacher ?? "",
  });
  if (result.success) return { ok: true, data: result.data };
  const errors = firstErrors(result.error);
  if ("weekly_goal_minutes" in errors) {
    errors.weekly_goal_hours = errors.weekly_goal_minutes;
    delete errors.weekly_goal_minutes;
  }
  return { ok: false, fieldErrors: errors };
}

export const idSchema = z.uuid();
