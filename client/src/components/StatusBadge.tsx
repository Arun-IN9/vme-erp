import { cn } from "@/lib/utils";
import { statusColors } from "@/lib/mock";

export function StatusBadge({ status, className, dot = false }: { status: string; className?: string; dot?: boolean }) {
  const colorClass = statusColors[status] ?? "bg-muted text-muted-foreground border-border";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider mono shadow-sm whitespace-nowrap shrink-0",
        colorClass,
        className,
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current shadow-[0_0_6px_currentColor] shrink-0" />}
      <span className="whitespace-nowrap">{status}</span>
    </span>
  );
}