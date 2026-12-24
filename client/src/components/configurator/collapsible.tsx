import { useEffect, useState } from "react";
import { PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from "lucide-react";
import { cn } from "@/lib/utils";

/** Open/closed panel state remembered per browser. Read after mount so server and client render the same first frame. */
export function usePanel(key: string, initial = true) {
  const [open, setOpen] = useState(initial);
  useEffect(() => { try { const v = localStorage.getItem(key); if (v !== null) setOpen(v === "1"); } catch { /* storage unavailable */ } }, [key]);
  const toggle = () => setOpen(o => { try { localStorage.setItem(key, o ? "0" : "1"); } catch { /* ignore */ } return !o; });
  return [open, toggle] as const;
}

type Side = "left" | "right";
type Bp = "lg" | "xl";
// Static class strings per breakpoint so Tailwind picks them up.
const rail = { lg: "lg:h-full lg:flex-col lg:py-4", xl: "xl:h-full xl:flex-col xl:py-4" };
const vertical = { lg: "lg:[writing-mode:vertical-rl]", xl: "xl:[writing-mode:vertical-rl]" };

export function CollapseButton({ label, side, onClick }: { label: string; side: Side; onClick: () => void }) {
  const Icon = side === "left" ? PanelLeftClose : PanelRightClose;
  return <button type="button" onClick={onClick} aria-label={`Collapse ${label}`} aria-expanded title={`Collapse ${label}`} className="grid size-7 shrink-0 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"><Icon className="size-4" /></button>;
}

/** What a collapsed panel leaves behind: a thin rail (vertical label at `bp` and up) that reopens it. */
export function Rail({ label, side, bp, onOpen }: { label: string; side: Side; bp: Bp; onOpen: () => void }) {
  const Icon = side === "left" ? PanelLeftOpen : PanelRightOpen;
  return <button type="button" onClick={onOpen} aria-label={`Show ${label}`} aria-expanded={false} title={`Show ${label}`} className={cn("flex min-h-10 w-full items-center justify-center gap-2 py-2 text-xs font-semibold text-muted-foreground hover:bg-accent hover:text-foreground", rail[bp])}>
    <Icon className="size-4" /><span className={vertical[bp]}>{label}</span>
  </button>;
}
