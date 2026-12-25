"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { changeSession, savePomodoro, startSession, type TimerState } from "@/app/hoje/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { cn } from "@/lib/cn";
import { NO_ANSWER } from "@/lib/forms/guard";
import { useFormAction } from "@/lib/forms/use-form-action";
import { subjectColor } from "@/lib/subjects/colors";
import { formatMinutes } from "@/lib/subjects/format";
import { prepareSound } from "@/lib/timer/alert";
import type { OpenSession, PomodoroMinutes, SubjectGroup } from "@/lib/timer/load";
import { formatRemaining, pomodoroPhase } from "@/lib/timer/pomodoro";
import { formatClock, sessionAlerts } from "@/lib/timer/time";

const anchors = new Map<string, number>();

function anchorOf(serverNow: string): number {
  let anchor = anchors.get(serverNow);
  if (anchor === undefined) {
    anchor = performance.now();
    anchors.clear();
    anchors.set(serverNow, anchor);
  }
  return anchor;
}

// Conta a partir do que o servidor calculou. Nada é gravado enquanto conta.
function useElapsed(session: OpenSession): number {
  const router = useRouter();
  const [tick, setTick] = useState({ serverNow: "", extra: 0 });
  const { serverNow, paused } = session;

  useEffect(() => {
    if (paused) return;
    const anchor = anchorOf(serverNow);
    let wall = Date.now();
    let mono = performance.now();
    const update = () => {
      // Se os dois relógios discordam (aparelho dormiu, hora mudou), pergunta de novo ao servidor.
      const drift = Date.now() - wall - (performance.now() - mono);
      wall = Date.now();
      mono = performance.now();
      if (Math.abs(drift) > 2000) router.refresh();
      setTick({ serverNow, extra: performance.now() - anchor });
    };
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [serverNow, paused, router]);

  const extra = !paused && tick.serverNow === serverNow ? tick.extra : 0;
  const total = session.elapsedMs + extra;
  return !paused && session.pomodoro ? Math.min(total, session.pomodoro.targetMs) : total;
}

// Quanto passou desde a resposta do servidor, para a contagem regressiva da pausa (o cronômetro fica parado).
function useSince(serverNow: string, active: boolean): number {
  const [tick, setTick] = useState({ serverNow: "", since: 0 });
  useEffect(() => {
    if (!active) return;
    const anchor = anchorOf(serverNow);
    const update = () => setTick({ serverNow, since: performance.now() - anchor });
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [serverNow, active]);
  return tick.serverNow === serverNow ? tick.since : 0;
}

// Só mostra a contagem. O aviso e a pausa automática ficam em PomodoroWatcher, no layout, para valer em qualquer tela.
function PomodoroStatus({ session, elapsed }: { session: OpenSession; elapsed: number }) {
  const { paused, pomodoro, serverNow } = session;
  const since = useSince(serverNow, paused && pomodoro !== null);
  const current = pomodoro
    ? pomodoroPhase({ ...pomodoro, paused, elapsedMs: elapsed, pausedForMs: session.pausedForMs + since })
    : null;

  if (!current) return null;
  const over = current.remainingMs === 0;
  return (
    <>
      <p className="rounded-md bg-surface-inset px-4 py-3 text-body">
        {current.phase === "focus"
          ? `Pomodoro: faltam ${formatRemaining(current.remainingMs)} de foco.`
          : over
            ? "A pausa terminou. Retome quando quiser."
            : `Pausa: faltam ${formatRemaining(current.remainingMs)}. Ela não conta nas horas.`}
      </p>
      {/* para o leitor de tela, só a troca de fase: a contagem mudaria a cada segundo */}
      <p role="status" className="sr-only">
        {current.phase === "break" ? (over ? "A pausa terminou." : "Hora da pausa.") : ""}
      </p>
    </>
  );
}

// Outra aba ou outro aparelho pode ter mexido na sessão: ao voltar para esta, busca o estado atual.
function useResyncOnReturn() {
  const router = useRouter();
  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [router]);
}

const TIMER_FAILURE: NonNullable<TimerState> = { message: NO_ANSWER };

type TimerForm = ReturnType<typeof useFormAction<NonNullable<TimerState>>>;

function Message({ timer }: { timer: TimerForm }) {
  if (!timer.state) return null;
  return <Notice tone={timer.failed ? "danger" : "warning"}>{timer.state.message}</Notice>;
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

// Ficha do design system: cantos quase retos, borda e faixa na cor da matéria.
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
  const duration = (ms: number) => formatMinutes(Math.floor(ms / 60_000));

  return (
    <div className="space-y-4">
      {(alerts.longRunning || alerts.longPaused) && (
        <p role="status" className="rounded-md bg-warning-tint px-4 py-3 text-body text-warning-text">
          {alerts.longPaused
            ? `Pausada há ${duration(session.pausedForMs)}. Retomar ou encerrar?`
            : `Esta sessão está aberta há ${duration(elapsed)}. Você ainda está estudando? Se parou antes, use “Parei antes” em vez de pausar.`}
        </p>
      )}
      <article className="overflow-hidden rounded-xs border border-line bg-surface">
        <div aria-hidden className={cn("h-1.5", subjectColor(session.subjectColor).fill)} />
        <div className="space-y-5 p-5">
          <div>
            <p className="text-caption text-ink-muted">{session.paused ? "Em pausa" : "Estudando agora"}</p>
            <h2 className="wrap-break-word font-display text-title-lg">{session.subjectName}</h2>
          </div>
          <p role="timer" className={cn("text-timer-xl", session.paused && "text-ink-muted")}>
            {formatClock(elapsed)}
          </p>
          <PomodoroStatus session={session} elapsed={elapsed} />
          <form {...withSound(form)} className="flex gap-3">
            <input type="hidden" name="session_id" value={session.id} />
            <Button type="submit" size="lg" name="operation" value={session.paused ? "resume" : "pause"} disabled={pending}>
              {session.paused ? "Retomar" : "Pausar"}
            </Button>
            {alerts.needsConfirmation && <input type="hidden" name="confirmed" value="1" />}
            <Button type="submit" size="lg" variant="secondary" name="operation" value="stop" disabled={pending}>
              {!alerts.needsConfirmation ? "Encerrar" : paused ? "Encerrar na pausa" : "Encerrar agora"}
            </Button>
          </form>
          <Message timer={timer} />
          {alerts.needsConfirmation && (
            <p className="text-caption text-ink-muted">
              Esta sessão começou há mais de 12 h. Ao encerrar, você confirma o horário {paused ? "da pausa" : "atual"}.
            </p>
          )}
          {!paused && (
            <details key={String(alerts.longRunning)} open={alerts.longRunning}>
              <summary className="flex min-h-11 cursor-pointer items-center text-label text-primary-text">Parei antes</summary>
              <form {...form} className="space-y-3 pt-2">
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
            </details>
          )}
        </div>
      </article>
    </div>
  );
}

function StartForm({
  groups,
  minutes,
  timer,
}: {
  groups: SubjectGroup[];
  minutes: PomodoroMinutes;
  timer: TimerForm;
}) {
  const { pending, form } = timer;
  const first = groups[0]?.subjects[0]?.id;

  return (
    <form {...withSound(form)} className="space-y-5">
      {groups.map((group) => (
        <fieldset key={group.id} className="space-y-1">
          <legend className="pb-2 text-label text-ink-muted">{group.name}</legend>
          {group.subjects.map((subject) => (
            <label
              key={subject.id}
              className={cn(
                "flex min-h-12 cursor-pointer items-center gap-3 border-b border-l-4 border-b-line py-3 pl-4 pr-3",
                "has-checked:bg-surface-inset has-focus-visible:outline-2 has-focus-visible:outline-focus",
                subjectColor(subject.color).margin,
              )}
            >
              <input type="radio" className="accent-primary" name="subject_id" value={subject.id} defaultChecked={subject.id === first} required />
              <span className="min-w-0 wrap-break-word font-display text-heading">{subject.name}</span>
            </label>
          ))}
        </fieldset>
      ))}
      <label className="flex min-h-12 cursor-pointer items-center gap-3 text-body">
        <input type="checkbox" className="size-5 accent-primary" name="pomodoro" value="1" />
        <span>{`Pomodoro: ${minutes.focus} min de foco e ${minutes.rest} de pausa`}</span>
      </label>
      <Button type="submit" size="lg" fullWidth disabled={pending}>
        {pending ? "Iniciando" : "Iniciar"}
      </Button>
    </form>
  );
}

// Fora do formulário de iniciar: formulários não podem ser aninhados.
function PomodoroSettings({ minutes }: { minutes: PomodoroMinutes }) {
  const settings = useFormAction(savePomodoro, TIMER_FAILURE);
  return (
    <details>
      <summary className="flex min-h-11 cursor-pointer items-center text-label text-primary-text">
        Ajustar os tempos do pomodoro
      </summary>
      <form key={`${minutes.focus}-${minutes.rest}`} {...settings.form} className="space-y-3 pt-2">
        <Field label="Foco (minutos)" name="focus" type="number" inputMode="numeric" min={1} max={120} defaultValue={minutes.focus} required />
        <Field label="Pausa (minutos)" name="rest" type="number" inputMode="numeric" min={1} max={60} defaultValue={minutes.rest} required />
        <Message timer={settings} />
        <Button type="submit" variant="secondary" disabled={settings.pending}>
          Salvar tempos
        </Button>
      </form>
    </details>
  );
}

export function TimerPanel({
  session,
  groups,
  minutes,
}: {
  session: OpenSession | null;
  groups: SubjectGroup[];
  minutes: PomodoroMinutes;
}) {
  // Um estado só para as duas ações: a mensagem é sempre a da última, e sobrevive à troca de formulário.
  const timer = useFormAction<NonNullable<TimerState>>(
    (previous, formData) =>
      formData.has("operation") ? changeSession(previous, formData) : startSession(previous, formData),
    TIMER_FAILURE,
  );
  useResyncOnReturn();

  return (
    <div className="space-y-5">
      {session ? (
        <Stopwatch session={session} timer={timer} />
      ) : (
        <>
          <Message timer={timer} />
          <StartForm groups={groups} minutes={minutes} timer={timer} />
          <PomodoroSettings minutes={minutes} />
        </>
      )}
    </div>
  );
}
