import React, { useState, useMemo, useEffect } from "react";
import { useSearch } from "@tanstack/react-router";
import { toast } from "sonner";
import { 
  Layers, Settings, CircleDot, FileText, Clipboard, 
  Plus, Trash2, Sliders, Layers3, Info, Eye, Percent, 
  HelpCircle, Sparkles, Receipt, Download, FileSpreadsheet,
  Cable, Box, Home, Droplet
} from "lucide-react";
import { TankParameters, BBSItem, BOQQuantities, RateCard, QuotationItem } from "../types";
import { calculateBBS } from "../rebar";
import { calculateBOQ } from "../boq";
import { calculatePricing, DEFAULT_RATE_CARD } from "../pricing";
import { TankViewer } from "./TankViewer";
import { fmtINR } from "@/lib/mock";
import { jsPDF } from "jspdf";
import "jspdf-autotable";

// Presets matching the user's specification image exactly
const MONOLITHIC_PRESETS = [
  { name: "6 KL", length: 2.0, width: 1.5, height: 2.0, wallThickness: 125, baseThickness: 150, roofThickness: 150 },
  { name: "10.5 KL", length: 3.0, width: 1.8, height: 2.0, wallThickness: 125, baseThickness: 150, roofThickness: 150 },
  { name: "12.5 KL", length: 3.0, width: 1.8, height: 2.4, wallThickness: 125, baseThickness: 150, roofThickness: 150 },
  { name: "15 KL", length: 3.0, width: 2.5, height: 2.0, wallThickness: 125, baseThickness: 150, roofThickness: 150 },
  { name: "21 KL", length: 3.5, width: 2.5, height: 2.5, wallThickness: 125, baseThickness: 150, roofThickness: 150 },
];

const PT_PRESETS = [
  { name: "25 KL", length: 3.5, width: 2.5, height: 3.0, wallThickness: 125, baseThickness: 150, roofThickness: 150 },
  { name: "30 KL", length: 4.0, width: 2.5, height: 3.0, wallThickness: 125, baseThickness: 150, roofThickness: 150 },
  { name: "45 KL", length: 6.0, width: 2.5, height: 3.0, wallThickness: 125, baseThickness: 150, roofThickness: 150 },
  { name: "50 KL", length: 6.7, width: 2.5, height: 3.0, wallThickness: 125, baseThickness: 150, roofThickness: 150 },
];

