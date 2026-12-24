// ES Structural Consultant production bar schedules (ESP22077), transcribed from the Revit BBS sheets in
// "VME Drawings/Tank Drawing" (25 KL, 30 KL, 45 KL MD, 50 KL HD). Every row keeps the scheduled cut length, so
// the piece totals equal the sheet totals. 15 KL (blank schedule sheets) and 21 KL (no drawings) are not here.
import type { Bar } from "../engine.ts";

type EsRow = [mark: string, dia: number, shape: string, dims: Partial<Record<"A" | "B" | "C" | "D" | "E", number>>, qty: number, cutLength: number];

export type EsTankKey = "25KL" | "30KL" | "45KL" | "50KL HD";
export type EsPiece = "PW-01" | "PW-02" | "SS-02" | "Base slab";

export interface EsTank {
  key: EsTankKey;
  /** Clear internal dimensions, mm */
  L: number; W: number; H: number;
  /** Thicknesses and base projection from the ES layout sheets, mm */
  wallT: number; baseT: number; baseProj: number; roofT: number;
  duty: "Standard" | "Heavy duty";
  /** CIS = base cast in situ (no precast base schedule); Precast = SS-01 base slab schedule */
  base: "CIS" | "Precast";
  /** Piece volume (m³) and weight (t) from the ES mould sheets */
  pieces: Partial<Record<EsPiece, { volumeM3: number; weightT: number }>>;
  rows: Partial<Record<EsPiece, EsRow[]>>;
}

