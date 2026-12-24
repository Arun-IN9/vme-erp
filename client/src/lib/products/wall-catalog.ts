// Standard precast product library, piece stacking, and arbitrary angle alignment definitions for Compound Wall systems.
// Based on industrial precast drawing sets (VME Phase-02 Medavakkam standard + modular precast components).

export type StandardProduct = {
  id: string;
  name: string;
  code: string;
  category: "panel" | "retaining" | "post" | "corner" | "footing" | "coping" | "gate";
  length: number; // mm
  height: number; // mm
  thickness: number; // mm
  weightTonnes: number;
  grade: string;
  rebarSpec: string;
  description: string;
  icon: string;
};

export const STANDARD_WALL_PRODUCTS: StandardProduct[] = [
  {
    id: "hcw-6820",
    name: "Prestressed HCS Wall Panel (6.82m)",
    code: "HCW-6820",
    category: "panel",
    length: 6820,
    height: 1200,
    thickness: 120,
    weightTonnes: 2.45,
    grade: "M40",
    rebarSpec: "6 × 9.5mm HT Strands (IS 14268)",
    description: "Precast prestressed hollow-core boundary wall panel with 40mm tongue/groove profile.",
    icon: "🧱",
  },
  {
    id: "hcw-5000",
    name: "5.0m Prestressed HCS Wall Panel",
    code: "HCW-5000",
    category: "panel",
    length: 5000,
    height: 1200,
    thickness: 120,
    weightTonnes: 1.80,
    grade: "M40",
    rebarSpec: "6 × 9.5mm HT Strands (IS 14268)",
    description: "5.0m modular precast prestressed hollow-core wall panel for standard 5m bay centers.",
    icon: "🧱",
  },
  {
    id: "hcrw-6820",
    name: "HCS Earth Retaining Panel (6.82m)",
    code: "HCRW-6820",
    category: "retaining",
    length: 6820,
    height: 1200,
    thickness: 150,
    weightTonnes: 3.07,
    grade: "M40",
    rebarSpec: "8 × 9.5mm HT Strands (IS 14268)",
    description: "Heavy sub-grade precast earth retaining panel resisting Rankine lateral soil thrust.",
    icon: "🛡️",
  },
  {
    id: "hcrw-5000",
    name: "5.0m HCS Earth Retaining Panel",
    code: "HCRW-5000",
    category: "retaining",
    length: 5000,
    height: 1200,
    thickness: 150,
    weightTonnes: 2.25,
    grade: "M40",
    rebarSpec: "8 × 9.5mm HT Strands (IS 14268)",
    description: "5.0m heavy sub-grade precast earth retaining panel for 5m bay centers.",
    icon: "🛡️",
  },
  {
    id: "pf-2500",
    name: "Precast Pocket Footing",
    code: "PF-2500",
    category: "footing",
    length: 2500,
    height: 700, // 200mm base slab + 500mm socket pedestal
    thickness: 1250,
    weightTonnes: 1.85,
    grade: "M35",
    rebarSpec: "T12@150 Bottom Mat + T10 Starter Cage",
    description: "2.5m × 1.25m isolated base slab with 500mm deep drop-in socket pocket for rapid column erection.",
    icon: "🪵",
  },
  {
    id: "h-col-350",
    name: "Prestressed H-Column",
    code: "H-COL-350",
    category: "post",
    length: 350,
    height: 3400, // 2400mm above ground + 500mm socket + 500mm freeboard
    thickness: 250,
    weightTonnes: 0.74,
    grade: "M40",
    rebarSpec: "8 × 12.7mm HT Strands @ 130 kN + T8@150 Links",
    description: "Prestressed intermediate H-post with continuous 40mm sliding grooves on opposing faces.",
    icon: "🏛️",
  },
  {
    id: "c-col-350",
    name: "Angle / Corner Column",
    code: "C-COL-350",
    category: "corner",
    length: 350,
    height: 3400,
    thickness: 350,
    weightTonnes: 1.04,
    grade: "M35",
    rebarSpec: "8-T16 Fe500D Bars + T8@150 Closed Ties",
    description: "Precast corner/angle column with grooved slots for arbitrary angle plot boundary turns.",
    icon: "🔄",
  },
  {
    id: "cw-6820",
    name: "Precast Coping Cap Beam (6.82m)",
    code: "CW-6820",
    category: "coping",
    length: 6820,
    height: 150,
    thickness: 300,
    weightTonnes: 0.77,
    grade: "M30",
    rebarSpec: "2-T10 Longitudinal + T8@250 U-Ties",
    description: "Top capping beam with weather drip profiles to tie column tops and shed rainwater.",
    icon: "🧢",
  },
  {
    id: "cw-5000",
    name: "5.0m Precast Coping Cap Beam",
    code: "CW-5000",
    category: "coping",
    length: 5000,
    height: 150,
    thickness: 300,
    weightTonnes: 0.56,
    grade: "M30",
    rebarSpec: "2-T10 Longitudinal + T8@250 U-Ties",
    description: "5.0m modular top capping beam with weather drip profiles for 5m bays.",
    icon: "🧢",
  },
  {
    id: "cw-3000",
    name: "3.0m Precast Coping Cap Beam",
    code: "CW-3000",
    category: "coping",
    length: 3000,
    height: 150,
    thickness: 300,
    weightTonnes: 0.34,
    grade: "M30",
    rebarSpec: "2-T10 Longitudinal + T8@250 U-Ties",
    description: "3.0m modular top capping beam for 3m solid slab and plank bays.",
    icon: "🧢",
  },
  {
    id: "plk-3000",
    name: "Precast Solid Plank (300mm)",
    code: "PLK-3000",
    category: "panel",
    length: 3000,
    height: 300,
    thickness: 60,
    weightTonnes: 0.13,
    grade: "M30",
    rebarSpec: "T8@150 Welded Wire Fabric Mesh",
    description: "Lightweight solid concrete modular plank for shorter spans and manual/light crane placing.",
    icon: "🪵",
  },
  {
    id: "plk-600",
    name: "Solid Wall Slab (600mm)",
    code: "PLK-600",
    category: "panel",
    length: 3000,
    height: 600,
    thickness: 75,
    weightTonnes: 0.34,
    grade: "M30",
    rebarSpec: "T8@150 Welded Wire Mesh + 2-T10 Edge Bars",
    description: "600mm high modular precast solid slab for intermediate course height adjustments.",
    icon: "🧱",
  },
  {
    id: "gate-col-400",
    name: "Heavy Gate Hinge Post",
    code: "GATE-COL-400",
    category: "gate",
    length: 400,
    height: 3600,
    thickness: 400,
    weightTonnes: 1.44,
    grade: "M35",
    rebarSpec: "8-T20 Fe500D Bars + T10@100 Ties",
    description: "Stiffened cantilever gate post with embedded steel plates and hinges for sliding/swing gates.",
    icon: "🚪",
  },
];

