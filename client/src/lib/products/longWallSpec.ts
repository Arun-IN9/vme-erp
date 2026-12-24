/**
 * PW-02 / PW-04 (long wall) geometry for the PT-tank family (45 KL, 50 KL, and lengths in between / beyond).
 *
 * EVERYTHING here is in model millimetres and is derived from the tank length only.
 * The renderer never contains a hard-coded position: it draws whatever this module returns.
 *
 * Rules were fitted on the client's standard sheets:
 *   45 KL  (tank 6000 x 2500 x 3000)  PW-02(M)   -> panel length 5700
 *   50 KL  (tank 6700 x 2500 x 3000)  PW-02(M1)  -> panel length 6400
 * and cross-checked against the 30 KL set (panel 3700) for the length rule only.
 * Items marked ASSUMPTION are engineering choices that two data points cannot prove.
 */

export interface LongWallPocket {
  /** pocket edges and centre, measured from the left end of the panel */
  x0: number;
  x1: number;
  c: number;
}

export interface LongWallSpec {
  tankLength: number;
  /** panel length (PW-02 / PW-04) */
  L: number;
  /** panel height */
  H: number;
  /** wall thickness */
  t: number;
  zones: { corbelDrop: number; mid: number; toe: number };

  /** corbel returns at both ends and the fixed 1435 / 790 / 1435 centre */
  returns: number;
  corbelChain: number[];
  /** half-length of each side of the 750 central recess */
  recessHalf: number;
  recessChain: number[];

  anchors: {
    n: number;
    /** sleeve centres from the left end */
    sleeves: number[];
    /** chain end | gap | ... | end, sums to L */
    chain: number[];
    n1Type: string;
    n4Type: string;
    counts: { n1: number; n4: number; n10: number };
  };
  pockets: LongWallPocket[];
  /** 511 | 200 | 1449 | 200 | ... | 511, sums to L */
  pocketChain: number[];

  /** the two starter-dowel groups either side of the 750 recess */
  dowelGroups: { x0: number; x1: number; pitch: number; count: number }[];
  /** x positions of the T10 U-bar ties (1000 pitch, centred) */
  ties: number[];
  /** dimension row under the elevation: edge | 1000 | ... | edge, sums to L */
  tieChainElevation: number[];
  /** plan dimension row: 50 | edge | 1000 ... | edge | 50, sums to L */
  tieChainPlan: number[];
  /** centre-to-centre text for the dowel groups, e.g. "T10@100C/C" */
  dowelLabel: string;

  volume: number; // m3
  weight: number; // kg
  n5Count: number; // projecting bar count if the BBS does not supply it
  warnings: string[];
}

/* ---- fitted constants -------------------------------------------------- */
const L45 = 5700;
const PANEL_H = 3150;
const WALL_T = 125;
const CORBEL_CENTRE = [1435, 790, 1435];
const RECESS_W = 750;
const POCKET_W = 200;
const DOWEL_EDGE = 50;
const DOWEL_PITCH = 100;
/** m3 per mm of panel length, fitted 45 KL -> 50 KL (2.7441 -> 2.9980 m3) */
const VOL_PER_MM = (7495.0 - 6860.25) / 2500 / 700;
const VOL_45 = 6860.25 / 2500;
const CONCRETE_DENSITY = 2500;
/** ASSUMPTION: lifting check used to decide how many anchors a panel needs */
const ANCHOR_CAPACITY_T = 3.0; // RR-SA-3.0-160
const DYNAMIC_FACTOR = 1.25;

/** Exact chains that the client's Revit sheets carry (they differ from the formula by <= 1 mm). */
const POCKET_CHAIN_OVERRIDES: Record<number, number[]> = {
  5700: [511, 200, 1449, 200, 979, 200, 1450, 200, 511],
  6400: [581, 200, 1659, 200, 1119, 200, 1660, 200, 581],
};

const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);

/** Panel length from tank length: both short walls (125) sit inside the long walls with 25 either side. */
export function panelLengthFromTank(tankLength: number): number {
  return tankLength - 300;
}

