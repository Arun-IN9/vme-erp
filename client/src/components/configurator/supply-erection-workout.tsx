// Supply to Site (freight) and Erection workouts for the configurator Rate Analysis step. Both are laid out as the
// same schedule (S.No · Description · Qty · Unit · Rate · Amount) so the columns line up one below the other; the
// totals give the "+ Supply to Site / L" and "+ Including Erection / L" rates.
import type { ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";

import {
  erectionLineAmount,
  erectionTotal,
  recommendedTrucks,
  supplyTotal,
  supplyLineAmount,
  supplyLineQty,
  SUPPLY_UNITS,
  type ErectionLine,
  type ErectionWorkout,
  type SupplyLine,
  type SupplyWorkout,
} from "@/lib/supply-erection-workout";

const inr = (n: number) =>
  Math.round(n).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const perUnit = (total: number, qty: number) => (qty > 0 ? total / qty : 0);

// Spreadsheet-style cells: one border grid, inputs fill their cell, numbers right-aligned in tabular figures.
const cell = "border border-border";
const head = "border border-border px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wide";
const inputBase =
  "h-8 w-full bg-transparent px-2 text-xs outline-none focus:bg-background focus:ring-1 focus:ring-inset focus:ring-primary disabled:cursor-not-allowed disabled:text-muted-foreground";
const numInput = cn(inputBase, "text-right font-mono tabular-nums");
const textInput = inputBase;
const editable = "bg-primary/[0.03]";

/** Fixed column widths shared by both schedules so they align vertically. */
function Cols() {
  return (
    <colgroup>
      <col className="w-12" />
      <col />
      <col className="w-28" />
      <col className="w-24" />
      <col className="w-32" />
      <col className="w-36" />
      <col className="w-10" />
    </colgroup>
  );
}

function AddLineButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-50"
    >
      <Plus className="size-3" /> Add line
    </button>
  );
}

function DeleteLineButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:pointer-events-none disabled:opacity-30"
    >
      <X className="size-3.5" />
    </button>
  );
}

function Sheet({
  title,
  meta,
  enabled,
  onEnabled,
  children,
  total,
  capacityQty,
  unitLabel,
  footerLeft,
}: {
  title: string;
  meta?: ReactNode;
  enabled: boolean;
  onEnabled: (v: boolean) => void;
  children: ReactNode;
  total: number;
  capacityQty: number;
  unitLabel: string;
  footerLeft?: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-md border border-border bg-card">
      <header className="flex items-center justify-between gap-3 border-b border-border bg-muted/50 px-3 py-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
          <h3 className="text-xs font-bold uppercase tracking-wide text-foreground">{title}</h3>
          {meta && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
              {meta}
            </div>
          )}
        </div>
        <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] font-medium text-foreground">
          <input
            type="checkbox"
            className="size-3.5 cursor-pointer accent-primary"
            checked={enabled}
            onChange={(e) => onEnabled(e.target.checked)}
          />
          Include
        </label>
      </header>
      <div className="overflow-x-auto">
        <table
          className={cn(
            "w-full min-w-[640px] table-fixed border-collapse text-xs",
            !enabled && "opacity-60",
          )}
        >
          <Cols />
          <thead className="bg-muted/30 text-muted-foreground">
            <tr>
              <th className={cn(head, "text-center")}>S.No</th>
              <th className={cn(head, "text-left")}>Description</th>
              <th className={cn(head, "text-right")}>Qty</th>
              <th className={cn(head, "text-left")}>Unit</th>
              <th className={cn(head, "text-right")}>Rate (₹)</th>
              <th className={cn(head, "text-right")}>Amount (₹)</th>
              <th className={head} />
            </tr>
          </thead>
          <tbody>{children}</tbody>
          <tfoot className="font-semibold">
            <tr className="bg-muted/30">
              <td className={cn(cell, "px-2 py-1")} colSpan={2}>
                {footerLeft}
              </td>
              <td className={cn(cell, "px-2 py-1.5 text-right")} colSpan={3}>
                Total
              </td>
              <td className={cn(cell, "px-2 py-1.5 text-right font-mono font-bold tabular-nums")}>
                {inr(total)}
              </td>
              <td className={cell} />
            </tr>
            <tr>
              <td className={cn(cell, "px-2 py-1.5 text-right text-muted-foreground")} colSpan={5}>
                Per {unitLabel} ({capacityQty.toLocaleString("en-IN")} {unitLabel})
              </td>
              <td className={cn(cell, "px-2 py-1.5 text-right font-mono font-bold tabular-nums")}>
                {perUnit(total, capacityQty).toFixed(2)}
              </td>
              <td className={cell} />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

