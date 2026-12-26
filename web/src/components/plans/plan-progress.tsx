import { cn } from "@/lib/cn";
import type { Progress } from "@/lib/plans/outline";
import { subjectColor } from "@/lib/subjects/colors";

const WIDTH = 840;
const GAP = 1.4;

// Um traço por item, em grupos por bloco: os concluídos são altos e na cor da matéria.
export function PlanProgress({ progress, color }: { progress: Progress; color: string | null }) {
  const tone = subjectColor(color).shape;
  const unit = WIDTH / (progress.total + GAP * (progress.blocks.length - 1));
  const width = Math.min(3.5, unit * 0.6);
  const ticks = progress.blocks.flatMap((block, b) => {
    const before = progress.blocks.slice(0, b).reduce((sum, { total }) => sum + total + GAP, 0);
    return Array.from({ length: block.total }, (_, i) => ({ key: `${b}-${i}`, x: (before + i) * unit, done: i < block.done }));
  });
  return (
    <div className="space-y-3">
      <p className="flex items-baseline gap-2">
        <span className="text-timer">{progress.done}</span>
        <span className="text-ink-muted">de {progress.total === 1 ? "1 item" : `${progress.total} itens`}</span>
      </p>
      <svg aria-hidden viewBox={`0 0 ${WIDTH} 24`} preserveAspectRatio="none" className="h-6 w-full">
        {ticks.map(({ key, x, done }) => (
          <rect key={key} x={x.toFixed(1)} y={done ? 0 : 12} width={width} height={done ? 24 : 12} className={cn(done ? tone : "fill-line-strong/55")} />
        ))}
      </svg>
      <p className="text-caption text-ink-muted">{progress.summary}</p>
    </div>
  );
}
