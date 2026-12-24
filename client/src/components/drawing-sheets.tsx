import { useEffect, useState } from "react";
import { CollapseButton, Rail, usePanel } from "@/components/collapsible";
import { useIssueHistory } from "@/components/cloud-configs";
import { DrawingView } from "@/components/model-view";
import { PW01MouldDrawing } from "@/components/drawings/PW01MouldDrawing";
import { PW01ReinfDrawing } from "@/components/drawings/PW01ReinfDrawing";
import { wallSvg } from "@/lib/tank-wall-mould";
import { loadPtBigData, ptBigReady } from "@/lib/tank-pt-big";
import {
  isCustomizedTank,
  findTankModelDrawings,
  findOfficialDrawingForSheet,
} from "@/lib/products/tank-drawings-registry";
import { cn } from "@/lib/utils";
import type { Run } from "@/lib/engine";
import { SHAPES, type ShapeCode } from "@/lib/shapes";
import { Download, ExternalLink, FileCode, FileText, Printer, Sparkles, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  derivedScheduleNote,
  generalNotes,
  scheduleRows,
  sheetSet,
  sheetViews,
  shapesUsed,
  summaryRows,
  viewScale,
  sheetsPdf,
  sheetsDxf,
  sheetPrimitives,
  type Revision,
  type Sheet,
  type TitleBlock,
} from "@/lib/sheets";

const n0 = (v: number) => Math.round(v).toLocaleString("en-IN");

/** Shape image as in the schedule legend, with the dimension letters the shape uses. */
export function ShapeSketch({ shape, className }: { shape: string; className?: string }) {
  let def = SHAPES[shape as ShapeCode];
  if (!def) {
    const s = shape.toLowerCase();
    if (s.includes("rect")) def = SHAPES["M_T2"];
    else if (s.includes("l-bar") || s.includes("l bar")) def = SHAPES["M_17A"];
    else if (s.includes("u-bar") || s.includes("u bar") || s.includes("hook")) def = SHAPES["M_17"];
    else if (s.includes("kink")) def = SHAPES["Shape 12"];
    else if (s.includes("straight")) def = SHAPES["M_00"];
  }
  if (!def) return <span className="text-[9px] text-muted-foreground">{shape}</span>;
  const { pts, hook, labels } = def.sketch;
  return <svg viewBox="-8 -12 118 90" className={cn("h-10 w-16", className)} role="img" aria-label={`${shape} shape`}>
    <polyline points={pts.map(p => p.join(",")).join(" ")} fill="none" stroke="var(--foreground)" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
    {hook && [0, 2].map(i => <line key={i} x1={hook[i]![0]} y1={hook[i]![1]} x2={hook[i + 1]![0]} y2={hook[i + 1]![1]} stroke="var(--foreground)" strokeWidth={3} strokeLinecap="round" />)}
    {labels.filter(([d]) => def.dims.includes(d)).map(([d, x, y]) => <text key={d} x={x} y={y} fontSize={13} textAnchor="middle" dominantBaseline="middle" fill="var(--primary)" fontFamily="sans-serif">{d}</text>)}
  </svg>;
}