export const ES_TANKS: Record<EsTankKey, EsTank> = {
  "25KL": {
    key: "25KL", L: 3500, W: 2500, H: 3000, wallT: 125, baseT: 175, baseProj: 150, roofT: 150, duty: "Standard", base: "CIS",
    pieces: { "PW-01": { volumeM3: 1.25, weightT: 3.12 }, "PW-02": { volumeM3: 1.3, weightT: 3.26 }, "SS-02": { volumeM3: 1.55, weightT: 3.87 } },
    rows: {
      "PW-01": [
        ["A", 8, "M_T1", { A: 83, B: 150, C: 189, D: 149, E: 189 }, 6, 782],
        ["B", 8, "Shape 10", { A: 350, B: 170, C: 83, D: 160, E: 296 }, 17, 1008],
        ["C", 8, "M_17", { B: 170, C: 2670, D: 170 }, 22, 2977],
        ["D", 8, "M_00", { B: 3120 }, 20, 3120],
        ["D1", 10, "M_17", { B: 150, C: 75, D: 150 }, 4, 334],
        ["D2", 10, "M_17", { B: 300, C: 75, D: 300 }, 4, 634],
        ["D3", 10, "M_17", { B: 350, C: 54, D: 350 }, 20, 716],
        ["D4", 10, "M_17", { B: 350, C: 75, D: 350 }, 12, 734],
        ["E", 10, "M_17A", { B: 500, C: 550 }, 25, 1029],
        ["E1", 10, "M_17A", { B: 500, C: 585 }, 25, 1064],
        ["F", 10, "Rebar Shape 1", { A: 460, B: 173, C: 173, D: 159, E: 195 }, 2, 1077],
        ["F1", 10, "Rebar Shape 1", { A: 460, B: 173, C: 173, D: 159, E: 195 }, 2, 1078],
        ["F2", 10, "Rebar Shape 1", { A: 427, B: 207, C: 109, D: 172, E: 450 }, 2, 1283],
        ["F3", 10, "Rebar Shape 1", { A: 449, B: 207, C: 131, D: 172, E: 450 }, 6, 1327],
        ["G", 10, "M_00", { B: 2480 }, 4, 2480],
        ["H", 12, "M_17", { B: 324, C: 122, D: 324 }, 4, 723],
        ["H1", 12, "M_17", { B: 402, C: 66, D: 402 }, 8, 823],
      ],
      "PW-02": [
        ["A", 8, "Shape 10", { A: 350, B: 170, C: 83, D: 140, E: 303 }, 22, 995],
        ["B", 8, "M_00", { B: 3120 }, 18, 3120],
        ["B1", 8, "M_00", { B: 3080 }, 17, 3080],
        ["C", 8, "M_17", { B: 425, C: 49, D: 425 }, 9, 866],
        ["D", 8, "M_T1", { A: 83, B: 161, C: 189, D: 163, E: 190 }, 6, 808],
        ["E", 10, "Rebar Shape 1", { A: 365, B: 168, C: 190, D: 132, E: 275 }, 2, 1047],
        ["E1", 10, "Rebar Shape 1", { A: 365, B: 170, C: 190, D: 135, E: 275 }, 2, 1052],
        ["E2", 10, "Rebar Shape 1", { A: 617, B: 207, C: 132, D: 170, E: 605 }, 8, 1647],
        ["F", 10, "M_17A", { B: 559, C: 550 }, 32, 1088],
        ["F1", 10, "M_17A", { B: 559, C: 585 }, 32, 1123],
        ["G", 10, "M_00", { B: 3160 }, 4, 3160],
        ["I", 12, "M_17", { B: 170, C: 66, D: 170 }, 4, 359],
        ["I1", 12, "M_17", { B: 404, C: 65, D: 404 }, 8, 827],
      ],
      "SS-02": [
        ["A", 8, "M_17", { B: 400, C: 69, D: 400 }, 30, 836],
        ["A1", 8, "M_17", { B: 400, C: 90, D: 400 }, 45, 857],
        ["B", 10, "M_00", { B: 1800 }, 10, 1800],
        ["B1", 10, "M_00", { B: 2700 }, 50, 2700],
        ["B2", 10, "M_00", { B: 3700 }, 20, 3700],
        ["C", 10, "M_T2", { A: 95, B: 253, C: 90, D: 253, E: 90 }, 10, 761],
        ["D", 10, "Shape 12", { A: 800, B: 200 }, 16, 992],
        ["E", 12, "M_00", { B: 2700 }, 8, 2700],
        ["E1", 12, "M_00", { B: 3700 }, 8, 3700],
        ["F", 16, "M_00", { B: 3700 }, 8, 3700],
        ["F1", 16, "M_00", { B: 2700 }, 8, 2700],
      ],
    },
  },
  "30KL": {
    key: "30KL", L: 4000, W: 2500, H: 3000, wallT: 125, baseT: 150, baseProj: 150, roofT: 150, duty: "Standard", base: "Precast",
    pieces: { "PW-01": { volumeM3: 1.27, weightT: 3.17 }, "PW-02": { volumeM3: 1.51, weightT: 3.78 }, "SS-02": { volumeM3: 1.75, weightT: 4.38 }, "Base slab": { volumeM3: 2.08, weightT: 5.2 } },
    rows: {
      "PW-01": [
        ["A", 8, "M_T1", { A: 83, B: 150, C: 189, D: 149, E: 189 }, 6, 782],
        ["B", 8, "Shape 10", { A: 350, B: 170, C: 83, D: 160, E: 296 }, 17, 1008],
        ["C", 8, "M_17", { B: 190, C: 2670, D: 190 }, 22, 3017],
        ["D", 8, "M_00", { B: 3095 }, 6, 3095],
        ["D1", 8, "M_00", { B: 3120 }, 14, 3120],
        ["D2", 10, "M_17", { B: 150, C: 75, D: 150 }, 4, 334],
        ["D3", 10, "M_17", { B: 300, C: 75, D: 300 }, 4, 634],
        ["D4", 10, "M_17", { B: 350, C: 54, D: 350 }, 20, 716],
        ["D5", 10, "M_17", { B: 350, C: 75, D: 350 }, 12, 734],
        ["E", 10, "M_17A", { B: 475, C: 550 }, 25, 1004],
        ["E1", 10, "M_17A", { B: 475, C: 585 }, 25, 1039],
        ["F", 10, "Rebar Shape 1", { A: 460, B: 173, C: 173, D: 159, E: 195 }, 2, 1077],
        ["F1", 10, "Rebar Shape 1", { A: 460, B: 173, C: 173, D: 159, E: 195 }, 2, 1077],
        ["F2", 10, "Rebar Shape 1", { A: 402, B: 207, C: 120, D: 172, E: 414 }, 1, 1233],
        ["F2", 10, "Rebar Shape 1", { A: 427, B: 207, C: 120, D: 172, E: 439 }, 1, 1283],
        ["F3", 10, "Rebar Shape 1", { A: 449, B: 207, C: 131, D: 172, E: 450 }, 6, 1327],
        ["G", 10, "M_00", { B: 2480 }, 4, 2480],
        ["H", 12, "M_17", { B: 324, C: 122, D: 324 }, 4, 723],
        ["H1", 12, "M_17", { B: 402, C: 66, D: 402 }, 8, 823],
      ],
      "PW-02": [
        ["A", 8, "Shape 10", { A: 350, B: 170, C: 83, D: 140, E: 303 }, 26, 995],
        ["B", 8, "M_00", { B: 3095 }, 26, 3095],
        ["B1", 8, "M_00", { B: 3580 }, 22, 3580],
        ["C", 8, "M_17", { B: 400, C: 49, D: 400 }, 10, 816],
        ["D", 8, "M_T1", { A: 83, B: 71, C: 189, D: 163, E: 190 }, 3, 718],
        ["D1", 8, "M_T1", { A: 83, B: 161, C: 189, D: 163, E: 190 }, 3, 808],
        ["E", 10, "Rebar Shape 1", { A: 365, B: 168, C: 190, D: 132, E: 275 }, 2, 1047],
        ["E1", 10, "Rebar Shape 1", { A: 365, B: 170, C: 190, D: 135, E: 275 }, 2, 1052],
        ["E2", 10, "Rebar Shape 1", { A: 592, B: 207, C: 132, D: 170, E: 580 }, 4, 1597],
        ["E2", 10, "Rebar Shape 1", { A: 593, B: 207, C: 130, D: 170, E: 582 }, 4, 1599],
        ["F", 10, "M_17A", { B: 535, C: 550 }, 37, 1064],
        ["F1", 10, "M_17A", { B: 534, C: 585 }, 37, 1098],
        ["G", 10, "M_00", { B: 3660 }, 4, 3660],
        ["I", 12, "M_17", { B: 170, C: 66, D: 170 }, 4, 359],
        ["I1", 12, "M_17", { B: 404, C: 65, D: 404 }, 8, 827],
      ],
      "Base slab": [
        ["A", 8, "Rebar Shape 5", { A: 390, B: 115, C: 373, D: 125, E: 65 }, 32, 1112],
        ["B", 8, "M_17", { B: 390, C: 120, D: 790 }, 33, 1267],
        ["C", 8, "M_00", { B: 2390 }, 8, 2390],
        ["C1", 8, "M_00", { B: 2990 }, 12, 2990],
        ["D", 8, "M_17", { B: 382, C: 120, D: 825 }, 39, 1294],
        ["E", 10, "Rebar Shape 15", { B: 115, C: 59, D: 2661, E: 77 }, 74, 2968],
        ["F", 10, "M_00", { B: 4470 }, 43, 4470],
      ],
      "SS-02": [
        ["A", 8, "M_17", { B: 400, C: 69, D: 400 }, 33, 836],
        ["A1", 8, "M_17", { B: 400, C: 90, D: 400 }, 57, 857],
        ["B", 10, "M_00", { B: 1771 }, 5, 1771],
        ["B", 10, "M_00", { B: 1776 }, 5, 1776],
        ["B1", 10, "M_00", { B: 2700 }, 56, 2700],
        ["B1", 10, "M_00", { B: 3160 }, 10, 3160],
        ["B2", 10, "M_00", { B: 4200 }, 28, 4200],
        ["C", 10, "M_T2", { A: 95, B: 253, C: 90, D: 253, E: 90 }, 11, 761],
        ["D", 10, "Shape 12", { A: 317, B: 460 }, 8, 769],
        ["D", 10, "Shape 12", { A: 887, B: 594 }, 2, 1473],
        ["D", 10, "Shape 12", { A: 870, B: 602 }, 2, 1464],
        ["D", 10, "Shape 12", { A: 857, B: 607 }, 2, 1456],
        ["D", 10, "Rebar Shape 16", { A: 839, B: 594 }, 2, 1425],
        ["E", 12, "M_00", { B: 2700 }, 8, 2700],
        ["E1", 12, "M_00", { B: 4200 }, 8, 4200],
        ["F", 16, "M_00", { B: 4200 }, 8, 4200],
        ["F1", 16, "M_00", { B: 2700 }, 8, 2700],
      ],
    },
  },
  "45KL": {
    key: "45KL", L: 6000, W: 2500, H: 3000, wallT: 125, baseT: 150, baseProj: 200, roofT: 150, duty: "Standard", base: "CIS",
    pieces: { "PW-01": { volumeM3: 1.28, weightT: 3.21 }, "PW-02": { volumeM3: 2.74, weightT: 6.86 }, "SS-02": { volumeM3: 2.5, weightT: 6.26 } },
    rows: {
      "PW-01": [
        ["A", 8, "Rebar Shape 21", { A: 175, B: 220, C: 80, D: 221, E: 135 }, 13, 879],
        ["B", 8, "Rebar Shape 6", { A: 57, B: 161, C: 2592, D: 161, E: 57 }, 22, 2962],
        ["C", 8, "M_00", { B: 3070 }, 55, 3070],
        ["C1", 8, "M_00", { B: 3090 }, 8, 3090],
        ["D", 8, "Rebar Shape 7", { A: 55, B: 182, C: 2670, D: 182, E: 55 }, 22, 3077],
        ["C", 10, "M_T1", { A: 96, B: 190, C: 240, D: 190, E: 240 }, 3, 982],
        ["E", 10, "M_17", { B: 445, C: 65, D: 445 }, 4, 914],
        ["E1", 10, "M_17", { B: 499, C: 65, D: 499 }, 24, 1022],
        ["E2", 10, "M_17", { B: 990, C: 51, D: 990 }, 28, 1996],
        ["F", 10, "Rebar Shape 1", { A: 199, B: 242, C: 106, D: 195, E: 160 }, 8, 818],
        ["G", 10, "M_17A", { B: 500, C: 500 }, 56, 979],
        ["H", 10, "Rebar Shape 1", { A: 413, B: 221, C: 178, D: 188, E: 365 }, 2, 1282],
        ["I", 12, "M_17", { B: 451, C: 65, D: 451 }, 2, 921],
        ["I1", 12, "M_17", { B: 450, C: 121, D: 450 }, 2, 975],
        ["I2", 12, "M_17", { B: 451, C: 64, D: 451 }, 2, 920],
        ["J", 20, "M_00", { B: 2690 }, 2, 2690],
        ["K", 20, "M_17", { B: 1068, C: 2330, D: 1068 }, 2, 4400],
      ],
      "PW-02": [
        ["A", 8, "Rebar Shape 21", { A: 141, B: 220, C: 80, D: 221, E: 135 }, 26, 790],
        ["B", 8, "M_T1", { A: 83, B: 690, C: 248, D: 690, E: 248 }, 22, 1981],
        ["C", 8, "M_00", { B: 3070 }, 100, 3070],
        ["C1", 8, "M_00", { B: 5570 }, 43, 5570],
        ["D", 10, "M_17A", { B: 500, C: 500 }, 75, 979],
        ["D1", 10, "M_17A", { B: 509, C: 496 }, 25, 985],
        ["E", 10, "Rebar Shape 1", { A: 469, B: 211, C: 169, D: 174, E: 410 }, 2, 1351],
        ["E1", 10, "Rebar Shape 1", { A: 467, B: 256, C: 90, D: 203, E: 481 }, 1, 1414],
        ["F", 10, "M_T1", { A: 96, B: 231, C: 120, D: 231, E: 120 }, 3, 826],
        ["F1", 10, "Rebar Shape 1", { A: 278, B: 299, C: 90, D: 249, E: 353 }, 1, 1184],
        ["G", 10, "Rebar Shape 1", { A: 278, B: 248, C: 90, D: 198, E: 353 }, 5, 1083],
        ["H", 10, "M_17", { B: 1000, C: 51, D: 1000 }, 50, 2016],
        ["I", 12, "M_17", { B: 400, C: 65, D: 400 }, 2, 818],
        ["I1", 12, "M_17", { B: 400, C: 65, D: 400 }, 2, 819],
        ["I2", 12, "M_17", { B: 450, C: 69, D: 450 }, 2, 923],
        ["J", 16, "M_17A", { B: 3080, C: 1200 }, 6, 4254],
        ["K", 16, "M_17A", { B: 1190, C: 1200 }, 5, 2364],
        ["L", 16, "Rebar Shape 8", { A: 1190, B: 232, C: 230, D: 1200 }, 5, 2773],
        ["L1", 16, "Rebar Shape 8", { A: 3080, B: 232, C: 230, D: 1200 }, 6, 4663],
        ["M", 16, "M_00", { B: 690 }, 4, 690],
        ["N", 20, "M_00", { B: 2360 }, 2, 2360],
        ["N1", 20, "M_00", { B: 2400 }, 6, 2400],
      ],
      "SS-02": [
        ["A", 8, "M_T2", { A: 81, B: 70, C: 235, D: 70, E: 235 }, 11, 670],
        ["A1", 8, "M_T2", { A: 81, B: 70, C: 235, D: 70, E: 235 }, 8, 670],
        ["B", 10, "Rebar Shape 27", { A: 600, B: 623, C: 429 }, 1, 1641],
        ["C", 10, "M_00", { B: 5185 }, 5, 5185],
        ["C1", 10, "M_00", { B: 6170 }, 14, 6170],
        ["C2", 10, "M_00", { B: 969 }, 2, 969],
        ["C3", 10, "M_00", { B: 765 }, 2, 765],
        ["D", 16, "M_00", { B: 1685 }, 5, 1685],
        ["D1", 16, "M_00", { B: 2670 }, 4, 2670],
        ["D2", 16, "M_00", { B: 6170 }, 2, 6170],
        ["E", 16, "Rebar Shape 7", { A: 1200, B: 70, C: 2670, D: 70, E: 1200 }, 35, 5105],
      ],
    },
  },
  "50KL HD": {
    key: "50KL HD", L: 6700, W: 2500, H: 3000, wallT: 150, baseT: 175, baseProj: 200, roofT: 200, duty: "Heavy duty", base: "CIS",
    pieces: { "PW-01": { volumeM3: 1.4, weightT: 3.5 }, "PW-02": { volumeM3: 3.19, weightT: 7.99 }, "SS-02": { volumeM3: 3.75, weightT: 9.38 } },
    rows: {
      "PW-01": [
        ["A", 8, "Rebar Shape 21", { A: 175, B: 245, C: 80, D: 247, E: 142 }, 13, 937],
        ["B", 8, "M_00", { B: 2662 }, 22, 2662],
        ["C", 8, "M_00", { B: 3095 }, 56, 3095],
        ["D", 8, "M_00", { B: 2662 }, 22, 2662],
        ["C", 10, "M_T1", { A: 96, B: 190, C: 265, D: 190, E: 265 }, 3, 1032],
        ["E", 10, "M_17", { B: 445, C: 65, D: 445 }, 2, 914],
        ["E1", 10, "M_17", { B: 474, C: 65, D: 474 }, 4, 972],
        ["E1", 10, "M_17", { B: 499, C: 65, D: 499 }, 6, 1022],
        ["E2", 10, "M_17", { B: 500, C: 76, D: 500 }, 28, 1041],
        ["F", 10, "Rebar Shape 1", { A: 224, B: 267, C: 106, D: 195, E: 185 }, 8, 893],
        ["G", 10, "M_17A", { B: 500, C: 525 }, 28, 1004],
        ["G", 10, "M_17A", { B: 525, C: 525 }, 28, 1029],
        ["H", 10, "Rebar Shape 1", { A: 413, B: 221, C: 178, D: 188, E: 365 }, 2, 1282],
        ["I", 12, "M_17", { B: 451, C: 65, D: 451 }, 2, 921],
        ["I1", 12, "M_17", { B: 450, C: 121, D: 450 }, 2, 975],
        ["I2", 12, "M_17", { B: 451, C: 64, D: 451 }, 2, 920],
        ["J", 20, "M_00", { B: 2690 }, 2, 2690],
        ["K", 20, "M_17", { B: 1068, C: 2330, D: 1068 }, 2, 4400],
      ],
      "PW-02": [
        ["A", 8, "Rebar Shape 21", { A: 141, B: 220, C: 80, D: 221, E: 135 }, 32, 790],
        ["B", 8, "M_T1", { A: 83, B: 690, C: 248, D: 690, E: 248 }, 22, 1981],
        ["C", 8, "M_00", { B: 3095 }, 120, 3095],
        ["C1", 8, "M_00", { B: 6610 }, 42, 6610],
        ["D", 10, "M_17A", { B: 500, C: 500 }, 60, 979],
        ["D", 10, "M_17A", { B: 500, C: 514 }, 30, 993],
        ["D1", 10, "M_17A", { B: 509, C: 496 }, 30, 985],
        ["E", 10, "Rebar Shape 1", { A: 469, B: 211, C: 169, D: 174, E: 410 }, 2, 1351],
        ["E1", 10, "Rebar Shape 1", { A: 467, B: 256, C: 90, D: 203, E: 481 }, 1, 1414],
        ["F", 10, "M_T1", { A: 96, B: 231, C: 120, D: 231, E: 120 }, 3, 826],
        ["F1", 10, "Rebar Shape 1", { A: 302, B: 260, C: 114, D: 210, E: 353 }, 1, 1156],
        ["G", 10, "Rebar Shape 1", { A: 278, B: 248, C: 90, D: 198, E: 353 }, 3, 1083],
        ["G", 10, "Rebar Shape 1", { A: 302, B: 261, C: 114, D: 211, E: 353 }, 1, 1158],
        ["G", 10, "Rebar Shape 1", { A: 500, B: 260, C: 90, D: 210, E: 500 }, 1, 1477],
        ["H", 10, "M_17", { B: 500, C: 51, D: 500 }, 25, 1016],
        ["H", 10, "M_17", { B: 1025, C: 51, D: 1025 }, 25, 2066],
        ["I", 12, "M_17", { B: 400, C: 65, D: 400 }, 2, 818],
        ["I1", 12, "M_17", { B: 400, C: 65, D: 400 }, 2, 819],
        ["I2", 12, "M_17", { B: 450, C: 69, D: 450 }, 2, 923],
        ["J", 16, "M_17A", { B: 3080, C: 1200 }, 6, 4254],
        ["K", 16, "M_17A", { B: 1190, C: 1200 }, 5, 2364],
        ["L", 16, "Rebar Shape 8", { A: 1190, B: 232, C: 230, D: 1200 }, 5, 2773],
        ["L1", 16, "Rebar Shape 8", { A: 3080, B: 232, C: 230, D: 1200 }, 6, 4663],
        ["M", 16, "M_00", { B: 690 }, 4, 690],
        ["N", 20, "M_00", { B: 2360 }, 2, 2360],
        ["N1", 20, "M_00", { B: 2570 }, 4, 2570],
        ["N1", 20, "M_00", { B: 3270 }, 2, 3270],
      ],
      "SS-02": [
        ["A", 8, "M_T2", { A: 81, B: 120, C: 260, D: 120, E: 260 }, 11, 820],
        ["A1", 8, "M_T2", { A: 81, B: 120, C: 235, D: 120, E: 235 }, 8, 770],
        ["C", 10, "M_00", { B: 5910 }, 5, 5910],
        ["C1", 10, "M_00", { B: 6920 }, 14, 6920],
        ["C2", 10, "M_00", { B: 969 }, 2, 969],
        ["C3", 10, "M_00", { B: 765 }, 2, 765],
        ["D", 16, "M_00", { B: 1685 }, 6, 1685],
        ["D1", 16, "M_00", { B: 2670 }, 4, 2670],
        ["D2", 16, "M_00", { B: 6920 }, 2, 6920],
        ["E", 16, "Rebar Shape 7", { A: 1200, B: 120, C: 2670, D: 120, E: 1200 }, 48, 5205],
      ],
    },
  },
};

