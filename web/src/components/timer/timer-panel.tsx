"use client";

import { useEffect, useRef, useState } from "react";
import { MinuteRuler, PomodoroDial } from "./faces";
import { useElapsed, useSince } from "./use-elapsed";
import { changeSession, savePomodoro, startSession, type TimerState } from "@/app/hoje/actions";
import { Button } from "@/components/ui/button";
import { Choice } from "@/components/ui/choice";
import { Field } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { cn } from "@/lib/cn";
import { NO_ANSWER } from "@/lib/forms/guard";
import { warning } from "@/lib/forms/notice";
import { useFormAction } from "@/lib/forms/use-form-action";
import { subjectColor } from "@/lib/subjects/colors";
import { formatMinutes } from "@/lib/subjects/format";
import { prepareSound } from "@/lib/timer/alert";
import type { LastStudied, OpenSession, PomodoroMinutes, SubjectGroup } from "@/lib/timer/load";
import { formatRemaining, pomodoroPhase } from "@/lib/timer/pomodoro";
import { formatClock, sessionAlerts } from "@/lib/timer/time";

const MINUTE = 60_000;

// O tempo na tela: régua no cronômetro livre, mostrador no pomodoro. O aviso e a pausa automática ficam em
// PomodoroWatcher, no layout, para valer em qualquer tela.
function Clock({ session, elapsed }: { session: OpenSession; elapsed: number }) {
  const { paused, pomodoro, serverNow } = session;
  const since = useSince(serverNow, paused && pomodoro !== null);
  const tone = subjectColor(session.subjectColor);

  if (!pomodoro) {
    return (
      <div className="space-y-3">
        <p role="timer" className={cn("text-timer-xl", paused && "text-ink-muted")}>
          {formatClock(elapsed)}
        </p>
        <MinuteRuler minutes={Math.floor(elapsed / MINUTE)} tone={tone} />
        <p className="text-caption text-ink-muted">Cada traço é um minuto.</p>
      </div>
    );
  }

  const { phase, remainingMs } = pomodoroPhase({ ...pomodoro, paused, elapsedMs: elapsed, pausedForMs: session.pausedForMs + since });
  const focus = pomodoro.focusMs / MINUTE;
  const rest = pomodoro.breakMs / MINUTE;
  const resting = phase === "break";
  const over = resting && remainingMs === 0;
  const done = resting ? focus + rest - remainingMs / MINUTE : focus - remainingMs / MINUTE;

  return (
    <div className="space-y-4 text-center">
      <div className="mx-auto grid max-w-75 place-items-center *:col-start-1 *:row-start-1">
        <PomodoroDial focus={focus} rest={rest} minutes={Math.floor(done)} tone={tone} />
        <div className="space-y-2">
          <p role="timer" className={cn("text-timer-xl", paused && !resting && "text-ink-muted")}>
            {formatRemaining(remainingMs)}
          </p>
          <p className="text-caption">{resting ? "de pausa" : "de foco pela frente"}</p>
        </div>
      </div>
      <p className="text-caption text-ink-muted">
        {over
          ? "A pausa terminou. Retome quando quiser."
          : `Total da sessão: ${formatClock(elapsed)}.${resting ? " A pausa não conta." : ""}`}
      </p>
      {/* para o leitor de tela, só a troca de fase: a contagem mudaria a cada segundo */}
      <p role="status" className="sr-only">
        {resting ? (over ? "A pausa terminou." : "Hora da pausa.") : ""}
      </p>
    </div>
  );
}

const TIMER_FAILURE: NonNullable<TimerState> = NO_ANSWER;

type TimerForm = ReturnType<typeof useFormAction<NonNullable<TimerState>>>;

function Message({ timer }: { timer: TimerForm }) {
  if (!timer.state) return null;
  return <Notice message={timer.state} />;
}

// O som do pomodoro só pode ser liberado dentro do toque da pessoa.
function withSound(form: TimerForm["form"]): TimerForm["form"] {
  return {
    ...form,
    onSubmit: (event) => {
      prepareSound();
      form.onSubmit(event);
    },
  };
}

const ICON = {
  pause: "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z",
  resume: "M8 5l11 7-11 7z",
  stop: "M6.5 6.5h11v11h-11z",
};

// Botão redondo do pomodoro. O nome fica embaixo do ícone.
function RoundButton({ icon, label, disabled }: { icon: keyof typeof ICON; label: string; disabled: boolean }) {
  return (
    <button
      type="submit"
      name="operation"
      value={icon}
      disabled={disabled}
      className="group flex w-28 flex-col items-center gap-1.5 text-label disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span
        className={cn(
          "grid size-14 place-items-center rounded-pill transition group-hover:brightness-125",
          icon === "stop" ? "border-2 border-line-strong" : "bg-primary text-on-primary",
        )}
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-6 fill-current">
          <path d={ICON[icon]} />
        </svg>
      </span>
      {label}
    </button>
  );
}

