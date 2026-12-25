import { PomodoroWatcher } from "./pomodoro-watcher";
import { loadPomodoroWatch } from "@/lib/timer/load";

export async function PomodoroAlerts() {
  const watch = await loadPomodoroWatch();
  return watch ? <PomodoroWatcher {...watch} /> : null;
}
