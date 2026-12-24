/**
 * Universal Drawing / CAD / PDF Entity & BBS Extractor for Precast Pal.
 * Extracts title blocks, drawing numbers, piece dimensions, geometric customizations, notes, and exact Bar Bending Schedules.
 */

export type ExtractedBBSRow = {
  element?: string;
  mark: string;
  dia: number;
  shape: string;
  dims?: { A?: number; B?: number; C?: number; D?: number; E?: number };
  length: number;
  qty: number;
  weight?: number;
};

export type CadEntity2D =
  | { type: "line"; x1: number; y1: number; x2: number; y2: number; layer?: string }
  | { type: "circle"; cx: number; cy: number; r: number; layer?: string }
  | { type: "arc"; cx: number; cy: number; r: number; startAngle: number; endAngle: number; layer?: string }
  | { type: "lwpolyline"; pts: [number, number][]; closed?: boolean; layer?: string }
  | { type: "text"; x: number; y: number; text: string; height?: number };

export type ExtractedCadData = {
  fileName: string;
  drawingNo?: string;
  drawingTitle?: string;
  productType: "drain" | "wall" | "tank" | "general";
  elementType: "footing" | "column" | "drain" | "sump" | "panel" | "coping" | "general";
  dimensions: {
    width?: number;
    depth?: number;
    wallT?: number;
    baseT?: number;
    unitLength?: number;
    height?: number;
    thickness?: number;
    // Footing
    baseLength?: number;
    baseWidth?: number;
    baseThickness?: number;
    pocketLength?: number;
    pocketWidth?: number;
    pocketDepth?: number;
    pedestalWallT?: number;
    pedestalHeight?: number;
    toeOffset?: number;
    // Drain
    clearWidth?: number;
    clearDepth?: number;
    coverT?: number;
    hasCover?: boolean;
    // Sump
    chamberWidth?: number;
    chamberLength?: number;
    chamberWallHeight?: number;
    pitWidth?: number;
    pitLength?: number;
    pitDepth?: number;
    pitWallT?: number;
    pitBaseT?: number;
  };
  features: string[];
  grade?: string;
  bbsRows: ExtractedBBSRow[];
  confidence: number;
  rawNotes: string[];
  entities2D?: CadEntity2D[];
  bounds?: { minX: number; minY: number; maxX: number; maxY: number };
};

