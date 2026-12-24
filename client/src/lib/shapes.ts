// VME Reinforcement Shape Library and BBS Detailing Standards (IS 2502 / BS 8666)
// Dimensions are to outer faces as scheduled. Cut length = sum of dimensions − bend deductions (+ hooks for links).
import type { Bar } from "./engine.ts";

export type Dim = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "R";
export type Dims = Partial<Record<Dim, number>>;
export type ShapeCode =
  | "M_00"
  | "M_17"
  | "M_17A"
  | "M_T1"
  | "M_T2"
  | "Shape 1"
  | "Shape 10"
  | "Shape 12"
  | "Rebar Shape 1"
  | "Rebar Shape 6"
  | "Rebar Shape 7"
  | "Rebar Shape 8"
  | "Rebar Shape 21"
  | "Rebar Shape 27"
  // VME Standard Reinforcement Shapes
  | "Straight Bar"
  | "L-Bar 90°"
  | "L-Bar Angle"
  | "U-Bar"
  | "Z-Bar"
  | "Cranked Bar"
  | "Bent-Up Bar"
  | "Hairpin Bar"
  | "Hanger Bar"
  | "Rectangular Closed Link"
  | "Circular Link"
  | "Column Tie"
  | "Beam Stirrup with 135° Hooks"
  | "Chair Bar"
  | "Spiral / Helical Bar"
  | "Multiple-Bend Bar"
  | "Custom Multi-Segment Bar";

/** Inner bend radius. T8/T10 = 2d and T12 ≈ 1.75d reproduce the schedule cut lengths to ±1 mm. */
export const bendRadius = (d: number) => (d >= 12 ? 1.75 * d : 2 * d);
/** Length lost at one bend of `deg` when both legs are dimensioned to the outer face. */
export function bendDeduction(d: number, deg: number) {
  const r = bendRadius(d),
    t = (deg * Math.PI) / 180;
  return 2 * (r + d) * Math.tan(t / 2) - t * (r + d / 2);
}

type Pt = [number, number];
export type ShapeDef = {
  dims: Dim[]; // dimensions the schedule fills for this shape
  length: (x: Record<Dim, number>, d: number) => number;
  sketch: { pts: Pt[]; labels: [Dim, number, number][]; hook?: Pt[] }; // schematic in a 100 × 60 box, y down
  description?: string;
  category?: "Standard" | "Link" | "Cranked" | "Special";
};
const v = bendDeduction;

