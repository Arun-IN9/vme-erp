// Supply to Site (freight) and Erection workouts: types, defaults and totals. Used by the configurator Rate
// Analysis grids (components/configurator/supply-erection-workout.tsx); the saved workouts travel with the rate
// analysis to the quotation page.

/** Supply to Site line units. MT and Trailer quantities follow the shipment when left blank. */
export const SUPPLY_UNITS = ["MT", "Trailer", "Trip", "Lot", "Nos"] as const;

export interface SupplyLine {
  id: string;
  item: string;
  /** "" = automatic (MT → chargeable shipment weight, Trailer → number of trailers). */
  qty: string;
  unit: string;
  rate: string;
}

export interface SupplyWorkout {
  enabled: boolean;
  trailers: string;
  lines: SupplyLine[];
  notes: string;
}

export interface ErectionLine {
  id: string;
  item: string;
  qty: string;
  unit: string;
  rate: string;
}

export interface ErectionWorkout {
  enabled: boolean;
  lines: ErectionLine[];
}

/** Trailers needed for a shipment, 25 t payload each (same rule as the quotation page). */
export const recommendedTrucks = (weightT: number) =>
  Math.max(1, Math.ceil((Number(weightT) || 0) / 25));

export const defaultSupplyWorkout = (weightT: number): SupplyWorkout => ({
  enabled: false, // ticked by the user when supply is part of the quote
  trailers: String(recommendedTrucks(weightT)),
  lines: [
    { id: "freight", item: "Transportation – tonnage basis", qty: "", unit: "MT", rate: "0" },
  ],
  notes: "",
});

export const defaultErectionWorkout = (): ErectionWorkout => ({
  enabled: false, // ticked by the user when erection is part of the quote
  lines: [
    {
      id: "crane",
      item: "Crane Hire (Mobile Crane / Hydra)",
      qty: "1",
      unit: "shift",
      rate: "20000",
    },
    { id: "workers", item: "Manpower & Riggers", qty: "1", unit: "workers", rate: "12000" },
    {
      id: "incidental",
      item: "Other Incidental Charges (Bedding, Sealant, Testing)",
      qty: "1",
      unit: "lot",
      rate: "8000",
    },
  ],
});

const num = (v: string | number | undefined) => Math.max(0, parseFloat(String(v ?? "")) || 0);

/** Number of trailers entered (at least 1). */
export const trailerCount = (w: SupplyWorkout) => Math.max(1, Math.round(num(w.trailers)) || 1);

/** Quantity of a supply line: the entered figure, or automatic for MT / Trailer lines left blank. */
export function supplyLineQty(l: SupplyLine, w: SupplyWorkout, weightT: number): number {
  if (String(l.qty ?? "").trim() !== "") return num(l.qty);
  if (l.unit === "MT") return Math.max(0, Number(weightT) || 0);
  if (l.unit === "Trailer") return trailerCount(w);
  return 0;
}

export const supplyLineAmount = (l: SupplyLine, w: SupplyWorkout, weightT: number) =>
  Math.round(supplyLineQty(l, w, weightT) * num(l.rate));

/** Freight total, ₹ (0 when Supply to Site is not included). */
export function supplyTotal(w: SupplyWorkout, weightT: number): number {
  if (!w.enabled) return 0;
  return w.lines.reduce((t, l) => t + supplyLineAmount(l, w, weightT), 0);
}

export const erectionLineAmount = (l: ErectionLine) => Math.round(num(l.qty) * num(l.rate));

/** Erection total, ₹ (0 when Erection is not included). */
export function erectionTotal(w: ErectionWorkout): number {
  if (!w.enabled) return 0;
  return w.lines.reduce((s, l) => s + erectionLineAmount(l), 0);
}