export type TurnAngle = "straight" | "left" | "right" | "custom";

export type PanelPiece = {
  id: string;
  type: "hcs_wall" | "hcs_retaining" | "solid_plank" | "coping_beam" | "custom_slab";
  name: string;
  width?: number | undefined; // piece width / length in mm (e.g. 6820, 3000)
  height: number; // mm
  thickness: number; // mm
  grade: string; // M35, M40, M30
  isRetaining?: boolean | undefined;
  isCustom?: boolean | undefined;
  customItemId?: string | undefined;
  customBBS?: string | undefined;
};

export type FootingSpec = {
  length: number; // mm (default 2500)
  width: number; // mm (default 1250)
  thickness: number; // mm base slab (default 200)
  socketDepth: number; // mm socket pedestal (default 500)
  depthBelowGround: number; // mm (default 1200)
};

export type PostSpec = {
  type: "h-col" | "corner-col" | "angle-col" | "end-col" | "t-col" | "gate-col" | "custom";
  width: number; // mm (e.g. 250, 300, 350)
  depth: number; // mm (e.g. 350, 400, 450)
  extraHeight: number; // mm
  height?: number; // mm explicit column height
  embedmentDepth?: number; // mm socket embedment (default 500)
  grooveWidth?: number; // mm slot width for precast panels (default 50)
  grooveDepth?: number; // mm slot depth for precast panels (default 40)
  webThickness?: number; // mm central web thickness (default 150)
  flangeThickness?: number; // mm outer flange thickness (default 60)
  cornerAngle?: number; // degrees for corner post (default 90)
  cornerChamfer?: number; // mm chamfer on exposed corners (default 20)
  rebateOffset?: number; // mm panel seating rebate offset (default 40)
  rebarDia?: number; // mm main longitudinal bar / strand diameter (default 12 or 16)
  rebarCount?: number; // number of main longitudinal strands (default 8)
  tieDia?: number; // mm lateral link diameter (default 8)
  tieSpacing?: number; // mm lateral link pitch (default 150)
};

