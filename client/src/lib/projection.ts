import type { Box, Rod } from "./engine.ts";

// One projection pipeline for the 3D viewer, the drawing views and DXF export (scope §6.4: views come from the model).
export type Camera = { az: number; el: number };
export const VIEWS = { ISO: { az: 45, el: 35.26 }, FRONT: { az: 0, el: 0 }, TOP: { az: 0, el: 90 }, RIGHT: { az: 90, el: 0 } } satisfies Record<string, Camera>;
export type Vec = [number, number, number];
export type Poly = { box: Box; pts: [number, number][]; shade: number; face: number; plane: number };

const rad = Math.PI / 180;
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function basis({ az, el }: Camera) {
  const sa = Math.sin(az * rad), ca = Math.cos(az * rad), se = Math.sin(el * rad), ce = Math.cos(el * rad);
  return { d: [sa * ce, -ca * ce, se] as Vec, r: [ca, sa, 0] as Vec, u: [-sa * se, ca * se, ce] as Vec }; // d points at the camera
}
function faces(b: Box): [Vec, Vec[], number][] {
  if (b.corners) {
    const [c0, c1, c2, c3, c4, c5, c6, c7] = b.corners;
    const quad = (p0: Vec, p1: Vec, p2: Vec, p3: Vec): [Vec, Vec[], number] => {
      const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
      const bx = p3[0] - p0[0], by = p3[1] - p0[1], bz = p3[2] - p0[2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const len = Math.hypot(nx, ny, nz) || 1;
      const nrm: Vec = [nx / len, ny / len, nz / len];
      const shade = Math.min(0.85, Math.max(0.3, 0.55 + 0.25 * nrm[2] - 0.15 * nrm[1] + 0.1 * nrm[0]));
      return [nrm, [p0, p1, p2, p3], shade];
    };
    return [
      quad(c4, c5, c6, c7), // Top (+Z)
      quad(c3, c2, c1, c0), // Bottom (-Z)
      quad(c0, c1, c5, c4), // Front face
      quad(c2, c3, c7, c6), // Back face
      quad(c3, c0, c4, c7), // Left face
      quad(c1, c2, c6, c5), // Right face
    ];
  }
  const [x0, x1, y0, y1, z0, z1] = [b.x, b.x + b.w, b.y, b.y + b.d, b.z, b.z + b.h];
  return [
    [[0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], 0.35],
    [[0, 0, -1], [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], 0.8],
    [[0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], 0.55],
    [[0, 1, 0], [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], 0.55],
    [[-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], 0.7],
    [[1, 0, 0], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], 0.7],
  ];
}
// Back-to-front ordering for boxes using 2D screen overlap, 3D camera depth separation, and vertical stacking.
function order(boxes: Box[], d: Vec, r: Vec, u: Vec): Box[] {
  const n = boxes.length;
  if (n <= 1) return boxes;

  const boxCorners = (b: Box): Vec[] => {
    if (b.corners && b.corners.length === 8) return b.corners;
    const [x0, x1, y0, y1, z0, z1] = [b.x, b.x + b.w, b.y, b.y + b.d, b.z, b.z + b.h];
    return [
      [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
      [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
    ];
  };

  const boxData = boxes.map(b => {
    const corners = boxCorners(b);
    const depths = corners.map(c => dot(c, d));
    const screenPts = corners.map(c => [dot(c, r), -dot(c, u)] as [number, number]);
    const minX = Math.min(...screenPts.map(p => p[0]));
    const maxX = Math.max(...screenPts.map(p => p[0]));
    const minY = Math.min(...screenPts.map(p => p[1]));
    const maxY = Math.max(...screenPts.map(p => p[1]));
    const minD = Math.min(...depths);
    const maxD = Math.max(...depths);
    const centerD = depths.reduce((s, v) => s + v, 0) / corners.length;
    return { b, minX, maxX, minY, maxY, minD, maxD, centerD };
  });

  const isBehind = (i: number, j: number): boolean => {
    const a = boxData[i]!;
    const b = boxData[j]!;

    // 1. If screen bounding boxes do not overlap, neither occludes the other on screen
    const noOverlap2D = a.maxX <= b.minX + 0.5 || b.maxX <= a.minX + 0.5 ||
                        a.maxY <= b.minY + 0.5 || b.maxY <= a.minY + 0.5;
    if (noOverlap2D) return false;

    // 2. Strict 3D depth separation along camera axis d
    if (a.maxD <= b.minD + 1e-3) return true;
    if (b.maxD <= a.minD + 1e-3) return false;

    // 3. Stacked / resting elements along Z (e.g. manhole cover on roof slab, roof slab on walls, walls on base)
    const aTop = a.b.z + a.b.h, bBottom = b.b.z;
    const bTop = b.b.z + b.b.h, aBottom = a.b.z;
    if (d[2] > 0.05) {
      if (aTop <= bBottom + 1) return true; // a is below b
      if (bTop <= aBottom + 1) return false; // b is below a
    } else if (d[2] < -0.05) {
      if (bTop <= aBottom + 1) return true;
      if (aTop <= bBottom + 1) return false;
    }

    // 4. Overlapping in screen space and depth: compare center depth along view direction
    return a.centerD < b.centerD;
  };

  const after = boxes.map(() => [] as number[]);
  const indeg = new Array<number>(n).fill(0);

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i !== j && isBehind(i, j)) {
        after[i]!.push(j);
        indeg[j]!++;
      }
    }
  }

  const done = new Array<boolean>(n).fill(false);
  const out: Box[] = [];

  for (let k = 0; k < n; k++) {
    const free = [...Array(n).keys()].filter(i => !done[i]);
    const ready = free.filter(i => indeg[i] === 0);
    // Pick candidate with smallest depth (furthest from camera) to paint first
    const best = (ready.length ? ready : free).reduce((x, y) =>
      boxData[y]!.centerD < boxData[x]!.centerD ? y : x
    );
    done[best] = true;
    out.push(boxes[best]!);
    for (const j of after[best]!) indeg[j]!--;
  }

  return out;
}

