import { fetchVendorTransactions } from "./attendance-api";
import { format, subDays, addDays, differenceInDays, isSameDay, startOfDay } from "date-fns";
import { getEmployeeEffectiveStatus, setEmployeeStatus, getEmployeeActivationDate } from "./hr-status";
import { DatabaseEmployee, normalizeEmpCode, getCanonicalEmpCode, resolveEmployeeCategory, getDatabaseEmployee, getCachedDbEmployeesMap } from "./db-employees";
import { fetchReactivationRequests, registerReactivationEvent } from "./reactivations";
import { supabase } from "@/integrations/supabase/client";

export interface InactivityResult {
  empCode: string;
  isInactive: boolean;
  daysInactive: number;
  lastPunchDate: string | null;
  lastPunchTime: string | null;
  lastPunchDevice?: string | null;
  snapshotUrl?: string | null;
  punchSource?: "biometric" | "face_kiosk" | "manual";
  rejoinedPending?: boolean;
  rejoinedPunchTime?: string | null;
  rejoinedPunchDevice?: string | null;
  name?: string;
  contractor?: string;
  department?: string;
  designation?: string;
  category?: string;
}

/**
 * Parses date string or Date object to a valid Date across all vendor formats
 * (e.g., ISO "2026-10-07T08:48:00", Space "2026-10-07 08:48:00", DD/MM/YYYY "07/10/2026 08:48 AM", DD-MM-YYYY, etc.)
 */
export function parsePunchTime(val: any): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === "number") {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d;
  }
  const str = String(val).trim();
  if (!str) return null;

  // 1. Handle DD/MM/YYYY or DD-MM-YYYY formats (e.g., 03/11/2026 08:48:00 or 03/11/2026 08:48 AM) FIRST
  // (Prevents JavaScript default new Date() from interpreting DD/MM as US MM/DD and converting Nov 3 to March 11!)
  const ddmmyyyyMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?(?:\s*(AM|PM))?)?/i);
  if (ddmmyyyyMatch) {
    const day = parseInt(ddmmyyyyMatch[1], 10);
    const month = parseInt(ddmmyyyyMatch[2], 10) - 1;
    const year = parseInt(ddmmyyyyMatch[3], 10);
    let hours = ddmmyyyyMatch[4] ? parseInt(ddmmyyyyMatch[4], 10) : 0;
    const minutes = ddmmyyyyMatch[5] ? parseInt(ddmmyyyyMatch[5], 10) : 0;
    const seconds = ddmmyyyyMatch[6] ? parseInt(ddmmyyyyMatch[6], 10) : 0;
    const ampm = ddmmyyyyMatch[7]?.toUpperCase();

    if (ampm === "PM" && hours < 12) hours += 12;
    if (ampm === "AM" && hours === 12) hours = 0;

    const d = new Date(year, month, day, hours, minutes, seconds);
    if (!isNaN(d.getTime())) return d;
  }

  // 2. Handle YYYY-MM-DD or YYYY/MM/DD formats with optional AM/PM
  const yyyymmddMatch = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?(?:\s*(AM|PM))?)?/i);
  if (yyyymmddMatch) {
    const year = parseInt(yyyymmddMatch[1], 10);
    const month = parseInt(yyyymmddMatch[2], 10) - 1;
    const day = parseInt(yyyymmddMatch[3], 10);
    let hours = yyyymmddMatch[4] ? parseInt(yyyymmddMatch[4], 10) : 0;
    const minutes = yyyymmddMatch[5] ? parseInt(yyyymmddMatch[5], 10) : 0;
    const seconds = yyyymmddMatch[6] ? parseInt(yyyymmddMatch[6], 10) : 0;
    const ampm = yyyymmddMatch[7]?.toUpperCase();

    if (ampm === "PM" && hours < 12) hours += 12;
    if (ampm === "AM" && hours === 12) hours = 0;

    const d = new Date(year, month, day, hours, minutes, seconds);
    if (!isNaN(d.getTime())) return d;
  }

  // 3. Try ISO string with T separator
  try {
    const isoStr = str.replace(" ", "T");
    const d = new Date(isoStr);
    if (!isNaN(d.getTime())) return d;
  } catch (e) { }

  // 4. Try direct new Date()
  try {
    const d = new Date(str);
    if (!isNaN(d.getTime())) return d;
  } catch (e) { }

  return null;
}

/**
 * Checks if a specific employee is inactive based on their biometric transactions.
 * If worker had >= 10 days inactivity and punched today without HR approval, they remain inactive.
 * If HR manually activated/approved the worker within 10 days, they stay Active.
 */