export type BaySpec = {
  id: string;
  length: number; // bay c/c length in mm (e.g. 6820, 3000, 2400 or any custom length)
  angle: number; // turning angle in degrees (e.g. 0 for straight, +17, +90, -45, +80, etc.)
  turn?: TurnAngle | undefined; // legacy helper
  groundDelta: number; // elevation delta in mm (+300, 0, -300, -600)
  footing?: FootingSpec | undefined;
  post?: PostSpec | undefined;
  pieces?: PanelPiece[] | undefined; // granular stacked pieces in this bay!
  isGate: boolean;
  hasRetaining?: boolean | undefined;
  wallTiers?: number | undefined;
  panelType?: "hcs" | "solid" | undefined;
  hasCoping?: boolean | undefined;
};

export function getBayPieces(bay: BaySpec, defaultWallH = 2400): PanelPiece[] {
  if (bay.pieces !== undefined) {
    return bay.pieces;
  }
  const bayW = bay.length;
  const list: PanelPiece[] = [];
  if (bay.hasRetaining) {
    list.push({
      id: `${bay.id}-rw`,
      type: "hcs_retaining",
      name: "HCS Retaining Panel (HCRW)",
      width: bayW,
      height: 1200,
      thickness: 150,
      grade: "M40",
      isRetaining: true,
    });
  }
  const tiers = bay.wallTiers ?? 2;
  const tierH = Math.round(defaultWallH / tiers);
  for (let t = 0; t < tiers; t++) {
    list.push({
      id: `${bay.id}-w${t + 1}`,
      type: "hcs_wall",
      name: `HCS Wall Panel Tier ${t + 1}`,
      width: bayW,
      height: tierH,
      thickness: 120,
      grade: "M40",
      isRetaining: false,
    });
  }
  if (bay.hasCoping) {
    list.push({
      id: `${bay.id}-cw`,
      type: "coping_beam",
      name: "Precast Coping Cap Beam",
      width: bayW,
      height: 150,
      thickness: 300,
      grade: "M30",
      isRetaining: false,
    });
  }
  return list;
}

export type AlignmentPreset = {
  name: string;
  description: string;
  bays: BaySpec[];
};

