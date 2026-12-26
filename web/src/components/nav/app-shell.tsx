import { PomodoroWatcher } from "@/components/timer/pomodoro-watcher";
import { loadOpenStrip } from "@/lib/timer/load";
import { AppNav } from "./app-nav";

// A sessão aberta em qualquer tela: a faixa das abas e o aviso do pomodoro.
export async function AppShell() {
  const { session, watch } = await loadOpenStrip();
  return (
    <>
      <AppNav session={session} />
      {watch && <PomodoroWatcher {...watch} />}
    </>
  );
}