export function project(boxes: Box[], cam: Camera): Poly[] {
  const { d, r, u } = basis(cam);
  return order(boxes, d, r, u).flatMap(box => faces(box).map((f, face) => [f, face] as const).filter(([[nrm]]) => dot(nrm, d) > 1e-6).map(([[, pts, shade], face]) => ({
    box, shade, face, plane: dot([pts.reduce((s, p) => s + p[0], 0) / 4, pts.reduce((s, p) => s + p[1], 0) / 4, pts.reduce((s, p) => s + p[2], 0) / 4], d),
    pts: pts.map(p => [dot(p, r), -dot(p, u)] as [number, number]),
  })));
}
export function bounds(polys: Poly[]) {
  const xs = polys.flatMap(p => p.pts.map(q => q[0])), ys = polys.flatMap(p => p.pts.map(q => q[1]));
  if (!xs.length) return { x: 0, y: 0, w: 1, h: 1 };
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x || 1, h: Math.max(...ys) - y || 1 };
}

/** A model point on screen for a camera (same frame as `project`). */
export function toScreen(p: [number, number, number], cam: Camera): [number, number] { const { r, u } = basis(cam); return [dot(p, r), -dot(p, u)]; }

/** Rod polylines projected to the view plane (same frame as `project`). */
export function projectRods(rods: Rod[], cam: Camera) {
  const { r, u } = basis(cam);
  return rods.map(rod => ({ rod, pts: rod.pts.map(p => [dot(p, r), -dot(p, u)] as [number, number]) }));
}