export function SupplyErectionWorkout({
  weightT,
  capacityQty,
  unitLabel,
  supply,
  onSupplyChange,
  erection,
  onErectionChange,
}: {
  weightT: number;
  capacityQty: number;
  unitLabel: string;
  supply: SupplyWorkout;
  onSupplyChange: (w: SupplyWorkout) => void;
  erection: ErectionWorkout;
  onErectionChange: (w: ErectionWorkout) => void;
}) {
  const freight = supplyTotal(supply, weightT);
  const erect = erectionTotal(erection);
  const setS = (patch: Partial<SupplyWorkout>) => onSupplyChange({ ...supply, ...patch });
  const setSLine = (id: string, patch: Partial<SupplyLine>) =>
    setS({ lines: supply.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const setLine = (id: string, patch: Partial<ErectionLine>) =>
    onErectionChange({
      ...erection,
      lines: erection.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    });
  const sOff = !supply.enabled;
  const eOff = !erection.enabled;
  const recTrailers = recommendedTrucks(weightT);
  // Amounts are shown even when the sheet is not included, so the figures can be prepared in advance.
  const sCalc: SupplyWorkout = { ...supply, enabled: true };

  return (
    <div className="flex flex-col gap-2">
      {/* ---------------- Supply to Site ---------------- */}
      <Sheet
        title="Supply to Site"
        meta={
          <>
            <span>Shipment weight {weightT.toFixed(2)} MT</span>
            <span className="flex items-center gap-1.5">
              No. of trailers
              <input
                type="number"
                min={1}
                aria-label="Number of trailers"
                disabled={sOff}
                value={supply.trailers}
                onChange={(e) => setS({ trailers: e.target.value })}
                className="h-6 w-14 rounded border border-input bg-background px-1.5 text-right font-mono text-xs tabular-nums text-foreground outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
              />
              {Number(supply.trailers) !== recTrailers && (
                <span>(suggested {recTrailers} at 25 t each)</span>
              )}
            </span>
          </>
        }
        enabled={supply.enabled}
        onEnabled={(v) => setS({ enabled: v })}
        total={freight}
        capacityQty={capacityQty}
        unitLabel={unitLabel}
        footerLeft={
          <AddLineButton
            disabled={sOff}
            onClick={() =>
              setS({
                lines: [
                  ...supply.lines,
                  { id: `s-${Date.now()}`, item: "", qty: "1", unit: "Lot", rate: "0" },
                ],
              })
            }
          />
        }
      >
        {supply.lines.map((line, idx) => {
          const auto =
            String(line.qty ?? "").trim() === "" && (line.unit === "MT" || line.unit === "Trailer");
          const autoQty = supplyLineQty({ ...line, qty: "" }, supply, weightT);
          return (
            <tr key={line.id}>
              <td className={cn(cell, "text-center text-muted-foreground")}>{idx + 1}</td>
              <td className={cn(cell, editable, "p-0")}>
                <input
                  aria-label={`Supply line ${idx + 1} description`}
                  disabled={sOff}
                  value={line.item}
                  onChange={(e) => setSLine(line.id, { item: e.target.value })}
                  className={textInput}
                />
              </td>
              <td className={cn(cell, editable, "p-0")}>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  aria-label={`Supply line ${idx + 1} quantity`}
                  disabled={sOff}
                  value={line.qty}
                  placeholder={
                    line.unit === "MT" || line.unit === "Trailer"
                      ? line.unit === "MT"
                        ? autoQty.toFixed(2)
                        : String(autoQty)
                      : "0"
                  }
                  onChange={(e) => setSLine(line.id, { qty: e.target.value })}
                  className={cn(numInput, auto && "placeholder:text-foreground")}
                />
              </td>
              <td className={cn(cell, editable, "p-0")}>
                <select
                  aria-label={`Supply line ${idx + 1} unit`}
                  disabled={sOff}
                  value={line.unit}
                  onChange={(e) => setSLine(line.id, { unit: e.target.value })}
                  className={cn(textInput, "cursor-pointer")}
                >
                  {[
                    ...SUPPLY_UNITS,
                    ...(SUPPLY_UNITS.includes(line.unit as never) ? [] : [line.unit]),
                  ].map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </td>
              <td className={cn(cell, editable, "p-0")}>
                <input
                  type="number"
                  min={0}
                  aria-label={`Supply line ${idx + 1} rate`}
                  disabled={sOff}
                  value={line.rate}
                  onChange={(e) => setSLine(line.id, { rate: e.target.value })}
                  className={numInput}
                />
              </td>
              <td className={cn(cell, "px-2 text-right font-mono tabular-nums")}>
                {inr(supplyLineAmount(line, sCalc, weightT))}
              </td>
              <td className={cn(cell, "text-center")}>
                <DeleteLineButton
                  label={`Delete supply line ${idx + 1}`}
                  disabled={sOff || supply.lines.length <= 1}
                  onClick={() => setS({ lines: supply.lines.filter((l) => l.id !== line.id) })}
                />
              </td>
            </tr>
          );
        })}
      </Sheet>

      {/* ---------------- Erection ---------------- */}
      <Sheet
        title="Erection"
        enabled={erection.enabled}
        onEnabled={(v) => onErectionChange({ ...erection, enabled: v })}
        total={erect}
        capacityQty={capacityQty}
        unitLabel={unitLabel}
        footerLeft={
          <AddLineButton
            disabled={eOff}
            onClick={() =>
              onErectionChange({
                ...erection,
                lines: [
                  ...erection.lines,
                  { id: `line-${Date.now()}`, item: "", qty: "1", unit: "lot", rate: "0" },
                ],
              })
            }
          />
        }
      >
        {erection.lines.map((line, idx) => (
          <tr key={line.id}>
            <td className={cn(cell, "text-center text-muted-foreground")}>{idx + 1}</td>
            <td className={cn(cell, editable, "p-0")}>
              <input
                aria-label={`Line ${idx + 1} description`}
                disabled={eOff}
                value={line.item}
                onChange={(e) => setLine(line.id, { item: e.target.value })}
                className={textInput}
              />
            </td>
            <td className={cn(cell, editable, "p-0")}>
              <input
                type="number"
                min={0}
                aria-label={`Line ${idx + 1} quantity`}
                disabled={eOff}
                value={line.qty}
                onChange={(e) => setLine(line.id, { qty: e.target.value })}
                className={numInput}
              />
            </td>
            <td className={cn(cell, editable, "p-0")}>
              <input
                aria-label={`Line ${idx + 1} unit`}
                disabled={eOff}
                value={line.unit}
                onChange={(e) => setLine(line.id, { unit: e.target.value })}
                className={textInput}
              />
            </td>
            <td className={cn(cell, editable, "p-0")}>
              <input
                type="number"
                min={0}
                aria-label={`Line ${idx + 1} rate`}
                disabled={eOff}
                value={line.rate}
                onChange={(e) => setLine(line.id, { rate: e.target.value })}
                className={numInput}
              />
            </td>
            <td className={cn(cell, "px-2 text-right font-mono tabular-nums")}>
              {inr(erectionLineAmount(line))}
            </td>
            <td className={cn(cell, "text-center")}>
              <DeleteLineButton
                label={`Delete erection line ${idx + 1}`}
                disabled={eOff || erection.lines.length <= 1}
                onClick={() =>
                  onErectionChange({
                    ...erection,
                    lines: erection.lines.filter((l) => l.id !== line.id),
                  })
                }
              />
            </td>
          </tr>
        ))}
      </Sheet>
    </div>
  );
}