/** The ES schedule that belongs to exactly this clear size, or null (any other size is a customized tank). */
export function findEsTank(L: number, W: number, H: number): EsTankKey | null {
  for (const t of Object.values(ES_TANKS)) if (t.L === Number(L) && t.W === Number(W) && t.H === Number(H)) return t.key;
  return null;
}

const SHEET: Record<EsPiece, string> = { "PW-01": "PW-01(S)", "PW-02": "PW-02(S)", "SS-02": "SS-02(S)", "Base slab": "SS-01(S)" };

/** Schedule rows of one ES piece, issued to `element` (PW-01 rows serve PW-01 and PW-03, PW-02 rows serve PW-02 and PW-04). */
export function esPieceBars(key: EsTankKey, piece: EsPiece, element: string = piece): Bar[] {
  const rows = ES_TANKS[key].rows[piece] ?? [];
  return rows.map(([mark, dia, shape, dims, qty, cut]) => ({
    element, mark, dia, shape, dims: { ...dims }, count: qty, n: 1, length: cut,
    notes: `ES ${key} ${SHEET[piece]}`,
  }));
}

/** All precast pieces of an ES tank: PW-01..PW-04, SS-02 cover slab and, for 30 KL, the precast SS-01 base slab. */
export function esTankBars(key: EsTankKey): Bar[] {
  const t = ES_TANKS[key];
  return [
    ...esPieceBars(key, "PW-01", "PW-01"), ...esPieceBars(key, "PW-02", "PW-02"),
    ...esPieceBars(key, "PW-01", "PW-03"), ...esPieceBars(key, "PW-02", "PW-04"),
    ...esPieceBars(key, "SS-02", "SS-02"),
    ...(t.base === "Precast" ? esPieceBars(key, "Base slab", "Base slab") : []),
  ];
}