/** Restore a saved workout, falling back to the defaults for anything missing or malformed. */
export function restoreSupplyWorkout(saved: unknown, weightT: number): SupplyWorkout {
  const d = defaultSupplyWorkout(weightT);
  if (!saved || typeof saved !== "object") return d;
  const s = saved as Record<string, unknown>;
  const str = (v: unknown, fb = "") => (v !== undefined && v !== null ? String(v) : fb);
  let lines: SupplyLine[] = Array.isArray(s.lines)
    ? (s.lines as unknown[])
        .filter((l): l is Record<string, unknown> => !!l && typeof l === "object")
        .map((l, k) => ({
          id: str(l.id, `s-${k}`) || `s-${k}`,
          item: str(l.item),
          qty: str(l.qty),
          unit: str(l.unit, "Lot"),
          rate: str(l.rate, "0"),
        }))
    : [];
  // Earlier single-row workouts (tonnage / per truck basis) become one line.
  if (!lines.length && (s.mode === "FLAT_TRIP" || s.mode === "PER_TONNE")) {
    lines =
      s.mode === "FLAT_TRIP"
        ? [
            {
              id: "freight",
              item: "Transportation – per trailer",
              qty: "",
              unit: "Trailer",
              rate: str(s.flatPerTruck, "0"),
            },
          ]
        : [
            {
              id: "freight",
              item: "Transportation – tonnage basis",
              qty: str(s.tonnage),
              unit: "MT",
              rate: str(s.ratePerTonne, "0"),
            },
          ];
  }
  return {
    enabled: typeof s.enabled === "boolean" ? s.enabled : d.enabled,
    trailers: str(s.trailers ?? s.trucks, d.trailers),
    lines: lines.length ? lines : d.lines,
    notes: typeof s.notes === "string" ? s.notes : "",
  };
}

export function restoreErectionWorkout(saved: unknown): ErectionWorkout {
  const d = defaultErectionWorkout();
  if (!saved || typeof saved !== "object") return d;
  const s = saved as Partial<ErectionWorkout>;
  const lines = Array.isArray(s.lines)
    ? s.lines
        .filter((l): l is ErectionLine => !!l && typeof l === "object")
        .map((l, k) => ({
          id: String(l.id || `line-${k}`),
          item: String(l.item ?? ""),
          qty: String(l.qty ?? "0"),
          unit: String(l.unit ?? ""),
          rate: String(l.rate ?? "0"),
        }))
    : d.lines;
  return {
    enabled: typeof s.enabled === "boolean" ? s.enabled : d.enabled,
    lines: lines.length ? lines : d.lines,
  };
}

/**
 * Client preference set in the Configurator: when true, supply to site and erection are built into the rate per
 * litre, and the quotation shows no separate transportation / erection charges (scope of work still lists them).
 */
export function isRatesAllInclusive(ra: unknown): boolean {
  return !!(
    ra &&
    typeof ra === "object" &&
    (ra as { ratesAllInclusive?: unknown }).ratesAllInclusive === true
  );
}

/** One-line note printed with the tank line when the rate per litre is all-inclusive. */
export function allInclusiveRateNote(includesSupply: boolean, includesErection: boolean): string {
  if (includesSupply && includesErection)
    return "Rate inclusive of transportation to site & erection";
  if (includesSupply) return "Rate inclusive of transportation to site";
  if (includesErection) return "Rate inclusive of erection at site";
  return "";
}

/** Short freight basis for quotation lines, e.g. "1 trailer · 21.60 MT @ ₹1,200/MT". */
export function supplyBasisLabel(saved: unknown, weightT: number): string {
  if (!saved || typeof saved !== "object") return "";
  const w = restoreSupplyWorkout(saved, weightT);
  const priced = w.lines.filter((l) => num(l.rate) > 0);
  const main = priced[0] ?? w.lines[0];
  if (!main) return "";
  const qty = supplyLineQty(main, w, weightT);
  const rs = `₹${Math.round(num(main.rate)).toLocaleString("en-IN")}`;
  const n = trailerCount(w);
  const more = priced.length > 1 ? ` + ${priced.length - 1} more` : "";
  return `${n} trailer${n > 1 ? "s" : ""} · ${main.unit === "MT" ? qty.toFixed(2) : qty} ${main.unit} @ ${rs}/${main.unit}${more}`;
}