export const SHAPES: Record<ShapeCode, ShapeDef> = {
  // --- Legacy Consultant Schedule Shapes ---
  M_00: {
    dims: ["B"],
    length: (x) => x.B || x.A || 0,
    sketch: {
      pts: [
        [5, 32],
        [95, 32],
      ],
      labels: [["B", 50, 22]],
    },
    category: "Standard",
    description: "Straight bar without bends",
  },
  M_17: {
    // U-bar: legs B and D, span C (or A, B, C)
    dims: ["B", "C", "D"],
    length: (x, d) =>
      x.A ? x.A + (x.B || 0) + (x.C || 0) - 4 * d : x.B + x.C + x.D - 2 * v(d, 90),
    sketch: {
      pts: [
        [92, 6],
        [14, 6],
        [14, 54],
        [92, 54],
      ],
      labels: [
        ["B", 53, -1],
        ["C", 4, 32],
        ["D", 53, 66],
      ],
    },
    category: "Standard",
    description: "Standard U-Bar (2 × 90° bends, 4d deduction)",
  },
  M_17A: {
    // L-bar: legs B and C (or A and B)
    dims: ["B", "C"],
    length: (x, d) => (x.A ? x.A + (x.B || 0) - 2 * d : x.B + x.C - v(d, 90)),
    sketch: {
      pts: [
        [14, 4],
        [14, 54],
        [92, 54],
      ],
      labels: [
        ["B", 4, 30],
        ["C", 53, 66],
      ],
    },
    category: "Standard",
    description: "Standard 90° L-Bar (1 × 90° bend, 2d deduction)",
  },
  "Shape 1": {
    // hanger: leg A, top B, drop C, return D, tail E — four 90° bends
    dims: ["A", "B", "C", "D", "E"],
    length: (x, d) => x.A + x.B + x.C + x.D + x.E - 4 * v(d, 90),
    sketch: {
      pts: [
        [66, 58],
        [66, 34],
        [16, 34],
        [16, 5],
        [88, 5],
        [88, 58],
      ],
      labels: [
        ["A", 97, 32],
        ["B", 52, -2],
        ["C", 6, 20],
        ["D", 41, 45],
        ["E", 56, 50],
      ],
    },
    category: "Special",
  },
  "Rebar Shape 1": {
    dims: ["A", "B", "C", "D", "E"],
    length: (x, d) => x.A + x.B + x.C + x.D + x.E - 4 * v(d, 90),
    sketch: {
      pts: [
        [66, 58],
        [66, 34],
        [16, 34],
        [16, 5],
        [88, 5],
        [88, 58],
      ],
      labels: [
        ["A", 97, 32],
        ["B", 52, -2],
        ["C", 6, 20],
        ["D", 41, 45],
        ["E", 56, 50],
      ],
    },
    category: "Special",
  },
  "Rebar Shape 6": {
    // U-bar with end hooks: A, B, C, D, E
    dims: ["A", "B", "C", "D", "E"],
    length: (x, d) => x.A + x.B + x.C + x.D + x.E - 4 * v(d, 90),
    sketch: {
      pts: [
        [10, 15],
        [26, 15],
        [26, 52],
        [74, 52],
        [74, 15],
        [90, 15],
      ],
      labels: [
        ["A", 16, 8],
        ["B", 18, 33],
        ["C", 50, 60],
        ["D", 82, 33],
        ["E", 84, 8],
      ],
    },
    category: "Standard",
  },
  "Rebar Shape 7": {
    // U-bar with end hooks: A, B, C, D, E
    dims: ["A", "B", "C", "D", "E"],
    length: (x, d) => x.A + x.B + x.C + x.D + x.E - 4 * v(d, 90),
    sketch: {
      pts: [
        [32, 15],
        [14, 15],
        [14, 52],
        [86, 52],
        [86, 15],
        [68, 15],
      ],
      labels: [
        ["A", 25, 8],
        ["B", 8, 33],
        ["C", 50, 60],
        ["D", 92, 33],
        ["E", 75, 8],
      ],
    },
    category: "Standard",
  },
  "Rebar Shape 8": {
    // Cranked step bar: A, B, C, D
    dims: ["A", "B", "C", "D"],
    length: (x, d) => x.A + x.B + x.C + x.D - 3 * v(d, 90),
    sketch: {
      pts: [
        [10, 15],
        [48, 15],
        [48, 48],
        [90, 48],
      ],
      labels: [
        ["A", 28, 8],
        ["B", 40, 31],
        ["C", 56, 31],
        ["D", 70, 56],
      ],
    },
    category: "Cranked",
  },
  "Rebar Shape 21": {
    // Offset link with hooks: A, B, C, D, E, G
    dims: ["A", "B", "C", "D", "E", "G"],
    length: (x, d) => x.A + x.B + x.C + x.D + x.E + x.G - 5 * v(d, 90),
    sketch: {
      pts: [
        [20, 12],
        [80, 12],
        [80, 50],
        [20, 50],
        [20, 28],
        [42, 28],
      ],
      labels: [
        ["A", 14, 20],
        ["B", 50, 6],
        ["C", 86, 31],
        ["D", 50, 56],
        ["E", 14, 39],
        ["G", 31, 22],
      ],
    },
    category: "Link",
  },
  "Rebar Shape 27": {
    // Inclined cranked bar: A, B, C
    dims: ["A", "B", "C"],
    length: (x, d) => x.A + x.B + x.C - 2 * v(d, 45),
    sketch: {
      pts: [
        [10, 50],
        [45, 50],
        [85, 15],
      ],
      labels: [
        ["A", 27, 56],
        ["B", 65, 30],
        ["C", 90, 12],
      ],
    },
    category: "Cranked",
  },
  "Shape 10": {
    // cranked hanger: leg A, top B, drop C, crank D, tail E
    dims: ["A", "B", "C", "D", "E"],
    length: (x, d) => x.A + x.B + x.C + x.D + x.E - 2 * v(d, 90) - 2 * v(d, 70),
    sketch: {
      pts: [
        [64, 58],
        [64, 40],
        [18, 24],
        [18, 5],
        [88, 5],
        [88, 58],
      ],
      labels: [
        ["A", 97, 32],
        ["B", 52, -2],
        ["C", 8, 15],
        ["D", 34, 40],
        ["E", 54, 52],
      ],
    },
    category: "Special",
  },
  "Shape 12": {
    // bent-up bar: flat B, inclined A
    dims: ["A", "B", "D"],
    length: (x, d) => x.A + x.B - v(d, 60),
    sketch: {
      pts: [
        [6, 54],
        [40, 54],
        [82, 6],
      ],
      labels: [
        ["B", 23, 64],
        ["A", 70, 34],
      ],
    },
    category: "Cranked",
  },
  M_T1: {
    // closed link B/C/D/E with two 135° hooks of A
    dims: ["A", "B", "C", "D", "E"],
    length: (x, d) => x.B + x.C + x.D + x.E + 2 * x.A - 7.6 * d,
    sketch: {
      pts: [
        [16, 5],
        [84, 5],
        [84, 58],
        [16, 58],
        [16, 5],
      ],
      hook: [
        [84, 5],
        [70, 19],
        [76, 5],
        [62, 19],
      ],
      labels: [
        ["B", 50, -2],
        ["C", 5, 32],
        ["D", 50, 69],
        ["E", 94, 32],
        ["A", 66, 26],
      ],
    },
    category: "Link",
  },
  M_T2: {
    // closed rectangular link: sides B and C, lap A
    dims: ["A", "B", "C", "E"],
    length: (x, d) => 2 * (x.B + x.C) + x.A - 2 * d,
    sketch: {
      pts: [
        [12, 18],
        [12, 50],
        [88, 50],
        [88, 14],
        [12, 14],
        [12, 26],
      ],
      labels: [
        ["B", 50, 6],
        ["C", 97, 32],
        ["D", 50, 62],
        ["E", 3, 34],
        ["A", 3, 18],
      ],
    },
    category: "Link",
  },

  // --- Expanded VME Standard Reinforcement Shapes ---
  "Straight Bar": {
    dims: ["A"],
    length: (x) => x.A || x.B || 0,
    sketch: {
      pts: [
        [6, 30],
        [94, 30],
      ],
      labels: [["A", 50, 20]],
    },
    category: "Standard",
    description: "Straight longitudinal reinforcement without bends",
  },
  "L-Bar 90°": {
    dims: ["A", "B"],
    length: (x, d) => (x.A || 0) + (x.B || 0) - 2 * d,
    sketch: {
      pts: [
        [16, 8],
        [16, 52],
        [88, 52],
      ],
      labels: [
        ["A", 7, 30],
        ["B", 52, 62],
      ],
    },
    category: "Standard",
    description: "Standard 90° L-bar corner or starter dowel (1 × 90° bend = 2d deduction)",
  },
  "L-Bar Angle": {
    dims: ["A", "B", "C"], // A, B legs, C bend angle in deg (e.g. 45°, 60°)
    length: (x, d) => {
      const ang = x.C || 45;
      const ded = ang <= 45 ? 1 * d : ang <= 90 ? 2 * d : 3 * d;
      return (x.A || 0) + (x.B || 0) - ded;
    },
    sketch: {
      pts: [
        [14, 50],
        [55, 50],
        [88, 16],
      ],
      labels: [
        ["A", 34, 60],
        ["B", 76, 28],
      ],
    },
    category: "Standard",
    description: "Obtuse or acute angled L-bar for chamfer corners & rakes",
  },
  "U-Bar": {
    dims: ["A", "B", "C"],
    length: (x, d) => (x.A || 0) + (x.B || 0) + (x.C || 0) - 4 * d,
    sketch: {
      pts: [
        [88, 10],
        [16, 10],
        [16, 50],
        [88, 50],
      ],
      labels: [
        ["A", 52, 2],
        ["B", 6, 30],
        ["C", 52, 60],
      ],
    },
    category: "Standard",
    description: "U-Bar enclosure / perimeter edge tie (2 × 90° bends = 4d deduction)",
  },
  "Z-Bar": {
    dims: ["A", "B", "C"],
    length: (x, d) => (x.A || 0) + (x.B || 0) + (x.C || 0) - 4 * d,
    sketch: {
      pts: [
        [14, 16],
        [50, 16],
        [50, 48],
        [86, 48],
      ],
      labels: [
        ["A", 30, 8],
        ["B", 42, 32],
        ["C", 68, 58],
      ],
    },
    category: "Standard",
    description: "Z-shaped tie bar with opposite 90° bends (2 × 90° bends = 4d deduction)",
  },
  "Cranked Bar": {
    dims: ["A", "B", "C"],
    length: (x, d) => (x.A || 0) + (x.B || 0) + (x.C || 0) - 2 * d,
    sketch: {
      pts: [
        [10, 48],
        [44, 48],
        [62, 18],
        [92, 18],
      ],
      labels: [
        ["A", 26, 56],
        ["B", 56, 30],
        ["C", 78, 10],
      ],
    },
    category: "Cranked",
    description: "Column vertical lap crank bar (2 × 45° bends = 2d deduction)",
  },
  "Bent-Up Bar": {
    dims: ["A", "B", "C", "D", "E"],
    length: (x, d) => (x.A || 0) + (x.B || 0) + (x.C || 0) + (x.D || 0) + (x.E || 0) - 4 * d,
    sketch: {
      pts: [
        [8, 48],
        [26, 48],
        [42, 18],
        [62, 18],
        [78, 48],
        [94, 48],
      ],
      labels: [
        ["A", 16, 56],
        ["B", 32, 30],
        ["C", 52, 10],
        ["D", 72, 30],
        ["E", 86, 56],
      ],
    },
    category: "Cranked",
    description: "Double cranked / shear bent-up beam bar",
  },
  "Hairpin Bar": {
    dims: ["A", "B", "C"],
    length: (x, d) => (x.A || 0) + (x.C || 0) + Math.round((Math.PI * (x.B || 0)) / 2) - 2 * d,
    sketch: {
      pts: [
        [88, 18],
        [24, 18],
        [14, 24],
        [14, 38],
        [24, 44],
        [88, 44],
      ],
      labels: [
        ["A", 56, 10],
        ["B", 4, 31],
        ["C", 56, 54],
      ],
    },
    category: "Standard",
    description: "Hairpin bar with 180° loop connection between parallel legs",
  },
  "Hanger Bar": {
    dims: ["A", "B", "C", "D", "E"],
    length: (x, d) => (x.A || 0) + (x.B || 0) + (x.C || 0) + (x.D || 0) + (x.E || 0) - 8 * d,
    sketch: {
      pts: [
        [12, 52],
        [32, 52],
        [32, 16],
        [70, 16],
        [70, 52],
        [90, 52],
      ],
      labels: [
        ["A", 20, 60],
        ["B", 24, 34],
        ["C", 51, 8],
        ["D", 78, 34],
        ["E", 82, 60],
      ],
    },
    category: "Special",
    description: "Precast panel suspension hanger bar (4 × 90° bends = 8d deduction)",
  },
  "Rectangular Closed Link": {
    dims: ["A", "B", "C", "D", "E"],
    length: (x, d) =>
      (x.B || 0) + (x.C || 0) + (x.D || 0) + (x.E || 0) + 2 * (x.A || 10 * d) - 8 * d,
    sketch: {
      pts: [
        [18, 12],
        [82, 12],
        [82, 50],
        [18, 50],
        [18, 12],
      ],
      hook: [
        [18, 12],
        [32, 26],
      ],
      labels: [
        ["B", 50, 4],
        ["C", 90, 31],
        ["D", 50, 58],
        ["E", 8, 31],
        ["A", 28, 20],
      ],
    },
    category: "Link",
    description: "Closed rectangular link with standard lap hook allowance",
  },
  "Circular Link": {
    dims: ["A", "B"], // A: diameter, B: lap length
    length: (x) => Math.round(Math.PI * (x.A || 0) + (x.B || 0)),
    sketch: {
      pts: [
        [50, 8],
        [78, 16],
        [90, 32],
        [78, 48],
        [50, 56],
        [22, 48],
        [10, 32],
        [22, 16],
        [50, 8],
        [65, 8],
      ],
      labels: [
        ["A", 50, 32],
        ["B", 60, 4],
      ],
    },
    category: "Link",
    description: "Circular hoop link for round columns, manholes and piles",
  },
  "Column Tie": {
    dims: ["A", "B", "C", "D"],
    length: (x, d) => 2 * ((x.A || 0) + (x.B || 0)) + 2 * (x.C || 10 * d) - 8 * d,
    sketch: {
      pts: [
        [18, 14],
        [82, 14],
        [82, 48],
        [18, 48],
        [18, 14],
      ],
      hook: [
        [18, 14],
        [30, 26],
        [22, 14],
        [34, 26],
      ],
      labels: [
        ["A", 50, 6],
        ["B", 90, 31],
        ["C", 26, 20],
        ["D", 50, 56],
      ],
    },
    category: "Link",
    description: "Column lateral tie with 90°/135° lap closure",
  },
  "Beam Stirrup with 135° Hooks": {
    dims: ["A", "B", "C", "D", "E"],
    length: (x, d) =>
      (x.B || 0) +
      (x.C || 0) +
      (x.D || 0) +
      (x.E || 0) +
      2 * (x.A || Math.max(75, 10 * d)) -
      12 * d,
    sketch: {
      pts: [
        [16, 8],
        [84, 8],
        [84, 54],
        [16, 54],
        [16, 8],
      ],
      hook: [
        [84, 8],
        [70, 22],
        [76, 8],
        [62, 22],
      ],
      labels: [
        ["B", 50, 0],
        ["C", 6, 31],
        ["D", 50, 62],
        ["E", 94, 31],
        ["A", 68, 26],
      ],
    },
    category: "Link",
    description:
      "Seismic closed stirrup with two 135° anchorage hooks (3 × 90° + 2 × 135° = 12d deduction)",
  },
  "Chair Bar": {
    dims: ["A", "B", "C", "D", "E"],
    length: (x, d) => (x.A || 0) + (x.B || 0) + (x.C || 0) + (x.D || 0) + (x.E || 0) - 8 * d,
    sketch: {
      pts: [
        [8, 52],
        [28, 52],
        [28, 16],
        [72, 16],
        [72, 52],
        [92, 52],
      ],
      labels: [
        ["A", 18, 60],
        ["B", 20, 34],
        ["C", 50, 8],
        ["D", 80, 34],
        ["E", 82, 60],
      ],
    },
    category: "Special",
    description: "Slab high chair supporting upper rebar mat (4 × 90° bends = 8d deduction)",
  },
  "Spiral / Helical Bar": {
    dims: ["A", "B", "C"], // A: Core Dia, B: Pitch, C: Cage Height
    length: (x) => {
      const dia = x.A || 0,
        pitch = x.B || 100,
        ht = x.C || 1000;
      if (dia <= 0 || pitch <= 0) return 0;
      const turns = ht / pitch;
      const perTurn = Math.sqrt(Math.pow(Math.PI * dia, 2) + Math.pow(pitch, 2));
      return Math.round(turns * perTurn + 2 * Math.PI * dia); // 2 finishing turns at ends per IS 456
    },
    sketch: {
      pts: [
        [20, 10],
        [80, 16],
        [20, 24],
        [80, 30],
        [20, 38],
        [80, 44],
        [20, 52],
        [80, 56],
      ],
      labels: [
        ["A", 50, 10],
        ["B", 88, 30],
        ["C", 10, 34],
      ],
    },
    category: "Special",
    description: "Helical spiral reinforcement for circular bored piles and columns",
  },
  "Multiple-Bend Bar": {
    dims: ["A", "B", "C", "D", "E", "G"],
    length: (x, d) => {
      const vals = [x.A, x.B, x.C, x.D, x.E, x.G].filter((v) => Number(v) > 0) as number[];
      const sum = vals.reduce((a, b) => a + b, 0);
      const bends = Math.max(0, vals.length - 1);
      return Math.max(0, sum - bends * 2 * d);
    },
    sketch: {
      pts: [
        [10, 14],
        [35, 14],
        [35, 36],
        [65, 36],
        [65, 52],
        [90, 52],
      ],
      labels: [
        ["A", 22, 6],
        ["B", 27, 25],
        ["C", 50, 44],
        ["D", 73, 44],
        ["E", 80, 60],
      ],
    },
    category: "Special",
    description: "Multi-segment rebar profile with variable 90° step bends",
  },
  "Custom Multi-Segment Bar": {
    dims: ["A", "B", "C", "D", "E", "G"],
    length: (x, d) => {
      const vals = [x.A, x.B, x.C, x.D, x.E, x.G].filter((v) => Number(v) > 0) as number[];
      const sum = vals.reduce((a, b) => a + b, 0);
      const bends = Math.max(0, vals.length - 1);
      return Math.max(0, sum - bends * 2 * d);
    },
    sketch: {
      pts: [
        [12, 14],
        [40, 14],
        [40, 40],
        [70, 40],
        [90, 16],
      ],
      labels: [
        ["A", 26, 6],
        ["B", 32, 27],
        ["C", 55, 48],
        ["D", 82, 26],
      ],
    },
    category: "Special",
    description: "Engineer-designed custom shape created via Visual Rebar Editor",
  },
};

export function cutLength(shape: ShapeCode | string, dims: Dims, d: number): number {
  const x: Record<Dim, number> = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, G: 0, H: 0, R: 0, ...dims };
  const s = SHAPES[shape as ShapeCode];
  if (!s) {
    // If shape is an alias or custom code, calculate from entered dimensions
    const vals = Object.values(dims).filter((v) => typeof v === "number" && v > 0) as number[];
    const sum = vals.reduce((a, b) => a + b, 0);
    const bends = Math.max(0, vals.length - 1);
    return Math.max(0, sum - bends * 2 * d);
  }
  return Math.round(s.length(x, d));
}

/** A scheduled bar: length comes from the shape rule, never typed. */
export function shapedBar(
  element: string,
  mark: string,
  dia: number,
  shape: ShapeCode,
  dims: Dims,
  count: number,
  n = 1,
): Bar {
  const rounded = Object.fromEntries(
    Object.entries(dims).map(([k, val]) => [k, Math.round(val)]),
  ) as Dims;
  return {
    element,
    mark,
    dia,
    shape,
    dims: rounded,
    count,
    n,
    length: cutLength(shape, rounded, dia),
  };
}