// Uma linha na cor da matéria marca o que está em andamento.
function Stopwatch({
  session,
  timer,
}: {
  session: OpenSession;
  timer: TimerForm;
}) {
  const { pending, form } = timer;
  const elapsed = useElapsed(session);
  const { paused } = session;
  // A idade da sessão anda junto com o contador (parado, fica o valor da última leitura do servidor).
  const alerts = sessionAlerts({
    paused,
    activeMs: elapsed,
    pausedForMs: session.pausedForMs,
    ageMs: session.ageMs + (elapsed - session.elapsedMs),
  });
  const stopLabel = !alerts.needsConfirmation ? "Encerrar" : paused ? "Encerrar na pausa" : "Encerrar agora";
  // nulo = a pessoa ainda não tocou: abre sozinho na sessão esquecida
  const [early, setEarly] = useState<boolean | null>(null);
  const showEarly = !paused && (early ?? alerts.longRunning);
  const duration = (ms: number) => formatMinutes(Math.floor(ms / MINUTE));

  const earlyButton = !paused && (
    <Button variant="secondary" aria-expanded={showEarly} onClick={() => setEarly(!showEarly)}>
      Parei antes
    </Button>
  );

  return (
    <div className="space-y-4">
      {(alerts.longRunning || alerts.longPaused) && (
        <Notice
          role="status"
          message={
            alerts.longPaused
              ? warning(`Pausada há ${duration(session.pausedForMs)}`, "Retome ou encerre a sessão.")
              : warning(`Sessão aberta há ${duration(elapsed)}`, "Se parou antes, use “Parei antes”.")
          }
        />
      )}
      <article className={cn("space-y-5 ml-6 border-l-[0.375rem] py-1 pl-4 sm:ml-12", subjectColor(session.subjectColor).margin)}>
        <div>
          <p className="text-caption text-ink-muted">{paused ? "Em pausa" : "Estudando agora"}</p>
          <h2 className="wrap-break-word font-display text-title-lg">{session.subjectName}</h2>
        </div>
        <Clock session={session} elapsed={elapsed} />
        <form {...withSound(form)} className={session.pomodoro ? "flex justify-center gap-2" : "space-y-1"}>
          <input type="hidden" name="session_id" value={session.id} />
          {alerts.needsConfirmation && <input type="hidden" name="confirmed" value="1" />}
          {session.pomodoro ? (
            <>
              <RoundButton icon={paused ? "resume" : "pause"} label={paused ? "Retomar" : "Pausar"} disabled={pending} />
              <RoundButton icon="stop" label={stopLabel} disabled={pending} />
            </>
          ) : (
            <>
              <Button type="submit" size="lg" fullWidth name="operation" value={paused ? "resume" : "pause"} disabled={pending}>
                {paused ? "Retomar" : "Pausar"}
              </Button>
              <div className="flex flex-wrap gap-x-7">
                <Button type="submit" variant="secondary" name="operation" value="stop" disabled={pending}>
                  {stopLabel}
                </Button>
                {earlyButton}
              </div>
            </>
          )}
        </form>
        <Message timer={timer} />
        {alerts.needsConfirmation && (
          <p className="text-caption text-ink-muted">
            Esta sessão começou há mais de 12 h. Ao encerrar, você confirma o horário {paused ? "da pausa" : "atual"}.
          </p>
        )}
        {session.pomodoro && earlyButton}
        {showEarly && (
          <form {...form} className="space-y-3">
            <input type="hidden" name="session_id" value={session.id} />
            <input type="hidden" name="operation" value="stop" />
            <Field
              label="Quando você parou?"
              name="end_local"
              type="datetime-local"
              min={session.minEnd}
              required
              hint="O tempo depois desse horário não conta."
            />
            <Button type="submit" variant="secondary" disabled={pending}>
              Encerrar nesse horário
            </Button>
          </form>
        )}
      </article>
    </div>
  );
}

