import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  Eye,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Sliders,
  Trash2,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  CONFIGURATOR_MIX_GRADES,
  computeConfiguratorGradeMixDetails,
  getConfiguratorSteelRatePerKg,
  resetConfiguratorCostRates,
  saveConfiguratorCostRates,
  useConfiguratorCostRates,
  type ConfiguratorActivityRates,
  type ConfiguratorCostRatesConfig,
} from "@/lib/configurator-cost-rates";

const fmtINR = (val: number, digits = 2) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(val);

type RateSectionTab = "raw" | "mix" | "activity" | "proof";

export function ConfiguratorCostRateTable({
  activeGrade = "M35",
  onAfterSave,
}: {
  activeGrade?: string;
  onAfterSave?: () => void;
}) {
  const savedConfig = useConfiguratorCostRates();
  const [draft, setDraft] = useState<ConfiguratorCostRatesConfig>(() => savedConfig);
  const [previewGrade, setPreviewGrade] = useState<string>(() => activeGrade || "M35");
  const [sectionTab, setSectionTab] = useState<RateSectionTab>("raw");
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setDraft(savedConfig);
    setDirty(false);
  }, [savedConfig]);

  useEffect(() => {
    if (activeGrade) setPreviewGrade(activeGrade);
  }, [activeGrade]);

  const mixSummaryByGrade = useMemo(() => {
    const out: Record<string, { raw: number; rounded: number }> = {};
    CONFIGURATOR_MIX_GRADES.forEach((g) => {
      const res = computeConfiguratorGradeMixDetails(draft, g);
      out[g] = { raw: res.rawTotalRatePerM3, rounded: res.totalRatePerM3 };
    });
    return out;
  }, [draft]);

  const activeGradeMix = useMemo(
    () => computeConfiguratorGradeMixDetails(draft, previewGrade),
    [draft, previewGrade],
  );

  const derivedSteelKgRate = useMemo(() => getConfiguratorSteelRatePerKg(draft), [draft]);

  const updateRawRow = (
    idx: number,
    field: "item" | "unit" | "rate",
    value: string | number,
  ) => {
    setDraft((prev) => ({
      ...prev,
      rawMaterials: prev.rawMaterials.map((row, i) =>
        i === idx ? { ...row, [field]: field === "rate" ? Number(value) || 0 : String(value) } : row,
      ),
    }));
    setDirty(true);
  };

  const addRawRow = () => {
    setDraft((prev) => ({
      ...prev,
      rawMaterials: [
        ...prev.rawMaterials,
        { id: `cfg-rm-${Date.now()}`, item: "New Material", unit: "Tn", rate: 0 },
      ],
    }));
    setDirty(true);
  };

  const deleteRawRow = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      rawMaterials: prev.rawMaterials.filter((r) => r.id !== id),
    }));
    setDirty(true);
  };

  const updateMixCell = (
    rowId: string,
    field: "item" | "unit" | string,
    value: string,
  ) => {
    setDraft((prev) => ({
      ...prev,
      mixProportions: prev.mixProportions.map((row) => {
        if (row.id !== rowId) return row;
        if (field === "item" || field === "unit") {
          return { ...row, [field]: value };
        }
        return {
          ...row,
          grades: {
            ...row.grades,
            [field]: parseFloat(value) || 0,
          },
        };
      }),
    }));
    setDirty(true);
  };

  const addMixRow = () => {
    setDraft((prev) => ({
      ...prev,
      mixProportions: [
        ...prev.mixProportions,
        {
          id: `cfg-dm-${Date.now()}`,
          item: "New Ingredient",
          unit: "Tn",
          grades: Object.fromEntries(CONFIGURATOR_MIX_GRADES.map((g) => [g, 0])),
        },
      ],
    }));
    setDirty(true);
  };

  const deleteMixRow = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      mixProportions: prev.mixProportions.filter((m) => m.id !== id),
    }));
    setDirty(true);
  };

  const updateActivityRate = (key: keyof ConfiguratorActivityRates, value: string) => {
    const num = parseFloat(value);
    setDraft((prev) => ({
      ...prev,
      activityRates: {
        ...prev.activityRates,
        [key]: isNaN(num) ? 0 : num,
      },
    }));
    setDirty(true);
  };

  const handleSave = () => {
    saveConfiguratorCostRates(draft);
    setDirty(false);
    toast.success("Configurator Cost Rate Table saved! Applied to Configurator only.");
    onAfterSave?.();
  };

  const handleReset = () => {
    const fresh = resetConfiguratorCostRates();
    setDraft(fresh);
    setDirty(false);
    toast.info("Configurator Cost Rate Table reset to standard defaults.");
  };

  const activityRateRows: Array<{
    key: keyof ConfiguratorActivityRates;
    group: string;
    label: string;
    unit: string;
    scope: string;
    step: string;
  }> = [
    { key: "steelLabourPerKg", group: "Reinforcement", label: "Steel Labour (Cut, Bend & Tying)", unit: "₹ / kg", scope: "All Precast Elements", step: "0.5" },
    { key: "consumablePerM3", group: "Batching & Yard", label: "Factory Consumables (Tie Wire, Cover Blocks, Release Oil)", unit: "₹ / m³", scope: "All Precast Elements", step: "1" },
    { key: "plantMachineryPerM3", group: "Batching & Yard", label: "Plant Machinery, Batching & Crane Handling", unit: "₹ / m³", scope: "All Precast Elements", step: "1" },
    { key: "overheadsPerM3", group: "Batching & Yard", label: "Factory Overheads, QC & Curing Yard", unit: "₹ / m³", scope: "All Precast Elements", step: "1" },
    { key: "tankMouldCost", group: "Water Tank", label: "Tank Mould Amortisation & Setup (Allocated by m³ Share)", unit: "₹ / Tank Set", scope: "Water Tank", step: "1" },
    { key: "tankPaintingCost", group: "Water Tank", label: "Waterproofing & Exterior Painting (Allocated by m³ Share)", unit: "₹ / Tank Set", scope: "Water Tank", step: "1" },
    { key: "manholeCoverMouldCost", group: "Water Tank", label: "Manhole Cover Mould & Casting Setup (SS-01 Separate Element)", unit: "₹ / Cover", scope: "Manhole Cover (SS-01)", step: "1" },
    { key: "customAutoCadAllowance", group: "AutoCAD Custom", label: "Custom AutoCAD Fabrication / Blockout Allowance", unit: "₹ / Custom Unit", scope: "AutoCAD Replacements", step: "1" },
    { key: "wallColumnFormworkPerM2", group: "Compound Wall", label: "Compound Wall Column Mould & Formwork", unit: "₹ / m²", scope: "Compound Wall", step: "1" },
    { key: "wallFootingFormworkPerM2", group: "Compound Wall", label: "Compound Wall Footing Socket Formwork", unit: "₹ / m²", scope: "Compound Wall", step: "1" },
    { key: "wallPanelFormworkPerM2", group: "Compound Wall", label: "Compound Wall Panel / Coping Casting Bed", unit: "₹ / m²", scope: "Compound Wall", step: "1" },
    { key: "drainTroughFormworkPerM2", group: "Precast Drain", label: "U-Drain Inner & Outer Steel Formwork", unit: "₹ / m²", scope: "Precast Drain", step: "1" },
    { key: "drainCoverFormworkPerM2", group: "Precast Drain", label: "Precast Drain Cover Slab Formwork", unit: "₹ / m²", scope: "Precast Drain", step: "1" },
  ];

  const sectionTabs: Array<{
    id: RateSectionTab;
    label: string;
    badge: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: "raw",
      label: "1. Raw Material Rates",
      badge: `${draft.rawMaterials.length} items · Steel ₹${derivedSteelKgRate.toFixed(0)}/kg`,
      icon: Layers,
    },
    {
      id: "mix",
      label: "2. Concrete Design Mix",
      badge: `${CONFIGURATOR_MIX_GRADES.length} Grades · ${activeGradeMix.grade} ₹${activeGradeMix.totalRatePerM3}/m³`,
      icon: Calculator,
    },
    {
      id: "activity",
      label: "3. Activity, Mould & Overheads",
      badge: `${activityRateRows.length} Heads`,
      icon: Wrench,
    },
    {
      id: "proof",
      label: "4. Grade Mix Proof (₹/m³)",
      badge: `${activeGradeMix.grade} = ₹${activeGradeMix.totalRatePerM3}`,
      icon: Eye,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Header + Action Buttons */}
      <div className="rounded-lg border border-border bg-card p-3.5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div>
            <h3 className="font-mono text-xs sm:text-sm font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
              <Sliders className="size-4 text-primary" />
              Configurator Cost Rate Table &amp; Concrete Design Mix
            </h3>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {dirty ? (
              <span className="rounded bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 font-mono text-[10px] font-bold text-amber-700 dark:text-amber-300">
                Unsaved edits
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="size-3" /> Active in Configurator
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={handleReset}
              className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold border-amber-400/40 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer"
            >
              <RefreshCw className="size-3.5 mr-1" /> Reset Defaults
            </Button>
            <Button
              size="sm"
              onClick={handleSave}
              className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer"
            >
              <Save className="size-3.5 mr-1" /> Save Cost Rates
            </Button>
          </div>
        </div>

        {/* Dedicated 4-Tab Selector Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
          {sectionTabs.map((t) => {
            const Icon = t.icon;
            const active = sectionTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSectionTab(t.id)}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-all cursor-pointer",
                  active
                    ? "bg-primary text-primary-foreground border-primary shadow-xs"
                    : "bg-muted/30 text-foreground border-border hover:bg-muted/60 hover:border-primary/40",
                )}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold truncate">
                    <Icon className="size-3.5 shrink-0" />
                    <span className="truncate">{t.label}</span>
                  </div>
                  <div
                    className={cn(
                      "font-mono text-[10px] truncate mt-0.5",
                      active ? "text-primary-foreground/85" : "text-muted-foreground",
                    )}
                  >
                    {t.badge}
                  </div>
                </div>
                <ArrowRight className={cn("size-3.5 shrink-0 opacity-70", active && "opacity-100")} />
              </button>
            );
          })}
        </div>
      </div>

      {/* VIEW 1: RAW MATERIAL PURCHASE RATES (FULL WIDTH GRID) */}
      {sectionTab === "raw" && (
        <div className="border border-border rounded-lg overflow-hidden bg-card shadow-2xs">
          <div className="px-4 py-3 bg-muted/40 border-b border-border flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-bold text-xs sm:text-sm uppercase text-foreground tracking-wider font-mono flex items-center gap-2">
                <Layers className="size-4 text-primary" /> Raw Material Purchase Rates Grid
              </h4>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSectionTab("mix")}
                className="h-8 text-xs font-semibold cursor-pointer gap-1"
              >
                Next: Design Mix Grid <ArrowRight className="size-3.5" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={addRawRow}
                className="h-8 text-[11px] px-3 font-mono uppercase font-bold cursor-pointer"
              >
                <Plus className="size-3.5 mr-1" /> Add Item
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-muted/50 border-b border-border uppercase tracking-wider font-mono text-[10.5px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 border-r border-border text-center w-14">#</th>
                  <th className="px-3 py-2.5 border-r border-border min-w-[240px]">Material Description</th>
                  <th className="px-3 py-2.5 border-r border-border text-center w-28">Unit</th>
                  <th className="px-3 py-2.5 border-r border-border text-right w-48">Purchase Rate (₹)</th>
                  <th className="px-3 py-2.5 border-r border-border text-right w-48">Per-kg / Effective Rate</th>
                  <th className="px-3 py-2.5 text-center w-16">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-mono">
                {draft.rawMaterials.map((row, idx) => {
                  const isTonUnit = ["tn", "ton", "mt"].includes(row.unit.trim().toLowerCase());
                  const perKgOrUnit = isTonUnit ? `₹${(row.rate / 1000).toFixed(3)} / kg` : `₹${row.rate.toFixed(2)} / ${row.unit}`;
                  return (
                    <tr key={row.id} className="hover:bg-muted/20">
                      <td className="px-3 py-2 border-r border-border text-center text-muted-foreground font-bold">
                        {idx + 1}
                      </td>
                      <td className="p-0 border-r border-border">
                        <Input
                          value={row.item}
                          onChange={(e) => updateRawRow(idx, "item", e.target.value)}
                          className="w-full h-9 px-3 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary font-sans font-semibold bg-transparent"
                        />
                      </td>
                      <td className="p-0 border-r border-border">
                        <Input
                          value={row.unit}
                          onChange={(e) => updateRawRow(idx, "unit", e.target.value)}
                          className="w-full h-9 px-2 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary text-center font-mono text-muted-foreground bg-transparent"
                        />
                      </td>
                      <td className="p-0 border-r border-border bg-emerald-500/5">
                        <Input
                          type="number"
                          min={0}
                          step="any"
                          value={row.rate}
                          onChange={(e) => updateRawRow(idx, "rate", e.target.value)}
                          className="w-full h-9 px-3 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary text-right font-mono font-bold text-emerald-700 dark:text-emerald-300 bg-transparent"
                        />
                      </td>
                      <td className="px-3 py-2 border-r border-border text-right text-[11px] text-muted-foreground">
                        {perKgOrUnit}
                      </td>
                      <td className="p-0 text-center">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => deleteRawRow(row.id)}
                          className="h-8 w-8 text-muted-foreground hover:text-destructive rounded-none mx-auto cursor-pointer"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 2: CONCRETE DESIGN MIX PROPORTIONS MATRIX (FULL WIDTH GRID M30..M80) */}
      {sectionTab === "mix" && (
        <div className="border border-border rounded-lg overflow-hidden bg-card shadow-2xs">
          <div className="px-4 py-3 bg-muted/40 border-b border-border flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-bold text-xs sm:text-sm uppercase text-foreground tracking-wider font-mono flex items-center gap-2">
                <Calculator className="size-4 text-primary" /> Concrete Design Mix Proportions Grid (Qty per m³)
              </h4>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSectionTab("proof")}
                className="h-8 text-xs font-semibold cursor-pointer gap-1"
              >
                <Eye className="size-3.5 text-indigo-600" /> View {previewGrade} Proof
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={addMixRow}
                className="h-8 text-[11px] px-3 font-mono uppercase font-bold cursor-pointer"
              >
                <Plus className="size-3.5 mr-1" /> Add Ingredient
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse font-mono">
              <thead>
                <tr className="bg-amber-100/70 dark:bg-amber-950/40 text-amber-950 dark:text-amber-200 border-b border-amber-200 dark:border-amber-900 uppercase tracking-wider text-[10.5px] font-bold">
                  <th className="px-3 py-2.5 border-r border-border font-sans min-w-[180px]">Raw Material</th>
                  <th className="px-2.5 py-2.5 border-r border-border text-center w-20">Unit</th>
                  {CONFIGURATOR_MIX_GRADES.map((g) => (
                    <th
                      key={g}
                      onClick={() => setPreviewGrade(g)}
                      className={cn(
                        "px-2 py-2.5 border-r border-border text-center min-w-[78px] cursor-pointer transition-colors",
                        previewGrade === g && "bg-primary/15 text-primary underline underline-offset-4",
                      )}
                    >
                      {g}
                    </th>
                  ))}
                  <th className="px-2 py-2.5 text-center w-12">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {draft.mixProportions.map((row) => (
                  <tr key={row.id} className="hover:bg-muted/20">
                    <td className="p-0 border-r border-border">
                      <Input
                        value={row.item}
                        onChange={(e) => updateMixCell(row.id, "item", e.target.value)}
                        className="w-full h-9 px-3 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary bg-transparent font-sans font-semibold"
                      />
                    </td>
                    <td className="p-0 border-r border-border">
                      <Input
                        value={row.unit}
                        onChange={(e) => updateMixCell(row.id, "unit", e.target.value)}
                        className="w-full h-9 px-2 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary bg-transparent text-center text-muted-foreground"
                      />
                    </td>
                    {CONFIGURATOR_MIX_GRADES.map((g) => (
                      <td
                        key={g}
                        className={cn(
                          "p-0 border-r border-border",
                          previewGrade === g && "bg-primary/5",
                        )}
                      >
                        <Input
                          type="number"
                          min={0}
                          step="0.001"
                          value={row.grades[g] ?? 0}
                          onChange={(e) => updateMixCell(row.id, g, e.target.value)}
                          className="w-full h-9 px-1.5 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary bg-transparent text-center font-mono"
                        />
                      </td>
                    ))}
                    <td className="p-0 text-center">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => deleteMixRow(row.id)}
                        className="h-8 w-8 text-muted-foreground hover:text-destructive rounded-none mx-auto cursor-pointer"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-emerald-500/10 border-t-2 border-emerald-500/30 font-mono">
                <tr>
                  <td colSpan={2} className="px-3 py-2.5 font-sans font-bold text-xs text-foreground border-r border-border">
                    Derived Concrete Rate / m³
                  </td>
                  {CONFIGURATOR_MIX_GRADES.map((g) => (
                    <td
                      key={g}
                      onClick={() => {
                        setPreviewGrade(g);
                        setSectionTab("proof");
                      }}
                      title={`Click to open ${g} Mix Proof grid`}
                      className={cn(
                        "px-2 py-2.5 text-center font-bold text-xs text-emerald-700 dark:text-emerald-300 border-r border-border cursor-pointer hover:bg-emerald-500/20",
                        previewGrade === g && "bg-emerald-500/20 underline underline-offset-4",
                      )}
                    >
                      ₹{mixSummaryByGrade[g]?.rounded.toLocaleString("en-IN")}
                    </td>
                  ))}
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 3: FACTORY ACTIVITY, LABOUR, OVERHEADS & MOULD RATES (FULL WIDTH GRID) */}
      {sectionTab === "activity" && (
        <div className="border border-border rounded-lg overflow-hidden bg-card shadow-2xs">
          <div className="px-4 py-3 bg-muted/40 border-b border-border flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-bold text-xs sm:text-sm uppercase text-foreground tracking-wider font-mono flex items-center gap-2">
                <Wrench className="size-4 text-primary" /> Factory Activity, Labour, Overheads &amp; Mould Rates Grid
              </h4>
            </div>
            <span className="rounded border border-border bg-background px-2.5 py-1 font-mono text-[10px] font-semibold text-muted-foreground">
              {activityRateRows.length} Heads
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-muted/50 border-b border-border uppercase tracking-wider font-mono text-[10.5px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 border-r border-border text-center w-12">#</th>
                  <th className="px-3 py-2.5 border-r border-border text-left w-36">Group</th>
                  <th className="px-3 py-2.5 border-r border-border text-left min-w-[280px]">Cost Head / Activity Description</th>
                  <th className="px-3 py-2.5 border-r border-border text-center w-32">Basis Unit</th>
                  <th className="px-3 py-2.5 text-right w-44">Unit Rate (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {activityRateRows.map((row, idx) => (
                  <tr key={row.key} className="hover:bg-muted/20">
                    <td className="px-3 py-2 border-r border-border text-center font-mono text-muted-foreground font-bold">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-2 border-r border-border">
                      <span className="inline-block rounded bg-muted px-2 py-0.5 font-mono text-[10px] font-bold text-foreground">
                        {row.group}
                      </span>
                    </td>
                    <td className="px-3 py-2 border-r border-border font-semibold text-foreground">
                      {row.label}
                    </td>
                    <td className="px-3 py-2 border-r border-border text-center font-mono text-[11px] text-muted-foreground">
                      {row.unit}
                    </td>
                    <td className="p-0 text-right bg-primary/5">
                      <Input
                        type="number"
                        min={0}
                        step={row.step}
                        value={draft.activityRates[row.key]}
                        onChange={(e) => updateActivityRate(row.key, e.target.value)}
                        className="w-full h-9 px-3 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary text-right font-mono font-bold text-primary bg-transparent"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 4: GRADE MIX PROOF GRID (FULL WIDTH INGREDIENT PROOF FOR ANY SELECTED GRADE) */}
      {sectionTab === "proof" && (
        <div className="space-y-4">
          <div className="border border-border rounded-lg overflow-hidden bg-card shadow-2xs">
            <div className="px-4 py-3 bg-muted/40 border-b border-border flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-bold text-xs sm:text-sm uppercase text-foreground tracking-wider font-mono flex items-center gap-2">
                  <Eye className="size-4 text-indigo-600 dark:text-indigo-400" />
                  Grade Mix Cost Grid — {activeGradeMix.grade} (₹{activeGradeMix.totalRatePerM3}/m³)
                </h4>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CONFIGURATOR_MIX_GRADES.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setPreviewGrade(g)}
                    className={cn(
                      "px-2.5 py-1 rounded text-[11px] font-mono font-bold cursor-pointer border transition-colors",
                      activeGradeMix.grade === g
                        ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                        : "bg-card text-muted-foreground border-border hover:text-foreground hover:bg-muted",
                    )}
                  >
                    {g} · ₹{mixSummaryByGrade[g]?.rounded.toLocaleString("en-IN")}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse font-mono">
                <thead className="bg-muted/30 border-b border-border text-[10.5px] uppercase text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5 border-r border-border text-center w-12">#</th>
                    <th className="px-3 py-2.5 border-r border-border text-left font-sans">Raw Ingredient</th>
                    <th className="px-3 py-2.5 border-r border-border text-center w-24">Unit</th>
                    <th className="px-3 py-2.5 border-r border-border text-right w-32">Mix Qty / m³</th>
                    <th className="px-3 py-2.5 border-r border-border text-right w-36">Purchase Rate (₹)</th>
                    <th className="px-3 py-2.5 border-r border-border text-right w-40">Cost / m³ (₹)</th>
                    <th className="px-3 py-2.5 text-right w-28">Cost Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {activeGradeMix.items.map((it, idx) => {
                    const share =
                      activeGradeMix.rawTotalRatePerM3 > 0
                        ? (it.costPerM3 / activeGradeMix.rawTotalRatePerM3) * 100
                        : 0;
                    return (
                      <tr key={it.rawItem} className="hover:bg-muted/20">
                        <td className="px-3 py-2 border-r border-border text-center text-muted-foreground font-bold">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2 border-r border-border font-sans font-semibold text-foreground">
                          {it.rawItem}
                        </td>
                        <td className="px-3 py-2 border-r border-border text-center text-muted-foreground">
                          {it.unit}
                        </td>
                        <td className="px-3 py-2 border-r border-border text-right text-foreground font-semibold">
                          {it.qtyPerM3}
                        </td>
                        <td className="px-3 py-2 border-r border-border text-right text-muted-foreground">
                          {fmtINR(it.purchaseRate, 0)}
                        </td>
                        <td className="px-3 py-2 border-r border-border text-right font-bold text-foreground">
                          {fmtINR(it.costPerM3)}
                        </td>
                        <td className="px-3 py-2 text-right text-muted-foreground">
                          {share.toFixed(1)}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-emerald-500/10 border-t-2 border-emerald-500/30 font-mono">
                  <tr>
                    <td colSpan={5} className="px-3 py-2 border-r border-border text-right font-sans text-xs font-semibold text-foreground">
                      Exact {activeGradeMix.grade} Mix Cost:
                    </td>
                    <td className="px-3 py-2 border-r border-border text-right font-bold text-emerald-700 dark:text-emerald-300">
                      {fmtINR(activeGradeMix.rawTotalRatePerM3)}
                    </td>
                    <td className="px-3 py-2 text-right text-muted-foreground">100%</td>
                  </tr>
                  <tr>
                    <td colSpan={5} className="px-3 py-2.5 border-r border-border text-right font-sans text-xs font-bold text-foreground">
                      Rounded {activeGradeMix.grade} Rate / m³:
                    </td>
                    <td className="px-3 py-2.5 border-r border-border text-right text-sm font-black text-primary">
                      {fmtINR(activeGradeMix.totalRatePerM3, 0)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold text-primary">₹/m³</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* All Grades Summary Strip Grid */}
          <div className="border border-border rounded-lg overflow-hidden bg-card">
            <div className="px-4 py-2 bg-muted/30 border-b border-border font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              All Concrete Grades Summary Grid (₹ / m³)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 divide-x divide-y divide-border font-mono">
              {CONFIGURATOR_MIX_GRADES.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setPreviewGrade(g)}
                  className={cn(
                    "p-2.5 text-center transition-colors cursor-pointer",
                    activeGradeMix.grade === g
                      ? "bg-primary/10 text-primary"
                      : "hover:bg-muted/40",
                  )}
                >
                  <div className="text-[10px] font-bold uppercase text-muted-foreground">{g}</div>
                  <div className="text-sm font-black text-foreground mt-0.5">
                    ₹{mixSummaryByGrade[g]?.rounded.toLocaleString("en-IN")}
                  </div>
                  <div className="text-[9.5px] text-muted-foreground">
                    Exact ₹{mixSummaryByGrade[g]?.raw.toFixed(2)}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