/** Distinct edge positions along one screen axis (0 = x, 1 = y) for chain dimensions; empty when too many to read (> 9). */
export function chainStops(polys: Poly[], axis: 0 | 1, extra: number[] = []): number[] {
  // Stops sit on drawn edges that cross the dimension direction (vertical edges for x, horizontal for y), so joins inside a straight line add none.
  const other = axis === 0 ? 1 : 0;
  const drawn = visibleEdges(polys).flat().filter(([a, b]) => Math.abs(a[axis] - b[axis]) < 0.5 && Math.abs(a[other] - b[other]) > 0.5).map(([a]) => a[axis]);
  const v = [...new Set([...drawn.map(Math.round), ...extra.map(Math.round)])].sort((a, b) => a - b);
  const merged = v.filter((x, k) => k === 0 || x - v[k - 1]! > 5); // ignore sub-5 mm slivers
  if (merged.length <= (extra.length ? 16 : 9)) return merged;
  return extra.length ? chainStops(polys, axis) : []; // too many bar rows to read: dimension the concrete only
}
/** Screen positions of bars that run level on screen (bar rows in a section), for the vertical chain. */
export function rodRows(rods: Rod[], cam: Camera) {
  return projectRods(rods, cam).filter(({ pts }) => pts.length === 2 && Math.abs(pts[0]![1] - pts[1]![1]) < 1 && Math.abs(pts[0]![0] - pts[1]![0]) > 200).map(({ pts }) => pts[0]![1]);
}

type Seg = [[number, number], [number, number]];
/** Outline segments per polygon with joins between coplanar faces of the same element removed
 *  (e.g. a slab built from pieces around an opening shows only its outline and the opening). */
export function visibleEdges(polys: Poly[]): Seg[][] {
  const edges = polys.map(p => p.pts.map((q, i) => [q, p.pts[(i + 1) % p.pts.length]!] as Seg));
  return polys.map((p, i) => edges[i]!.flatMap(([a, b]) => {
    const horiz = Math.abs(a[1] - b[1]) < 0.5, vert = Math.abs(a[0] - b[0]) < 0.5;
    if (!horiz && !vert) return [[a, b] as Seg];
    const k = horiz ? 0 : 1, fixed = horiz ? a[1] : a[0], lo = Math.min(a[k], b[k]), hi = Math.max(a[k], b[k]);
    const covers = polys.flatMap((o, j) => j === i || o.box.group !== p.box.group || o.face !== p.face || Math.abs(o.plane - p.plane) > 1 ? [] :
      edges[j]!.filter(([c, e]) => (horiz ? Math.abs(c[1] - e[1]) < 0.5 && Math.abs(c[1] - fixed) < 0.5 : Math.abs(c[0] - e[0]) < 0.5 && Math.abs(c[0] - fixed) < 0.5))
        .map(([c, e]) => [Math.min(c[k], e[k]), Math.max(c[k], e[k])] as const)).sort((x, y) => x[0] - y[0]);
    const pieces: [number, number][] = []; let at = lo;
    for (const [c0, c1] of covers) { if (c1 <= at || c0 >= hi) continue; if (c0 > at + 0.5) pieces.push([at, Math.min(c0, hi)]); at = Math.max(at, c1); }
    if (hi > at + 0.5) pieces.push([at, hi]);
    return pieces.map(([u, v]) => (horiz ? [[u, fixed], [v, fixed]] : [[fixed, u], [fixed, v]]) as Seg);
  }));
}

export const EXT = { x: ["x", "w"], y: ["y", "d"], z: ["z", "h"] } as const;
/** Slice a box to lo..hi along an axis; flags it as cut when the slice removed part of it. */
export function clip(b: Box, axis: "x" | "y" | "z", lo: number, hi: number): Box | null {
  const [k, w] = EXT[axis], a0 = b[k], a1 = a0 + b[w], n0 = Math.max(a0, lo), n1 = Math.min(a1, hi);
  return n1 - n0 < 1 ? null : { ...b, [k]: n0, [w]: n1 - n0, cut: b.cut || n0 > a0 + 0.5 || n1 < a1 - 0.5 };
}
export const inRange = (r: Rod, i: 0 | 1 | 2, lo: number, hi: number) => r.pts.every(p => p[i] >= lo - 1 && p[i] <= hi + 1);