export async function checkEmployeeInactivity(
  empCode: string,
  thresholdDays: number = 10
): Promise<InactivityResult> {
  const cleanCode = normalizeEmpCode(empCode);
  const manualStatus = getEmployeeEffectiveStatus(cleanCode);

  // Check recent biometric transactions and reactivation approvals
  const now = new Date();
  const startTime = format(subDays(now, 45), "yyyy-MM-dd 00:00:00");
  const tomorrow = addDays(now, 1);
  const endTime = format(tomorrow, "yyyy-MM-dd 23:59:59");

  try {
    const [resp, reactivations] = await Promise.all([
      fetchVendorTransactions({
        empCode: cleanCode,
        startTime,
        endTime,
        pageSize: 1000,
        ordering: "-punch_time",
      }),
      fetchReactivationRequests(),
    ]);

    const txs = resp?.data || [];
    const validPunches = txs
      .map((t: any) => parsePunchTime(t.punch_time))
      .filter((d: Date | null): d is Date => d !== null)
      .sort((a: Date, b: Date) => b.getTime() - a.getTime());

    const unpaddedCode = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
    const paddedCode = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;

    const approvedReactivation = reactivations.find((r) => {
      const rc = String(r.emp_code || "").trim().toUpperCase();
      const ru = !isNaN(Number(rc)) ? String(parseInt(rc, 10)) : rc;
      const rp = !isNaN(Number(rc)) ? String(parseInt(rc, 10)).padStart(5, "0") : rc;
      return (rc === cleanCode || ru === unpaddedCode || rp === paddedCode) && r.status === "approved";
    });

    const dbEmp = getDatabaseEmployee(getCachedDbEmployeesMap(), cleanCode);
    let creationDate: Date | null = null;
    if (dbEmp?.created_at) {
      const d = new Date(dbEmp.created_at);
      if (!isNaN(d.getTime())) creationDate = d;
    }

    const hrActivationDate = getEmployeeActivationDate(cleanCode) || getEmployeeActivationDate(unpaddedCode) || getEmployeeActivationDate(paddedCode);
    const reactApprovedDateStr = approvedReactivation?.approved_at || approvedReactivation?.updated_at || approvedReactivation?.created_at;
    const reactApprovedDate = reactApprovedDateStr ? new Date(reactApprovedDateStr) : null;
    const approvedDate = (reactApprovedDate && !isNaN(reactApprovedDate.getTime())) ? reactApprovedDate : (hrActivationDate || creationDate);
    const daysSinceApproval = approvedDate ? differenceInDays(startOfDay(now), startOfDay(approvedDate)) : null;
    const isWithinApprovalGrace = daysSinceApproval !== null && daysSinceApproval < thresholdDays;

    // If worker is approved by HR, explicitly marked active in HR status store, or newly created within thresholdDays (10 days):
    if (approvedReactivation || manualStatus === "active" || isWithinApprovalGrace) {
      // If approved, activated, or created within thresholdDays (10 days), they are unconditionally Active
      if (isWithinApprovalGrace || daysSinceApproval === null) {
        return {
          empCode: cleanCode,
          isInactive: false,
          daysInactive: daysSinceApproval ?? 0,
          lastPunchDate: validPunches[0] ? format(validPunches[0], "yyyy-MM-dd") : null,
          lastPunchTime: validPunches[0] ? format(validPunches[0], "yyyy-MM-dd hh:mm a") : null,
        };
      }
    }

    if (validPunches.length === 0) {
      // No punch recorded in 45 days
      if (manualStatus === "active" || approvedReactivation) {
        return {
          empCode: cleanCode,
          isInactive: false,
          daysInactive: daysSinceApproval ?? 0,
          lastPunchDate: null,
          lastPunchTime: null,
        };
      }
      return {
        empCode: cleanCode,
        isInactive: true,
        daysInactive: 45,
        lastPunchDate: null,
        lastPunchTime: null,
      };
    }

    const latestPunch = validPunches[0];
    const punchedToday = isSameDay(latestPunch, now);

    // Find the previous punch before today
    const punchesBeforeToday = validPunches.filter((p) => !isSameDay(p, now));
    const priorPunch = punchesBeforeToday.length > 0 ? punchesBeforeToday[0] : null;
    const priorDaysDiff = priorPunch ? differenceInDays(startOfDay(now), startOfDay(priorPunch)) : 45;

    // Check if HR explicitly deactivated this worker manually
    const isManuallyInactive = reactivations.some((r) => {
      const rc = String(r.emp_code || "").trim().toUpperCase();
      const isMatch = rc === cleanCode || rc === unpaddedCode || rc === paddedCode;
      return isMatch && (r.status === "rejected" || (r.status === "pending" && r.notes && r.notes.toLowerCase().includes("manually")));
    });

    if (isManuallyInactive) {
      return {
        empCode: cleanCode,
        isInactive: true,
        daysInactive: differenceInDays(startOfDay(now), startOfDay(latestPunch)),
        lastPunchDate: format(latestPunch, "yyyy-MM-dd"),
        lastPunchTime: format(latestPunch, "yyyy-MM-dd hh:mm a"),
      };
    }

    // Check if employee was inactive (>= 10 days absence) immediately prior to their latest return punch
    const punchesBeforeLatest = validPunches.filter((p) => !isSameDay(p, latestPunch));
    const returnPriorPunch = punchesBeforeLatest.length > 0 ? punchesBeforeLatest[0] : null;

    let priorAbsenceGap = 0;
    let gapPriorPunch: Date | null = null;
    let rejoiningPunch: Date | null = null;

    if (returnPriorPunch) {
      priorAbsenceGap = differenceInDays(startOfDay(latestPunch), startOfDay(returnPriorPunch));
      gapPriorPunch = returnPriorPunch;
      rejoiningPunch = latestPunch;
    } else {
      // No punch prior to latestPunch in the current window:
      const dbEmpCheck = getDatabaseEmployee(getCachedDbEmployeesMap(), cleanCode);
      const isDbInactive = manualStatus === "inactive" || dbEmpCheck?.status?.toLowerCase() === "inactive";
      const isMissingEmp = !dbEmpCheck || dbEmpCheck.sourceTable === "vendor_api";

      if (isDbInactive || isMissingEmp) {
        priorAbsenceGap = 10;
        gapPriorPunch = null;
        rejoiningPunch = latestPunch;
      } else {
        priorAbsenceGap = 0;
        gapPriorPunch = null;
        rejoiningPunch = null;
      }
    }

    const hadLongAbsence = priorAbsenceGap >= thresholdDays;
    const isApprovedAfterReturn = approvedReactivation && reactApprovedDate && rejoiningPunch
      ? startOfDay(reactApprovedDate).getTime() >= startOfDay(rejoiningPunch).getTime() || (daysSinceApproval !== null && daysSinceApproval < thresholdDays)
      : Boolean(approvedReactivation && daysSinceApproval !== null && daysSinceApproval < thresholdDays);

    const isRecentPunch = differenceInDays(startOfDay(now), startOfDay(latestPunch)) <= 1;

    // If historically inactive (absent >= 10 days) and resumed punching recently without approval:
    if (isRecentPunch && hadLongAbsence && !isApprovedAfterReturn && !isWithinApprovalGrace) {
      // Not yet approved -> remains Inactive (rejoined pending HR approval)
      const dbEmp = getDatabaseEmployee(getCachedDbEmployeesMap(), cleanCode);
      const cat = resolveEmployeeCategory(cleanCode, dbEmp);
      const canonicalCode = getCanonicalEmpCode(cleanCode, getCachedDbEmployeesMap());

      registerReactivationEvent({
        empCode: canonicalCode,
        empName: dbEmp?.name || cleanCode,
        category: cat,
        contractorName: dbEmp?.contractor,
        department: dbEmp?.department,
        designation: dbEmp?.designation,
        daysInactive: priorAbsenceGap,
        lastPunchDate: gapPriorPunch ? format(gapPriorPunch, "yyyy-MM-dd") : null,
        rejoinedPunchTime: format(latestPunch, "yyyy-MM-dd hh:mm a"),
      });

      return {
        empCode: cleanCode,
        isInactive: true,
        daysInactive: priorAbsenceGap,
        lastPunchDate: gapPriorPunch ? format(gapPriorPunch, "yyyy-MM-dd") : null,
        lastPunchTime: gapPriorPunch ? format(gapPriorPunch, "yyyy-MM-dd hh:mm a") : null,
        rejoinedPending: true,
        rejoinedPunchTime: format(latestPunch, "yyyy-MM-dd hh:mm a"),
      };
    }


    if (approvedReactivation || manualStatus === "active") {
      return {
        empCode: cleanCode,
        isInactive: false,
        daysInactive: 0,
        lastPunchDate: format(latestPunch, "yyyy-MM-dd"),
        lastPunchTime: format(latestPunch, "yyyy-MM-dd hh:mm a"),
      };
    }

    const daysDiff = differenceInDays(startOfDay(now), startOfDay(latestPunch));
    const isInactive = daysDiff >= thresholdDays;

    return {
      empCode: cleanCode,
      isInactive,
      daysInactive: daysDiff,
      lastPunchDate: format(latestPunch, "yyyy-MM-dd"),
      lastPunchTime: format(latestPunch, "yyyy-MM-dd hh:mm a"),
    };
  } catch (e) {
    console.error(`Error checking inactivity for ${cleanCode}:`, e);
    const currentManualStatus = getEmployeeEffectiveStatus(cleanCode);
    const isManuallyInactive = currentManualStatus === "inactive";
    return {
      empCode: cleanCode,
      isInactive: isManuallyInactive,
      daysInactive: isManuallyInactive ? 10 : 0,
      lastPunchDate: null,
      lastPunchTime: null,
    };
  }
}