/** Scheduled steel per piece, kg (sum of the rows; equals the sheet total within rounding). */
export function esPieceWeight(key: EsTankKey, piece: EsPiece): number {
  const unit = (d: number) => (d * d) / 162;
  return Number((ES_TANKS[key].rows[piece] ?? []).reduce((s, [, dia, , , qty, cut]) => s + (unit(dia) * qty * cut) / 1000, 0).toFixed(2));
}

// ---------------------------------------------------------------------------------------------------------------
// Customized sizes: the nearest ES schedule, re-dimensioned
// ---------------------------------------------------------------------------------------------------------------
// A tank whose clear size is not an ES reference size gets the bar schedule of the nearest ES tank, with every bar
// mark, diameter, shape and spacing kept, and the dimensions and quantities that depend on the tank size recomputed:
//   - a dimension that runs along the panel / slab ("X=W", "X=L", "X=H") changes by the change of that dimension,
//   - a bar quantity spread at a fixed spacing ("n=W", "n=L", "n=H", "n=P" for slab perimeter) changes in proportion
//     to the length it is spread over,
//   - the inner leg (C) of an M_17 U-bar that is smaller than the piece thickness follows the piece thickness,
//   - anything else (lifting bars, corbel links, duct and opening trimmers, hooks, laps) stays as scheduled.
// The cut length changes by the same amount as the dimensions, so the bend deductions of the schedule are kept.
// These are quantities for estimating and production planning: the structural design itself is not re-checked.

