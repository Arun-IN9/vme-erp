/**
 * Sales Order numbers: SO/<FY>/<5-digit sequence>, e.g. SO/26-27/00001.
 * The sequence restarts at 00001 every financial year (1 April), like the quotations (QUO/26-27/...).
 * Older orders keep their earlier plain numbers (93, 94, ...).
 */
const SO_RE = /^SO\/(\d{2})-(\d{2})\/(\d+)$/;

export function salesOrderPrefix(dateStr?: string): string {
  const d = dateStr ? new Date(dateStr) : new Date();
  const date = isNaN(d.getTime()) ? new Date() : d;
  const startYear = date.getMonth() < 3 ? date.getFullYear() - 1 : date.getFullYear();
  return `SO/${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}/`;
}

export function nextSalesOrderNo(existingNumbers: Array<string | null | undefined>, dateStr?: string): string {
  const prefix = salesOrderPrefix(dateStr);
  let maxSeq = 0;
  for (const raw of existingNumbers) {
    const n = String(raw || "").trim().toUpperCase();
    if (!n.startsWith(prefix)) continue;
    const seq = parseInt(n.slice(prefix.length), 10);
    if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
  }
  return `${prefix}${String(maxSeq + 1).padStart(5, "0")}`;
}

/** True for a number in the yearly format (so it can be re-numbered when the date or a clash requires it). */
export const isAutoSalesOrderNo = (n: string) => /^SO\/\d{2}-\d{2}\/\d{5}$/.test(String(n || "").trim().toUpperCase());

/** Sort key, larger = newer: yearly numbers by year then sequence, after all older plain numbers. */
export function salesOrderSortKey(n: unknown): number {
  const s = String(n || "").trim().toUpperCase();
  const m = s.match(SO_RE);
  if (m) return 1e9 + Number(m[1]) * 1e6 + Number(m[3]);
  return parseInt(s, 10) || 0;
}
