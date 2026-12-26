// Cores de matéria: as 8 do design system (web/DESIGN_SYSTEM.md). O banco guarda o hexadecimal (#rrggbb);
// a tela só sabe desenhar estas, com classes fixas (nada de style inline, por causa do CSP da #53).
// Um hexadecimal que não esteja aqui (por exemplo, gravado direto no banco) aparece como cinza.

export const SUBJECT_COLORS = [
  {
    hex: "#7dd3fc",
    label: "Azul-céu",
    fill: "bg-subject-sky",
    margin: "border-l-subject-sky",
    mark: "decoration-subject-sky/38",
    shape: "fill-subject-sky",
    stroke: "stroke-subject-sky",
  },
  {
    hex: "#5eead4",
    label: "Turquesa",
    fill: "bg-subject-teal",
    margin: "border-l-subject-teal",
    mark: "decoration-subject-teal/38",
    shape: "fill-subject-teal",
    stroke: "stroke-subject-teal",
  },
  {
    hex: "#86efac",
    label: "Verde",
    fill: "bg-subject-emerald",
    margin: "border-l-subject-emerald",
    mark: "decoration-subject-emerald/38",
    shape: "fill-subject-emerald",
    stroke: "stroke-subject-emerald",
  },
  {
    hex: "#bef264",
    label: "Lima",
    fill: "bg-subject-lime",
    margin: "border-l-subject-lime",
    mark: "decoration-subject-lime/38",
    shape: "fill-subject-lime",
    stroke: "stroke-subject-lime",
  },
  {
    hex: "#fcd34d",
    label: "Amarelo",
    fill: "bg-subject-amber",
    margin: "border-l-subject-amber",
    mark: "decoration-subject-amber/38",
    shape: "fill-subject-amber",
    stroke: "stroke-subject-amber",
  },
  {
    hex: "#fdba74",
    label: "Laranja",
    fill: "bg-subject-orange",
    margin: "border-l-subject-orange",
    mark: "decoration-subject-orange/38",
    shape: "fill-subject-orange",
    stroke: "stroke-subject-orange",
  },
  {
    hex: "#fca5a5",
    label: "Coral",
    fill: "bg-subject-coral",
    margin: "border-l-subject-coral",
    mark: "decoration-subject-coral/38",
    shape: "fill-subject-coral",
    stroke: "stroke-subject-coral",
  },
  {
    hex: "#cbd5e1",
    label: "Cinza",
    fill: "bg-subject-slate",
    margin: "border-l-subject-slate",
    mark: "decoration-subject-slate/38",
    shape: "fill-subject-slate",
    stroke: "stroke-subject-slate",
  },
] as const;

export type SubjectColor = (typeof SUBJECT_COLORS)[number];

export const SUBJECT_COLOR_HEXES = SUBJECT_COLORS.map((c) => c.hex) as [string, ...string[]];

export const DEFAULT_SUBJECT_COLOR = "#cbd5e1";

export function subjectColor(hex: string | null | undefined): SubjectColor {
  return SUBJECT_COLORS.find((c) => c.hex === hex) ?? SUBJECT_COLORS[SUBJECT_COLORS.length - 1];
}