let cachedWorkforceInactivityMap: Map<string, InactivityResult> | null = null;
let lastWorkforceCacheTime = 0;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

let cachedRawTransactions: any[] | null = null;
let lastTxFetchTime = 0;
const TX_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Invalidate in-memory inactivity cache immediately
 */
export function clearInactivityCache(clearRawTxs: boolean = false) {
  cachedWorkforceInactivityMap = null;
  lastWorkforceCacheTime = 0;
  if (clearRawTxs) {
    cachedRawTransactions = null;
    lastTxFetchTime = 0;
  }
}

/**
 * Fast synchronous in-memory update of an employee's inactivity record
 */
export function updateInactivityRecord(
  empCode: string,
  isInactive: boolean,
  daysInactive: number = 0
) {
  if (!empCode) return;
  const cleanCode = normalizeEmpCode(empCode);
  const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
  const padded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;
  const rawUpper = String(empCode).trim().toUpperCase();

  if (!cachedWorkforceInactivityMap) {
    cachedWorkforceInactivityMap = new Map<string, InactivityResult>();
  }

  const existing = cachedWorkforceInactivityMap.get(cleanCode) ||
    cachedWorkforceInactivityMap.get(rawUpper) ||
    cachedWorkforceInactivityMap.get(unpadded) ||
    cachedWorkforceInactivityMap.get(padded);

  let finalDays = 0;
  if (isInactive) {
    if (existing?.lastPunchDate) {
      try {
        const pd = new Date(existing.lastPunchDate);
        if (!isNaN(pd.getTime())) {
          finalDays = Math.max(0, differenceInDays(startOfDay(new Date()), startOfDay(pd)));
        } else {
          finalDays = typeof existing.daysInactive === "number" ? existing.daysInactive : (daysInactive > 0 ? daysInactive : 10);
        }
      } catch (_) {
        finalDays = typeof existing.daysInactive === "number" ? existing.daysInactive : (daysInactive > 0 ? daysInactive : 10);
      }
    } else {
      finalDays = typeof existing?.daysInactive === "number" ? existing.daysInactive : (daysInactive > 0 ? daysInactive : 45);
    }
  }

  const updated: InactivityResult = {
    empCode: cleanCode,
    isInactive,
    daysInactive: finalDays,
    lastPunchDate: existing?.lastPunchDate || null,
    lastPunchTime: existing?.lastPunchTime || null,
    lastPunchDevice: existing?.lastPunchDevice || null,
    snapshotUrl: existing?.snapshotUrl || null,
    punchSource: existing?.punchSource,
    name: existing?.name,
    contractor: existing?.contractor,
    department: existing?.department,
    designation: existing?.designation,
    category: existing?.category,
  };

  const keys = [cleanCode, rawUpper, unpadded, padded, empCode];
  keys.forEach((k) => {
    if (k) cachedWorkforceInactivityMap!.set(k, updated);
  });
}

/**
 * Computes inactivity for all employees and labourers across recent transactions (last 45 days)
 * with HR Reactivation Gatekeeping & 10-day Grace Period.
 */