export function deriveLongWallSpec(
  tankLength: number,
  opts: { n5Count?: number } = {}
): LongWallSpec {
  const warnings: string[] = [];
  const L = panelLengthFromTank(tankLength);
  const dL = L - L45;

  if (L < 5000) warnings.push("Length is below the 45 KL family (5700); layout is an extrapolation.");
  if (L > 9000) warnings.push("Length is above the 50 KL family; layout is an extrapolation.");

  /* ---- weight / volume (linear fit; BBS/BOQ values should override) ---- */
  const volume = VOL_45 + VOL_PER_MM * dL;
  const weight = Math.round(volume * CONCRETE_DENSITY * 100) / 100;

  /* ---- corbel and recess chains ---- */
  const returns = (L - sum(CORBEL_CENTRE)) / 2;
  const corbelChain = [returns, ...CORBEL_CENTRE, returns];
  const recessHalf = (L - RECESS_W) / 2;
  const recessChain = [recessHalf, RECESS_W, recessHalf];

  /* ---- anchors ---- */
  const liftLoadT = (weight / 1000) * DYNAMIC_FACTOR;
  let n = 2;
  while (n * ANCHOR_CAPACITY_T < liftLoadT && n < 12) n += 2;
  if (n !== 4) warnings.push(`Panel needs ${n} anchors; positions are evenly spaced (not from a client sheet).`);

  const e = Math.round(610 + 0.1 * dL); // end distance to first sleeve
  const m = Math.round(1650 + 0.3 * dL); // first sleeve to the next
  const c = L - 2 * e - 2 * m; // centre gap
  let sleevesLeft: number[];
  if (n === 4) {
    sleevesLeft = [e, e + m];
  } else if (n === 2) {
    sleevesLeft = [Math.round(L * 0.175)];
  } else {
    const per = n / 2;
    const first = e;
    const last = L / 2 - c / 2;
    sleevesLeft = Array.from({ length: per }, (_, i) =>
      Math.round(first + ((last - first) * i) / (per - 1))
    );
  }
  const sleeves = [...sleevesLeft, ...sleevesLeft.map((s) => L - s).reverse()];
  const chain: number[] = [];
  let prev = 0;
  for (const s of sleeves) {
    chain.push(s - prev);
    prev = s;
  }
  chain.push(L - prev);

  const pockets: LongWallPocket[] = sleeves.map((s) => ({
    x0: s - POCKET_W / 2,
    x1: s + POCKET_W / 2,
    c: s,
  }));
  let pocketChain: number[];
  if (POCKET_CHAIN_OVERRIDES[L] && n === 4) {
    pocketChain = POCKET_CHAIN_OVERRIDES[L];
  } else {
    pocketChain = [];
    let p = 0;
    for (const pk of pockets) {
      pocketChain.push(pk.x0 - p, POCKET_W);
      p = pk.x1;
    }
    pocketChain.push(L - p);
  }

  /* ---- starter dowels: two groups either side of the 750 recess ---- */
  const gx0 = DOWEL_EDGE;
  const gx1 = recessHalf - DOWEL_EDGE;
  const count = Math.floor((gx1 - gx0) / DOWEL_PITCH) + 1;
  const dowelGroups = [
    { x0: gx0, x1: gx1, pitch: DOWEL_PITCH, count },
    { x0: L - gx1, x1: L - gx0, pitch: DOWEL_PITCH, count },
  ];

  /* ---- U-bar ties on a 1000 pitch, centred on the panel ---- */
  const k = Math.max(1, Math.floor((L / 2 - 800) / 1000));
  const ties: number[] = [];
  for (let j = -k; j <= k; j++) ties.push(L / 2 + j * 1000);
  const tf = ties[0];
  const tl = ties[ties.length - 1];
  const tieChainElevation = [tf, ...Array(2 * k).fill(1000), L - tl];
  const tieChainPlan = [DOWEL_EDGE, tf - DOWEL_EDGE, ...Array(2 * k).fill(1000), L - tl - DOWEL_EDGE, DOWEL_EDGE];

  const n5Count = opts.n5Count ?? Math.round(107 + ((123 - 107) / 700) * dL);

  const spec: LongWallSpec = {
    tankLength,
    L,
    H: PANEL_H,
    t: WALL_T,
    zones: { corbelDrop: 630, mid: 1770, toe: 750 },
    returns,
    corbelChain,
    recessHalf,
    recessChain,
    anchors: {
      n,
      sleeves,
      chain,
      n1Type: n === 2 ? "RR-SA-2.5-150" : "RR-SA-3.0-160",
      n4Type: "RR-SA-1.4-160",
      counts: { n1: n, n4: 2 * n, n10: n },
    },
    pockets,
    pocketChain,
    dowelGroups,
    ties,
    tieChainElevation,
    tieChainPlan,
    dowelLabel: "T10@100C/C",
    volume: Math.round(volume * 100) / 100,
    weight,
    n5Count,
    warnings,
  };

  /* ---- self-check: every chain must add up to the panel length ---- */
  const chains: [string, number[]][] = [
    ["corbelChain", spec.corbelChain],
    ["recessChain", spec.recessChain],
    ["anchors.chain", spec.anchors.chain],
    ["pocketChain", spec.pocketChain],
    ["tieChainElevation", spec.tieChainElevation],
    ["tieChainPlan", spec.tieChainPlan],
  ];
  for (const [name, ch] of chains) {
    if (Math.abs(sum(ch) - L) > 0.5) warnings.push(`${name} adds up to ${sum(ch)}, not ${L}`);
  }
  if (spec.zones.corbelDrop + spec.zones.mid + spec.zones.toe !== PANEL_H) warnings.push("vertical zones do not add up to the panel height");
  return spec;
}
