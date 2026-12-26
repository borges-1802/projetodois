"use client";

import { useEffect, useId, useRef, useState, useTransition, type ChangeEvent } from "react";
import { checkPlan, importPlan, type CheckResult } from "@/app/planos/actions";
import { PlanOutline } from "@/components/plans/plan-outline";
import { Button } from "@/components/ui/button";
import { Choice } from "@/components/ui/choice";
import { TextAreaField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { guard, NO_ANSWER_KEPT } from "@/lib/forms/guard";
import { danger, type NoticeMessage } from "@/lib/forms/notice";
import type { PlanProblem } from "@/lib/plans/contract";
import { AI_INSTRUCTIONS } from "@/lib/plans/instructions";
import { plannedTime, progressText, sizeOf } from "@/lib/plans/outline";

const MAX_FILE_BYTES = 256 * 1024;
const NOT_DUPLICATED = danger("Sem resposta do servidor", "Tente de novo. O plano não será duplicado.");
const KEPT: CheckResult = { problem: { title: NO_ANSWER_KEPT.title, fix: NO_ANSWER_KEPT.detail } };

const MODES = [
  { keep: false, name: "Plano novo", detail: "Tudo começa como A estudar." },
  { keep: true, name: "Plano em andamento", detail: "Aproveita o que o arquivo marca como estudado." },
];

const COPY_STATUS = {
  idle: "Para a IA devolver o plano no formato certo.",
  copied: "Instruções copiadas. Cole na IA com o seu plano e traga o arquivo ou o texto.",
  failed: "O navegador não deixou copiar. Tente de novo.",
};

export function ImportPlan({ subject }: { subject: { id: string; name: string; color: string } }) {
  const [raw, setRaw] = useState("");
  const [fileName, setFileName] = useState("");
  const [keepProgress, setKeepProgress] = useState(false);
  const [problem, setProblem] = useState<PlanProblem | null>(null);
  // o plano conferido e o texto de onde ele saiu; a chave faz a mesma prévia gravar uma vez só
  const [checked, setChecked] = useState<(Extract<CheckResult, { plan: unknown }> & { raw: string }) | null>(null);
  const [step, setStep] = useState<"edit" | "preview">("edit");
  const [failure, setFailure] = useState<NoticeMessage | null>(null);
  const [copy, setCopy] = useState<keyof typeof COPY_STATUS>("idle");
  const [pending, startTransition] = useTransition();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const editRef = useRef<HTMLDivElement>(null);
  const shownStep = useRef(step);
  const errorId = useId();
  const back = `/materias/${subject.id}`;

  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    window.scrollTo(0, 0);
    titleRef.current?.focus();
  }, [step]);

  const changeText = (text: string, name = "") => {
    setRaw(text);
    setFileName(name);
    setProblem(null);
  };

  const readFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // escolher o mesmo arquivo de novo, depois de corrigir, precisa funcionar
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) return setProblem({ title: "O arquivo passa de 256 KB", fix: "Divida em um plano por prova." });
    try {
      changeText(await file.text(), file.name);
    } catch {
      setProblem({ title: "Não foi possível ler o arquivo", fix: "Escolha de novo ou cole o texto." });
    }
  };

  const check = () => {
    setFailure(null);
    // texto igual ao já conferido mantém a chave: se a gravação anterior deu certo sem resposta, não duplica
    if (checked?.raw === raw) return setStep("preview");
    startTransition(async () => {
      const result = await guard(() => checkPlan(raw), KEPT);
      startTransition(() => {
        if ("problem" in result) {
          setProblem(result.problem);
          editRef.current?.querySelector("textarea")?.focus();
        } else {
          setProblem(null);
          setChecked({ ...result, raw });
          setStep("preview");
        }
      });
    });
  };

  const save = () => {
    if (!checked) return;
    startTransition(async () => {
      // dando certo, o servidor leva para o plano: só volta para cá quando não gravou
      const result = await guard(() => importPlan({ subjectId: subject.id, key: checked.key, raw: checked.raw, keepProgress }), NOT_DUPLICATED);
      startTransition(() => setFailure(result));
    });
  };

  const copyInstructions = async () => {
    try {
      await navigator.clipboard.writeText(AI_INSTRUCTIONS);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  };

  if (step === "preview" && checked) {
    const { plan } = checked;
    const progress = progressText(plan.blocks);
    // sem resposta, o plano pode já estar salvo com a escolha anterior: ela não muda mais nesta prévia
    const locked = pending || failure === NOT_DUPLICATED;
    return (
      <>
        <PageHeader title="Conferir plano" side={{ href: back, label: "Cancelar" }} titleRef={titleRef} />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-12">
          <div className="min-w-0 space-y-4">
            <div>
              <h2 className="font-display text-heading wrap-anywhere">{plan.title}</h2>
              <p>{sizeOf(plan.blocks)}</p>
              <p className="text-ink-muted">{plannedTime(plan.blocks)}</p>
            </div>
            {progress && (
              <div>
                <p>
                  {keepProgress
                    ? `Chegam com progresso: ${progress}. Ficam sem data e não contam como estudo de hoje.`
                    : `O arquivo traz ${progress}. Como o plano é novo, tudo começa como A estudar.`}
                </p>
                <Button variant="secondary" disabled={locked} onClick={() => setKeepProgress(!keepProgress)}>
                  {keepProgress ? "Começar do zero" : "Aproveitar esse progresso"}
                </Button>
              </div>
            )}
            <PlanOutline blocks={plan.blocks} showStatus={keepProgress} color={subject.color} />
          </div>
          <div className="sticky bottom-0 -mx-4 -mb-10 space-y-3 border-t border-line bg-surface-page px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] lg:top-10 lg:bottom-auto lg:m-0 lg:border-0 lg:p-0">
            {failure && !pending && <Notice message={failure} />}
            {pending ? (
              <Waiting label="Importando o plano" shape="none" />
            ) : (
              !failure && <p className="text-caption text-ink-muted wrap-anywhere">Em {subject.name}. Ainda não foi salvo.</p>
            )}
            <div className="grid grid-cols-2 items-center gap-3 lg:grid-cols-1">
              <Button variant="secondary" disabled={pending} onClick={() => setStep("edit")}>
                Voltar e corrigir
              </Button>
              <Button fullWidth disabled={pending} onClick={save}>
                {failure === NOT_DUPLICATED ? "Tentar de novo" : "Importar plano"}
              </Button>
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Importar plano" side={{ href: back, label: "Cancelar" }} titleRef={titleRef} />
      <p className="-mt-4 text-ink-muted wrap-anywhere">Em {subject.name}. Nada é salvo antes de você conferir.</p>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-12">
        <div ref={editRef} className="min-w-0 space-y-4">
          <TextAreaField
            label="Plano em JSON"
            hint="Até 256 KB, 50 blocos e 500 itens."
            errorId={problem ? errorId : undefined}
            placeholder="Cole aqui o que a IA devolveu"
            rows={12}
            value={raw}
            readOnly={pending} // desabilitado, perderia o foco e não o receberia de volta com o erro
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            onChange={(event) => changeText(event.target.value)}
          />
          <div id={errorId}>
            {problem && (
              <Notice message={danger(problem.title, problem.place)}>
                {problem.sample && (
                  <p className="pt-1 font-mono text-caption wrap-anywhere text-ink underline decoration-danger-text decoration-wavy underline-offset-4">
                    {problem.sample}
                  </p>
                )}
                {problem.fix && <p className="text-caption wrap-anywhere text-ink/85">{problem.fix}</p>}
              </Notice>
            )}
          </div>
          <label className="inline-flex min-h-11 max-w-full cursor-pointer items-center rounded-xs text-body-strong text-ink underline decoration-primary-text decoration-2 underline-offset-6 hover:decoration-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
            <input type="file" accept=".json,application/json,text/plain" className="sr-only" disabled={pending} onChange={readFile} />
            <span className="min-w-0 wrap-anywhere">{fileName ? `Trocar arquivo (${fileName})` : "Escolher arquivo"}</span>
          </label>
        </div>
        <div className="space-y-5">
          <fieldset disabled={pending}>
            <legend className="sr-only">Como importar</legend>
            {MODES.map((mode) => (
              <label key={mode.name} className="flex min-h-11 cursor-pointer items-start gap-3.5 py-2">
                <Choice type="radio" name="mode" checked={keepProgress === mode.keep} onChange={() => setKeepProgress(mode.keep)} />
                <span>
                  <span className="block font-semibold">{mode.name}</span>
                  <span className="block text-caption text-ink-muted">{mode.detail}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {pending && <Waiting label="Conferindo o plano" shape="none" />}
          <Button size="lg" fullWidth disabled={pending} onClick={check}>
            Conferir plano
          </Button>
          <div>
            <Button variant="secondary" onClick={copyInstructions}>
              Copiar instruções para a IA
            </Button>
            <p role="status" className="text-caption text-ink-muted">
              {COPY_STATUS[copy]}
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