type Axis = "W" | "L" | "H" | "P";
/** Per piece: "mark@dia" (or "mark@dia:cutLength" when one mark has rows with different roles) -> rule tokens. */
type PieceRules = Record<string, string>;

const ES_RESIZE_RULES: Record<EsTankKey, Partial<Record<EsPiece, PieceRules>>> = {
  "25KL": {
    "PW-01": { "B@8": "n=W", "C@8": "C=W n=H", "D@8": "B=H n=W", "D3@10": "n=H", "D4@10": "n=H", "E@10": "n=H", "E1@10": "n=H", "G@10": "B=W" },
    "PW-02": { "A@8": "n=L", "B@8": "B=H n=L", "B1@8": "B=L n=H", "C@8": "n=H", "F@10": "n=H", "F1@10": "n=H", "G@10": "B=L" },
    "SS-02": { "A@8": "n=P", "A1@8": "n=P", "B@10": "B=W", "B1@10": "B=W n=L", "B2@10": "B=L n=W", "E@12": "B=W", "E1@12": "B=L", "F@16": "B=L", "F1@16": "B=W" },
  },
  "30KL": {
    "PW-01": { "B@8": "n=W", "C@8": "C=W n=H", "D@8": "B=H n=W", "D1@8": "B=H n=W", "D4@10": "n=H", "D5@10": "n=H", "E@10": "n=H", "E1@10": "n=H", "G@10": "B=W" },
    "PW-02": { "A@8": "n=L", "B@8": "B=H n=L", "B1@8": "B=L n=H", "C@8": "n=H", "F@10": "n=H", "F1@10": "n=H", "G@10": "B=L" },
    "Base slab": { "A@8": "n=P", "B@8": "n=P", "C@8": "B=W", "C1@8": "B=W", "D@8": "n=P", "E@10": "D=W n=L", "F@10": "B=L n=W" },
    "SS-02": { "A@8": "n=P", "A1@8": "n=P", "B@10": "B=W", "B1@10:2700": "B=W n=L", "B1@10:3160": "B=L", "B2@10": "B=L n=W", "E@12": "B=W", "E1@12": "B=L", "F@16": "B=L", "F1@16": "B=W" },
  },
  "45KL": {
    "PW-01": { "A@8": "n=W", "B@8": "C=W n=H", "C@8": "B=H n=W", "C1@8": "B=H n=W", "D@8": "C=W n=H", "E1@10": "n=H", "E2@10": "n=H", "G@10": "n=H", "J@20": "B=W", "K@20": "C=W" },
    "PW-02": { "A@8": "n=L", "B@8": "n=H", "C@8": "B=H n=L", "C1@8": "B=L n=H", "D@10": "n=H", "D1@10": "n=H", "H@10": "n=H", "J@16": "B=H", "L@16": "A=H", "L1@16": "A=H" },
    "SS-02": { "C@10": "B=L", "C1@10": "B=L n=W", "D1@16": "B=W", "D2@16": "B=L", "E@16": "C=W n=L" },
  },
  "50KL HD": {
    "PW-01": { "A@8": "n=W", "B@8": "B=W n=H", "C@8": "B=H n=W", "D@8": "B=W n=H", "E2@10": "n=H", "G@10": "n=H", "J@20": "B=W", "K@20": "C=W" },
    "PW-02": { "A@8": "n=L", "B@8": "n=H", "C@8": "B=H n=L", "C1@8": "B=L n=H", "D@10": "n=H", "D1@10": "n=H", "H@10": "n=H", "J@16": "B=H", "L@16": "A=H", "L1@16": "A=H" },
    "SS-02": { "C@10": "B=L", "C1@10": "B=L n=W", "D1@16": "B=W", "D2@16": "B=L", "E@16": "C=W n=L" },
  },
};