export async function computeWorkforceInactivityMap(
  dbEmployeesMap?: Map<string, DatabaseEmployee> | null,
  thresholdDays: number = 10,
  forceRefresh: boolean = false
): Promise<Map<string, InactivityResult>> {
  const now = new Date();
  if (!forceRefresh && cachedWorkforceInactivityMap && (now.getTime() - lastWorkforceCacheTime < CACHE_TTL_MS)) {
    return cachedWorkforceInactivityMap;
  }

  const map = new Map<string, InactivityResult>();
  const startTime = format(subDays(now, 45), "yyyy-MM-dd 00:00:00");
  const tomorrow = addDays(now, 1);
  const endTime = format(tomorrow, "yyyy-MM-dd 23:59:59");

  try {
    const needFetchTx = forceRefresh || !cachedRawTransactions || (now.getTime() - lastTxFetchTime >= TX_CACHE_TTL_MS);

    const [resp, reactivations] = await Promise.all([
      needFetchTx
        ? fetchVendorTransactions({
          startTime,
          endTime,
          pageSize: 10000,
          ordering: "-punch_time",
        })
        : Promise.resolve({ data: cachedRawTransactions }),
      fetchReactivationRequests(),
    ]);

    const txs = resp?.data || [];
    if (needFetchTx && Array.isArray(txs) && txs.length > 0) {
      cachedRawTransactions = txs;
      lastTxFetchTime = now.getTime();
    }

    const approvedReactivationDatesMap = new Map<string, Date>();
    reactivations.forEach((r) => {
      if (r.status === "approved" && r.emp_code) {
        const appDateStr = r.approved_at || r.updated_at || r.created_at;
        const parsed = appDateStr ? new Date(appDateStr) : new Date();
        const validDate = isNaN(parsed.getTime()) ? new Date() : parsed;

        const cUpper = String(r.emp_code).trim().toUpperCase();
        const clean = normalizeEmpCode(r.emp_code);
        const unpadded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean;
        const padded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)).padStart(5, "0") : clean;

        [cUpper, clean, unpadded, padded].forEach((k) => {
          if (k) approvedReactivationDatesMap.set(k, validDate);
        });
      }
    });

    interface PunchMeta {
      date: Date;
      device: string;
      snapshotUrl?: string | null;
      isFace?: boolean;
    }

    const reactReqMap = new Map<string, any>();
    reactivations.forEach((r) => {
      if (r && r.emp_code) {
        const cUpper = String(r.emp_code).trim().toUpperCase();
        const clean = normalizeEmpCode(r.emp_code);
        const unpadded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean;
        const padded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)).padStart(5, "0") : clean;
        [cUpper, clean, unpadded, padded].forEach((k) => {
          if (k) reactReqMap.set(k, r);
        });
      }
    });

    const allPunchesByEmp = new Map<string, PunchMeta[]>();

    txs.forEach((t: any) => {
      const rawCode = String(t.emp_code || t.employee_id || t.id || "").trim();
      if (!rawCode) return;
      const canonicalCode = getCanonicalEmpCode(rawCode, dbEmployeesMap);
      const cleanCode = normalizeEmpCode(rawCode);
      const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
      const padded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;
      const punchDate = parsePunchTime(t.punch_time);

      const deviceName = t.terminal_alias || t.area_alias || t.area_name || (t.is_face_attendance ? "Face Attendance" : "Biometric");
      const isFace = Boolean(t.is_face_attendance || t.snapshot_url || (deviceName && deviceName.toLowerCase().includes("face")));
      const snapshotUrl = t.snapshot_url || null;

      if (punchDate) {
        const meta: PunchMeta = {
          date: punchDate,
          device: isFace ? "Face Attendance" : (deviceName || "Biometric"),
          snapshotUrl,
          isFace,
        };

        const keys = new Set([canonicalCode, rawCode, rawCode.toUpperCase(), cleanCode, unpadded, padded]);
        keys.forEach(k => {
          if (!k) return;
          if (!allPunchesByEmp.has(k)) {
            allPunchesByEmp.set(k, []);
          }
          allPunchesByEmp.get(k)!.push(meta);
        });
      }
    });

    // Sort all punches descending
    allPunchesByEmp.forEach((punches) => {
      punches.sort((a, b) => b.date.getTime() - a.date.getTime());
    });

    const storeInMap = (key: string, res: InactivityResult, extraKeys: string[] = []) => {
      const kClean = normalizeEmpCode(key);
      const kUnpadded = !isNaN(Number(kClean)) ? String(parseInt(kClean, 10)) : kClean;
      const kPadded = !isNaN(Number(kClean)) ? String(parseInt(kClean, 10)).padStart(5, "0") : kClean;

      const allKeys = new Set([key, key.toUpperCase(), kClean, kUnpadded, kPadded, ...extraKeys]);
      allKeys.forEach(k => {
        if (k) map.set(k, res);
      });
    };

    // Populate all registered database employees
    if (dbEmployeesMap) {
      dbEmployeesMap.forEach((emp, codeKey) => {
        const canonical = getCanonicalEmpCode(emp.emp_id || codeKey, dbEmployeesMap);
        if (map.has(canonical)) return;

        const manualStatus = getEmployeeEffectiveStatus(canonical);
        const unpadded = !isNaN(Number(canonical)) ? String(parseInt(canonical, 10)) : canonical;
        const padded = !isNaN(Number(canonical)) ? String(parseInt(canonical, 10)).padStart(5, "0") : canonical;
        const cleanKey = normalizeEmpCode(codeKey || "");

        const punches = allPunchesByEmp.get(canonical) ||
          allPunchesByEmp.get(emp.emp_id) ||
          allPunchesByEmp.get(codeKey) ||
          allPunchesByEmp.get(cleanKey) ||
          allPunchesByEmp.get(unpadded) ||
          allPunchesByEmp.get(padded) ||
          [];
        const latestPunch = punches.length > 0 ? punches[0] : null;

        const category = resolveEmployeeCategory(canonical, emp, emp.category, emp.contractor);

        const extraEmpKeys = [emp.emp_id, String(emp.emp_id || "").trim().toUpperCase(), codeKey].filter(Boolean) as string[];

        const hrActivationDate = getEmployeeActivationDate(canonical) || (emp.emp_id ? getEmployeeActivationDate(emp.emp_id) : null);
        const reactApprovedDate = approvedReactivationDatesMap.get(canonical.toUpperCase()) ||
          approvedReactivationDatesMap.get(cleanKey) ||
          approvedReactivationDatesMap.get(unpadded) ||
          approvedReactivationDatesMap.get(padded) ||
          (emp.emp_id ? approvedReactivationDatesMap.get(String(emp.emp_id).toUpperCase()) : null);

        const linkedReq = reactReqMap.get(canonical.toUpperCase()) || reactReqMap.get(cleanKey) || (emp.emp_id ? reactReqMap.get(emp.emp_id.toUpperCase()) : null);

        let creationDate: Date | null = null;
        if (emp.created_at) {
          const d = new Date(emp.created_at);
          if (!isNaN(d.getTime())) creationDate = d;
        }

        const approvedDate = reactApprovedDate || hrActivationDate || creationDate;
        const daysSinceApproval = approvedDate ? differenceInDays(startOfDay(now), startOfDay(approvedDate)) : null;
        const isWithinApprovalGrace = daysSinceApproval !== null && daysSinceApproval < thresholdDays;

        // Check explicit manual inactive action by HR user:
        const isManuallyInactive = Boolean(
          linkedReq && (
            linkedReq.status === "rejected" ||
            (linkedReq.status === "pending" && linkedReq.notes && linkedReq.notes.toLowerCase().includes("manually"))
          )
        );

        if (latestPunch) {
          const punchedToday = isSameDay(latestPunch.date, now);
          const punchesBeforeToday = punches.filter((p) => !isSameDay(p.date, now));
          const priorPunch = punchesBeforeToday.length > 0 ? punchesBeforeToday[0] : null;
          const priorDaysDiff = priorPunch ? differenceInDays(startOfDay(now), startOfDay(priorPunch.date)) : 45;
          const daysDiff = differenceInDays(startOfDay(now), startOfDay(latestPunch.date));

          const activeSnapshotUrl = latestPunch.snapshotUrl || linkedReq?.snapshot_url || null;
          const activePunchSource = latestPunch.isFace || linkedReq?.punch_source === "face_kiosk" ? "face_kiosk" : "biometric";
          const activeDevice = latestPunch.isFace ? "Face Attendance" : (latestPunch.device || linkedReq?.rejoined_punch_device || "Biometric");

          // 1. If explicitly deactivated by HR manually:
          if (isManuallyInactive) {
            const res: InactivityResult = {
              empCode: canonical,
              isInactive: true,
              daysInactive: daysDiff,
              lastPunchDate: format(latestPunch.date, "yyyy-MM-dd"),
              lastPunchTime: format(latestPunch.date, "yyyy-MM-dd hh:mm a"),
              lastPunchDevice: activeDevice,
              snapshotUrl: activeSnapshotUrl,
              punchSource: activePunchSource,
              name: emp.name,
              contractor: emp.contractor,
              department: emp.department,
              designation: emp.designation,
              category,
            };
            storeInMap(canonical, res, extraEmpKeys);
            return;
          }

          // Check if employee was inactive (>= 10 days absence) immediately prior to their latest return punch
          const punchesBeforeLatest = punches.filter((p) => !isSameDay(p.date, latestPunch.date));
          const returnPriorPunch = punchesBeforeLatest.length > 0 ? punchesBeforeLatest[0] : null;

          let priorAbsenceGap = 0;
          let gapPriorPunch: PunchMeta | null = null;
          let rejoiningPunch: PunchMeta | null = null;

          if (returnPriorPunch) {
            priorAbsenceGap = differenceInDays(startOfDay(latestPunch.date), startOfDay(returnPriorPunch.date));
            gapPriorPunch = returnPriorPunch;
            rejoiningPunch = latestPunch;
          } else {
            // No punch prior to latestPunch in the current window:
            const isDbInactive = manualStatus === "inactive" || emp.status?.toLowerCase() === "inactive";
            const isMissingEmp = !emp || emp.sourceTable === "vendor_api" || (category as string) === "Missing";

            if (isDbInactive || isMissingEmp) {
              priorAbsenceGap = 10;
              gapPriorPunch = null;
              rejoiningPunch = latestPunch;
            } else {
              priorAbsenceGap = 0;
              gapPriorPunch = null;
              rejoiningPunch = null;
            }
          }

          const hadLongAbsence = priorAbsenceGap >= thresholdDays;
          const isApprovedAfterReturn = reactApprovedDate && rejoiningPunch
            ? startOfDay(reactApprovedDate).getTime() >= startOfDay(rejoiningPunch.date).getTime() || isWithinApprovalGrace
            : Boolean(reactApprovedDate && isWithinApprovalGrace);

          // 2. Inactive worker (absent >= 10 days) resumed punching: requires reactivation approval (only if punched recently today/yesterday)
          const isRecentPunch = differenceInDays(startOfDay(now), startOfDay(latestPunch.date)) <= 1;
          if (isRecentPunch && hadLongAbsence && !isApprovedAfterReturn && !isWithinApprovalGrace) {
            // Not yet approved -> Log reactivation event & keep Inactive
            registerReactivationEvent({
              empCode: canonical,
              empName: emp.name,
              category,
              contractorName: emp.contractor,
              department: emp.department,
              designation: emp.designation,
              daysInactive: priorAbsenceGap,
              lastPunchDate: gapPriorPunch ? format(gapPriorPunch.date, "yyyy-MM-dd") : null,
              rejoinedPunchTime: format(latestPunch.date, "yyyy-MM-dd hh:mm a"),
              device: activeDevice,
              snapshotUrl: activeSnapshotUrl || undefined,
              punchSource: activePunchSource,
            });

            const res: InactivityResult = {
              empCode: canonical,
              isInactive: true,
              daysInactive: priorAbsenceGap,
              lastPunchDate: gapPriorPunch ? format(gapPriorPunch.date, "yyyy-MM-dd") : null,
              lastPunchTime: gapPriorPunch ? format(gapPriorPunch.date, "yyyy-MM-dd hh:mm a") : null,
              lastPunchDevice: gapPriorPunch ? gapPriorPunch.device : "Biometric",
              snapshotUrl: activeSnapshotUrl,
              punchSource: activePunchSource,
              rejoinedPending: true,
              rejoinedPunchTime: format(latestPunch.date, "yyyy-MM-dd hh:mm a"),
              rejoinedPunchDevice: activeDevice,
              name: emp.name,
              contractor: emp.contractor,
              department: emp.department,
              designation: emp.designation,
              category,
            };
            storeInMap(canonical, res, extraEmpKeys);
            return;
          }

          // 3. Normal punch evaluation (or approved returning worker):
          // If within approval grace period, they are active (daysInactive = daysSinceApproval)
          if (isWithinApprovalGrace) {
            const res: InactivityResult = {
              empCode: canonical,
              isInactive: false,
              daysInactive: daysSinceApproval ?? 0,
              lastPunchDate: format(latestPunch.date, "yyyy-MM-dd"),
              lastPunchTime: format(latestPunch.date, "yyyy-MM-dd hh:mm a"),
              lastPunchDevice: activeDevice,
              snapshotUrl: activeSnapshotUrl,
              punchSource: activePunchSource,
              name: emp.name,
              contractor: emp.contractor,
              department: emp.department,
              designation: emp.designation,
              category,
            };
            storeInMap(canonical, res, extraEmpKeys);
            return;
          }

          const isInactive = daysDiff >= thresholdDays;
          const result: InactivityResult = {
            empCode: canonical,
            isInactive,
            daysInactive: daysDiff,
            lastPunchDate: format(latestPunch.date, "yyyy-MM-dd"),
            lastPunchTime: format(latestPunch.date, "yyyy-MM-dd hh:mm a"),
            lastPunchDevice: activeDevice,
            snapshotUrl: activeSnapshotUrl,
            punchSource: activePunchSource,
            name: emp.name,
            contractor: emp.contractor,
            department: emp.department,
            designation: emp.designation,
            category,
          };
          storeInMap(canonical, result, extraEmpKeys);
          return;
        } else {
          // Zero live transactions in last 45 days (e.g. EasyTimePro down or absent > 45 days)
          // Fall back to persisted emp.punch_date from DB so server outages never mark active workers Inactive
          const storedPunch = emp.punch_date ? new Date(emp.punch_date) : null;
          const hasValidStoredPunch = storedPunch && !isNaN(storedPunch.getTime());

          if (hasValidStoredPunch && !isManuallyInactive) {
            const storedDaysDiff = Math.max(0, differenceInDays(startOfDay(now), startOfDay(storedPunch)));
            const isStoredInactive = isWithinApprovalGrace ? false : storedDaysDiff >= thresholdDays;
            const res: InactivityResult = {
              empCode: canonical,
              isInactive: isStoredInactive,
              daysInactive: isWithinApprovalGrace ? (daysSinceApproval ?? 0) : storedDaysDiff,
              lastPunchDate: format(storedPunch, "yyyy-MM-dd"),
              lastPunchTime: format(storedPunch, "yyyy-MM-dd hh:mm a"),
              lastPunchDevice: "Stored DB Punch",
              snapshotUrl: linkedReq?.snapshot_url || null,
              punchSource: linkedReq?.punch_source === "face_kiosk" ? "face_kiosk" : "biometric",
              name: emp.name,
              contractor: emp.contractor,
              department: emp.department,
              designation: emp.designation,
              category,
            };
            storeInMap(canonical, res, extraEmpKeys);
            return;
          }

          const activeSnapshotUrl = linkedReq?.snapshot_url || null;
          const activePunchSource = linkedReq?.punch_source === "face_kiosk" ? "face_kiosk" : "biometric";

          if (isManuallyInactive) {
            const res: InactivityResult = {
              empCode: canonical,
              isInactive: true,
              daysInactive: 45,
              lastPunchDate: null,
              lastPunchTime: null,
              lastPunchDevice: null,
              snapshotUrl: activeSnapshotUrl,
              punchSource: activePunchSource,
              name: emp.name,
              contractor: emp.contractor,
              department: emp.department,
              designation: emp.designation,
              category,
            };
            storeInMap(canonical, res, extraEmpKeys);
            return;
          }

          if (isWithinApprovalGrace) {
            const result: InactivityResult = {
              empCode: canonical,
              isInactive: false,
              daysInactive: daysSinceApproval ?? 0,
              lastPunchDate: null,
              lastPunchTime: null,
              name: emp.name,
              contractor: emp.contractor,
              department: emp.department,
              designation: emp.designation,
              category,
            };
            storeInMap(canonical, result, extraEmpKeys);
          } else {
            const result: InactivityResult = {
              empCode: canonical,
              isInactive: true,
              daysInactive: 45,
              lastPunchDate: null,
              lastPunchTime: null,
              name: emp.name,
              contractor: emp.contractor,
              department: emp.department,
              designation: emp.designation,
              category,
            };
            storeInMap(canonical, result, extraEmpKeys);
          }
        }
      });
    }

    // Also populate any worker appearing in punches who wasn't in dbEmployeesMap
    allPunchesByEmp.forEach((punches, key) => {
      if (map.has(key)) return;
      const latestPunch = punches.length > 0 ? punches[0] : null;
      const daysDiff = latestPunch ? differenceInDays(startOfDay(now), startOfDay(latestPunch.date)) : 45;
      const isInactive = daysDiff >= thresholdDays;
      const res: InactivityResult = {
        empCode: key,
        isInactive,
        daysInactive: daysDiff,
        lastPunchDate: latestPunch ? format(latestPunch.date, "yyyy-MM-dd") : null,
        lastPunchTime: latestPunch ? format(latestPunch.date, "yyyy-MM-dd hh:mm a") : null,
        lastPunchDevice: latestPunch ? latestPunch.device : "Biometric",
        snapshotUrl: latestPunch?.snapshotUrl || null,
        punchSource: latestPunch?.isFace ? "face_kiosk" : "biometric",
      };
      storeInMap(key, res);
    });

    cachedWorkforceInactivityMap = map;
    lastWorkforceCacheTime = new Date().getTime();

    // Automatically sync calculated Active/Inactive status & latest punch_date to DB tables
    if (dbEmployeesMap && dbEmployeesMap.size > 0) {
      void syncPunchDatesToDatabase(map);
      void syncWorkforceStatusToDatabase(map, dbEmployeesMap);
    }

    return map;
  } catch (e) {
    console.error("Error computing workforce inactivity map:", e);
    return map;
  }
}