function TitleStrip({ sheet, t, r, revisions, index, count }: { sheet: Sheet; t: TitleBlock; r: Run; revisions: Revision[]; index: number; count: number }) {
  const lines = (s: string) => s.split("\n").map((l, k) => <span key={k} className="block">{l}</span>);
  return <aside className="flex min-h-0 flex-col border-l border-foreground/60 text-[8px] leading-tight">
    <div className="border-b border-foreground/40 p-1.5"><b className="underline">PROJECT -:</b><div className="mt-0.5 pl-2">{t.project}</div></div>
    <div className="flex-1 border-b border-foreground/40 p-1.5"><b className="underline">GENERAL NOTES:</b><ol className="mt-0.5 list-decimal space-y-0.5 pl-4">{generalNotes(r).map(n => <li key={n}>{n}</li>)}</ol></div>
    <div className="border-b border-foreground/40 p-1.5"><b className="underline">CONTRACTOR -:</b><div className="mt-0.5 pl-2"><b>{t.contractor}</b>{lines(t.contractorAddress)}</div></div>
    <div className="border-b border-foreground/40 p-1.5"><b className="underline">STRUCTURAL CONSULTANT -:</b><div className="mt-0.5 pl-2"><b>{t.consultant}</b>{lines(t.consultantAddress)}</div></div>
    <table className="w-full border-b border-foreground/40 font-mono text-[7px]"><tbody>
      {revisions.slice(-5).map(v => <tr key={v.rev + v.date + v.description} className="border-b border-foreground/20"><td className="px-1">{v.rev}</td><td>{v.date}</td><td>{v.description}</td><td>{v.chkd}</td><td>{v.appd}</td></tr>)}
      <tr className="font-semibold"><td className="px-1">Rev</td><td>Date</td><td>Description</td><td>Chkd</td><td>Appd.</td></tr>
    </tbody></table>
    <div className="border-b border-foreground/40 py-0.5 text-center font-semibold">REVISION SCHEDULE</div>
    <div className="border-b border-foreground/40 p-1.5"><b className="underline">DRAWING TITLE -:</b><div className="mt-0.5 pl-2 text-[9px] font-bold">{sheet.title}</div></div>
    <div className="grid grid-cols-2 font-mono text-[7px] [&>span]:border-b [&>span]:border-foreground/30 [&>span]:px-1 [&>span]:py-0.5">
      <span>JOB NO : {t.job}</span><span className="border-l">DRAWN BY:- {t.drawn}</span>
      <span>ELEMENT NO : {sheet.element ?? ""}</span><span className="border-l">SHEET SIZE:- {t.sheetSize}</span>
      <span>SHEET NO : {sheet.number}</span><span className="border-l">REV.NO:- {t.rev}</span>
      <span>SCALE : {sheet.kind === "S" ? "" : `1 : ${viewScale(sheet, r)}`}</span><span className="border-l">LEVEL : {t.level}</span>
    </div>
    <div className="px-1 py-0.5 text-right text-[7px] text-muted-foreground">Sheet {index + 1} of {count}</div>
  </aside>;
}

