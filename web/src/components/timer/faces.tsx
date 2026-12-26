import { memo } from "react";
import { cn } from "@/lib/cn";
import type { SubjectColor } from "@/lib/subjects/colors";

const HOUR = 60;

// Cronômetro livre: a régua da hora atual, um traço por minuto.
export const MinuteRuler = memo(function MinuteRuler({ minutes, tone }: { minutes: number; tone: SubjectColor }) {
  const current = minutes % HOUR;
  return (
    <svg aria-hidden viewBox="0 0 600 24" preserveAspectRatio="none" className="h-6 w-full">
      {Array.from({ length: HOUR }, (_, minute) => {
        const tall = minute % 5 === 0;
        return (
          <rect
            key={minute}
            x={minute * 10}
            y={tall ? 0 : 8}
            width="3"
            height={tall ? 24 : 16}
            className={minute < current ? tone.shape : minute === current ? "fill-ink" : "fill-line-strong/55"}
          />
        );
      })}
    </svg>
  );
});

// Pomodoro: a volta inteira é o foco e, no fim, a pausa. Também um traço por minuto.
export const PomodoroDial = memo(function PomodoroDial({
  focus,
  rest,
  minutes,
  tone,
}: {
  focus: number;
  rest: number;
  minutes: number;
  tone: SubjectColor;
}) {
  const total = focus + rest;
  return (
    <svg aria-hidden viewBox="0 0 300 300" className="w-full">
      <circle cx="150" cy="150" r="118" className="fill-surface" />
      {Array.from({ length: total }, (_, minute) => {
        const inBreak = minute >= focus;
        const done = minute < minutes;
        return (
          <line
            key={minute}
            x1="150"
            x2="150"
            y1={minute % 5 ? 24 : 18}
            y2="4"
            transform={`rotate(${(minute / total) * 360} 150 150)`}
            strokeWidth={minute <= minutes ? 2.5 : 1.5}
            className={cn(
              minute === minutes ? "stroke-ink" : inBreak ? "stroke-success-text" : done ? tone.stroke : "stroke-line-strong",
              minute > minutes && "opacity-60",
            )}
          />
        );
      })}
    </svg>
  );
});
