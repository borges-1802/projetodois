import { ButtonLink } from "@/components/ui/button-link";

// O Hoje de quem não tem matéria para estudar. Matéria nova precisa de um semestre aberto: sem ele, o botão leva antes ao semestre.
export function NoSubjects({ hasSemester, hasArchived }: { hasSemester: boolean; hasArchived: boolean }) {
  return (
    <section className="space-y-4">
      <div className="space-y-2">
        <h2 className="font-display text-heading">{hasArchived ? "Nenhuma matéria ativa" : "Comece pela primeira matéria"}</h2>
        <p className="text-ink-muted">
          {hasSemester ? "Só o nome é obrigatório. Meta, cor e plano podem vir depois." : "Primeiro o semestre, depois a matéria."}
        </p>
      </div>
      <div className="grid lg:block">
        <ButtonLink href="/materias/nova" size="lg">
          Cadastrar matéria
        </ButtonLink>
      </div>
      {hasArchived && (
        <ButtonLink href="/materias?arquivadas=1" variant="secondary">
          Ver arquivadas
        </ButtonLink>
      )}
    </section>
  );
}
