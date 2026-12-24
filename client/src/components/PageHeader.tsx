import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Download, FileText, Plus } from "lucide-react";
import type { ReactNode } from "react";

export function PageHeader({
  title,
  subtitle,
  actions,
  className,
  tutorialKey,
  hideTutorial = false,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  className?: string;
  tutorialKey?: string;
  hideTutorial?: boolean;
}) {
  return (
    <div className={cn("border-b border-border bg-card/40", className)}>
      <div className="px-6 py-5 flex items-start justify-between gap-6 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold display text-foreground">{title}</h1>
          {subtitle && <div className="mt-1 text-sm text-muted-foreground">{subtitle}</div>}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {actions}
        </div>
      </div>
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  trend,
  accent,
}: {
  label: string;
  value: string | number | ReactNode;
  hint?: string | ReactNode;
  trend?: string | ReactNode;
  accent?: "primary" | "accent" | "green" | "destructive";
}) {
  const accentClass = {
    primary: "border-l-primary",
    accent: "border-l-accent",
    green: "border-l-[color:var(--status-green)]",
    destructive: "border-l-destructive",
  }[accent ?? "primary"];

  // Determine font size dynamically based on length of the value string to prevent overflow
  let valueClass = "mt-1.5 text-xl sm:text-2xl font-bold text-foreground tracking-tight";
  if (typeof value === 'string') {
    const isRupees = value.includes('₹');
    if (value.length > 14) {
      valueClass = `mt-1.5 text-[11px] sm:text-xs md:text-sm font-bold text-foreground font-mono tracking-tighter leading-tight break-all`;
    } else if (value.length > 10) {
      valueClass = `mt-1.5 text-xs sm:text-sm md:text-base font-bold text-foreground ${isRupees ? 'font-mono' : ''} tracking-tight`;
    } else if (isRupees) {
      valueClass = "mt-1.5 text-sm sm:text-md md:text-lg font-bold text-foreground font-mono tracking-tight";
    }
  }

  return (
    <div className={cn("border border-border border-l-2 bg-card rounded-sm p-3.5 flex flex-col justify-between min-h-[95px] w-full overflow-hidden", accentClass)}>
      <div>
        <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground mono leading-tight">
          {label}
        </div>
        <div className={valueClass}>{value}</div>
      </div>
      {(hint || trend) && (
        <div className="mt-1 flex flex-col gap-0.5">
          {hint && <div className="text-[10px] sm:text-xs text-muted-foreground leading-normal truncate">{hint}</div>}
          {trend && <div className="text-[10px] sm:text-xs text-[color:var(--status-green)] mono leading-normal truncate">{trend}</div>}
        </div>
      )}
    </div>
  );
}