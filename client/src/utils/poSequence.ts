/**
 * Production Order (PO) Sequential Numbering Utility
 * Generates clean, unique, sequential PO numbers instead of random digits.
 *
 * Examples:
 * - With project code "PR-2602": PO-PR-2602-001, PO-PR-2602-002
 * - Without project code: PO-2026-001, PO-2026-002
 */

export interface OrderRef {
  po_no?: string | null;
  project?: string | null;
  project_code?: string | null;
}

export function generateNextPoNumber(
  existingOrders: OrderRef[] = [],
  projectCode?: string | null
): string {
  const currentYear = new Date().getFullYear();
  const cleanProj = (projectCode || "").trim().toUpperCase();

  const allPoNos = new Set(
    existingOrders
      .map(o => (o.po_no || "").trim().toUpperCase())
      .filter(Boolean)
  );

  let candidate = "";

  if (cleanProj) {
    const prefix = `PO-${cleanProj}-`;
    let maxSeq = 0;
    let projOrderCount = 0;

    for (const order of existingOrders) {
      const pCode = (order.project_code || order.project || "").trim().toUpperCase();
      const poNo = (order.po_no || "").trim().toUpperCase();

      if (poNo.startsWith(prefix) || pCode === cleanProj) {
        projOrderCount++;
      }

      if (poNo.startsWith(prefix)) {
        const suffix = poNo.slice(prefix.length);
        const num = parseInt(suffix, 10);
        // Exclude old 4-digit legacy random numbers (1000..9999)
        if (!isNaN(num) && num < 1000 && num > maxSeq) {
          maxSeq = num;
        }
      }
    }

    let seq = maxSeq > 0 ? maxSeq + 1 : Math.max(1, projOrderCount + 1);

    do {
      candidate = `${prefix}${String(seq).padStart(3, "0")}`;
      seq++;
    } while (allPoNos.has(candidate));

    return candidate;
  } else {
    const prefix = `PO-${currentYear}-`;
    let maxSeq = 0;

    for (const order of existingOrders) {
      const poNo = (order.po_no || "").trim().toUpperCase();
      if (poNo.startsWith(prefix)) {
        const suffix = poNo.slice(prefix.length);
        const num = parseInt(suffix, 10);
        if (!isNaN(num) && num < 1000 && num > maxSeq) {
          maxSeq = num;
        }
      }
    }

    let seq = maxSeq + 1;

    do {
      candidate = `${prefix}${String(seq).padStart(3, "0")}`;
      seq++;
    } while (allPoNos.has(candidate));

    return candidate;
  }
}

