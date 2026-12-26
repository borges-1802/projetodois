"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MinuteRuler, PomodoroDial } from "./faces";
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
import type { OpenSession, PomodoroMinutes, SubjectGroup } from "@/lib/timer/load";
import { formatRemaining, pomodoroPhase } from "@/lib/timer/pomodoro";
import { formatClock, sessionAlerts } from "@/lib/timer/time";

const MINUTE = 60_000;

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
  const duration = (ms: number) => formatMinutes(Math.floor(ms / MINUTE));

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
      <article className={cn("space-y-5 border-l-[0.375rem] py-1 pl-5", subjectColor(session.subjectColor).margin)}>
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
              <Button type="submit" variant="secondary" name="operation" value="stop" disabled={pending}>
                {stopLabel}
              </Button>
            </>
          )}
        </form>
        <Message timer={timer} />
        {alerts.needsConfirmation && (
          <p className="text-caption text-ink-muted">
            Esta sessão começou há mais de 12 h. Ao encerrar, você confirma o horário {paused ? "da pausa" : "atual"}.
          </p>
        )}
        {!paused && (
          <details key={String(alerts.longRunning)} open={alerts.longRunning}>
            <summary className="flex min-h-11 cursor-pointer items-center text-label text-primary-text hover:text-ink">Parei antes</summary>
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
        <fieldset key={group.id}>
          <legend className="pb-2 text-label text-ink-muted">{group.name}</legend>
          {group.subjects.map((subject) => (
            <label
              key={subject.id}
              className={cn(
                "flex min-h-14 cursor-pointer items-center gap-3 border-l-[0.375rem] py-3 pl-4",
                subjectColor(subject.color).margin,
              )}
            >
              <Choice type="radio" name="subject_id" value={subject.id} defaultChecked={subject.id === first} required />
              <span className="min-w-0 wrap-break-word font-display text-heading">{subject.name}</span>
            </label>
          ))}
        </fieldset>
      ))}
      <label className="flex min-h-12 cursor-pointer items-center gap-3 text-body">
        <Choice type="checkbox" name="pomodoro" value="1" />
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
      <summary className="flex min-h-11 cursor-pointer items-center text-label text-primary-text hover:text-ink">
        Ajustar os tempos do pomodoro
      </summary>
      <form key={`${minutes.focus}-${minutes.rest}`} {...settings.form} className="space-y-3 pt-2">
        <Field inline label="Foco, em minutos" name="focus" type="number" inputMode="numeric" min={1} max={120} defaultValue={minutes.focus} required />
        <Field inline label="Pausa, em minutos" name="rest" type="number" inputMode="numeric" min={1} max={60} defaultValue={minutes.rest} required />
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