let lastDbSyncTime = 0;
let lastPunchDateSyncTime = 0;
const DB_SYNC_THROTTLE_MS = 10 * 1000; // Throttle to once every 10 seconds
const PUNCH_DATE_SYNC_THROTTLE_MS = 60 * 1000; // Throttle punch_date RPC to once per minute

/**
 * Monotonically upserts each employee's latest punch timestamp (TIMESTAMPTZ)
 * into punch_date on all 4 HR tables via sync_employee_punch_dates RPC.
 * Never overwrites a newer DB punch_date with NULL or an older timestamp.
 */
async function syncPunchDatesToDatabase(inactivityMap: Map<string, InactivityResult>): Promise<void> {
  if (!inactivityMap || inactivityMap.size === 0) return;
  const now = Date.now();
  if (now - lastPunchDateSyncTime < PUNCH_DATE_SYNC_THROTTLE_MS) return;

  try {
    const { data: authData } = await supabase.auth.getSession();
    const user = authData?.session?.user;
    if (!user) return;
    const email = (user.email || "").toLowerCase();
    if (email.endsWith("@employee.precast.erp")) return;

    const latestByCode = new Map<string, string>();
    inactivityMap.forEach((info) => {
      if (!info?.empCode || !info?.lastPunchTime) return;
      if (info.lastPunchDevice === "Stored DB Punch") return;
      const parsed = parsePunchTime(info.lastPunchTime);
      if (!parsed || isNaN(parsed.getTime())) return;
      const code = String(info.empCode).trim().toUpperCase();
      if (!code) return;
      const iso = parsed.toISOString();
      const existing = latestByCode.get(code);
      if (!existing || iso > existing) {
        latestByCode.set(code, iso);
      }
    });

    if (latestByCode.size === 0) return;
    lastPunchDateSyncTime = now;

    const payload = Array.from(latestByCode.entries()).map(([emp_code, punch_date]) => ({
      emp_code,
      punch_date,
    }));

    const { error } = await (supabase as any).rpc("sync_employee_punch_dates", {
      p_records: payload,
    });
    if (error) {
      // Fail quietly if migration SQL has not been run yet
      console.warn("sync_employee_punch_dates skipped:", error.message);
    }
  } catch (e) {
    console.warn("Error syncing punch_date to database:", e);
  }
}