function Schedule({ sheet }: { sheet: Sheet }) {
  const rows = scheduleRows(sheet.bars), sum = summaryRows(sheet.bars), el = sheet.element ?? "";
  const td = "border border-foreground/40 px-0.5 py-0.5 text-center";
  return <div className="grid h-full grid-cols-[minmax(0,1fr)_150px] gap-3 text-[8px]">
    <div className="flex min-w-0 flex-col justify-between gap-3">
      <table className="ml-auto w-64 border-collapse"><caption className="pb-1 text-[10px]">Summary schedule for {el}</caption>
        <thead><tr>{["Bar Diameter", "Total Bar Length", "Weight"].map(h => <th key={h} className={td}>{h}</th>)}</tr></thead>
        <tbody>{sum.map(s => <tr key={s.dia}><td className={td}>{s.dia} mm</td><td className={td}>{n0(s.total)} mm</td><td className={td}>{s.weight.toFixed(2)} kg</td></tr>)}
          <tr><td /><td className="text-center">{n0(sum.reduce((a, b) => a + b.total, 0))} mm</td><td className="text-center">{sum.reduce((a, b) => a + b.weight, 0).toFixed(2)} kg</td></tr></tbody>
      </table>
      <div><table className="w-full border-collapse text-[7px]"><caption className="pb-1 text-[10px]">Rebar schedule for {el}</caption>
        <thead><tr>{["Schedule Mark", "Bar Diameter", "Shape", "A", "B", "C", "D", "E", "Bar Length", "Total Bar Length", "Quantity", "weight"].map(h => <th key={h} className={td}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((rw, ri) => <tr key={`${rw.mark}-${ri}`}><td className={td}>{rw.mark}</td><td className={td}>{rw.dia} mm</td><td className={td}>{rw.shape}</td>{rw.dims.map((d, k) => <td key={k} className={td}>{d} mm</td>)}<td className={td}>{rw.length} mm</td><td className={td}>{n0(rw.total)} mm</td><td className={td}>{rw.qty}</td><td className={td}>{rw.weight.toFixed(2)} kg</td></tr>)}
          <tr><td colSpan={9} /><td className="text-center">{n0(rows.reduce((a, b) => a + b.total, 0))} mm</td><td className="text-center">{rows.reduce((a, b) => a + b.qty, 0)}</td><td className="text-center">{rows.reduce((a, b) => a + b.weight, 0).toFixed(2)} kg</td></tr></tbody>
      </table>{sheet.copies > 1 && <p className="mt-1 text-muted-foreground">Typical schedule: {sheet.copies} no. {el} — quantities are per element.</p>}
        {derivedScheduleNote(sheet.bars) && <p className="mt-1 font-semibold text-amber-700 dark:text-amber-400">{derivedScheduleNote(sheet.bars)}</p>}</div>
    </div>
    <table className="h-fit w-full border-collapse"><thead><tr><th className={td}>Rebar Shape</th><th className={td}>Shape Image</th></tr></thead>
      <tbody>{shapesUsed(sheet.bars).map(s => <tr key={s}><td className={td}>{s}</td><td className={td}><ShapeSketch shape={s} className="mx-auto h-12 w-20" /></td></tr>)}</tbody></table>
  </div>;
}

function MouldTables({ sheet }: { sheet: Sheet }) {
  const el = sheet.element ?? "", td = "border border-foreground/40 px-1 py-0.5 text-center", v = sheet.volume ?? 0, typical = sheet.typical ?? [el];
  const T = ({ title, heads, rows }: { title: string; heads: string[]; rows: (string | number)[][] }) => <table className="border-collapse text-[7px]"><caption className="pb-0.5 text-[8px] font-semibold">{title}</caption>
    <thead><tr>{heads.map(h => <th key={h} className={td}>{h}</th>)}</tr></thead><tbody>{rows.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j} className={td}>{c}</td>)}</tr>)}</tbody></table>;
  return <div className="mt-2 flex flex-wrap items-start gap-4">
    <T title={`Insert Schedule For ${el}`} heads={["Ref,No", "Type", "Count"]} rows={(sheet.inserts ?? []).map(([a, b, c]) => [a, b, c])} />
    <T title={`Weight Schedule For ${el}`} heads={["Dwg,No", "Volume", "Weight"]} rows={[[el, `${v.toFixed(2)} m³`, `${(v * 2500).toFixed(2)} kg`]]} />
    <T title={`Typical Schedule For ${el}`} heads={["Dwg,No", "Mark", "Count"]} rows={[...typical.map(m => [el, m, 1]), ["", "", typical.length]]} />
  </div>;
}