/** Size of a customized post-tensioned tank, mm. */
export interface EsTankSize {
  L: number; W: number; H: number;
  wallT: number; baseT: number; baseProj: number; roofT: number;
}

/** The ES schedule a customized size is derived from: 50 KL HD for heavy duty, otherwise the nearest standard ES size. */
export function nearestEsTank(L: number, W: number, H: number, duty: string = "Standard"): EsTankKey {
  if (duty === "Heavy duty") return "50KL HD";
  let best: EsTankKey = "25KL", bestD = Infinity;
  for (const t of Object.values(ES_TANKS)) {
    if (t.duty === "Heavy duty") continue;
    const d = Math.abs(t.L - L) + Math.abs(t.W - W) + Math.abs(t.H - H);
    if (d < bestD) { bestD = d; best = t.key; }
  }
  return best;
}

function parseRule(rule: string | undefined) {
  const dims: Partial<Record<"A" | "B" | "C" | "D" | "E", Axis>> = {};
  let n: Axis | undefined;
  for (const tok of (rule ?? "").split(/\s+/).filter(Boolean)) {
    const [k, v] = tok.split("=") as [string, Axis];
    if (k === "n") n = v; else dims[k as "A"] = v;
  }
  return { dims, n };
}

/** Rows of one ES piece re-dimensioned to `size`, issued to `element`. At the ES size itself they equal the schedule. */
export function esDerivedPieceBars(key: EsTankKey, piece: EsPiece, size: EsTankSize, element: string = piece): Bar[] {
  const t = ES_TANKS[key];
  const rows = t.rows[piece] ?? [];
  const rules = ES_RESIZE_RULES[key][piece] ?? {};
  const isWall = piece === "PW-01" || piece === "PW-02";
  const dT = size.wallT - t.wallT, dTb = size.baseT - t.baseT, dTr = size.roofT - t.roofT, dProj = size.baseProj - t.baseProj;
  const dL = size.L - t.L, dW = size.W - t.W, dH = size.H - t.H;

  // Length change along each axis of this piece, and the length a spaced set of bars is spread over (old -> new).
  let delta: Record<Axis, number>, span: Record<Axis, [number, number]>, thick: number, dThick: number;
  if (isWall) {
    const along = piece === "PW-01" ? [t.W + 2 * t.wallT, size.W + 2 * size.wallT] : [t.L + t.wallT, size.L + size.wallT];
    const up: [number, number] = [t.H + t.baseT, size.H + size.baseT];
    delta = { W: dW + 2 * dT, L: dL + dT, H: dH + dTb, P: 0 };
    span = { W: along as [number, number], L: along as [number, number], H: up, P: [1, 1] };
    thick = t.wallT; dThick = dT;
  } else if (piece === "SS-02") {
    const lr: [number, number] = [t.L + 2 * t.wallT, size.L + 2 * size.wallT], wr: [number, number] = [t.W + 2 * t.wallT, size.W + 2 * size.wallT];
    delta = { W: dW + 2 * dT, L: dL + 2 * dT, H: 0, P: 0 };
    span = { W: wr, L: lr, H: [1, 1], P: [2 * (lr[0] + wr[0]), 2 * (lr[1] + wr[1])] };
    thick = t.roofT; dThick = dTr;
  } else {
    const ext = (v: number, w: number, p: number) => v + 2 * (w + p);
    const lb: [number, number] = [ext(t.L, t.wallT, t.baseProj), ext(size.L, size.wallT, size.baseProj)];
    const wb: [number, number] = [ext(t.W, t.wallT, t.baseProj), ext(size.W, size.wallT, size.baseProj)];
    delta = { W: dW + 2 * (dT + dProj), L: dL + 2 * (dT + dProj), H: 0, P: 0 };
    span = { W: wb, L: lb, H: [1, 1], P: [2 * (lb[0] + wb[0]), 2 * (lb[1] + wb[1])] };
    thick = t.baseT; dThick = dTb;
  }

  return rows.map(([mark, dia, shape, dims, qty, cut]) => {
    const rule = parseRule(rules[`${mark}@${dia}:${cut}`] ?? rules[`${mark}@${dia}`]);
    const newDims: Partial<Record<"A" | "B" | "C" | "D" | "E", number>> = { ...dims };
    let grow = 0;
    for (const [k, axis] of Object.entries(rule.dims) as ["A" | "B" | "C" | "D" | "E", Axis][]) {
      const old = dims[k];
      if (old === undefined) continue;
      const next = Math.max(50, Math.round(old + delta[axis]));
      grow += next - old; newDims[k] = next;
    }
    // U-bar across the piece thickness follows the thickness.
    if (shape === "M_17" && !rule.dims.C && dims.C !== undefined && dims.C < thick && dThick !== 0) {
      const next = Math.max(20, Math.round(dims.C + dThick));
      grow += next - dims.C; newDims.C = next;
    }
    const [s0, s1] = rule.n ? span[rule.n] : [1, 1];
    const count = rule.n ? Math.max(1, Math.round((qty * s1) / s0)) : qty;
    const length = Math.max(100, Math.round(cut + grow));
    const changed = grow !== 0 || count !== qty;
    return {
      element, mark, dia, shape, dims: newDims, count, n: 1, length,
      notes: changed ? `Derived from ES ${key} ${SHEET[piece]} · re-dimensioned` : `ES ${key} ${SHEET[piece]} (as scheduled)`,
    };
  });
}