/**
 * Directly synchronizes computed Active/Inactive status (based on >10 days biometric inactivity rule)
 * into all 4 Supabase database tables:
 * - vme_staff
 * - blue_collar_employees
 * - vme_management
 * - subcontractor_labour
 */
export async function syncWorkforceStatusToDatabase(
  inactivityMap: Map<string, InactivityResult>,
  dbEmployeesMap?: Map<string, DatabaseEmployee> | null,
  force: boolean = false
): Promise<void> {
  if (!inactivityMap || inactivityMap.size === 0) return;

  // Only Admin or HR Admin sessions may sync employee Active/Inactive status to the DB
  try {
    const { data: authData } = await supabase.auth.getSession();
    const user = authData?.session?.user;
    if (!user) return;
    const email = (user.email || "").toLowerCase();
    if (email.endsWith("@employee.precast.erp")) return;

    const metaRole = String(user.user_metadata?.role || "").toLowerCase();
    const isKnownHrOrAdminEmail =
      email === "admin@precast.erp" ||
      email === "hr-admin@precast.erp" ||
      email === "hr.admin@precast.erp";

    if (!isKnownHrOrAdminEmail && metaRole !== "admin" && metaRole !== "hr admin") {
      const { data: roleRows } = await (supabase as any)
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id);
      const roles: string[] = (roleRows || []).map((r: any) => String(r.role || "").toLowerCase());
      if (!roles.includes("admin") && !roles.includes("hr admin")) {
        return;
      }
    }
  } catch {
    return;
  }

  const now = Date.now();
  if (!force && (now - lastDbSyncTime < DB_SYNC_THROTTLE_MS)) {
    return;
  }
  lastDbSyncTime = now;

  try {
    // Helper to evaluate target status for any employee ID/code
    const getTargetStatus = (rawId: string | number | undefined | null): "Active" | "Inactive" => {
      if (!rawId) return "Inactive";
      const clean = normalizeEmpCode(rawId);
      const unpadded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean;
      const padded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)).padStart(5, "0") : clean;

      const inact = inactivityMap.get(clean) ||
        inactivityMap.get(unpadded) ||
        inactivityMap.get(padded) ||
        inactivityMap.get(String(rawId).trim().toUpperCase());

      // If inact is found from workforce attendance & reactivation approvals analysis:
      if (inact) {
        if (inact.rejoinedPending) return "Inactive";
        return inact.isInactive ? "Inactive" : "Active";
      }

      // If inact is not found (0 biometric records in 45 days), check manual status & activation date
      const manualStatus = getEmployeeEffectiveStatus(clean);
      if (manualStatus === "inactive") return "Inactive";

      const actDate = getEmployeeActivationDate(clean) || getEmployeeActivationDate(unpadded) || getEmployeeActivationDate(padded);
      if (actDate) {
        const days = differenceInDays(startOfDay(new Date()), startOfDay(actDate));
        if (days < 10) return "Active";
      }
      return "Inactive";
    };

    // 1. Fetch current rows directly from the 4 primary Supabase tables
    const [vsRes, bcRes, mgmtRes, slRes] = await Promise.allSettled([
      (supabase as any).from("vme_staff").select("emp_id, status"),
      (supabase as any).from("blue_collar_employees").select("emp_id, status"),
      (supabase as any).from("vme_management").select("emp_id, status"),
      (supabase as any).from("subcontractor_labour").select("employee_code, status"),
    ]);

    const staffInactive: string[] = [];
    const staffActive: string[] = [];
    const bcInactive: string[] = [];
    const bcActive: string[] = [];
    const mgmtInactive: string[] = [];
    const mgmtActive: string[] = [];
    const subconInactive: string[] = [];
    const subconActive: string[] = [];

    const collectDiff = (rows: any[], idKey: string, toInactive: string[], toActive: string[]) => {
      rows.forEach((row: any) => {
        const id = row[idKey];
        if (!id) return;
        const target = getTargetStatus(id);
        const current = String(row.status || "").trim().toLowerCase();
        if (current !== target.toLowerCase()) {
          if (target === "Inactive") toInactive.push(id);
          else toActive.push(id);
        }
      });
    };

    if (vsRes.status === "fulfilled" && Array.isArray(vsRes.value?.data)) {
      collectDiff(vsRes.value.data, "emp_id", staffInactive, staffActive);
    }
    if (bcRes.status === "fulfilled" && Array.isArray(bcRes.value?.data)) {
      collectDiff(bcRes.value.data, "emp_id", bcInactive, bcActive);
    }
    if (mgmtRes.status === "fulfilled" && Array.isArray(mgmtRes.value?.data)) {
      collectDiff(mgmtRes.value.data, "emp_id", mgmtInactive, mgmtActive);
    }
    if (slRes.status === "fulfilled" && Array.isArray(slRes.value?.data)) {
      collectDiff(slRes.value.data, "employee_code", subconInactive, subconActive);
    }

    const hasChanges =
      staffInactive.length > 0 || staffActive.length > 0 ||
      bcInactive.length > 0 || bcActive.length > 0 ||
      mgmtInactive.length > 0 || mgmtActive.length > 0 ||
      subconInactive.length > 0 || subconActive.length > 0;

    if (hasChanges) {
      // Use batch RPC (sets app.skip_audit = 'true' so background syncs don't flood Audit Log)
      const { error: rpcError } = await (supabase as any).rpc("sync_workforce_status_batch", {
        p_staff_inactive: staffInactive,
        p_staff_active: staffActive,
        p_bc_inactive: bcInactive,
        p_bc_active: bcActive,
        p_mgmt_inactive: mgmtInactive,
        p_mgmt_active: mgmtActive,
        p_subcon_inactive: subconInactive,
        p_subcon_active: subconActive,
      });

      // Fallback if RPC isn't deployed yet
      if (rpcError) {
        const updatePromises: Promise<any>[] = [];
        if (staffInactive.length > 0) updatePromises.push((supabase as any).from("vme_staff").update({ status: "Inactive" }).in("emp_id", staffInactive));
        if (staffActive.length > 0) updatePromises.push((supabase as any).from("vme_staff").update({ status: "Active" }).in("emp_id", staffActive));
        if (bcInactive.length > 0) updatePromises.push((supabase as any).from("blue_collar_employees").update({ status: "Inactive" }).in("emp_id", bcInactive));
        if (bcActive.length > 0) updatePromises.push((supabase as any).from("blue_collar_employees").update({ status: "Active" }).in("emp_id", bcActive));
        if (mgmtInactive.length > 0) updatePromises.push((supabase as any).from("vme_management").update({ status: "Inactive" }).in("emp_id", mgmtInactive));
        if (mgmtActive.length > 0) updatePromises.push((supabase as any).from("vme_management").update({ status: "Active" }).in("emp_id", mgmtActive));
        if (subconInactive.length > 0) updatePromises.push((supabase as any).from("subcontractor_labour").update({ status: "Inactive" }).in("employee_code", subconInactive));
        if (subconActive.length > 0) updatePromises.push((supabase as any).from("subcontractor_labour").update({ status: "Active" }).in("employee_code", subconActive));
        if (updatePromises.length > 0) await Promise.allSettled(updatePromises);
      }
    }

    // Immediately synchronize in-memory & local storage status map for instant UI reactivity
    const allToActive = [
      ...(vsRes.status === "fulfilled" && Array.isArray(vsRes.value?.data) ? vsRes.value.data.filter((r: any) => getTargetStatus(r.emp_id) === "Active").map((r: any) => r.emp_id) : []),
      ...(bcRes.status === "fulfilled" && Array.isArray(bcRes.value?.data) ? bcRes.value.data.filter((r: any) => getTargetStatus(r.emp_id) === "Active").map((r: any) => r.emp_id) : []),
      ...(mgmtRes.status === "fulfilled" && Array.isArray(mgmtRes.value?.data) ? mgmtRes.value.data.filter((r: any) => getTargetStatus(r.emp_id) === "Active").map((r: any) => r.emp_id) : []),
      ...(slRes.status === "fulfilled" && Array.isArray(slRes.value?.data) ? slRes.value.data.filter((r: any) => getTargetStatus(r.employee_code) === "Active").map((r: any) => r.employee_code) : []),
    ];

    if (allToActive.length > 0 && typeof window !== "undefined") {
      try {
        window.dispatchEvent(new CustomEvent("hr_status_updated_event"));
      } catch (_) { }
    }
  } catch (e) {
    console.warn("Error syncing workforce status directly to database:", e);
  }
}