function ReinfLegend({ sheet }: { sheet: Sheet }) {
  const el = sheet.element ?? "";
  const td = "border border-foreground/40 px-1 py-0.5 text-center text-[7px]";
  const th = "border border-foreground/40 px-1 py-0.5 text-center text-[7.5px] font-bold bg-muted/40";
  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex items-center justify-between font-mono text-[8px]">
        <span className="font-bold">REINFORCEMENT PLACEMENT SCHEDULE — {el}</span>
        <span className="text-muted-foreground">Concrete M35 · Steel Fe500D · Clear Cover: 40mm Outer / 25mm Inner</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={th}>Mark</th>
              <th className={th}>Shape</th>
              <th className={th}>Bar Size</th>
              <th className={th}>Cut Length</th>
              <th className={th}>Qty / Element</th>
              <th className={th}>Shape Sketch</th>
              <th className={th}>Placement Zone & Notes</th>
            </tr>
          </thead>
          <tbody>
            {sheet.bars.map(b => (
              <tr key={b.mark} className="hover:bg-muted/20">
                <td className={cn(td, "font-bold font-mono text-[8px] text-primary")}>{b.mark}</td>
                <td className={cn(td, "font-mono")}>{b.shape}</td>
                <td className={cn(td, "font-semibold")}>T{b.dia}</td>
                <td className={td}>{b.length} mm</td>
                <td className={cn(td, "font-bold font-mono")}>{b.count}</td>
                <td className={cn(td, "p-0.5")}>
                  <ShapeSketch shape={b.shape} className="mx-auto h-7 w-12" />
                </td>
                <td className={cn(td, "text-left text-[6.5px] px-2 text-muted-foreground")}>
                  {b.shape === "Shape 10" ? "Corner Step Corbel Cranked Bar (Shear & Stressing Tie)" :
                   b.shape === "Shape 1" ? "PT Anchor Pocket Bursting Trimmer (Anchorage Zone)" :
                   b.shape === "Shape 12" ? "Manhole Corner 60° Bent-Up Crack Control Bar" :
                   b.shape === "M_T1" ? "Top Corbel Closed Confinement Link (135° Hooks)" :
                   b.shape === "M_T2" ? "Manhole Opening Trimmer Closed Link" :
                   b.shape === "M_17A" ? "Vertical Starter Dowel into Foundation (Ld = 500mm)" :
                   b.shape === "M_17" ? "Top Rim / Panel Edge / Slab Toe Perimeter U-Bar" :
                   b.dia >= 12 ? "Main Trimmer / Flexural Reinforcement" :
                   "Main Wall / Slab Mesh Reinforcement"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between text-[6.5px] text-muted-foreground pt-0.5 border-t border-foreground/20">
        <span>1. ALL LAPS & ANCHORAGES Ld = 50φ MIN. UNLESS NOTED</span>
        <span>2. TIES & LINKS REQUIRE 135° SEISMIC HOOKS (10φ EXTENSION)</span>
        <span>3. SECURELY TIE ALL INTERSECTIONS WITH 16G BINDING WIRE</span>
      </div>
    </div>
  );
}

function Views({ sheet, r }: { sheet: Sheet; r: Run }) {
  const scale = viewScale(sheet, r), ga = sheet.kind === "GA";
  // Slabs (thin in z) read best as a large plan with elevation and section underneath, like the cover slab drawing.
  const ext = Math.max(...sheet.boxes.map(b => Math.max(b.x + b.w, b.y + b.d))) - Math.min(...sheet.boxes.map(b => Math.min(b.x, b.y)));
  const flat = sheet.boxes.length > 0 && Math.max(...sheet.boxes.map(b => b.h)) < 0.12 * ext;
  return <div className="flex h-full flex-col">
    <div className={cn("grid min-h-0 flex-1 gap-3", ga || sheet.kind === "M" ? "grid-cols-2 grid-rows-2" : flat ? "grid-cols-2 grid-rows-[3fr_1fr]" : "grid-cols-3")}>{sheetViews(sheet, r).map(({ view, label, boxes, rods, grids, tags, rows }, k) => <div key={label} className={cn("flex min-h-0 flex-col", !ga && sheet.kind !== "M" && flat && k === 0 && "col-span-2", ga && k === 1 && "order-3", ga && k === 2 && "order-2")}>
      <div className="min-h-0 flex-1"><DrawingView boxes={boxes} rods={rods} view={view} title="" chain={view !== "ISO"} fill grids={grids} tags={tags} rows={rows} /></div>
      <div className="mt-1 flex items-center justify-center gap-1.5 text-[9px]"><span className="grid size-4 place-items-center rounded-full border border-foreground/60 text-[8px]">{k + 1}</span><span><b className="block border-b border-foreground/60">{label}{sheet.kind === "R" && !label.includes("B-B") ? " REINF" : ""}</b>1 : {scale}</span></div>
    </div>)}</div>
    {sheet.kind === "M" && <MouldTables sheet={sheet} />}
    {sheet.kind === "R" && <ReinfLegend sheet={sheet} />}
  </div>;
}

export function DrawingSheets({
  r,
  title,
  setTitle,
  editable,
  configId,
  status,
  productKey,
  hideTitleBlock,
}: {
  r: Run;
  title: TitleBlock;
  setTitle: React.Dispatch<React.SetStateAction<TitleBlock>>;
  editable: boolean;
  configId?: string | undefined;
  status: string;
  productKey?: string;
  hideTitleBlock?: boolean;
}) {
  // the above-30 KL sheets replay the client's 45 / 50 KL drawings, loaded as a separate chunk: redraw once it arrives
  const [, setBigData] = useState(ptBigReady());
  useEffect(() => { if (!ptBigReady()) void loadPtBigData().then(() => setBigData(true)); }, []);
  const sheets = sheetSet(r, title);
  const [index, setIndex] = useState(0);
  const [panelOpen, togglePanel] = usePanel("precast:sheets");
  const [cadViewOverride, setCadViewOverride] = useState<Record<string, boolean>>({});
  const sheet = sheets[Math.min(index, sheets.length - 1)]!;
  const issues = useIssueHistory(configId);
  const revisions: Revision[] = [...issues.map(v => ({ ...v, chkd: title.checked, appd: title.approved })), ...(status === "Issued" ? [] : [{ rev: title.rev, date: new Date().toLocaleDateString("en-IN"), description: status.toUpperCase(), chkd: title.checked, appd: title.approved }])];
  const fields: [keyof TitleBlock, string, boolean?][] = [["project", "Project"], ["title", "Drawing title"], ["contractor", "Contractor"], ["contractorAddress", "Contractor address", true], ["consultant", "Structural consultant"], ["consultantAddress", "Consultant address", true], ["job", "Job no."], ["drawn", "Drawn by"], ["checked", "Checked (Chkd)"], ["approved", "Approved (Appd)"], ["sheetSize", "Sheet size"], ["rev", "Revision"], ["level", "Level"]];

  const isPrecastWallMould = sheet.kind === "M" && (sheet.element?.toUpperCase().startsWith("PW-") || sheet.number?.toUpperCase().startsWith("PW-"));
  const isPrecastWallReinf = sheet.kind === "R" && (sheet.element?.toUpperCase().startsWith("PW-") || sheet.number?.toUpperCase().startsWith("PW-"));
  // Generated PT tank sheets (tank-pt-sheets.ts: layout, long / short wall, cover slab, base slab — mould + reinforcement)
  const isGenSheet = !!(sheet as any).gen;
  const isPW01CAD = isGenSheet || isPrecastWallMould || isPrecastWallReinf;

  // Custom Dimensions & Client Drawing Tracking
  const isTank = productKey === "tank" || r?.inputs?.construction !== undefined || r?.inputs?.water !== undefined || (title?.project ? title.project.toLowerCase().includes("tank") : false);
  const isTitleBlockHidden = hideTitleBlock ?? isTank;
  const isCustomTank = isTank && isCustomizedTank(r?.inputs as any);
  const modelDrawings = isTank ? findTankModelDrawings(title?.project, r?.inputs as any) : null;
  const officialDrawing = isTank && !isCustomTank && modelDrawings ? findOfficialDrawingForSheet(sheet.number, modelDrawings, r?.inputs as Record<string, unknown> | undefined) : null;

async function exportSvgAsPdf(svgElement: SVGSVGElement, filename: string) {
  const { jsPDF } = await import("jspdf");
  const serializer = new XMLSerializer();
  let svgString = serializer.serializeToString(svgElement);
  if (!svgString.match(/^<svg[^>]+xmlns="http\:\/\/www\.w3\.org\/2000\/svg"/)) {
    svgString = svgString.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Failed to load SVG as image"));
    img.src = url;
  });

  const canvas = document.createElement("canvas");
  // A3 @ 300 DPI: 4961 x 3508 pixels
  canvas.width = 4961;
  canvas.height = 3508;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not create 2D canvas context");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  URL.revokeObjectURL(url);

  const pdf = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a3",
    compress: true,
  });
  const imgData = canvas.toDataURL("image/jpeg", 0.96);
  pdf.addImage(imgData, "JPEG", 0, 0, 420, 297);
  pdf.save(filename);
}

  const handleExportCurrentPdf = async () => {
    try {
      // 1. If standard tank and official client drawing exists, download client PDF
      if (!isCustomTank && officialDrawing) {
        const a = document.createElement("a");
        a.href = officialDrawing.url;
        a.download = officialDrawing.fileName || `${title.job || "ESP22077"}_${sheet.number.replace(/[^a-zA-Z0-9_-]/g, "_")}_ClientDrawing.pdf`;
        a.target = "_blank";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        toast.success(`Downloaded client drawing: ${officialDrawing.title}`);
        return;
      }

      // 2. If custom tank and CAD sheet, export the system-generated SVG as A3 PDF
      if (isCustomTank && isPW01CAD && !isGenSheet) {
        const svgEl = document.querySelector(`[data-sheet="${sheet.number}"] svg`) as SVGSVGElement | null;
        if (svgEl) {
          await exportSvgAsPdf(svgEl, `${title.job || "ESP22077"}_${sheet.number.replace(/[^a-zA-Z0-9_-]/g, "_")}_CustomCAD.pdf`);
          toast.success(`Exported ${sheet.number} PDF successfully (System Generated CAD)`);
          return;
        }
      }

      // 3. Fallback: generate jsPDF vector from sheetsPdf
      const bytes = sheetsPdf([sheet], title, r, revisions);
      const blob = new Blob([bytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${title.job || "ESP22077"}_${sheet.number.replace(/[^a-zA-Z0-9_-]/g, "_")}_Drawing.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`Exported ${sheet.number} PDF successfully`);
    } catch (err: any) {
      toast.error("Failed to export PDF: " + err.message);
    }
  };

  const handleExportAllPdf = () => {
    try {
      if (!isCustomTank && modelDrawings?.combinedUrl) {
        const a = document.createElement("a");
        a.href = modelDrawings.combinedUrl;
        a.download = `${modelDrawings.tankKey}_Full_Set_Production_Drawings.pdf`;
        a.target = "_blank";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        toast.success(`Downloaded complete client drawings set (${modelDrawings.name})`);
        return;
      }
      const bytes = sheetsPdf(sheets, title, r, revisions);
      const blob = new Blob([bytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${title.job || "ESP22077"}_Full_Set_${sheets.length}_Sheets.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`Exported complete drawing set (${sheets.length} sheets)`);
    } catch (err: any) {
      toast.error("Failed to export full PDF: " + err.message);
    }
  };

  const handleExportDxf = (all = false) => {
    try {
      const targetSheets = all ? sheets : [sheet];
      const dxfContent = sheetsDxf(targetSheets, title, r, revisions);
      const blob = new Blob([dxfContent], { type: "application/dxf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = all
        ? `${title.job || "ESP22077"}_All_${sheets.length}_Sheets.dxf`
        : `${title.job || "ESP22077"}_${sheet.number.replace(/[^a-zA-Z0-9_-]/g, "_")}.dxf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(all ? `Exported all ${sheets.length} sheets DXF` : `Exported ${sheet.number} DXF`);
    } catch (err: any) {
      toast.error("Failed to export DXF: " + err.message);
    }
  };

  return <div className={cn("grid items-start gap-4", panelOpen ? "lg:grid-cols-[1fr_280px]" : "lg:grid-cols-[1fr_44px]")}>
    <div className="space-y-2">
      {/* Top Export Options Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-2 text-xs shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <FileText className="size-4 text-primary" />
          <span className="font-semibold text-foreground">
            Sheet: <span className="font-mono text-primary font-bold">{sheet.number}</span>
          </span>
          <span className="text-[11px] text-muted-foreground hidden sm:inline">
            — {sheet.title} ({index + 1} of {sheets.length})
          </span>
          {isCustomTank ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-amber-300 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
              <Zap className="size-2.5 text-amber-600" />
              Custom Dimensions ({r?.inputs?.length || 6000}×{r?.inputs?.width || 2500}×{r?.inputs?.height || 3000}) · Live System CAD
            </span>
          ) : officialDrawing ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
              ✓ Client Issued Drawing ({modelDrawings?.name})
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2.5 text-xs font-semibold text-red-600 hover:text-red-700 cursor-pointer" onClick={handleExportCurrentPdf}>
            <Download className="size-3.5" />
            Export PDF (Sheet)
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2.5 text-xs font-semibold text-red-600 hover:text-red-700 cursor-pointer" onClick={handleExportAllPdf}>
            <Download className="size-3.5" />
            Export PDF (All {sheets.length})
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2.5 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer" onClick={() => handleExportDxf(false)}>
            <FileCode className="size-3.5" />
            Export DXF
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer" onClick={() => handleExportDxf(true)}>
            DXF (All)
          </Button>
          <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs cursor-pointer" onClick={() => window.print()}>
            <Printer className="size-3.5" />
            Print
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto">
        {!isCustomTank && officialDrawing && !cadViewOverride[sheet.number] ? (
          <div className="relative min-w-[760px] rounded border-2 border-foreground/70 bg-card shadow-sm overflow-hidden" data-sheet={sheet.number}>
            <div className="flex items-center justify-between border-b border-border bg-muted/60 px-3 py-1.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white uppercase tracking-wider">
                  Client Sheet
                </span>
                <span className="font-semibold text-foreground">{sheet.number} · {officialDrawing.title}</span>
                <span className="text-[11px] text-muted-foreground font-mono">({modelDrawings?.name})</span>
              </div>
              <div className="flex items-center gap-1.5">
                {isPW01CAD && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs font-semibold gap-1"
                    onClick={() => setCadViewOverride(p => ({ ...p, [sheet.number]: true }))}
                  >
                    <Sparkles className="size-3 text-primary" />
                    CAD Drawing Engine
                  </Button>
                )}
                <a
                  href={officialDrawing.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded border border-border bg-background px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  <ExternalLink className="size-3 text-primary" />
                  Full Screen
                </a>
                <a
                  href={officialDrawing.url}
                  download={officialDrawing.fileName}
                  className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 dark:bg-red-950/30 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-100"
                >
                  <Download className="size-3" />
                  Download Client PDF
                </a>
              </div>
            </div>
            <div className="relative w-full aspect-[420/297] min-h-[720px] bg-slate-900">
              <iframe
                src={`${officialDrawing.url}#toolbar=1&navpanes=0&scrollbar=1`}
                className="w-full h-full border-none"
                title={`${sheet.number} - ${officialDrawing.title}`}
              />
            </div>
          </div>
        ) : ((isCustomTank || cadViewOverride[sheet.number]) && isPW01CAD) || isGenSheet ? (
          <div className="relative min-w-[760px] border-2 border-foreground/70 bg-card shadow-sm" data-sheet={sheet.number}>
            <div className="flex items-center justify-between border-b border-border bg-muted/60 px-3 py-1.5 text-xs print:hidden">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground uppercase tracking-wider">
                  CAD Drawing Engine
                </span>
                <span className="font-semibold text-foreground">{sheet.number} · {sheet.title}</span>
                <span className="text-[11px] text-muted-foreground font-mono">
                  ({sheet.kind === "GA" ? "Parametric Layout CAD" : sheet.kind === "M" ? "Parametric Mould CAD" : "Parametric Reinforcement CAD"})
                </span>
              </div>
              {officialDrawing && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs font-semibold"
                  onClick={() => setCadViewOverride(p => ({ ...p, [sheet.number]: false }))}
                >
                  Switch to Client PDF
                </Button>
              )}
            </div>
            {isCustomTank || isGenSheet ? (
              // Customized tank: show exactly what the PDF / DXF download contains (same generator,
              // including the customer's openings, trimmers and opening schedule)
              <div
                className="w-full bg-white [&>svg]:h-auto [&>svg]:w-full"
                dangerouslySetInnerHTML={{ __html: wallSvg(...(() => { const g = sheetPrimitives(sheet, title, r, Math.min(index, sheets.length - 1), sheets.length, revisions); return [g.L as any, g.T as any] as const; })()) }}
              />
            ) : isPrecastWallMould ? (
              <PW01MouldDrawing sheet={sheet} title={title} r={r} revisions={revisions} index={index} count={sheets.length} />
            ) : (
              <PW01ReinfDrawing sheet={sheet} title={title} r={r} revisions={revisions} index={index} count={sheets.length} />
            )}
          </div>
        ) : (
          <div className="relative grid aspect-[420/297] min-w-[760px] grid-cols-[minmax(0,1fr)_20%] border-2 border-foreground/70 bg-card shadow-sm" data-sheet={sheet.number}>
            <div className="flex min-h-0 min-w-0 flex-col p-4 pt-10 [&>*]:min-h-0 [&>*]:flex-1">{sheet.kind === "S" ? <Schedule sheet={sheet} /> : <Views sheet={sheet} r={r} />}</div>
            <TitleStrip sheet={sheet} t={title} r={r} revisions={revisions} index={index} count={sheets.length} />
          </div>
        )}
      </div>
    </div>
    {!panelOpen ? <div className="rounded-md border border-border bg-card print:hidden lg:min-h-[560px]"><Rail label={isTitleBlockHidden ? "Sheets" : "Sheets & title block"} side="right" bp="lg" onOpen={togglePanel} /></div> :
    <div className="space-y-4 print:hidden">
      <div className="rounded-md border border-border bg-card p-4"><h3 className="flex items-center justify-between text-xs font-semibold">SHEET SET · {sheets.length} SHEETS<CollapseButton label={isTitleBlockHidden ? "sheets" : "sheets and title block"} side="right" onClick={togglePanel} /></h3>
        <div className="mt-3 max-h-80 space-y-0.5 overflow-y-auto">{sheets.map((s, k) => <button key={s.number} onClick={() => setIndex(k)} className={cn("flex w-full justify-between gap-2 rounded px-2 py-1.5 text-left text-xs", k === index ? "bg-secondary font-semibold" : "hover:bg-accent")}><span className="font-mono">{s.number}</span><span className="truncate text-[10px] text-muted-foreground">{s.kind === "GA" ? "Details" : s.kind === "M" ? "Mould" : s.kind === "R" ? "Reinforcement" : "Bar schedule"}</span></button>)}</div></div>
      {!isTitleBlockHidden && (
        <div className="rounded-md border border-border bg-card p-4">
          <h3 className="text-xs font-semibold">TITLE BLOCK</h3>
          <div className="mt-3 space-y-2.5">
            {fields.map(([key, label, multi]) => (
              <label key={key} className="block">
                <span className="mb-1 block text-[10px] uppercase text-muted-foreground">{label}</span>
                {multi ? (
                  <textarea disabled={!editable} rows={2} value={title[key]} onChange={e => setTitle(p => ({ ...p, [key]: e.target.value }))} className="w-full rounded border border-input bg-background px-2 py-1 font-mono text-xs disabled:opacity-60" />
                ) : (
                  <input disabled={!editable} value={title[key]} onChange={e => setTitle(p => ({ ...p, [key]: e.target.value }))} className="h-8 w-full rounded border border-input bg-background px-2 font-mono text-xs disabled:opacity-60" />
                )}
              </label>
            ))}
          </div>
          <p className="mt-3 text-[10px] text-muted-foreground">Saved with each version. Revision schedule fills from issue history.</p>
        </div>
      )}
    </div>}
  </div>;
}

export { sheetSet };