/** All precast pieces of a customized post-tensioned tank, from the nearest ES schedule. The base slab is included
 *  only when the source tank has a precast base (30 KL); otherwise the caller adds the cast-in-situ base. */
export function esDerivedTankBars(key: EsTankKey, size: EsTankSize): Bar[] {
  const t = ES_TANKS[key];
  return [
    ...esDerivedPieceBars(key, "PW-01", size, "PW-01"), ...esDerivedPieceBars(key, "PW-02", size, "PW-02"),
    ...esDerivedPieceBars(key, "PW-01", size, "PW-03"), ...esDerivedPieceBars(key, "PW-02", size, "PW-04"),
    ...esDerivedPieceBars(key, "SS-02", size, "SS-02"),
    ...(t.base === "Precast" ? esDerivedPieceBars(key, "Base slab", size, "Base slab") : []),
  ];
}

/** Rule keys that do not match any schedule row (a typo would silently leave a bar un-scaled). Used by the check. */
export function unmatchedResizeRules(): string[] {
  const out: string[] = [];
  for (const [key, pieces] of Object.entries(ES_RESIZE_RULES) as [EsTankKey, Partial<Record<EsPiece, PieceRules>>][]) {
    for (const [piece, rules] of Object.entries(pieces) as [EsPiece, PieceRules][]) {
      const rows = ES_TANKS[key].rows[piece] ?? [];
      for (const k of Object.keys(rules)) {
        const [md, cut] = k.split(":");
        if (!rows.some(([m, d, , , , c]) => `${m}@${d}` === md && (cut === undefined || String(c) === cut))) out.push(`${key} ${piece} ${k}`);
      }
    }
  }
  return out;
}
