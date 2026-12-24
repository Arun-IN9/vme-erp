import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  Box as BoxIcon,
  Compass,
  Copy,
  Layers,
  Plus,
  Shield,
  Sparkles,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CollapseButton, Rail, usePanel } from "@/components/collapsible";
import { cn } from "@/lib/utils";
import {
  ALIGNMENT_PRESETS,
  getBayPieces,
  STANDARD_WALL_PRODUCTS,
  type AlignmentPreset,
  type BaySpec,
  type PanelPiece,
  type StandardProduct,
} from "@/lib/products/wall-catalog";
import { getCustomizedItems, type CustomizedItem } from "@/lib/customized-db";
import type { Inputs } from "@/lib/engine";

export function WallBuilder({
  inputs,
  onChange,
  disabled = false,
  className,
}: {
  inputs: Inputs;
  onChange: (newInputs: Inputs) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [paletteOpen, togglePalette] = usePanel("precast:wall:palette", false);
  const [inspectorTab, setInspectorTab] = useState<"pieces" | "geometry" | "footing">("pieces");

  // Parse bays or fall back to 50m VME Standard
  const parseBays = (): BaySpec[] => {
    const rawBays = inputs["baysConfig"];
    if (rawBays) {
      try {
        const p = JSON.parse(String(rawBays));
        if (Array.isArray(p) && p.length > 0) return p;
      } catch {
        // fallback
      }
    }
    return ALIGNMENT_PRESETS[1]!.bays;
  };

  const [bays, setBays] = useState<BaySpec[]>(parseBays);
  const [selectedBayIndex, setSelectedBayIndex] = useState<number>(0);
  const [productCategory, setProductCategory] = useState<string>("all");
  const [libraryModalOpen, setLibraryModalOpen] = useState<boolean>(false);

  // Synchronize internal state when inputs.baysConfig changes externally
  useEffect(() => {
    if (inputs["baysConfig"]) {
      try {
        const p = JSON.parse(String(inputs["baysConfig"]));
        if (Array.isArray(p) && p.length > 0) {
          setBays(p);
        }
      } catch {}
    }
  }, [inputs["baysConfig"]]);

  const wallLibraryItems = useMemo(() => {
    return getCustomizedItems("wall");
  }, [libraryModalOpen]);

  const handleSelectLibraryItem = (item: CustomizedItem) => {
    const bayW = currentBay?.length || 6820;
    const isRet = item.name.toLowerCase().includes("retaining") || (item.features && item.features.some(f => f.toLowerCase().includes("retaining")));
    const isCoping = item.name.toLowerCase().includes("coping");
    const newPiece: PanelPiece = {
      id: `p-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      type: isRet ? "hcs_retaining" : isCoping ? "coping_beam" : "hcs_wall",
      name: item.name,
      width: Number(item.inputs["spacing"]) || Number(item.inputs["length"]) || Number(item.inputs["unitLength"]) || bayW,
      height: Number(item.inputs["height"]) || Number(item.inputs["depth"]) || 1200,
      thickness: Number(item.inputs["thickness"]) || Number(item.inputs["wallT"]) || (isRet ? 150 : 120),
      grade: String(item.inputs["grade"] ?? "M40"),
      isRetaining: isRet,
      isCustom: true,
      customItemId: item.id,
      customBBS: item.customBBS ?? (item.inputs["customBBS"] ? String(item.inputs["customBBS"]) : undefined),
    };
    addPieceToCurrentBay(newPiece);
    setLibraryModalOpen(false);
  };

  const updateBays = (newBays: BaySpec[]) => {
    setBays(newBays);
    const totalLength = newBays.reduce((s, b) => {
      const pieceLengths = b.pieces && b.pieces.length > 0
        ? b.pieces.map(p => p.width).filter((w): w is number => typeof w === "number" && w > 0)
        : [];
      return s + (pieceLengths.length > 0 ? Math.max(...pieceLengths) : b.length);
    }, 0);
    const gateCount = newBays.filter(b => b.isGate).length;
    onChange({
      ...inputs,
      length: totalLength,
      gates: gateCount,
      spacing: newBays[0]?.pieces?.[0]?.width || newBays[0]?.length || 6820,
      baysConfig: JSON.stringify(newBays),
    });
  };

  const applyPreset = (preset: AlignmentPreset) => {
    updateBays(preset.bays);
    setSelectedBayIndex(0);
  };

  const addBay = () => {
    const last = bays[bays.length - 1];
    const newBay: BaySpec = {
      id: `bay-${Date.now()}`,
      length: 6820,
      angle: 0,
      turn: "straight",
      groundDelta: last ? last.groundDelta : 0,
      isGate: false,
      pieces: [
        { id: `p-${Date.now()}-1`, type: "hcs_retaining", name: "HCS Retaining (HCRW)", width: 6820, height: 1200, thickness: 150, grade: "M40", isRetaining: true },
        { id: `p-${Date.now()}-2`, type: "hcs_wall", name: "HCS Wall Panel Tier 1", width: 6820, height: 1200, thickness: 120, grade: "M40" },
        { id: `p-${Date.now()}-3`, type: "coping_beam", name: "Coping Cap Beam", width: 6820, height: 150, thickness: 300, grade: "M30" },
      ],
    };
    const updated = [...bays, newBay];
    updateBays(updated);
    setSelectedBayIndex(updated.length - 1);
  };

  const resetAllBays = () => {
    const cleanBay: BaySpec = {
      id: `bay-${Date.now()}`,
      length: 6820,
      angle: 0,
      turn: "straight",
      groundDelta: 0,
      isGate: false,
      pieces: [],
    };
    updateBays([cleanBay]);
    setSelectedBayIndex(0);
  };

  const duplicateBay = (index: number) => {
    const target = bays[index];
    if (!target) return;
    const clone: BaySpec = {
      ...target,
      id: `bay-${Date.now()}`,
      pieces: target.pieces ? target.pieces.map(p => ({ ...p, id: `p-${Date.now()}-${Math.random()}` })) : undefined,
    };
    const updated = [...bays.slice(0, index + 1), clone, ...bays.slice(index + 1)];
    updateBays(updated);
    setSelectedBayIndex(index + 1);
  };

  const removeBay = (index: number) => {
    if (bays.length <= 1) {
      resetAllBays();
      return;
    }
    const updated = bays.filter((_, i) => i !== index);
    updateBays(updated);
    setSelectedBayIndex(Math.max(0, index - 1));
  };

  const modifyBay = (index: number, patch: Partial<BaySpec>) => {
    const updated = bays.map((b, i) => (i === index ? { ...b, ...patch } : b));
    updateBays(updated);
  };

  const moveBay = (from: number, to: number) => {
    if (to < 0 || to >= bays.length) return;
    const updated = [...bays];
    const [moved] = updated.splice(from, 1);
    if (!moved) return;
    updated.splice(to, 0, moved);
    updateBays(updated);
    setSelectedBayIndex(to);
  };

  // Piece stacking helpers for currently selected bay
  const currentBay = bays[selectedBayIndex] || bays[0]!;
  const currentPieces = getBayPieces(currentBay, Number(inputs["height"]) || 2400);

  const addPieceToCurrentBay = (prod?: StandardProduct | PanelPiece) => {
    if (prod && "type" in prod && typeof (prod as PanelPiece).type === "string") {
      modifyBay(selectedBayIndex, { pieces: [...currentPieces, prod as PanelPiece] });
      return;
    }
    const standardProd = prod as StandardProduct | undefined;
    const newPiece: PanelPiece = {
      id: `p-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      type: standardProd
        ? standardProd.category === "retaining"
          ? "hcs_retaining"
          : standardProd.category === "coping"
          ? "coping_beam"
          : "hcs_wall"
        : "solid_plank",
      name: standardProd?.name || "Precast Solid Plank (300mm)",
      width: standardProd?.length || currentBay.length || 6820,
      height: standardProd?.height || 300,
      thickness: standardProd?.thickness || 60,
      grade: standardProd?.grade || "M30",
      isRetaining: standardProd?.category === "retaining" || false,
    };
    const updatedPieces = [...currentPieces, newPiece];
    modifyBay(selectedBayIndex, { pieces: updatedPieces });
  };

  const updatePieceInCurrentBay = (pieceIndex: number, patch: Partial<PanelPiece>) => {
    const updatedPieces = currentPieces.map((p, i) => (i === pieceIndex ? { ...p, ...patch } : p));
    const newBayLen = patch.width && patch.width > 0 ? patch.width : currentBay.length;
    modifyBay(selectedBayIndex, {
      pieces: updatedPieces,
      length: newBayLen,
    });
  };

  const removePieceFromCurrentBay = (pieceIndex: number) => {
    const updatedPieces = currentPieces.filter((_, i) => i !== pieceIndex);
    modifyBay(selectedBayIndex, { pieces: updatedPieces });
  };

  const clearPiecesInCurrentBay = () => {
    modifyBay(selectedBayIndex, { pieces: [] });
  };

  const movePieceInCurrentBay = (from: number, to: number) => {
    if (to < 0 || to >= currentPieces.length) return;
    const updatedPieces = [...currentPieces];
    const [moved] = updatedPieces.splice(from, 1);
    if (!moved) return;
    updatedPieces.splice(to, 0, moved);
    modifyBay(selectedBayIndex, { pieces: updatedPieces });
  };

  const applyStackTemplate = (templateType: "1r_1s" | "1r_3s" | "3s_1r" | "2hcs_coping" | "4_planks") => {
    let templatePieces: PanelPiece[] = [];
    const tNow = Date.now();
    const bayW = currentBay.length || 6820;
    if (templateType === "1r_1s") {
      templatePieces = [
        { id: `p-${tNow}-1`, type: "hcs_retaining", name: "HCS Retaining Panel (HCRW)", width: bayW, height: 1200, thickness: 150, grade: "M40", isRetaining: true },
        { id: `p-${tNow}-2`, type: "solid_plank", name: "Precast Solid Wall Slab", width: bayW, height: 1200, thickness: 120, grade: "M30", isRetaining: false },
        { id: `p-${tNow}-3`, type: "coping_beam", name: "Coping Cap Beam", width: bayW, height: 150, thickness: 300, grade: "M30", isRetaining: false },
      ];
    } else if (templateType === "1r_3s") {
      templatePieces = [
        { id: `p-${tNow}-1`, type: "hcs_retaining", name: "HCS Retaining Panel (HCRW)", width: bayW, height: 1200, thickness: 150, grade: "M40", isRetaining: true },
        { id: `p-${tNow}-2`, type: "solid_plank", name: "Solid Plank (400mm)", width: bayW, height: 400, thickness: 60, grade: "M30", isRetaining: false },
        { id: `p-${tNow}-3`, type: "solid_plank", name: "Solid Plank (400mm)", width: bayW, height: 400, thickness: 60, grade: "M30", isRetaining: false },
        { id: `p-${tNow}-4`, type: "solid_plank", name: "Solid Plank (400mm)", width: bayW, height: 400, thickness: 60, grade: "M30", isRetaining: false },
        { id: `p-${tNow}-5`, type: "coping_beam", name: "Coping Cap Beam", width: bayW, height: 150, thickness: 300, grade: "M30", isRetaining: false },
      ];
    } else if (templateType === "3s_1r") {
      templatePieces = [
        { id: `p-${tNow}-1`, type: "hcs_retaining", name: "HCS Retaining Panel (HCRW)", width: bayW, height: 1200, thickness: 150, grade: "M40", isRetaining: true },
        { id: `p-${tNow}-2`, type: "solid_plank", name: "Solid Wall Slab (600mm)", width: bayW, height: 600, thickness: 75, grade: "M30", isRetaining: false },
        { id: `p-${tNow}-3`, type: "solid_plank", name: "Solid Wall Slab (600mm)", width: bayW, height: 600, thickness: 75, grade: "M30", isRetaining: false },
        { id: `p-${tNow}-4`, type: "solid_plank", name: "Solid Wall Slab (600mm)", width: bayW, height: 600, thickness: 75, grade: "M30", isRetaining: false },
      ];
    } else if (templateType === "2hcs_coping") {
      templatePieces = [
        { id: `p-${tNow}-1`, type: "hcs_wall", name: "Prestressed HCS Wall Panel", width: bayW, height: 1200, thickness: 120, grade: "M40", isRetaining: false },
        { id: `p-${tNow}-2`, type: "hcs_wall", name: "Prestressed HCS Wall Panel", width: bayW, height: 1200, thickness: 120, grade: "M40", isRetaining: false },
        { id: `p-${tNow}-3`, type: "coping_beam", name: "Coping Cap Beam", width: bayW, height: 150, thickness: 300, grade: "M30", isRetaining: false },
      ];
    } else if (templateType === "4_planks") {
      templatePieces = [
        { id: `p-${tNow}-1`, type: "solid_plank", name: "Solid Wall Slab (600mm)", width: bayW, height: 600, thickness: 75, grade: "M30", isRetaining: false },
        { id: `p-${tNow}-2`, type: "solid_plank", name: "Solid Wall Slab (600mm)", width: bayW, height: 600, thickness: 75, grade: "M30", isRetaining: false },
        { id: `p-${tNow}-3`, type: "solid_plank", name: "Solid Wall Slab (600mm)", width: bayW, height: 600, thickness: 75, grade: "M30", isRetaining: false },
        { id: `p-${tNow}-4`, type: "solid_plank", name: "Solid Wall Slab (600mm)", width: bayW, height: 600, thickness: 75, grade: "M30", isRetaining: false },
      ];
    }
    modifyBay(selectedBayIndex, { pieces: templatePieces });
  };

  const filteredProducts = useMemo(() => {
    if (productCategory === "custom") return [];
    return STANDARD_WALL_PRODUCTS.filter(p => {
      if (productCategory === "all") return true;
      if (productCategory === "panels") return p.category === "panel";
      if (productCategory === "columns") return p.category === "post" || p.category === "corner" || p.category === "gate";
      if (productCategory === "footings") return p.category === "footing";
      if (productCategory === "retaining") return p.category === "retaining";
      if (productCategory === "coping") return p.category === "coping";
      return true;
    });
  }, [productCategory]);

  const filteredCustomItems = useMemo(() => {
    return wallLibraryItems.filter(item => {
      const nameUpper = (item.name + " " + item.drawingNo + " " + (item.inputs["elementType"] || "")).toUpperCase();
      const elType = String(item.inputs["elementType"] || "").toLowerCase();
      const isCol = elType.includes("column") || elType.includes("post") || nameUpper.includes("COL") || nameUpper.includes("POST") || nameUpper.includes("CORNER");
      const isFtg = elType.includes("footing") || nameUpper.includes("FOOTING") || nameUpper.includes("PF-");
      const isRet = elType.includes("retaining") || nameUpper.includes("RETAINING") || nameUpper.includes("LRW") || nameUpper.includes("HCRW");
      const isCoping = elType.includes("coping") || nameUpper.includes("COPING") || nameUpper.includes("CAP");
      const isPanel = !isCol && !isFtg && !isRet && !isCoping;

      if (productCategory === "all" || productCategory === "custom") return true;
      if (productCategory === "panels") return isPanel;
      if (productCategory === "columns") return isCol;
      if (productCategory === "footings") return isFtg;
      if (productCategory === "retaining") return isRet;
      if (productCategory === "coping") return isCoping;
      return true;
    });
  }, [wallLibraryItems, productCategory]);

  const handleAddCustomItemTo3D = (item: CustomizedItem, mode: "fit" | "new_bay" = "fit") => {
    const nameUpper = (item.name + " " + item.drawingNo + " " + (item.inputs["elementType"] || "")).toUpperCase();
    const isCol =
      nameUpper.includes("COL") ||
      nameUpper.includes("CORNER") ||
      nameUpper.includes("POST") ||
      item.inputs["elementType"] === "column";
    const isFtg =
      !isCol &&
      (nameUpper.includes("FOOTING") ||
        nameUpper.includes("PF-") ||
        nameUpper.includes("FOUNDATION") ||
        item.inputs["elementType"] === "footing");
    const isRet =
      nameUpper.includes("RETAINING") ||
      item.inputs["elementType"] === "retaining" ||
      Boolean(item.inputs["isRetaining"]) ||
      (item.features && item.features.some(f => f.toLowerCase().includes("retaining")));
    const isCoping =
      nameUpper.includes("COPING") || item.inputs["elementType"] === "coping";

    const itemLen =
      Number(item.inputs["length"]) ||
      Number(item.inputs["spacing"]) ||
      Number(item.inputs["width"]) ||
      (isCol ? 350 : isFtg ? 2500 : 6820);

    const itemH =
      Number(item.inputs["height"]) ||
      Number(item.inputs["depth"]) ||
      (isCoping ? 150 : isFtg ? 700 : isCol ? 3400 : 1200);

    const itemT =
      Number(item.inputs["thickness"]) ||
      Number(item.inputs["wallT"]) ||
      (isRet ? 150 : isCoping ? 300 : isCol ? 450 : isFtg ? 1250 : 120);

    if (mode === "new_bay") {
      const bayLen = isCol || isFtg ? (currentBay?.length || 6820) : itemLen;
      const newBayId = `bay-${Date.now().toString(36)}-${bays.length + 1}`;
      const newPiece: PanelPiece = {
        id: `p-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        type: isRet ? "hcs_retaining" : isCoping ? "coping_beam" : "hcs_wall",
        name: item.name,
        width: bayLen,
        height: itemH,
        thickness: itemT,
        grade: String(item.inputs["grade"] ?? "M40"),
        isRetaining: isRet,
        isCustom: true,
        customItemId: item.id,
        customBBS: item.customBBS ?? (item.inputs["customBBS"] ? String(item.inputs["customBBS"]) : undefined),
      };

      const newBay: BaySpec = {
        id: newBayId,
        length: bayLen,
        angle: 0,
        groundDelta: 0,
        isGate: false,
        hasRetaining: isRet,
        wallTiers: isCoping ? 1 : 2,
        panelType: "hcs",
        hasCoping: !isCoping,
        pieces: isCol || isFtg ? undefined : [newPiece],
        ...(isCol && {
          post: {
            type: "custom",
            width: Number(item.inputs["width"]) || 350,
            depth: Number(item.inputs["depth"]) || 450,
            extraHeight: 0,
          },
        }),
        ...(isFtg && {
          footing: {
            length: Number(item.inputs["baseLength"] || item.inputs["length"] || 2500),
            width: Number(item.inputs["baseWidth"] || item.inputs["depth"] || 1250),
            thickness: Number(item.inputs["baseThickness"] || item.inputs["thickness"] || 200),
            socketDepth: Number(item.inputs["pocketDepth"] || 500),
            depthBelowGround: 1200,
          },
        }),
      };

      const nextBays = [...bays, newBay];
      updateBays(nextBays);
      setSelectedBayIndex(nextBays.length - 1);
      toast.success(`Added New Bay #${nextBays.length} with "${item.name}" into 3D Layout!`);
      return;
    }

    // Mode === "fit" (into currently selected bay)
    if (isCol) {
      modifyBay(selectedBayIndex, {
        post: {
          type: "custom",
          width: Number(item.inputs["width"]) || 350,
          depth: Number(item.inputs["depth"]) || 450,
          extraHeight: 0,
        },
      });
      toast.success(`Applied custom post "${item.name}" to Bay ${selectedBayIndex + 1} in 3D Layout!`);
      return;
    }

    if (isFtg) {
      modifyBay(selectedBayIndex, {
        footing: {
          length: Number(item.inputs["baseLength"] || item.inputs["length"] || 2500),
          width: Number(item.inputs["baseWidth"] || item.inputs["depth"] || 1250),
          thickness: Number(item.inputs["baseThickness"] || item.inputs["thickness"] || 200),
          socketDepth: Number(item.inputs["pocketDepth"] || 500),
          depthBelowGround: 1200,
        },
      });
      toast.success(`Applied custom footing "${item.name}" to Bay ${selectedBayIndex + 1} in 3D Layout!`);
      return;
    }

    // Panel / Retaining / Coping piece
    const bayW = currentBay?.length || 6820;
    const newPiece: PanelPiece = {
      id: `p-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      type: isRet ? "hcs_retaining" : isCoping ? "coping_beam" : "hcs_wall",
      name: item.name,
      width: itemLen || bayW,
      height: itemH,
      thickness: itemT,
      grade: String(item.inputs["grade"] ?? "M40"),
      isRetaining: isRet,
      isCustom: true,
      customItemId: item.id,
      customBBS: item.customBBS ?? (item.inputs["customBBS"] ? String(item.inputs["customBBS"]) : undefined),
    };

    const updatedPieces = [...currentPieces, newPiece];
    modifyBay(selectedBayIndex, {
      pieces: updatedPieces,
      ...(isRet ? { hasRetaining: true } : {}),
    });
    toast.success(`Fitted custom "${item.name}" into Bay ${selectedBayIndex + 1} in 3D Layout!`);
  };

  const renderStandardCard = (prod: StandardProduct) => (
    <div
      key={prod.id}
      className="rounded border border-border bg-card p-1.5 text-xs transition-all hover:border-primary/50 shadow-2xs"
    >
      <div className="flex items-start justify-between gap-1">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <span className="rounded bg-muted px-1 py-0.2 font-mono text-[7px] font-bold text-muted-foreground shrink-0 border border-border">
              STANDARD
            </span>
            <strong className="block truncate text-[10px] font-semibold leading-tight text-foreground" title={prod.name}>
              {prod.name}
            </strong>
          </div>
          <span className="font-mono text-[8px] text-primary">{prod.code}</span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <Button
            size="sm"
            variant="secondary"
            className="h-5 px-1.5 text-[8px] font-bold cursor-pointer"
            disabled={disabled}
            onClick={() => addPieceToCurrentBay(prod)}
            title={`Fit 1× ${prod.name} into selected Bay ${selectedBayIndex + 1}`}
          >
            <Plus className="size-2 mr-0.5" /> Fit
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-5 px-1 text-[7.5px] font-semibold cursor-pointer border-border hover:bg-muted"
            disabled={disabled}
            onClick={() => {
              const newBayLen = prod.length && prod.length >= 1000 ? prod.length : 6820;
              const newPiece: PanelPiece = {
                id: `p-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
                type: prod.category === "retaining" ? "hcs_retaining" : prod.category === "coping" ? "coping_beam" : "hcs_wall",
                name: prod.name,
                width: newBayLen,
                height: prod.height || 1200,
                thickness: prod.thickness || 120,
                grade: prod.grade || "M40",
                isRetaining: prod.category === "retaining",
              };
              const newBay: BaySpec = {
                id: `bay-${Date.now()}`,
                length: newBayLen,
                angle: 0,
                groundDelta: 0,
                isGate: false,
                pieces: [newPiece],
              };
              updateBays([...bays, newBay]);
              setSelectedBayIndex(bays.length);
              toast.success(`Appended new Bay #${bays.length + 1} with ${prod.name}`);
            }}
            title={`Add new bay with ${prod.name} to 3D Layout`}
          >
            +Bay
          </Button>
        </div>
      </div>
      <div className="mt-1 flex items-center justify-between font-mono text-[7.5px] text-muted-foreground border-t border-border/40 pt-0.5">
        <span>{prod.length}×{prod.height}×{prod.thickness}</span>
        <span>{prod.grade}</span>
        <span>{prod.weightTonnes}t</span>
      </div>
    </div>
  );

  const renderCustomCard = (item: CustomizedItem) => (
    <div
      key={item.id}
      className="rounded border border-primary/35 bg-primary/[0.04] p-1.5 text-xs transition-all hover:border-primary shadow-2xs"
    >
      <div className="flex items-start justify-between gap-1">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <span className="rounded bg-primary/20 px-1 py-0.2 font-mono text-[7px] font-bold text-primary shrink-0">
              CUSTOM
            </span>
            <strong className="block truncate text-[10px] font-semibold leading-tight text-foreground" title={item.name}>
              {item.name}
            </strong>
          </div>
          <span className="font-mono text-[8px] text-primary/80 block truncate">
            {item.drawingNo}
          </span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <Button
            size="sm"
            variant="default"
            className="h-5 px-1.5 text-[8px] font-bold cursor-pointer"
            disabled={disabled}
            onClick={() => handleAddCustomItemTo3D(item, "fit")}
            title={`Fit 1× "${item.name}" into Bay ${selectedBayIndex + 1} in 3D Layout`}
          >
            <Plus className="size-2 mr-0.5" /> Fit
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-5 px-1 text-[7.5px] font-semibold cursor-pointer border-primary/30 hover:bg-primary/10"
            disabled={disabled}
            onClick={() => handleAddCustomItemTo3D(item, "new_bay")}
            title={`Add new bay with "${item.name}" to 3D Layout`}
          >
            +Bay
          </Button>
        </div>
      </div>
      <div className="mt-1 flex items-center justify-between font-mono text-[7.5px] text-muted-foreground border-t border-border/40 pt-0.5">
        <span className="truncate max-w-[85px]">{item.metrics.dimensions || "Custom"}</span>
        <span>{String(item.inputs["grade"] || "M40")}</span>
        <span>{item.metrics.weight}t</span>
      </div>
      {item.features && item.features.length > 0 && (
        <div className="mt-1 text-[7px] text-muted-foreground truncate font-sans">
          • {item.features[0]}
        </div>
      )}
    </div>
  );

  const totalLengthM = (bays.reduce((s, b) => s + b.length, 0) / 1000).toFixed(1);
  const totalAngleTurns = bays.filter(b => Math.abs(b.angle || 0) > 0.5).length;

  const stackRetainingH = currentPieces.filter(p => p.isRetaining).reduce((s, p) => s + p.height, 0);
  const stackWallH = currentPieces.filter(p => !p.isRetaining).reduce((s, p) => s + p.height, 0);
  const stackTotalH = stackRetainingH + stackWallH;

  return (
    <div className={cn("flex flex-col h-full min-h-[560px] overflow-hidden rounded-md border border-border bg-card", className)}>
      {/* Studio Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-1.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="grid size-6 place-items-center rounded bg-primary/20 text-primary text-xs font-bold shrink-0">
            🎮
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-xs font-bold tracking-tight truncate">Compound Wall Studio</h3>
              <span className="rounded bg-primary/10 px-1.5 py-0.2 font-mono text-[8.5px] font-bold text-primary shrink-0">
                {totalLengthM}m · {bays.length} BAYS
              </span>
            </div>
          </div>
        </div>

        {/* Quick Presets Dropdown & Studio Actions */}
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Alignment Presets"
            value=""
            onChange={e => {
              const p = ALIGNMENT_PRESETS.find(x => x.name === e.target.value);
              if (p) applyPreset(p);
            }}
            disabled={disabled}
            className="h-6 rounded border border-input bg-background px-1.5 font-mono text-[9.5px] text-foreground cursor-pointer focus:ring-1 focus:ring-primary"
          >
            <option value="">Apply Alignment Preset…</option>
            {ALIGNMENT_PRESETS.map(p => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>

          {/* Column Height Quick Text Box */}
          <div className="flex items-center gap-1 bg-background/90 border border-input rounded px-1.5 py-0.5" title="Global Column / Post Height for all posts in 3D">
            <span className="text-[8.5px] font-mono text-muted-foreground whitespace-nowrap font-medium">Col H:</span>
            <input
              type="number"
              step={50}
              min={1000}
              max={7000}
              value={Number(inputs?.["postHeight"]) || 3400}
              onChange={e => {
                const val = Number(e.target.value);
                const nextBays = bays.map(b => ({
                  ...b,
                  post: {
                    ...(b.post || { type: "h-col" as const, width: 250, depth: 350, extraHeight: 0 }),
                    height: val,
                  }
                }));
                setBays(nextBays);
                onChange({
                  ...inputs,
                  postHeight: val,
                  baysConfig: JSON.stringify(nextBays),
                });
              }}
              className="h-5 w-14 text-center font-mono text-[9.5px] font-bold bg-transparent border-0 focus:outline-none p-0 text-foreground"
              placeholder="3400"
            />
            <span className="text-[8px] font-mono text-muted-foreground">mm</span>
          </div>

          <Button
            size="sm"
            variant="default"
            className="h-6 text-[10px] font-semibold gap-1 px-2"
            disabled={disabled}
            onClick={() => addBay()}
          >
            <Plus className="size-3" /> Add Bay
          </Button>

          <Button
            size="sm"
            variant="outline"
            className="h-6 text-[9.5px] font-semibold gap-1 px-1.5 text-danger hover:text-danger"
            disabled={disabled}
            onClick={() => {
              if (confirm("Reset and clear all bays to start with a blank single bay?")) {
                resetAllBays();
              }
            }}
            title="Clear all bays and start clean"
          >
            <Trash2 className="size-2.5" /> Clear All
          </Button>
        </div>
      </div>

      {/* Product Catalog Body */}
      <div className="flex flex-col flex-1 min-h-0 overflow-hidden bg-muted/10">
          <div className="flex items-center justify-between border-b border-border p-2 bg-muted/30 shrink-0">
            <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-primary">
              Product Catalog
            </span>
            <span className="font-mono text-[8.5px] text-muted-foreground">
              {filteredProducts.length + filteredCustomItems.length} Products
            </span>
          </div>

          {/* Category Filter Tabs */}
          <div className="flex flex-wrap gap-1 border-b border-border bg-muted/50 p-1 text-[8px] font-medium shrink-0">
            {([
              ["all", "All"],
              ["footings", "Footing"],
              ["columns", "Column"],
              ["retaining", "Retaining"],
              ["panels", "Wall Slab"],
              ["coping", "Coping"],
              ["custom", "Custom ✨"],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setProductCategory(id)}
                className={cn(
                  "rounded px-1.5 py-0.5 transition-colors text-center cursor-pointer font-medium",
                  productCategory === id
                    ? "bg-background font-bold text-primary shadow-xs border border-border/80"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                )}
                title={label}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Product Cards List */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {/* If "Custom" tab is active */}
            {productCategory === "custom" && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-0.5 text-[8.5px] font-bold text-primary">
                  <span>CUSTOM PIECES ({filteredCustomItems.length})</span>
                  <span className="font-mono text-[7px] text-muted-foreground">CAD LIBRARY</span>
                </div>
                {filteredCustomItems.map(item => renderCustomCard(item))}
                {filteredCustomItems.length === 0 && (
                  <div className="rounded border border-dashed border-border p-4 text-center text-[9.5px] text-muted-foreground">
                    No custom pieces found for Compound Wall.
                  </div>
                )}
              </div>
            )}

            {/* If "All" tab is active: show standard products, then custom library section */}
            {productCategory === "all" && (
              <>
                <div className="px-0.5 text-[8px] font-bold text-muted-foreground uppercase tracking-wider">
                  Standard Library ({filteredProducts.length})
                </div>
                {filteredProducts.map(prod => renderStandardCard(prod))}

                {filteredCustomItems.length > 0 && (
                  <div className="pt-2 border-t border-border/60 space-y-1.5">
                    <div className="flex items-center justify-between px-0.5 text-[8.5px] font-bold text-primary">
                      <span>CUSTOM PIECES ({filteredCustomItems.length})</span>
                      <span className="rounded bg-primary/10 px-1 font-mono text-[7px] text-primary">CAD</span>
                    </div>
                    {filteredCustomItems.map(item => renderCustomCard(item))}
                  </div>
                )}
              </>
            )}

            {/* Specific Category (panels, columns, footings) */}
            {productCategory !== "custom" && productCategory !== "all" && (
              <>
                {filteredProducts.map(prod => renderStandardCard(prod))}
                {filteredCustomItems.length > 0 && (
                  <div className="pt-2 border-t border-border/60 space-y-1.5">
                    <div className="px-0.5 text-[8px] font-bold text-primary">
                      CUSTOM {productCategory.toUpperCase()} ({filteredCustomItems.length})
                    </div>
                    {filteredCustomItems.map(item => renderCustomCard(item))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      
{/* Modal: Select Customized Wall Piece from Library */}
      {libraryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-xs">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-border bg-muted/40 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Sparkles className="size-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    Insert Customized Piece into Bay #{selectedBayIndex + 1}
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Select a customized precast wall panel or stepped piece saved in your library.
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setLibraryModalOpen(false)}
                className="size-7 cursor-pointer"
              >
                <X className="size-4" />
              </Button>
            </div>

            {/* List of library items */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {wallLibraryItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  No customized wall items found. You can import PDF / CAD drawings to add customized wall panels to your library.
                </div>
              ) : (
                wallLibraryItems.map(item => (
                  <div
                    key={item.id}
                    className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border border-border bg-background p-3.5 hover:border-primary/50 transition-colors"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-foreground">{item.name}</span>
                        <span className="rounded bg-primary/10 px-2 py-0.5 font-mono text-[9px] font-bold text-primary">
                          {item.drawingNo}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {item.metrics.dimensions} · Concrete: {item.metrics.concrete} m³ · Steel: {item.metrics.steel} kg
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {item.features.map((f, fi) => (
                          <span
                            key={fi}
                            className="rounded bg-muted px-1.5 py-0.5 text-[9px] text-muted-foreground"
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                    </div>

                    <Button
                      size="sm"
                      onClick={() => handleSelectLibraryItem(item)}
                      className="shrink-0 gap-1 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
                    >
                      Insert into Stack
                    </Button>
                  </div>
                ))
              )}
            </div>

            <div className="border-t border-border bg-muted/20 px-5 py-3 flex justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setLibraryModalOpen(false)}
                className="text-xs cursor-pointer"
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