export const TankConfigurator: React.FC = () => {
  const { product } = useSearch({ strict: false }) as { product?: string };

  // Navigation & Category States matching user specification
  const [activeElementType, setActiveElementType] = useState<
    "water_tank" | "drain" | "electrical_duct" | "chamber" | "compound_wall" | "modular_room" | "toilet"
  >((product as any) || "water_tank");

  useEffect(() => {
    if (product) {
      setActiveElementType(product as any);
    }
  }, [product]);

  const [activeTankType, setActiveTankType] = useState<"monolithic" | "pt" | "custom">("pt");
  const [activeCapacityPreset, setActiveCapacityPreset] = useState<string>("50 KL");

  // Core Tank Parameters state (initialized to 50 KL preset)
  const [params, setParams] = useState<TankParameters>({
    capacityLiters: 50250,
    length: 6.7,
    width: 2.5,
    height: 3.0,
    wallThickness: 125,
    baseThickness: 150,
    roofThickness: 150,
    roofType: "flat" as const,
    manholeSize: 600,
    nozzleCount: 0, // No nozzles in 3D, set to 0
    nozzleDiameter: 100,
    concreteCover: 30,
    verticalBarDia: 12,
    verticalBarSpacing: 150,
    hoopBarDia: 10,
    hoopBarSpacing: 200,
    baseMeshDia: 10,
    baseMeshSpacing: 200,
    ringBeamBarDia: 12,
    ringBeamBarCount: 4,
    concreteGrade: "M30" as const,
    steelGrade: "Fe500" as const,
  });

  // UI Tabs States
  const [viewMode, setViewMode] = useState<"solid" | "rebar" | "cutaway">("solid");
  const [activeTab, setActiveTab] = useState<"3d" | "bbs" | "boq" | "pricing">("3d");
  const [rateCard, setRateCard] = useState<RateCard>(DEFAULT_RATE_CARD);
  const [marginPercent, setMarginPercent] = useState<number>(15);
  const [quoteList, setQuoteList] = useState<QuotationItem[]>([]);
  const [customQuoteName, setCustomQuoteName] = useState<string>("VME Parametric Tank");

  // Real-time calculations
  const bbsData = useMemo(() => calculateBBS(params), [params]);
  const boqData = useMemo(() => calculateBOQ(params, bbsData), [params, bbsData]);
  const pricingData = useMemo(() => calculatePricing(params, boqData, rateCard), [params, boqData, rateCard]);

  // Adjust individual parameters (automatically converts strings to numbers)
  const updateParam = (key: keyof TankParameters, value: any) => {
    setParams((prev) => {
      const updated = { ...prev, [key]: value };
      
      // Keep capacity updated: L * W * H * 1000 liters
      if (key === "length" || key === "width" || key === "height") {
        const volumeM3 = updated.length * updated.width * updated.height;
        updated.capacityLiters = Math.round(volumeM3 * 1000);
      }
      
      return updated;
    });
  };

  // Handles text field value modifications (converts meters inputs back to mm for thickness fields)
  const handleTextInput = (key: keyof TankParameters, valStr: string, isMillimeterInMeters = false) => {
    const floatVal = parseFloat(valStr);
    if (!isNaN(floatVal)) {
      if (isMillimeterInMeters) {
        updateParam(key, Math.round(floatVal * 1000));
      } else {
        updateParam(key, floatVal);
      }
    }
  };

  // Click on capacity presets
  const handlePresetClick = (preset: typeof PT_PRESETS[0]) => {
    setActiveCapacityPreset(preset.name);
    setParams((prev) => {
      const volumeM3 = preset.length * preset.width * preset.height;
      return {
        ...prev,
        length: preset.length,
        width: preset.width,
        height: preset.height,
        wallThickness: preset.wallThickness,
        baseThickness: preset.baseThickness,
        roofThickness: preset.roofThickness,
        capacityLiters: Math.round(volumeM3 * 1000),
      };
    });
  };

  const addCurrentToQuotation = () => {
    const quoteItem: QuotationItem = {
      id: Math.random().toString(36).substring(7),
      name: `${customQuoteName} (${(params.capacityLiters / 1000).toFixed(1)} KL)`,
      parameters: { ...params },
      boq: { ...boqData },
      bbs: [...bbsData],
      pricingBreakdown: { ...pricingData },
      marginPercent,
      finalPrice: Math.round(pricingData.totalCost * (1 + marginPercent / 100)),
    };
    setQuoteList((prev) => [...prev, quoteItem]);
  };

  const removeFromQuotation = (id: string) => {
    setQuoteList((prev) => prev.filter((item) => item.id !== id));
  };

  const downloadQuotationPDF = () => {
    const doc = new jsPDF() as any;
    
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(20);
    doc.setTextColor(15, 23, 42);
    doc.text("VME RCC RECTANGULAR TANK QUOTATION", 14, 20);
    
    doc.setFontSize(9);
    doc.setFont("Helvetica", "normal");
    doc.setTextColor(100, 116, 139);
    doc.text(`Estimated on: ${new Date().toLocaleDateString()} | Precast Flow Forge ERP`, 14, 26);
    
    doc.setDrawColor(226, 232, 240);
    doc.line(14, 30, 196, 30);

    doc.setFontSize(13);
    doc.setFont("Helvetica", "bold");
    doc.setTextColor(30, 41, 59);
    doc.text("1. Spec Sheet (Revit Parameter Alignment)", 14, 38);

    const specs = [
      ["Design Capacity", `${(params.capacityLiters / 1000).toFixed(1)} KL (${params.capacityLiters.toLocaleString()} L)`, "Concrete Grade", params.concreteGrade],
      ["Inner Length", `${params.length.toFixed(3)} m`, "Wall Thickness", `${(params.wallThickness / 1000).toFixed(3)} m`],
      ["Inner Width", `${params.width.toFixed(3)} m`, "Base Slab Thickness", `${(params.baseThickness / 1000).toFixed(3)} m`],
      ["Wall Height", `${params.height.toFixed(3)} m`, "Cover Slab Thickness", `${(params.roofThickness / 1000).toFixed(3)} m`],
      ["Steel Grade", params.steelGrade, "Manhole Cutout Opening", `${params.manholeSize} x ${params.manholeSize} mm`],
    ];

    doc.autoTable({
      startY: 42,
      body: specs,
      theme: "plain",
      styles: { fontSize: 8.5, cellPadding: 2 },
      columnStyles: { 0: { fontStyle: "bold" }, 2: { fontStyle: "bold" } },
    });

    doc.setFontSize(13);
    doc.setFont("Helvetica", "bold");
    doc.text("2. Takeoff Quantities (BOQ)", 14, doc.lastAutoTable.finalY + 10);

    const boqRows = [
      ["Concrete Volume", "m3", boqData.concreteVolume.toFixed(2)],
      ["Reinforcement steel weight", "kg", boqData.steelRebarWeight.toLocaleString()],
      ["Formwork Shuttering surface", "m2", boqData.formworkArea.toFixed(2)],
      ["Waterproofing Area (Internal faces)", "m2", boqData.waterproofingArea.toFixed(2)],
      ["Structural Metal Work", "kg", boqData.steelPlateWeight.toFixed(2)],
      ["Pit Excavation Volume", "m3", boqData.excavationVolume.toFixed(2)],
    ];

    doc.autoTable({
      startY: doc.lastAutoTable.finalY + 14,
      head: [["Description", "Unit", "Quantity"]],
      body: boqRows,
      theme: "striped",
      headStyles: { fillColor: [51, 65, 85] },
      styles: { fontSize: 8.5 },
    });

    const finalSum = Math.round(pricingData.totalCost * (1 + marginPercent / 100));

    doc.setFontSize(13);
    doc.setFont("Helvetica", "bold");
    doc.text("3. Commercial Summary", 14, doc.lastAutoTable.finalY + 10);

    const priceRows = [
      ["Concrete Works", fmtINR(pricingData.concreteCost)],
      ["Steel Reinforcement", fmtINR(pricingData.rebarCost)],
      ["Formwork Shuttering", fmtINR(pricingData.formworkCost)],
      ["Waterproofing Coating", fmtINR(pricingData.waterproofingCost)],
      ["Structural Steel Accessories", fmtINR(pricingData.structuralSteelCost)],
      ["Excavation Work", fmtINR(pricingData.excavationCost)],
      ["Site Construction Labour", fmtINR(pricingData.labourCost)],
      ["Subtotal basic cost", fmtINR(pricingData.basicSubtotal - rateCard.transportLumpsum)],
      ["Logistics & Transport", fmtINR(rateCard.transportLumpsum)],
      ["Taxes / GST (18%)", fmtINR(pricingData.gstAmount)],
      ["Total Estimated Cost Price", fmtINR(pricingData.totalCost)],
      [`Final Quotation (with ${marginPercent}% margin)`, fmtINR(finalSum)],
    ];

    doc.autoTable({
      startY: doc.lastAutoTable.finalY + 14,
      body: priceRows,
      theme: "grid",
      styles: { fontSize: 8.5 },
      columnStyles: { 0: { fontStyle: "bold" }, 1: { halign: "right" } },
    });

    doc.save(`VME-Rectangular-Tank-${(params.capacityLiters / 1000).toFixed(1)}KL.pdf`);
  };

  return (
    <div className="flex flex-col gap-6 p-6 bg-slate-950 text-slate-100 min-h-screen w-full">
      {/* 3D Visualizer Hero (Only shown for Water Tank, placed prominently at the top) */}
      {activeElementType === "water_tank" && (
        <div className="w-full bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-2xl flex flex-col gap-4">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <CircleDot className="w-5 h-5 text-sky-400 animate-pulse" />
              <div>
                <h1 className="text-lg font-bold text-white leading-tight uppercase">VME Own Products - Parametric 3D Tank Design</h1>
                <p className="text-xs text-slate-400">Revit-aligned real-time WebGL interactive visualizer</p>
              </div>
            </div>
            
            <div className="flex bg-slate-950 rounded-lg p-0.5 border border-slate-800">
              {[
                { id: "solid", label: "Solid Concrete" },
                { id: "rebar", label: "Rebar Cage" },
                { id: "cutaway", label: "Cutaway View" },
              ].map((mode) => (
                <button
                  key={mode.id}
                  onClick={() => setViewMode(mode.id as any)}
                  className={`px-3 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                    viewMode === mode.id
                      ? "bg-sky-500/10 text-sky-400 border-sky-500"
                      : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>
          
          <div className="h-[480px] w-full rounded-lg overflow-hidden border border-slate-800 bg-slate-950 relative">
            <TankViewer params={params} viewMode={viewMode} />
            <div className="absolute bottom-3 left-3 bg-slate-900/80 border border-slate-800 rounded px-2.5 py-1 text-[10px] text-slate-400 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-sky-400" /> Drag to rotate, scroll to zoom
            </div>
          </div>
        </div>
      )}

      {/* Main Workspace Content Grid */}
      <div className="flex flex-col xl:flex-row gap-6 w-full">
        {/* LEFT COLUMN: Controls Panel (Only shown for Water Tank) */}
        {activeElementType === "water_tank" && (
          <div className="w-full xl:w-[450px] shrink-0 bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-6 shadow-md text-slate-800">

        {/* Section 2: TYPE OF TANK */}
        <div className="flex flex-col gap-2 border-t border-slate-100 pt-4">
          <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Type of Tank</label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: "monolithic", name: "Monolithic Tank" },
              { id: "pt", name: "PT Tank" },
              { id: "custom", name: "Custom PT Tank" },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setActiveTankType(t.id as any);
                  if (t.id === "monolithic") {
                    handlePresetClick(MONOLITHIC_PRESETS[0]);
                  } else if (t.id === "pt") {
                    handlePresetClick(PT_PRESETS[3]);
                  }
                }}
                className={`py-2 px-3 rounded border text-xs font-semibold transition ${
                  activeTankType === t.id
                    ? "border-blue-600 bg-blue-50 text-blue-800"
                    : "border-slate-300 bg-white text-slate-600 hover:text-slate-800"
                }`}
              >
                {t.name}
              </button>
            ))}
          </div>
        </div>

        {/* Section 3: TANK CAPACITY PRESETS */}
        {activeTankType !== "custom" && (
          <div className="flex flex-col gap-2 border-t border-slate-100 pt-4">
            <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Tank Capacity</label>
            <div className="flex flex-wrap gap-2">
              {activeTankType === "monolithic"
                ? MONOLITHIC_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      onClick={() => handlePresetClick(preset)}
                      className={`flex-1 py-1.5 px-4 rounded border text-xs font-semibold text-center transition ${
                        params.capacityLiters === preset.length * preset.width * preset.height * 1000
                          ? "border-blue-600 bg-blue-50 text-blue-800"
                          : "border-slate-300 bg-white text-slate-600 hover:text-slate-800"
                      }`}
                    >
                      {preset.name}
                    </button>
                  ))
                : PT_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      onClick={() => handlePresetClick(preset)}
                      className={`flex-1 py-1.5 px-3 rounded border text-xs font-semibold text-center transition ${
                        params.capacityLiters === preset.length * preset.width * preset.height * 1000
                          ? "border-blue-600 bg-blue-50 text-blue-800"
                          : "border-slate-300 bg-white text-slate-600 hover:text-slate-800"
                      }`}
                    >
                      {preset.name}
                    </button>
                  ))}
            </div>
          </div>
        )}

        {/* Section 4: TANK DIMENSIONS (Text inputs in meters) */}
        <div className="flex flex-col gap-3 border-t border-slate-100 pt-4">
          <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Tank Dimensions (in meters)</label>
          
          <div className="grid grid-cols-3 gap-3">
            {/* Length */}
            <div className="flex flex-col gap-1">
              <span className="text-xs text-slate-500 font-medium">Length</span>
              <input
                type="text"
                value={params.length.toFixed(3)}
                onChange={(e) => handleTextInput("length", e.target.value)}
                disabled={activeTankType !== "custom"}
                className={`border rounded px-3 py-1.5 text-sm text-slate-800 bg-slate-50 border-slate-300 text-center font-mono ${
                  activeTankType !== "custom" ? "opacity-60 cursor-not-allowed" : "focus:outline-none focus:ring-1 focus:ring-blue-500"
                }`}
              />
            </div>

            {/* Width */}
            <div className="flex flex-col gap-1">
              <span className="text-xs text-slate-500 font-medium">Width</span>
              <input
                type="text"
                value={params.width.toFixed(3)}
                onChange={(e) => handleTextInput("width", e.target.value)}
                disabled={activeTankType !== "custom"}
                className={`border rounded px-3 py-1.5 text-sm text-slate-800 bg-slate-50 border-slate-300 text-center font-mono ${
                  activeTankType !== "custom" ? "opacity-60 cursor-not-allowed" : "focus:outline-none focus:ring-1 focus:ring-blue-500"
                }`}
              />
            </div>

            {/* Height */}
            <div className="flex flex-col gap-1">
              <span className="text-xs text-slate-500 font-medium">Height</span>
              <input
                type="text"
                value={params.height.toFixed(3)}
                onChange={(e) => handleTextInput("height", e.target.value)}
                disabled={activeTankType !== "custom"}
                className={`border rounded px-3 py-1.5 text-sm text-slate-800 bg-slate-50 border-slate-300 text-center font-mono ${
                  activeTankType !== "custom" ? "opacity-60 cursor-not-allowed" : "focus:outline-none focus:ring-1 focus:ring-blue-500"
                }`}
              />
            </div>

            {/* Wall Thick */}
            <div className="flex flex-col gap-1">
              <span className="text-xs text-slate-500 font-medium text-nowrap">Wall Thick.</span>
              <input
                type="text"
                value={(params.wallThickness / 1000).toFixed(3)}
                onChange={(e) => handleTextInput("wallThickness", e.target.value, true)}
                disabled={activeTankType !== "custom"}
                className={`border rounded px-3 py-1.5 text-sm text-slate-800 bg-slate-50 border-slate-300 text-center font-mono ${
                  activeTankType !== "custom" ? "opacity-60 cursor-not-allowed" : "focus:outline-none focus:ring-1 focus:ring-blue-500"
                }`}
              />
            </div>

            {/* Base Slab */}
            <div className="flex flex-col gap-1">
              <span className="text-xs text-slate-500 font-medium text-nowrap">Base Slab</span>
              <input
                type="text"
                value={(params.baseThickness / 1000).toFixed(3)}
                onChange={(e) => handleTextInput("baseThickness", e.target.value, true)}
                disabled={activeTankType !== "custom"}
                className={`border rounded px-3 py-1.5 text-sm text-slate-800 bg-slate-50 border-slate-300 text-center font-mono ${
                  activeTankType !== "custom" ? "opacity-60 cursor-not-allowed" : "focus:outline-none focus:ring-1 focus:ring-blue-500"
                }`}
              />
            </div>

            {/* Cover Slab */}
            <div className="flex flex-col gap-1">
              <span className="text-xs text-slate-500 font-medium text-nowrap">Cover Slab</span>
              <input
                type="text"
                value={(params.roofThickness / 1000).toFixed(3)}
                onChange={(e) => handleTextInput("roofThickness", e.target.value, true)}
                disabled={activeTankType !== "custom"}
                className={`border rounded px-3 py-1.5 text-sm text-slate-800 bg-slate-50 border-slate-300 text-center font-mono ${
                  activeTankType !== "custom" ? "opacity-60 cursor-not-allowed" : "focus:outline-none focus:ring-1 focus:ring-blue-500"
                }`}
              />
            </div>
          </div>
        </div>

        {/* Section 5: REBAR SPACING (Sliders for Rebar fine-tuning) */}
        <div className="flex flex-col gap-4 border-t border-slate-100 pt-4">
          <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
            <Layers3 className="w-3.5 h-3.5" /> Rebar Spacing (mm)
          </label>

          <div className="flex justify-between text-xs">
            <span className="text-slate-500 font-medium">Clear Cover</span>
            <span className="text-slate-800 font-bold font-mono">{params.concreteCover} mm</span>
          </div>
          <input
            type="range" min="20" max="75" step="5"
            value={params.concreteCover}
            onChange={(e) => updateParam("concreteCover", Number(e.target.value))}
            className="w-full h-1 bg-slate-100 rounded appearance-none cursor-pointer accent-blue-600"
          />

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-slate-500">Vertical Dia</span>
              <select
                value={params.verticalBarDia}
                onChange={(e) => updateParam("verticalBarDia", Number(e.target.value))}
                className="bg-slate-50 border border-slate-300 rounded py-1 px-2 text-xs text-slate-800 focus:outline-none"
              >
                {[8, 10, 12, 16, 20, 25, 32].map(d => (
                  <option key={d} value={d}>{d} mm</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-slate-500">Vertical Spacing</span>
              <input
                type="number" value={params.verticalBarSpacing}
                onChange={(e) => updateParam("verticalBarSpacing", Number(e.target.value))}
                className="bg-slate-50 border border-slate-300 rounded py-1 px-2 text-xs text-slate-800 text-center font-mono focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-slate-500">Tie Ring Dia</span>
              <select
                value={params.hoopBarDia}
                onChange={(e) => updateParam("hoopBarDia", Number(e.target.value))}
                className="bg-slate-50 border border-slate-300 rounded py-1 px-2 text-xs text-slate-800 focus:outline-none"
              >
                {[8, 10, 12, 16, 20, 25, 32].map(d => (
                  <option key={d} value={d}>{d} mm</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-slate-500">Tie Spacing</span>
              <input
                type="number" value={params.hoopBarSpacing}
                onChange={(e) => updateParam("hoopBarSpacing", Number(e.target.value))}
                className="bg-slate-50 border border-slate-300 rounded py-1 px-2 text-xs text-slate-800 text-center font-mono focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Concrete/Steel grades */}
        <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Concrete Grade</span>
            <select
              value={params.concreteGrade}
              onChange={(e) => updateParam("concreteGrade", e.target.value)}
              className="bg-slate-50 border border-slate-300 rounded py-1.5 px-2 text-xs text-slate-800 focus:outline-none"
            >
              {["M30", "M40", "M50", "M60"].map(g => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Steel Grade</span>
            <select
              value={params.steelGrade}
              onChange={(e) => updateParam("steelGrade", e.target.value)}
              className="bg-slate-50 border border-slate-300 rounded py-1.5 px-2 text-xs text-slate-800 focus:outline-none"
            >
              {["Fe500", "Fe550", "Fe600"].map(g => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
        </div>
          </div>
        )}

      {/* RIGHT COLUMN: Tab Content Sheets */}
      <div className="flex-1 flex flex-col gap-5 bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-2xl">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2">
            {activeElementType === "water_tank" ? (
              <CircleDot className="w-5 h-5 text-sky-400" />
            ) : activeElementType === "drain" ? (
              <Sliders className="w-5 h-5 text-teal-400" />
            ) : activeElementType === "electrical_duct" ? (
              <Cable className="w-5 h-5 text-amber-400" />
            ) : activeElementType === "chamber" ? (
              <Box className="w-5 h-5 text-indigo-400" />
            ) : activeElementType === "compound_wall" ? (
              <Layers className="w-5 h-5 text-violet-400" />
            ) : activeElementType === "modular_room" ? (
              <Home className="w-5 h-5 text-pink-400" />
            ) : (
              <Sparkles className="w-5 h-5 text-emerald-400" />
            )}
            <div>
              <h1 className="text-lg font-bold text-white leading-tight">
                {activeElementType === "water_tank" 
                  ? "VME OWN PRODUCTS - RCC TANK CONFIGURATOR" 
                  : `VME OWN PRODUCTS - ${activeElementType.replace("_", " ").toUpperCase()} DESIGN SHEET`}
              </h1>
              <p className="text-xs text-slate-400">
                {activeElementType === "water_tank"
                  ? "Revit-aligned parametric 3D estimator & quotation sheet generator"
                  : "Standard technical dimensions, specifications, and fabrication catalog list"}
              </p>
            </div>
          </div>

          {activeElementType === "water_tank" && (
            <div className="flex bg-slate-950 rounded-lg p-0.5 border border-slate-800 w-full md:w-auto">
              {[
                { id: "bbs", label: "BBS Schedule", icon: Clipboard },
                { id: "boq", label: "BOQ Line Items", icon: FileText },
                { id: "pricing", label: "Estimation Quote", icon: Receipt },
              ].map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`flex-1 md:flex-none flex items-center justify-center gap-1.5 py-1.5 px-3.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                      activeTab === tab.id
                        ? "bg-sky-500 text-white shadow-md"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex-1 min-h-[480px]">
          {activeElementType === "water_tank" ? (
            <>
              {/* TAB 2: BBS Table */}
          {activeTab === "bbs" && (
            <div className="flex flex-col gap-4 overflow-x-auto">
              <div className="flex justify-between items-center">
                <div className="text-sm font-semibold text-slate-300">Detailed Bar Bending Schedule (BBS)</div>
                <div className="text-xs text-slate-400 uppercase tracking-wider bg-slate-950 px-3 py-1 rounded-full border border-slate-800">
                  Total Rebar Weight: <span className="font-mono text-amber-400 font-bold">{boqData.steelRebarWeight.toLocaleString()} kg</span>
                </div>
              </div>

              <table className="w-full text-left text-xs text-slate-300 border border-slate-800/80 rounded-lg overflow-hidden">
                <thead className="bg-slate-950 text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-2.5 px-3">Mark</th>
                    <th className="py-2.5 px-3">Bar Description</th>
                    <th className="py-2.5 px-3 text-center">Dia</th>
                    <th className="py-2.5 px-3">Shape</th>
                    <th className="py-2.5 px-3 text-center">Spacing</th>
                    <th className="py-2.5 px-3 text-center">Count</th>
                    <th className="py-2.5 px-3 text-center">Length</th>
                    <th className="py-2.5 px-3 text-center">Unit Weight</th>
                    <th className="py-2.5 px-3 text-right">Total Weight</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {bbsData.map((item) => (
                    <tr key={item.mark} className="hover:bg-slate-800/40 transition">
                      <td className="py-3 px-3 font-mono font-bold text-sky-400">{item.mark}</td>
                      <td className="py-3 px-3">{item.description}</td>
                      <td className="py-3 px-3 text-center font-mono font-semibold">{item.diameter} mm</td>
                      <td className="py-3 px-3 capitalize text-slate-400">{item.shape}</td>
                      <td className="py-3 px-3 text-center font-mono">{item.spacing > 0 ? `${item.spacing} mm` : "-"}</td>
                      <td className="py-3 px-3 text-center font-mono">{item.count.toLocaleString()}</td>
                      <td className="py-3 px-3 text-center font-mono">{item.cuttingLength.toFixed(2)} m</td>
                      <td className="py-3 px-3 text-center font-mono text-slate-400">{item.unitWeight.toFixed(3)} kg/m</td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-white">{item.totalWeight.toLocaleString()} kg</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 3: BOQ Table */}
          {activeTab === "boq" && (
            <div className="flex flex-col gap-4">
              <div className="text-sm font-semibold text-slate-300 mb-2">Concrete & Steel Quantity Takeoff</div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  { title: "Concrete Volume", value: `${boqData.concreteVolume.toFixed(2)} m³`, desc: "Total concrete requirement", color: "text-sky-400" },
                  { title: "Total Rebar Steel", value: `${boqData.steelRebarWeight.toLocaleString()} kg`, desc: "Total reinforcement weight", color: "text-amber-400" },
                  { title: "Shuttering Area", value: `${boqData.formworkArea.toFixed(2)} m²`, desc: "Formwork surface area", color: "text-emerald-400" },
                ].map((stat, idx) => (
                  <div key={idx} className="bg-slate-950 border border-slate-800 rounded-lg p-4 shadow-md">
                    <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">{stat.title}</div>
                    <div className={`text-2xl font-mono font-bold mt-1 ${stat.color}`}>{stat.value}</div>
                    <div className="text-[10px] text-slate-500 mt-1">{stat.desc}</div>
                  </div>
                ))}
              </div>

              <table className="w-full text-left text-xs text-slate-300 border border-slate-800/80 rounded-lg overflow-hidden mt-2">
                <thead className="bg-slate-950 text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3 text-center">Unit</th>
                    <th className="py-2.5 px-3 text-right">Computed Quantity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {[
                    { label: "Concrete (Base Slab + Shell Walls + Cover Slab)", unit: "m³", qty: boqData.concreteVolume },
                    { label: "Steel Rebar Reinforcement (Verticals + Horizontal Links + Slab Meshes)", unit: "kg", qty: boqData.steelRebarWeight },
                    { label: "Formwork Shuttering (Base edges + Walls inner/outer + Cover ceiling + cutout edges)", unit: "m²", qty: boqData.formworkArea },
                    { label: "Waterproofing membrane coating (Internal base slab floor + Walls)", unit: "m²", qty: boqData.waterproofingArea },
                    { label: "Structural steel (Manhole metallic cover frame + ladders)", unit: "kg", qty: boqData.steelPlateWeight },
                    { label: "Excavation Works (Base slab profile + 1.0m working clearance clearance)", unit: "m³", qty: boqData.excavationVolume },
                  ].map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-800/40 transition">
                      <td className="py-3 px-3">{row.label}</td>
                      <td className="py-3 px-3 text-center text-slate-400 font-mono font-semibold">{row.unit}</td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-white">{row.qty.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 4: Estimations & Quotations */}
          {activeTab === "pricing" && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
                <div className="text-sm font-semibold text-slate-300">Editable Rate Card & Pricing Matrix</div>
                <div className="flex gap-2">
                  <button
                    onClick={addCurrentToQuotation}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500 hover:bg-sky-600 text-white transition shadow-lg"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add to Quote List
                  </button>
                  <button
                    onClick={downloadQuotationPDF}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500 hover:bg-emerald-600 text-white transition shadow-lg"
                  >
                    <Download className="w-3.5 h-3.5" /> PDF Quotation
                  </button>
                </div>
              </div>

              {/* Estimate Cost Table & Custom Rate card input fields */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* Cost breakdown summary */}
                <div className="lg:col-span-2 flex flex-col gap-4">
                  <div className="bg-slate-950 border border-slate-800 rounded-lg p-4">
                    <div className="flex justify-between items-center border-b border-slate-800 pb-2 mb-3">
                      <span className="text-xs uppercase font-bold text-slate-400">Total Project Costing</span>
                      <span className="bg-sky-500/10 text-sky-400 border border-sky-500/30 rounded px-2 py-0.5 text-[10px] font-bold">18% GST Incl.</span>
                    </div>

                    <div className="flex justify-between items-baseline mb-4">
                      <span className="text-3xl font-mono font-bold text-white">
                        {fmtINR(Math.round(pricingData.totalCost * (1 + marginPercent / 100)))}
                      </span>
                      <span className="text-xs text-slate-500">Cost Price: {fmtINR(pricingData.totalCost)}</span>
                    </div>

                    {/* Quotation Margin Adjustment */}
                    <div className="flex flex-col gap-1.5 border-t border-slate-800/80 pt-3">
                      <div className="flex justify-between text-xs font-semibold">
                        <span className="text-slate-400">Sales Margin Percent</span>
                        <span className="text-sky-400 font-mono font-bold">{marginPercent}%</span>
                      </div>
                      <input
                        type="range" min="0" max="50" step="1"
                        value={marginPercent}
                        onChange={(e) => setMarginPercent(Number(e.target.value))}
                        className="w-full h-1 bg-slate-900 rounded appearance-none cursor-pointer accent-sky-400"
                      />
                    </div>
                  </div>

                  {/* Itemized pricing table */}
                  <table className="w-full text-left text-[11px] text-slate-300 border border-slate-800/80 rounded-lg overflow-hidden">
                    <thead className="bg-slate-950 text-slate-400 font-semibold uppercase tracking-wider text-[9px]">
                      <tr>
                        <th className="py-2 px-3">Item Category</th>
                        <th className="py-2 px-3 text-right">BOQ Quantity</th>
                        <th className="py-2 px-3 text-right">Unit Rate</th>
                        <th className="py-2 px-3 text-right">Computed Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {[
                        { label: `Concrete (${params.concreteGrade})`, qty: `${boqData.concreteVolume} m3`, rate: rateCard.concretePerCum[params.concreteGrade], cost: pricingData.concreteCost },
                        { label: `Steel Rebar (${params.steelGrade})`, qty: `${boqData.steelRebarWeight} kg`, rate: rateCard.steelRebarPerKg, cost: pricingData.rebarCost },
                        { label: "Formwork Shuttering", qty: `${boqData.formworkArea} m2`, rate: rateCard.formworkPerSqm, cost: pricingData.formworkCost },
                        { label: "Waterproofing Layer", qty: `${boqData.waterproofingArea} m2`, rate: rateCard.waterproofingPerSqm, cost: pricingData.waterproofingCost },
                        { label: "Structural Accessories", qty: `${boqData.steelPlateWeight} kg`, rate: rateCard.steelPlatePerKg, cost: pricingData.structuralSteelCost },
                        { label: "Earth Excavation", qty: `${boqData.excavationVolume} m3`, rate: rateCard.excavationPerCum, cost: pricingData.excavationCost },
                        { label: "Labour & Assembly", qty: `${boqData.concreteVolume} m3`, rate: rateCard.labourPerCum, cost: pricingData.labourCost },
                        { label: "Logistics & Transport", qty: "Lumpsum", rate: rateCard.transportLumpsum, cost: rateCard.transportLumpsum },
                      ].map((item, idx) => (
                        <tr key={idx} className="hover:bg-slate-800/40 transition">
                          <td className="py-2 px-3 font-semibold text-slate-200">{item.label}</td>
                          <td className="py-2 px-3 text-right font-mono text-slate-400">{item.qty}</td>
                          <td className="py-2 px-3 text-right font-mono text-slate-400">{fmtINR(item.rate)}</td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-white">{fmtINR(item.cost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Editable Rate Card parameters */}
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 flex flex-col gap-4">
                  <div className="text-xs uppercase font-bold text-sky-400 tracking-wider pb-2 border-b border-slate-800 flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5" /> Rate Configuration
                  </div>

                  <div className="flex flex-col gap-3">
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] text-slate-400 uppercase font-bold">Concrete (M30) / m³</label>
                      <input
                        type="number"
                        value={rateCard.concretePerCum.M30}
                        onChange={(e) => setRateCard(prev => ({
                          ...prev,
                          concretePerCum: { ...prev.concretePerCum, M30: Number(e.target.value) }
                        }))}
                        className="bg-slate-900 border border-slate-800 rounded-lg py-1.5 px-3 text-xs text-white focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] text-slate-400 uppercase font-bold">Concrete (M40) / m³</label>
                      <input
                        type="number"
                        value={rateCard.concretePerCum.M40}
                        onChange={(e) => setRateCard(prev => ({
                          ...prev,
                          concretePerCum: { ...prev.concretePerCum, M40: Number(e.target.value) }
                        }))}
                        className="bg-slate-900 border border-slate-800 rounded-lg py-1.5 px-3 text-xs text-white focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] text-slate-400 uppercase font-bold">Steel Rebar / kg</label>
                      <input
                        type="number"
                        value={rateCard.steelRebarPerKg}
                        onChange={(e) => setRateCard(prev => ({ ...prev, steelRebarPerKg: Number(e.target.value) }))}
                        className="bg-slate-900 border border-slate-800 rounded-lg py-1.5 px-3 text-xs text-white focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] text-slate-400 uppercase font-bold">Formwork Shuttering / m²</label>
                      <input
                        type="number"
                        value={rateCard.formworkPerSqm}
                        onChange={(e) => setRateCard(prev => ({ ...prev, formworkPerSqm: Number(e.target.value) }))}
                        className="bg-slate-900 border border-slate-800 rounded-lg py-1.5 px-3 text-xs text-white focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] text-slate-400 uppercase font-bold">Transport & Logistics</label>
                      <input
                        type="number"
                        value={rateCard.transportLumpsum}
                        onChange={(e) => setRateCard(prev => ({ ...prev, transportLumpsum: Number(e.target.value) }))}
                        className="bg-slate-900 border border-slate-800 rounded-lg py-1.5 px-3 text-xs text-white focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
            </>
          ) : (
            <div className="flex-1 flex flex-col gap-6">
              {/* Fabrication Request Card */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-5 shadow-lg">
                <div className="space-y-1">
                  <div className="text-xs uppercase font-bold text-sky-400 tracking-wider">Custom Engineering & Quotation</div>
                  <h2 className="text-xl font-bold text-white text-left">Need a customized {activeElementType.replace("_", " ")} design?</h2>
                  <p className="text-xs text-slate-400 max-w-lg text-left">
                    Submit your custom width, depth, or wall thickness parameters to receive a technical Revit drawing and calculated commercial quote within 2 hours.
                  </p>
                </div>
                <button
                  onClick={() => toast.success(`Fabrication customization request template loaded for ${activeElementType.replace("_", " ")}.`)}
                  className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-sky-500 hover:bg-sky-600 text-white transition shadow-lg shrink-0 flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Request Custom Drawing
                </button>
              </div>

              {/* Standard Catalog Table */}
              <div className="space-y-3">
                <div className="text-sm font-bold text-slate-300 flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400" /> Standard Production Catalog List
                </div>
                <table className="w-full text-left text-xs text-slate-300 border border-slate-800/80 rounded-lg overflow-hidden">
                  <thead className="bg-slate-950 text-slate-400 font-semibold uppercase tracking-wider text-[9px]">
                    <tr>
                      <th className="py-2.5 px-3">SKU Code</th>
                      <th className="py-2.5 px-3">Product Name</th>
                      <th className="py-2.5 px-3 text-center">Dimensions</th>
                      <th className="py-2.5 px-3 text-center">Concrete</th>
                      <th className="py-2.5 px-3 text-center">Weight</th>
                      <th className="py-2.5 px-3 text-right">Standard Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {activeElementType === "drain" && [
                      { code: "DR-U-300", name: "U-Shaped Precast Drain (300mm)", dims: "1000 x 300 x 300 mm", grade: "M30", wt: "180 kg", rate: 2450 },
                      { code: "DR-U-600", name: "U-Shaped Precast Drain (600mm)", dims: "1000 x 600 x 600 mm", grade: "M35", wt: "320 kg", rate: 4800 },
                      { code: "DR-BOX-900", name: "Box Culvert Heavy Drain (900mm)", dims: "1000 x 900 x 900 mm", grade: "M40", wt: "850 kg", rate: 9200 },
                    ].map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-3 font-mono font-bold text-sky-400">{row.code}</td>
                        <td className="py-3 px-3 text-left">{row.name}</td>
                        <td className="py-3 px-3 text-center font-mono text-slate-400">{row.dims}</td>
                        <td className="py-3 px-3 text-center text-slate-400">{row.grade}</td>
                        <td className="py-3 px-3 text-center text-slate-400">{row.wt}</td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-white">{fmtINR(row.rate)}</td>
                      </tr>
                    ))}
                    {activeElementType === "electrical_duct" && [
                      { code: "ED-SINGLE", name: "Single Compartment Utility Duct", dims: "1000 x 400 x 400 mm", grade: "M30", wt: "210 kg", rate: 3100 },
                      { code: "ED-MULTI", name: "Multi-Run Cable Trench / Duct", dims: "1200 x 800 x 500 mm", grade: "M35", wt: "450 kg", rate: 6500 },
                    ].map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-3 font-mono font-bold text-sky-400">{row.code}</td>
                        <td className="py-3 px-3 text-left">{row.name}</td>
                        <td className="py-3 px-3 text-center font-mono text-slate-400">{row.dims}</td>
                        <td className="py-3 px-3 text-center text-slate-400">{row.grade}</td>
                        <td className="py-3 px-3 text-center text-slate-400">{row.wt}</td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-white">{fmtINR(row.rate)}</td>
                      </tr>
                    ))}
                    {activeElementType === "chamber" && [
                      { code: "CH-VALVE-60", name: "Precast Valve Chamber (600mm)", dims: "600 x 600 x 600 mm", grade: "M30", wt: "120 kg", rate: 5500 },
                      { code: "CH-MH-1200", name: "Precast Manhole Chamber (1200mm)", dims: "1200 dia x 1500 ht", grade: "M35", wt: "980 kg", rate: 18500 },
                    ].map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-3 font-mono font-bold text-sky-400">{row.code}</td>
                        <td className="py-3 px-3 text-left">{row.name}</td>
                        <td className="py-3 px-3 text-center font-mono text-slate-400">{row.dims}</td>
                        <td className="py-3 px-3 text-center text-slate-400">{row.grade}</td>
                        <td className="py-3 px-3 text-center text-slate-400">{row.wt}</td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-white">{fmtINR(row.rate)}</td>
                      </tr>
                    ))}
                    {activeElementType === "compound_wall" && [
                      { code: "CW-H2400", name: "Precast H-Column Wall (2.4m)", dims: "Column: 3.2m, Plank: 50mm", grade: "M30", wt: "Columns: 140kg", rate: 4850 },
                      { code: "CW-H1800", name: "Precast H-Column Wall (1.8m)", dims: "Column: 2.5m, Plank: 50mm", grade: "M30", wt: "Columns: 110kg", rate: 3600 },
                    ].map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-3 font-mono font-bold text-sky-400">{row.code}</td>
                        <td className="py-3 px-3 text-left">{row.name}</td>
                        <td className="py-3 px-3 text-center font-mono text-slate-400">{row.dims}</td>
                        <td className="py-3 px-3 text-center text-slate-400">{row.grade}</td>
                        <td className="py-3 px-3 text-center text-slate-400">{row.wt}</td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-white">{fmtINR(row.rate)} / m</td>
                      </tr>
                    ))}
                    {activeElementType === "modular_room" && [
                      { code: "MR-OFF-3X6", name: "Modular Site Office Cabin (3m x 6m)", dims: "6000 x 3000 x 2800 mm", grade: "M40", wt: "11.2 Tons", rate: 480000 },
                      { code: "MR-GUARD-2X2", name: "Modular Guard Cabin (2m x 2m)", dims: "2000 x 2000 x 2600 mm", grade: "M35", wt: "3.4 Tons", rate: 120000 },
                    ].map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-3 font-mono font-bold text-sky-400">{row.code}</td>
                        <td className="py-3 px-3 text-left">{row.name}</td>
                        <td className="py-3 px-3 text-center font-mono text-slate-400">{row.dims}</td>
                        <td className="py-3 px-3 text-center text-slate-400">{row.grade}</td>
                        <td className="py-3 px-3 text-center text-slate-400">{row.wt}</td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-white">{fmtINR(row.rate)}</td>
                      </tr>
                    ))}
                    {activeElementType === "toilet" && [
                      { code: "TL-STD-1", name: "Standard Precast Single Toilet", dims: "1200 x 1200 x 2200 mm", grade: "M30", wt: "1.8 Tons", rate: 65000 },
                      { code: "TL-ACC-2", name: "Accessible Toilet Pod Unit", dims: "2000 x 2000 x 2200 mm", grade: "M35", wt: "2.9 Tons", rate: 145000 },
                    ].map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-3 font-mono font-bold text-sky-400">{row.code}</td>
                        <td className="py-3 px-3 text-left">{row.name}</td>
                        <td className="py-3 px-3 text-center font-mono text-slate-400">{row.dims}</td>
                        <td className="py-3 px-3 text-center text-slate-400">{row.grade}</td>
                        <td className="py-3 px-3 text-center text-slate-400">{row.wt}</td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-white">{fmtINR(row.rate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Technical Drawing Reference Card */}
              <div className="bg-slate-900 border border-slate-800 rounded-lg p-5 flex flex-col gap-3">
                <div className="text-xs uppercase font-bold text-slate-400 tracking-wider flex items-center gap-1.5">
                  <Layers3 className="w-3.5 h-3.5 text-sky-400" /> Standard Engineering Drawing
                </div>
                <div className="h-64 border border-dashed border-slate-700 bg-slate-950/50 rounded-lg flex flex-col items-center justify-center text-slate-500">
                  <FileText className="w-8 h-8 text-slate-600 mb-2" />
                  <span className="text-xs font-semibold text-slate-400">Revit Parametric Model Draft</span>
                  <span className="text-[10px] text-slate-600 mt-0.5">Custom dimensioning automatically updates model coordinates.</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      </div>

      {/* BOTTOM PANEL: Multi-Quotation Summary List */}
      {quoteList.length > 0 && activeElementType === "water_tank" && (
        <div className="w-full xl:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-2xl mt-5">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3 mb-3">
            <Layers className="w-5 h-5 text-sky-400" />
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">Saved Quotation Summary List</h3>
          </div>

          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950 text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-2.5 px-3">Item Description</th>
                <th className="py-2.5 px-3 text-center">Concrete (m3)</th>
                <th className="py-2.5 px-3 text-center">Steel (kg)</th>
                <th className="py-2.5 px-3 text-center">Slab Cover</th>
                <th className="py-2.5 px-3 text-center">Margin %</th>
                <th className="py-2.5 px-3 text-right">Quoted Price</th>
                <th className="py-2.5 px-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {quoteList.map((item) => (
                <tr key={item.id} className="hover:bg-slate-800/40 transition">
                  <td className="py-3 px-3 font-semibold text-slate-100">{item.name}</td>
                  <td className="py-3 px-3 text-center font-mono">{item.boq.concreteVolume.toFixed(2)}</td>
                  <td className="py-3 px-3 text-center font-mono">{item.boq.steelRebarWeight.toLocaleString()}</td>
                  <td className="py-3 px-3 text-center capitalize text-slate-400">{item.parameters.roofType}</td>
                  <td className="py-3 px-3 text-center font-mono">{item.marginPercent}%</td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-emerald-400">{fmtINR(item.finalPrice)}</td>
                  <td className="py-3 px-3 text-center">
                    <button
                      onClick={() => removeFromQuotation(item.id)}
                      className="p-1 text-slate-500 hover:text-red-400 transition"
                    >
                      <Trash2 className="w-4 h-4 text-red-600 dark:text-red-400" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-950/80 font-bold border-t border-slate-700">
                <td className="py-3 px-3 text-slate-400">Total Project Quotation</td>
                <td className="py-3 px-3 text-center font-mono">
                  {quoteList.reduce((sum, item) => sum + item.boq.concreteVolume, 0).toFixed(2)} m³
                </td>
                <td className="py-3 px-3 text-center font-mono">
                  {quoteList.reduce((sum, item) => sum + item.boq.steelRebarWeight, 0).toLocaleString()} kg
                </td>
                <td colSpan={2} />
                <td className="py-3 px-3 text-right font-mono text-xl text-emerald-400">
                  {fmtINR(quoteList.reduce((sum, item) => sum + item.finalPrice, 0))}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
};