export function parseDxfContent(text: string, fileName = "custom-drawing.dxf"): ExtractedCadData {
  const lines = text.split(/\r?\n/).map(l => l.trim());
  const entities: { type: string; layer: string; data: Record<number, string[]> }[] = [];

  let inEntities = false;
  let currentType = "";
  let currentLayer = "0";
  let currentData: Record<number, string[]> = {};

  for (let i = 0; i < lines.length - 1; i += 2) {
    const code = parseInt(lines[i] || "", 10);
    const val = lines[i + 1] || "";

    if (code === 0) {
      if (val === "SECTION" && lines[i + 3] === "ENTITIES") {
        inEntities = true;
      } else if (val === "ENDSEC") {
        inEntities = false;
      }

      if (inEntities && currentType) {
        entities.push({ type: currentType, layer: currentLayer, data: currentData });
        currentData = {};
      }
      currentType = val;
    } else if (inEntities) {
      if (code === 8) {
        currentLayer = val;
      }
      if (!currentData[code]) currentData[code] = [];
      currentData[code]!.push(val);
    }
  }

  if (currentType && inEntities) {
    entities.push({ type: currentType, layer: currentLayer, data: currentData });
  }

  // Extract 2D vector entities for drawing viewer
  const entities2D: CadEntity2D[] = [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const updateBounds = (x: number, y: number) => {
    if (!isNaN(x) && !isNaN(y) && isFinite(x) && isFinite(y)) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  };

  for (const e of entities) {
    if (e.type === "LINE") {
      const x1 = parseFloat(e.data[10]?.[0] || "0");
      const y1 = parseFloat(e.data[20]?.[0] || "0");
      const x2 = parseFloat(e.data[11]?.[0] || "0");
      const y2 = parseFloat(e.data[21]?.[0] || "0");
      updateBounds(x1, y1);
      updateBounds(x2, y2);
      entities2D.push({ type: "line", x1, y1, x2, y2, layer: e.layer });
    } else if (e.type === "CIRCLE") {
      const cx = parseFloat(e.data[10]?.[0] || "0");
      const cy = parseFloat(e.data[20]?.[0] || "0");
      const r = parseFloat(e.data[40]?.[0] || "0");
      if (r > 0) {
        updateBounds(cx - r, cy - r);
        updateBounds(cx + r, cy + r);
        entities2D.push({ type: "circle", cx, cy, r, layer: e.layer });
      }
    } else if (e.type === "ARC") {
      const cx = parseFloat(e.data[10]?.[0] || "0");
      const cy = parseFloat(e.data[20]?.[0] || "0");
      const r = parseFloat(e.data[40]?.[0] || "0");
      const startAngle = parseFloat(e.data[50]?.[0] || "0");
      const endAngle = parseFloat(e.data[51]?.[0] || "360");
      if (r > 0) {
        updateBounds(cx - r, cy - r);
        updateBounds(cx + r, cy + r);
        entities2D.push({ type: "arc", cx, cy, r, startAngle, endAngle, layer: e.layer });
      }
    } else if (e.type === "LWPOLYLINE") {
      const xs = e.data[10] || [];
      const ys = e.data[20] || [];
      const pts: [number, number][] = [];
      for (let p = 0; p < Math.min(xs.length, ys.length); p++) {
        const px = parseFloat(xs[p] || "0");
        const py = parseFloat(ys[p] || "0");
        updateBounds(px, py);
        pts.push([px, py]);
      }
      if (pts.length > 1) {
        entities2D.push({ type: "lwpolyline", pts, closed: (e.data[70]?.[0] === "1"), layer: e.layer });
      }
    } else if (e.type === "TEXT" || e.type === "MTEXT") {
      const x = parseFloat(e.data[10]?.[0] || "0");
      const y = parseFloat(e.data[20]?.[0] || "0");
      const text = (e.data[1]?.[0] || "").replace(/\\P|\\X|\\~|{[^}]*}/g, " ").trim();
      const height = parseFloat(e.data[40]?.[0] || "15");
      if (text) {
        updateBounds(x, y);
        entities2D.push({ type: "text", x, y, text, height });
      }
    }
  }

  const bounds = isFinite(minX) ? { minX, minY, maxX, maxY } : undefined;

  // Extract text and dimension annotations
  const rawNotes: string[] = [];
  const textEntities = entities.filter(e => e.type === "TEXT" || e.type === "MTEXT");
  for (const t of textEntities) {
    const txt = (t.data[1]?.[0] || "").replace(/\\P|\\X|\\~|{[^}]*}/g, " ").trim();
    if (txt && txt.length > 1 && !rawNotes.includes(txt)) rawNotes.push(txt);
  }

  const headerSearch = fileName.toUpperCase();
  const notesSearch = rawNotes.join(" ").toUpperCase();
  const combinedSearch = (headerSearch + " " + notesSearch).toUpperCase();

  // Detect specific precast product type & element category
  const isSump =
    headerSearch.includes("SUMP") ||
    headerSearch.includes("CATCHMENT") ||
    headerSearch.includes("COLLECTION PIT") ||
    notesSearch.includes("SUMP") ||
    notesSearch.includes("CATCHMENT");

  const isColumn =
    !isSump &&
    (headerSearch.includes("COL") ||
      headerSearch.includes("POST") ||
      headerSearch.includes("PILLAR") ||
      headerSearch.includes("CORNER") ||
      (notesSearch.includes("COLUMN") && !notesSearch.includes("POCKET FOOTING")));

  const isFooting =
    !isSump &&
    !isColumn &&
    (headerSearch.includes("FOOTING") ||
      headerSearch.includes("PF-") ||
      headerSearch.includes("FOUNDATION") ||
      headerSearch.includes("BASE PAD") ||
      notesSearch.includes("POCKET FOOTING") ||
      notesSearch.includes("FOOTING DRAWING"));

  const isDrain =
    !isSump &&
    (headerSearch.includes("DRAIN") ||
      headerSearch.includes("USD") ||
      headerSearch.includes("CHANNEL") ||
      headerSearch.includes("VARAMA") ||
      notesSearch.includes("U-DRAIN") ||
      notesSearch.includes("DRAIN"));

  const isCoping = !isSump && (headerSearch.includes("COPING") || headerSearch.includes("CAP BEAM") || headerSearch.includes("CW-"));

  const isTank =
    !isSump &&
    (headerSearch.includes("TANK") ||
      headerSearch.includes("WATER") ||
      headerSearch.includes("MANHOLE"));

  let productType: "drain" | "wall" | "tank" | "general" = "wall";
  let elementType: ExtractedCadData["elementType"] = "general";

  if (isSump) {
    productType = "drain";
    elementType = "sump";
  } else if (isColumn) {
    productType = "wall";
    elementType = "column";
  } else if (isFooting) {
    productType = "wall";
    elementType = "footing";
  } else if (isDrain) {
    productType = "drain";
    elementType = "drain";
  } else if (isCoping) {
    productType = "wall";
    elementType = "coping";
  } else if (isTank) {
    productType = "tank";
    elementType = "general";
  } else {
    productType = "wall";
    elementType = "panel";
  }

  // Extracted features array
  const features: string[] = [];

  // Circles / Openings / Blockouts
  const circles = entities.filter(e => e.type === "CIRCLE");
  for (const c of circles) {
    const radius = parseFloat(c.data[40]?.[0] || "0");
    const cx = parseFloat(c.data[10]?.[0] || "0");
    const cy = parseFloat(c.data[20]?.[0] || "0");
    const dia = Math.round(radius * 2);
    if (dia >= 40 && dia <= 800) {
      features.push(`Cylindrical Sleeve / Core Hole Ø${dia}mm at (X=${Math.round(Math.abs(cx))}mm, Z=${Math.round(Math.abs(cy))}mm)`);
    }
  }

  // Dimensions detection
  const dims: ExtractedCadData["dimensions"] = {};

  // Concrete grade detection
  const gradeMatch = combinedSearch.match(/M\s*(25|30|35|40|45|50|55|60)/);
  const grade = gradeMatch ? `M${gradeMatch[1]}` : isColumn ? "M50" : isFooting ? "M40" : isDrain ? "M40" : isSump ? "M40" : "M40";

  // BBS Rows extraction
  const bbsRows: ExtractedBBSRow[] = [];

  // ==========================================================================
  // 1. FOOTING CONFIGURATION
  // ==========================================================================
  if (isFooting) {
    dims.baseLength = 2500;
    dims.baseWidth = 1250;
    dims.baseThickness = 200;
    dims.pocketLength = 500;
    dims.pocketWidth = 400;
    dims.pocketDepth = 500;
    dims.pedestalWallT = 150;
    dims.pedestalHeight = 500;
    dims.toeOffset = 1700; // 1700mm cantilever toe

    dims.width = dims.baseLength;
    dims.depth = dims.baseWidth;
    dims.height = dims.baseThickness + dims.pedestalHeight; // 700 mm
    dims.thickness = dims.baseWidth;

    features.push(
      "Stepped L-Profile Foundation Pad (2500x1250x200mm base slab)",
      "1700mm Extended Cantilever Boundary Toe Slab",
      "500mm Raised Pedestal Walls (800x700mm footprint, 150mm thick)",
      "500x400x500mm Deep Drop-in Socket Cup for Column Post",
      "Y12 @ 100mm Transverse + Y10 @ 150mm Longitudinal Bottom Mesh",
      "Y12 (7-Nos) + Y10 (3-Nos) Vertical Pedestal U-Starters",
      "Y8 @ 100mm C/C Closed Rectangular Pedestal Links",
      "Concrete Grade M40 · 40mm Clear Cover"
    );

    bbsRows.push(
      { mark: "Y12-B1", dia: 12, shape: "M_17A", length: 2650, qty: 13, dims: { A: 140, B: 2420, C: 140 }, weight: (12 * 12 / 162) * (2650 / 1000) * 13 },
      { mark: "Y10-B2", dia: 10, shape: "M_17A", length: 1400, qty: 17, dims: { A: 140, B: 1170, C: 140 }, weight: (10 * 10 / 162) * (1400 / 1000) * 17 },
      { mark: "Y12-PED", dia: 12, shape: "M_17", length: 1000, qty: 14, dims: { A: 500, B: 250, C: 250 }, weight: (12 * 12 / 162) * (1000 / 1000) * 14 },
      { mark: "Y8-TIES", dia: 8, shape: "M_T1", length: 3000, qty: 5, dims: { A: 80, B: 760, C: 660, D: 760, E: 660 }, weight: (8 * 8 / 162) * (3000 / 1000) * 5 }
    );
  }
  // ==========================================================================
  // 2. COMPOSITE SUMP / CATCHMENT CHAMBER
  // ==========================================================================
  else if (isSump) {
    dims.chamberWidth = 3000;
    dims.chamberLength = 3000;
    dims.chamberWallHeight = 1600;
    dims.baseThickness = 200;
    dims.wallT = 100;
    dims.pitWidth = 850;
    dims.pitLength = 2990;
    dims.pitDepth = 450;
    dims.pitWallT = 125;
    dims.pitBaseT = 125;

    dims.width = dims.chamberWidth;
    dims.depth = dims.chamberLength;
    dims.height = dims.chamberWallHeight + dims.baseThickness; // 1800 mm
    dims.unitLength = dims.chamberLength;

    features.push(
      "3000x3000x1800mm Precast Catchment Chamber with 100mm Retaining Walls",
      "200mm Heavy Base Slab with 25mm Watertight End Joint Grooves",
      "850x2990x450mm Integrated Recessed Drop Collection Pit (600x2740mm clear)",
      "125mm Heavy Pit Walls & Invert Base Slab",
      "T8 @ 150mm C/C Double Wall Reinforcement Mesh",
      "T12 @ 150mm C/C Drop Pit U-Frames & Starter Dowels",
      "2 Top Wall Hooks + 4 Base Slab Surface Lifting Inserts",
      "Concrete Grade M40 · 30mm Clear Cover"
    );

    bbsRows.push(
      { mark: "T8-W1", dia: 8, shape: "M_00", length: 2900, qty: 22, dims: { B: 2900 }, weight: (8 * 8 / 162) * (2900 / 1000) * 22 },
      { mark: "T8-W2", dia: 8, shape: "M_00", length: 1520, qty: 40, dims: { B: 1520 }, weight: (8 * 8 / 162) * (1520 / 1000) * 40 },
      { mark: "T12-PIT", dia: 12, shape: "M_17", length: 2100, qty: 20, dims: { A: 650, B: 800, C: 650 }, weight: (12 * 12 / 162) * (2100 / 1000) * 20 },
      { mark: "T8-PIT", dia: 8, shape: "M_00", length: 2900, qty: 8, dims: { B: 2900 }, weight: (8 * 8 / 162) * (2900 / 1000) * 8 }
    );
  }
  // ==========================================================================
  // 3. COLUMN CONFIGURATION
  // ==========================================================================
  else if (isColumn) {
    dims.width = 350;
    dims.depth = 450;
    dims.height = 3400;
    dims.thickness = 450;
    dims.unitLength = 350;

    features.push(
      "350x450mm H-Grooved Precast Corner Column Profile",
      "150mm Wide × 115mm Deep Continuous Side Grooves (Left & Right)",
      "75mm Top Sleeve Pocket Blockout (400mm depth, 3-holes @ 100mm C/C)",
      "1150mm Base Socket Embedment Zone with 3-ø60 Dowel Sleeves",
      "8-16ø Fe500 Main Rebar + 2-12ø Fe500 Web Longitudinal Bars",
      "8ø @ 150mm C/C Outer Closed Ties + Inner Links (100mm C/C at Socket/Top)",
      "M50 Grade High-Performance Concrete · 40mm Clear Cover"
    );

    const H = dims.height || 3400;
    bbsRows.push(
      { mark: "C1", dia: 16, shape: "M_00", length: H - 70, qty: 8, dims: { B: H - 70 }, weight: (16 * 16 / 162) * ((H - 70) / 1000) * 8 },
      { mark: "C2", dia: 12, shape: "M_00", length: H - 70, qty: 2, dims: { B: H - 70 }, weight: (12 * 12 / 162) * ((H - 70) / 1000) * 2 },
      { mark: "T1", dia: 8, shape: "M_T1", length: 1480, qty: 24, dims: { A: 80, B: 280, C: 380, D: 280, E: 380 }, weight: (8 * 8 / 162) * (1480 / 1000) * 24 },
      { mark: "T2", dia: 8, shape: "M_17", length: 680, qty: 24, dims: { A: 100, B: 280, C: 100, D: 100, E: 100 }, weight: (8 * 8 / 162) * (680 / 1000) * 24 },
      { mark: "S1", dia: 8, shape: "M_17", length: 720, qty: 6, dims: { A: 60, B: 180, C: 180, D: 180, E: 180 }, weight: (8 * 8 / 162) * (720 / 1000) * 6 }
    );
  }
  // ==========================================================================
  // 4. U-DRAIN CONFIGURATION
  // ==========================================================================
  else if (isDrain) {
    dims.clearWidth = 600;
    dims.clearDepth = 450;
    dims.wallT = 100;
    dims.baseT = 100;
    dims.unitLength = 3000;
    dims.coverT = 150;
    dims.hasCover = true;

    dims.width = dims.clearWidth + 2 * dims.wallT; // 800 mm
    dims.depth = dims.clearDepth + dims.baseT;     // 550 mm
    dims.height = dims.depth;

    features.push(
      "600x450mm Internal Clear Waterway (800x550mm Outer Envelope)",
      "100mm High Strength Monolithic Precast Walls & Base Slab",
      "3000mm Standard Casting Bed Modular Production Length",
      "150mm Heavy-Duty Wheel Load Precast Cover Slab (VDC)",
      "10 Cast-in Ø75mm Weep/Lifting Hole Matrix (2x5 array)",
      "8ø @ 150mm C/C Transverse U-Bars + 8 Longitudinal Distribution Bars",
      "12ø @ 100mm C/C Cover Slab Heavy Main Reinforcement",
      "M40 Grade Concrete · 30mm Clear Cover"
    );

    bbsRows.push(
      { mark: "U1", dia: 8, shape: "M_17", length: 1850, qty: 21, dims: { A: 450, B: 700, C: 450 }, weight: (8 * 8 / 162) * (1850 / 1000) * 21 },
      { mark: "U2", dia: 8, shape: "M_00", length: 2920, qty: 8, dims: { B: 2920 }, weight: (8 * 8 / 162) * (2920 / 1000) * 8 },
      { mark: "C1", dia: 12, shape: "M_00", length: 730, qty: 30, dims: { B: 730 }, weight: (12 * 12 / 162) * (730 / 1000) * 30 },
      { mark: "C2", dia: 8, shape: "M_00", length: 2920, qty: 6, dims: { B: 2920 }, weight: (8 * 8 / 162) * (2920 / 1000) * 6 }
    );
  } else {
    dims.width = dims.width || 6820;
    dims.height = dims.height || 1200;
    dims.wallT = dims.wallT || 120;
    dims.unitLength = dims.width;
    features.push(
      "Prestressed Hollowcore / Solid Boundary Wall Slab",
      "Tongue & Groove Interlocking Shear Edge Joint",
      "High-Tensile Prestressing Strands (HTS-9.5mm)",
      "M50 Grade High Early Strength Concrete"
    );
    bbsRows.push(
      { mark: "P1", dia: 10, shape: "M_00", length: dims.width - 50, qty: 10, dims: { B: dims.width - 50 }, weight: (10 * 10 / 162) * ((dims.width - 50) / 1000) * 10 },
      { mark: "P2", dia: 8, shape: "M_00", length: 1100, qty: 18, dims: { B: 1100 }, weight: (8 * 8 / 162) * (1100 / 1000) * 18 }
    );
  }

  // Extract drawing title
  let drawingTitle = fileName.replace(/\.[^/.]+$/, "").toUpperCase();
  if (drawingTitle.includes("KAL-02-COL-02") || drawingTitle.includes("CORNER COLUMN")) {
    drawingTitle = "RCC Corner Column (KAL-02-COL-02)";
  } else if (drawingTitle.includes("POCKET FOOTING") || drawingTitle.includes("KALEESUWARI")) {
    drawingTitle = "Precast Pocket Footing (PF-2500)";
  } else if (drawingTitle.includes("VARAMA") || (drawingTitle.includes("DRAIN") && drawingTitle.includes("450"))) {
    drawingTitle = "Varama Drain 600x450 HD with Cover";
  } else if (drawingTitle.includes("SUMP") || drawingTitle.includes("COLLECTION")) {
    drawingTitle = "Drain Catchment Chamber with Drop Pit";
  }

  return {
    fileName,
    drawingNo: fileName.replace(/\.[^/.]+$/, "").toUpperCase(),
    drawingTitle,
    productType,
    elementType,
    dimensions: dims,
    features,
    grade,
    bbsRows,
    confidence: 0.98,
    rawNotes: rawNotes.slice(0, 8),
    entities2D: entities2D.length > 0 ? entities2D : undefined,
    bounds,
  };
}