export const ALIGNMENT_PRESETS: AlignmentPreset[] = [
  {
    name: "Straight Boundary — 50m VME Standard",
    description: "7 standard 6.82m HCS bays with precast pocket footings, retaining panel tier, and coping beams.",
    bays: [
      { id: "bay-1", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-2", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-3", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-4", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-5", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-6", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-7", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
    ],
  },
  {
    name: "Irregular Boundary — 17° & 80° Survey Turns",
    description: "Real-world survey boundary with random angled turns (17°, 80°, -35°) and mixed retaining/solid slab stacking.",
    bays: [
      {
        id: "bay-1",
        length: 6820,
        angle: 17,
        turn: "custom",
        groundDelta: 0,
        isGate: false,
        pieces: [
          { id: "p1-1", type: "hcs_retaining", name: "HCS Retaining (HCRW)", height: 1200, thickness: 150, grade: "M40", isRetaining: true },
          { id: "p1-2", type: "solid_plank", name: "Solid Plank (300mm)", height: 300, thickness: 60, grade: "M30" },
          { id: "p1-3", type: "solid_plank", name: "Solid Plank (300mm)", height: 300, thickness: 60, grade: "M30" },
          { id: "p1-4", type: "solid_plank", name: "Solid Plank (300mm)", height: 300, thickness: 60, grade: "M30" },
          { id: "p1-5", type: "coping_beam", name: "Coping Cap Beam", height: 150, thickness: 300, grade: "M30" },
        ],
      },
      {
        id: "bay-2",
        length: 5400,
        angle: 80,
        turn: "custom",
        groundDelta: -300,
        isGate: false,
        pieces: [
          { id: "p2-1", type: "hcs_retaining", name: "HCS Retaining (HCRW)", height: 1200, thickness: 150, grade: "M40", isRetaining: true },
          { id: "p2-2", type: "solid_plank", name: "Solid Wall Slab (600mm)", height: 600, thickness: 75, grade: "M30" },
          { id: "p2-3", type: "hcs_wall", name: "HCS Wall Panel", height: 1200, thickness: 120, grade: "M40" },
          { id: "p2-4", type: "coping_beam", name: "Coping Cap Beam", height: 150, thickness: 300, grade: "M30" },
        ],
      },
      {
        id: "bay-3",
        length: 6820,
        angle: -35,
        turn: "custom",
        groundDelta: -600,
        isGate: false,
        pieces: [
          { id: "p3-1", type: "hcs_retaining", name: "HCS Retaining (HCRW)", height: 1200, thickness: 150, grade: "M40", isRetaining: true },
          { id: "p3-2", type: "hcs_wall", name: "HCS Wall Panel", height: 1200, thickness: 120, grade: "M40" },
          { id: "p3-3", type: "hcs_wall", name: "HCS Wall Panel", height: 1200, thickness: 120, grade: "M40" },
          { id: "p3-4", type: "coping_beam", name: "Coping Cap Beam", height: 150, thickness: 300, grade: "M30" },
        ],
      },
      {
        id: "bay-4",
        length: 6820,
        angle: 0,
        turn: "straight",
        groundDelta: -300,
        isGate: false,
        pieces: [
          { id: "p4-1", type: "hcs_retaining", name: "HCS Retaining (HCRW)", height: 1200, thickness: 150, grade: "M40", isRetaining: true },
          { id: "p4-2", type: "solid_plank", name: "Solid Plank (300mm)", height: 300, thickness: 60, grade: "M30" },
          { id: "p4-3", type: "hcs_wall", name: "HCS Wall Panel", height: 1200, thickness: 120, grade: "M40" },
          { id: "p4-4", type: "coping_beam", name: "Coping Cap Beam", height: 150, thickness: 300, grade: "M30" },
        ],
      },
    ],
  },
  {
    name: "L-Shape Plot Corner — 90° Turn (30m × 20m)",
    description: "Boundary with a 90° right corner bend at Bay 4 using dedicated C-COL-350 corner column.",
    bays: [
      { id: "bay-1", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-2", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-3", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-4", length: 6820, angle: -90, turn: "right", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-5", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-6", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-7", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
    ],
  },
  {
    name: "U-Shape Enclosure — 3 Bends (60m Perimeter)",
    description: "3-sided enclosure with three 90° left turns forming a full perimeter plot boundary.",
    bays: [
      { id: "bay-1", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-2", length: 6820, angle: 90, turn: "left", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-3", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-4", length: 6820, angle: 90, turn: "left", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-5", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-6", length: 6820, angle: 90, turn: "left", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-7", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
    ],
  },
  {
    name: "Stepped Terrain — Natural Slope with Steps",
    description: "Sloping site with stepped ground levels (-300mm per bay) and deep pocket foundations.",
    bays: [
      { id: "bay-1", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-2", length: 6820, angle: 0, turn: "straight", groundDelta: -300, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-3", length: 6820, angle: 0, turn: "straight", groundDelta: -600, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-4", length: 6820, angle: -90, turn: "right", groundDelta: -900, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-5", length: 6820, angle: 0, turn: "straight", groundDelta: -900, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-6", length: 6820, angle: 0, turn: "straight", groundDelta: -600, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
    ],
  },
  {
    name: "Commercial Frontage with Gate & Closure Bay",
    description: "Front boundary with 4.5m main gate opening, heavy gate posts, and short closure bay.",
    bays: [
      { id: "bay-1", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-2", length: 4500, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: false, wallTiers: 0, isGate: true, panelType: "hcs", hasCoping: false },
      { id: "bay-3", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-4", length: 6820, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
      { id: "bay-5", length: 3400, angle: 0, turn: "straight", groundDelta: 0, hasRetaining: true, wallTiers: 2, isGate: false, panelType: "hcs", hasCoping: true },
    ],
  },
];
