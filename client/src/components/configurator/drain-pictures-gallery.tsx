import React, { useState } from "react";
import { Camera, Eye, Maximize2, ShieldCheck, Sparkles, Layers, ChevronRight, ChevronLeft, Check, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { Inputs } from "@/lib/engine";

export interface DrainPhotoItem {
  id: string;
  title: string;
  subtitle: string;
  category: "Modular Unit" | "Site Run" | "Installation" | "Stockyard";
  src: string;
  badge: string;
  description: string;
  features: string[];
}

export const DRAIN_REAL_PHOTOS: DrainPhotoItem[] = [
  {
    id: "drain-unit",
    title: "Precast Concrete U-Drain Unit",
    subtitle: "Heavy-Duty Modular U-Trough with Slotted Cover",
    category: "Modular Unit",
    src: "/assets/drains/precast_u_drain_unit.jpg",
    badge: "FACTORY PRODUCT",
    description: "Precision-cast reinforced concrete U-channel drain with rebated interlock joint, integral lifting loops, and heavy-duty precast cover slab with drainage water intake slots.",
    features: [
      "Smooth chamfered hydraulic water flow invert",
      "Tongue & groove interlock joint with mastic seal rebate",
      "Integrated hot-dip galvanized lifting anchors",
      "Removable slotted cover slab for maintenance access"
    ],
  },
  {
    id: "site-run",
    title: "Continuous Drainage Run on Site",
    subtitle: "Highway & Industrial Corridor Stormwater Run",
    category: "Site Run",
    src: "/assets/drains/precast_drain_site_run.jpg",
    badge: "SITE INSTALLATION",
    description: "Real-world continuous precast U-drain alignment placed in ground trench alongside road pavement, complete with flush cover slabs and compacted granular shoulder backfill.",
    features: [
      "True invert gradient alignment for smooth stormwater discharge",
      "Heavy duty wheel load certified (IRC / Class AA)",
      "Flush finished ground level (FGL) integration",
      "Uniform joints with zero ponding or soil ingress"
    ],
  },
  {
    id: "installation",
    title: "Crane Rigging & Trench Placement",
    subtitle: "Precision Site Handling & Alignment on PCC Bedding",
    category: "Installation",
    src: "/assets/drains/precast_drain_installation.jpg",
    badge: "SITE RIGGING",
    description: "Mobile crane lowering a precast U-drain unit onto laser-leveled PCC foundation bedding. Site crew verifies invert levels and chainage station positioning.",
    features: [
      "Rapid crane placement (15–20 units/hour installation speed)",
      "Placement over 100mm lean concrete (PCC) bedding",
      "Exact invert level (IL) compliance to hydraulic design",
      "Immediate joint grouting & backfill readiness"
    ],
  },
  {
    id: "yard-stock",
    title: "Factory Manufacturing Stockyard",
    subtitle: "Cured Precast U-Drains & Cover Slab Stacks",
    category: "Stockyard",
    src: "/assets/drains/precast_drain_yard_stock.jpg",
    badge: "PRECAST YARD",
    description: "Modern precast concrete facility stockyard with cured rows of U-channels and neatly bundled precast cover slabs ready for logistics dispatch to infrastructure projects.",
    features: [
      "High strength M35 / M40 grade controlled mix",
      "Steam / water cured for maximum compressive durability",
      "Every piece batch-marked with QA traceability code",
      "Gantry-loaded onto flatbed trailers for just-in-time delivery"
    ],
  },
];

interface DrainPicturesGalleryProps {
  inputs?: Inputs;
  className?: string;
  onSelectPhoto?: (photo: DrainPhotoItem) => void;
  compact?: boolean;
}

export function DrainPicturesGallery({ inputs, className, onSelectPhoto, compact = false }: DrainPicturesGalleryProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [isZoomModalOpen, setIsZoomModalOpen] = useState(false);

  const activePhoto = DRAIN_REAL_PHOTOS[selectedIdx] || DRAIN_REAL_PHOTOS[0]!;

  const widthMm = Number(inputs?.["width"]) || 600;
  const depthMm = Number(inputs?.["depth"]) || Number(inputs?.["height"]) || 600;
  const wallTMm = Number(inputs?.["wallT"]) || 75;
  const unitLenMm = Number(inputs?.["spacing"] || inputs?.["unitLength"]) || 1500;
  const grade = String(inputs?.["grade"] || "M35");
  const load = String(inputs?.["load"] || "Medium duty");

  return (
    <div className={cn("flex flex-col h-full rounded-xl border border-border bg-card overflow-hidden shadow-xs", className)}>
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border bg-muted/30 px-3.5 py-2 shrink-0">
        <div className="flex items-center gap-2">
          <div className="grid size-7 place-items-center rounded-lg bg-primary/10 text-primary">
            <Camera className="size-4" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
              Real Precast Drain Pictures & Site Photos
              <span className="rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 px-1.5 py-0.2 font-mono text-[9px] font-bold">
                REAL WORLD
              </span>
            </h4>
            <p className="text-[10.5px] text-muted-foreground font-mono">
              Factory Cast & Site Installation Visual Reference ({DRAIN_REAL_PHOTOS.length} Real Photos)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsZoomModalOpen(true)}
            className="h-6.5 text-[10.5px] font-semibold gap-1 px-2 cursor-pointer bg-background"
          >
            <Maximize2 className="size-3 text-primary" /> Full View
          </Button>
        </div>
      </div>

      {/* Main Showcase Body */}
      <div className="flex-1 min-h-0 flex flex-col p-3 gap-3 overflow-y-auto">
        {/* Featured Main Photo */}
        <div className="relative group rounded-xl overflow-hidden border border-border bg-black/90 aspect-video md:aspect-[16/10] shrink-0 shadow-md">
          <img
            src={activePhoto.src}
            alt={activePhoto.title}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-102 cursor-pointer"
            onClick={() => setIsZoomModalOpen(true)}
          />

          {/* Top Overlays */}
          <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between pointer-events-none">
            <span className="rounded-md bg-black/75 backdrop-blur-md border border-white/20 px-2 py-0.5 text-white font-mono text-[10px] font-bold shadow-lg">
              {activePhoto.badge} · {activePhoto.category}
            </span>

            <span className="rounded-md bg-emerald-600/90 backdrop-blur-md px-2 py-0.5 text-white font-mono text-[10px] font-bold shadow-lg flex items-center gap-1">
              <Sparkles className="size-3" /> Real Reference Picture
            </span>
          </div>

          {/* Bottom Caption Overlay */}
          <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent p-3 pt-7 text-white">
            <h5 className="font-bold text-sm tracking-tight flex items-center gap-2">
              {activePhoto.title}
            </h5>
            <p className="text-[11px] text-slate-200 line-clamp-2 mt-0.5 font-sans leading-relaxed">
              {activePhoto.description}
            </p>
          </div>

          {/* Prev/Next buttons */}
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              setSelectedIdx(prev => (prev > 0 ? prev - 1 : DRAIN_REAL_PHOTOS.length - 1));
            }}
            className="absolute left-2 top-1/2 -translate-y-1/2 grid size-8 place-items-center rounded-full bg-black/60 hover:bg-black/90 text-white backdrop-blur-xs transition-all cursor-pointer opacity-75 group-hover:opacity-100"
            title="Previous Picture"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              setSelectedIdx(prev => (prev < DRAIN_REAL_PHOTOS.length - 1 ? prev + 1 : 0));
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 grid size-8 place-items-center rounded-full bg-black/60 hover:bg-black/90 text-white backdrop-blur-xs transition-all cursor-pointer opacity-75 group-hover:opacity-100"
            title="Next Picture"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>

        {/* Thumbnail Selector Strip */}
        <div className="grid grid-cols-4 gap-2 shrink-0">
          {DRAIN_REAL_PHOTOS.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSelectedIdx(idx);
                if (onSelectPhoto) onSelectPhoto(item);
              }}
              className={cn(
                "relative rounded-lg overflow-hidden border-2 text-left transition-all p-0.5 cursor-pointer group bg-muted/40",
                selectedIdx === idx
                  ? "border-primary ring-2 ring-primary/20 shadow-sm"
                  : "border-border hover:border-primary/50 opacity-80 hover:opacity-100"
              )}
            >
              <div className="aspect-[4/3] w-full rounded overflow-hidden bg-black">
                <img src={item.src} alt={item.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200" />
              </div>
              <div className="p-1 px-1.5">
                <span className="block text-[10px] font-bold text-foreground truncate">
                  {item.category}
                </span>
                <span className="block text-[9px] text-muted-foreground truncate">
                  {item.title}
                </span>
              </div>
              {selectedIdx === idx && (
                <div className="absolute top-1.5 right-1.5 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground shadow-xs">
                  <Check className="size-2.5 stroke-[3]" />
                </div>
              )}
            </button>
          ))}
        </div>

        {/* Live Configurator Dimensions & Precast Details Match */}
        <div className="rounded-xl border border-primary/20 bg-primary/[0.03] p-2.5 space-y-1.5 shrink-0">
          <div className="flex items-center justify-between text-xs font-bold text-foreground">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-primary" /> Active Configured Spec ({widthMm} × {depthMm}mm):
            </span>
            <span className="font-mono text-[11px] text-primary">{load} · {grade} Concrete</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
            <div className="rounded bg-background border border-border p-1.5">
              <span className="text-[9.5px] text-muted-foreground block font-sans">Clear Waterway</span>
              <span className="font-bold text-foreground">{widthMm}mm W × {depthMm}mm D</span>
            </div>
            <div className="rounded bg-background border border-border p-1.5">
              <span className="text-[9.5px] text-muted-foreground block font-sans">Wall / Base Slab</span>
              <span className="font-bold text-foreground">{wallTMm}mm / 100mm</span>
            </div>
            <div className="rounded bg-background border border-border p-1.5">
              <span className="text-[9.5px] text-muted-foreground block font-sans">Piece Unit Length</span>
              <span className="font-bold text-foreground">{unitLenMm}mm (1.5m)</span>
            </div>
            <div className="rounded bg-background border border-border p-1.5">
              <span className="text-[9.5px] text-muted-foreground block font-sans">Cover Slab</span>
              <span className="font-bold text-foreground">Slotted Heavy Duty</span>
            </div>
          </div>

          {/* Key Product Features List */}
          <div className="pt-1 border-t border-primary/10">
            <span className="text-[10px] font-bold text-muted-foreground font-sans block mb-1">
              Engineering Features for {activePhoto.title}:
            </span>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[10.5px] text-foreground">
              {activePhoto.features.map((feat, fIdx) => (
                <li key={fIdx} className="flex items-start gap-1.5">
                  <span className="text-primary font-bold">✓</span>
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* FULLSCREEN ZOOM MODAL */}
      {isZoomModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4 animate-in fade-in duration-200"
          onClick={() => setIsZoomModalOpen(false)}
        >
          <div
            className="relative max-w-5xl w-full rounded-2xl overflow-hidden border border-white/20 bg-slate-950 shadow-2xl flex flex-col max-h-[95vh]"
            onClick={e => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-white/10 p-3 px-4 bg-slate-900/80 text-white shrink-0">
              <div className="flex items-center gap-2">
                <span className="rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 font-mono text-[10px] font-bold">
                  {activePhoto.badge}
                </span>
                <h3 className="font-bold text-sm">{activePhoto.title} — {activePhoto.subtitle}</h3>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setIsZoomModalOpen(false)}
                className="h-7 text-xs text-slate-300 hover:text-white cursor-pointer"
              >
                ✕ Close
              </Button>
            </div>

            {/* Modal Image */}
            <div className="relative flex-1 min-h-[300px] max-h-[70vh] bg-black flex items-center justify-center overflow-hidden">
              <img
                src={activePhoto.src}
                alt={activePhoto.title}
                className="w-full h-full object-contain"
              />
            </div>

            {/* Modal Footer Description */}
            <div className="p-3.5 px-5 bg-slate-900/90 text-white border-t border-white/10 shrink-0 flex flex-wrap items-center justify-between gap-3">
              <div className="max-w-2xl">
                <p className="text-xs text-slate-300 leading-relaxed">{activePhoto.description}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedIdx(p => (p > 0 ? p - 1 : DRAIN_REAL_PHOTOS.length - 1))}
                  className="h-7 text-xs text-white border-white/20 hover:bg-white/10 cursor-pointer"
                >
                  <ChevronLeft className="size-3.5" /> Previous
                </Button>
                <span className="font-mono text-xs text-slate-400">
                  {selectedIdx + 1} / {DRAIN_REAL_PHOTOS.length}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedIdx(p => (p < DRAIN_REAL_PHOTOS.length - 1 ? p + 1 : 0))}
                  className="h-7 text-xs text-white border-white/20 hover:bg-white/10 cursor-pointer"
                >
                  Next <ChevronRight className="size-3.5" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
