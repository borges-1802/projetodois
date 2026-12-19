import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Field } from "@/components/ui/field";
import { StatusPill, type Status } from "@/components/ui/status-pill";
import { IndexCardPrototype, NotebookPrototype, TwoSidesPrototype } from "./prototypes";
import { SwitchDemo } from "./switch-demo";

export const metadata: Metadata = { title: "Design system", robots: { index: false } };

const STATUSES: Status[] = ["studying", "paused", "offline", "unavailable"];
const SUBJECTS = ["sky", "teal", "emerald", "lime", "amber", "orange", "coral", "slate"] as const;
const SUBJECT_BG: Record<(typeof SUBJECTS)[number], string> = {
  sky: "bg-subject-sky",
  teal: "bg-subject-teal",
  emerald: "bg-subject-emerald",
  lime: "bg-subject-lime",
  amber: "bg-subject-amber",
  orange: "bg-subject-orange",
  coral: "bg-subject-coral",
  slate: "bg-subject-slate",
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="font-display text-heading">{title}</h2>
      {children}
    </section>
  );
}

export default function DesignPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <main className="mx-auto w-full max-w-lg space-y-8 px-4 py-10">
      <h1 className="font-display text-title-lg">Design system</h1>

      <Section title="Botões">
        <div className="flex flex-wrap gap-3">
          <Button>Iniciar sessão</Button>
          <Button variant="secondary">Cancelar</Button>
          <Button variant="ghost">Ver detalhes</Button>
          <Button variant="danger">Apagar</Button>
          <Button disabled>Desativado</Button>
        </div>
        <Button size="lg" fullWidth>
          Entrar
        </Button>
      </Section>

      <Section title="Avatar e identidade">
        <div className="flex items-center gap-4">
          <Avatar name="Borges" person="user-one" size="lg" />
          <Avatar name="Emilly" person="user-two" size="lg" />
          <Avatar name="Davi" />
          <Avatar name="Érica" person="user-two" size="sm" />
        </div>
      </Section>

      <Section title="Status">
        <div className="flex flex-wrap gap-3">
          {STATUSES.map((s) => (
            <StatusPill key={s} status={s} />
          ))}
        </div>
      </Section>

      <Section title="Campos">
        <Field label="Nome" placeholder="Como você quer ser chamado" hint="Até 60 caracteres." />
        <Field label="Nome com erro" defaultValue="" error="Informe um nome." />
      </Section>

      <Section title="Interruptores">
        <SwitchDemo />
      </Section>

      <Section title="Chips">
        <div className="flex flex-wrap gap-3">
          <Chip selected>Semestre atual</Chip>
          <Chip>Arquivadas</Chip>
        </div>
      </Section>

      <h2 className="font-display text-title">Direções para os cartões (protótipos)</h2>
      <Section title="1. Caderno (listas de matérias e sessões)">
        <NotebookPrototype />
      </Section>
      <Section title="2. Dois lados (Juntos)">
        <TwoSidesPrototype />
        <p className="text-caption text-ink-muted">Quando o status da outra pessoa não está disponível:</p>
        <TwoSidesPrototype otherUnavailable />
      </Section>
      <Section title="3. Ficha (cronômetro e destaques)">
        <IndexCardPrototype />
      </Section>

      <Section title="Cores de matéria">
        <div className="flex flex-wrap gap-3">
          {SUBJECTS.map((s) => (
            <span key={s} role="img" aria-label={s} className={`size-8 rounded-pill ${SUBJECT_BG[s]}`} />
          ))}
        </div>
      </Section>
    </main>
  );
}