// A matéria já vem escolhida: a última estudada. Escolher outra não inicia nada.
function StartForm({
  groups,
  minutes,
  last,
  timer,
}: {
  groups: SubjectGroup[];
  minutes: PomodoroMinutes;
  last: LastStudied | null;
  timer: TimerForm;
}) {
  const { pending, form } = timer;
  const formRef = useRef<HTMLFormElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [listing, setListing] = useState(false);

  const subjects = groups.flatMap((group) => group.subjects);
  const find = (id: string | null | undefined) => subjects.find((subject) => subject.id === id);
  const chosen = find(picked) ?? find(last?.subjectId) ?? subjects[0];
  const isLast = chosen.id === last?.subjectId;

  // a lista some ao escolher: o foco vai para o próximo passo
  useEffect(() => {
    if (picked) formRef.current?.querySelector<HTMLElement>("button[type=submit]")?.focus();
  }, [picked]);

  return (
    <div className="space-y-8">
      <form
        ref={formRef}
        {...withSound(form)}
        className={cn("ml-6 space-y-5 border-l-[0.375rem] py-1 pl-4 sm:ml-12", subjectColor(chosen.color).margin)}
      >
        <input type="hidden" name="subject_id" value={chosen.id} />
        <div>
          <p className="text-caption text-ink-muted">{isLast ? "Última que você estudou" : picked ? "Escolhida agora" : "Para começar"}</p>
          <h2 className="wrap-anywhere font-display text-title-lg">{chosen.name}</h2>
          {isLast && <p className="text-ink-muted">{last.when}</p>}
        </div>
        <div className="space-y-2">
          <label className="flex min-h-12 cursor-pointer items-center gap-3 text-body">
            <Choice type="checkbox" name="pomodoro" value="1" />
            <span>{`Pomodoro: ${minutes.focus} min de foco e ${minutes.rest} de pausa`}</span>
          </label>
          <div className="flex flex-wrap items-center gap-x-7 gap-y-2 *:first:w-full lg:*:first:w-auto">
            <Button type="submit" size="lg" disabled={pending}>
              {pending ? "Iniciando" : "Estudar agora"}
            </Button>
            {subjects.length > 1 && (
              <Button variant="secondary" aria-expanded={listing} onClick={() => setListing(!listing)}>
                {listing ? "Fechar a lista" : "Estudar outra matéria"}
              </Button>
            )}
          </div>
        </div>
        <Message timer={timer} />
      </form>

      {listing && (
        <section aria-labelledby="other-title" className="space-y-2">
          <h2 id="other-title" className="font-display text-heading">
            Outra matéria
          </h2>
          {groups.map((group) => (
            <div key={group.id}>
              {groups.length > 1 && <p className="py-2 text-label text-ink-muted">{group.name}</p>}
              <ul>
                {group.subjects
                  .filter((subject) => subject.id !== chosen.id)
                  .map((subject) => (
                    <li key={subject.id} className={cn("ml-6 border-l-[0.375rem] sm:ml-12", subjectColor(subject.color).margin)}>
                      <button
                        type="button"
                        onClick={() => {
                          setPicked(subject.id);
                          setListing(false);
                        }}
                        className="min-h-12 w-full py-3 pl-4 text-left wrap-anywhere font-display text-heading underline-offset-4 hover:underline"
                      >
                        {subject.name}
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
          <p className="text-caption text-ink-muted">Tocar numa matéria escolhe, sem iniciar o cronômetro.</p>
        </section>
      )}
    </div>
  );
}

export function PomodoroSettings({ minutes }: { minutes: PomodoroMinutes }) {
  const settings = useFormAction<NonNullable<TimerState>>(savePomodoro, TIMER_FAILURE);
  return (
    // a chave troca os valores quando o servidor confirma os novos
    <form key={`${minutes.focus}-${minutes.rest}`} {...settings.form} className="space-y-6">
      <Message timer={settings} />
      <Field inline label="Foco, em minutos" name="focus" type="number" inputMode="numeric" min={1} max={120} defaultValue={minutes.focus} required />
      <Field inline label="Pausa, em minutos" name="rest" type="number" inputMode="numeric" min={1} max={60} defaultValue={minutes.rest} required />
      <Button type="submit" size="lg" fullWidth disabled={settings.pending}>
        {settings.pending ? "Salvando" : "Salvar"}
      </Button>
    </form>
  );
}

export function TimerPanel({
  session,
  groups,
  minutes,
  last,
}: {
  session: OpenSession | null;
  groups: SubjectGroup[];
  minutes: PomodoroMinutes;
  last: LastStudied | null;
}) {
  // Um estado só para as duas ações: a mensagem é sempre a da última, e sobrevive à troca de formulário.
  const timer = useFormAction<NonNullable<TimerState>>(
    (previous, formData) =>
      formData.has("operation") ? changeSession(previous, formData) : startSession(previous, formData),
    TIMER_FAILURE,
  );

  return session ? (
    <Stopwatch session={session} timer={timer} />
  ) : (
    <StartForm groups={groups} minutes={minutes} last={last} timer={timer} />
  );
}
