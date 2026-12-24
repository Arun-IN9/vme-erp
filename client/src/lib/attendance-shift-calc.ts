import { format } from "date-fns";
import { normalizeWorkingLocation, type DatabaseEmployee } from "@/lib/db-employees";

export const SHIFT_MAX_DURATION_MS = 20 * 60 * 60 * 1000; // 20 hours cutoff
export const SHIFT_GAP_MS = 0; // instantly start new shift after checkout

export interface ShiftPunchItem {
  time: Date;
  state: "0" | "1";
  rawState: string;
  terminal: string;
  area: string;
  raw: any;
}

export interface DayShiftSummary {
  dateStr: string; // YYYY-MM-DD
  firstCheckIn: Date | null;
  lastCheckOut: Date | null;
  firstCheckInTerminal: string;
  lastCheckOutTerminal: string;
  workMs: number;
  grossMs: number;
  workMinutes: number;
  grossMinutes: number;
  workHoursStr: string; // "HH:MM" or "—"
  totalHoursStr: string; // "HH:MM" or "—"
  punchesCount: number;
  punches: any[];
  terminals: Set<string>;
  areas: Set<string>;
}

export interface EmployeePeriodShiftSummary {
  firstCheckIn: Date | null;
  lastCheckOut: Date | null;
  checkInStr: string;
  checkOutStr: string;
  workTime: string; // Sum of work hours formatted "HH:MM"
  totalTime: string; // Single day: "HH:MM", Range: "X Days (HH:MM)"
  totalWorkTimeStr: string; // "HH:MM"
  totalGrossTimeStr: string; // "HH:MM"
  totalWorkMinutes: number;
  totalGrossMinutes: number;
  totalDaysWorked: number;
  latestTerminal: string;
  dailyMap: Map<string, DayShiftSummary>;
}

export function isCheckInPunch(p: any): boolean {
  if (!p) return false;
  const rawState = String(p.punch_state ?? p.state ?? "");
  const term = String(p.terminal_alias || p.area_alias || p.terminal || p.area || "").toLowerCase();

  if (rawState === "0" || term.includes("in device") || term.includes("in_device") || term.endsWith(" in") || term.includes("entry")) {
    return true;
  }
  if (rawState === "1" || term.includes("out device") || term.includes("out_device") || term.endsWith(" out") || term.includes("exit")) {
    return false;
  }
  return rawState === "0" || !term.includes("out");
}

export function isCheckOutPunch(p: any): boolean {
  if (!p) return false;
  const rawState = String(p.punch_state ?? p.state ?? "");
  const term = String(p.terminal_alias || p.area_alias || p.terminal || p.area || "").toLowerCase();

  if (rawState === "1" || term.includes("out device") || term.includes("out_device") || term.endsWith(" out") || term.includes("exit")) {
    return true;
  }
  if (rawState === "0" || term.includes("in device") || term.includes("in_device") || term.endsWith(" in") || term.includes("entry")) {
    return false;
  }
  return rawState === "1";
}

/**
 * Parses raw punches and computes shifts identical to the Attendance page logic (hr.attendance.tsx).
 */

export interface DesignatedPunchResult {
  isEligible: boolean;
  state: "0" | "1"; // "0" for IN, "1" for OUT
  terminalName: string;
  isDesignatedDevice: boolean;
}

/**
 * Evaluates whether a punch is on a designated attendance device for an employee:
 * - For Staff working in Factory (vme_staff): Factory IN Device (IN) & Factory OUT Device (OUT)
 * - For Blue Collar (blue_collar_employees) and Subcontractor Labour (subcontractor_labour) working in Factory:
 *   Factory Labour Shed IN (IN) & Factory Labour Shed OUT (OUT)
 * - Approved Regularization & Face Attendance are honored as designated punches
 * - For employees working in other locations (e.g., KPR, Sites, HO), standard punch evaluation is preserved
 */
export function isDesignatedPunchForEmployee(
  p: any,
  emp?: DatabaseEmployee | { sourceTable?: string; isStaff?: boolean; location?: string; working_location?: string } | null
): DesignatedPunchResult {
  if (!p) {
    return { isEligible: false, state: "0", terminalName: "", isDesignatedDevice: false };
  }

  const rawState = String(p.punch_state ?? p.state ?? "");
  const term = String(p.terminal_alias || p.area_alias || p.terminal || p.area || "").trim();
  const termLower = term.toLowerCase();

  // 1. Always honor Face Attendance and approved HR regularizations
  const isSpecial =
    Boolean(p.is_face_attendance) ||
    Boolean(p.is_manual) ||
    termLower.includes("face attendance") ||
    termLower.includes("regularization approved") ||
    termLower.includes("manual punch");

  if (isSpecial) {
    const isOut = rawState === "1" || p.punch_type === "CHECK_OUT";
    return {
      isEligible: true,
      state: isOut ? "1" : "0",
      terminalName: term || (isSpecial ? "Face Attendance / Approved" : "—"),
      isDesignatedDevice: true,
    };
  }

  // 2. Resolve employee location & category
  const normLoc = normalizeWorkingLocation(emp?.working_location || emp?.location);
  const isFactory = normLoc === "Factory";

  // If not working in Factory (e.g. KPR, HO, Sites), retain standard device evaluation
  if (!isFactory) {
    const isOut = isCheckOutPunch(p);
    const isIn = isCheckInPunch(p);
    if (!isIn && !isOut) {
      return { isEligible: false, state: "0", terminalName: term, isDesignatedDevice: false };
    }
    return {
      isEligible: true,
      state: isOut ? "1" : "0",
      terminalName: term,
      isDesignatedDevice: true,
    };
  }

  // 3. Factory Location: Categorize Employee
  const isStaff = emp?.sourceTable === "vme_staff" || emp?.isStaff === true || emp?.sourceTable === "vme_management";
  const isBlueCollarOrSubcon =
    emp?.sourceTable === "blue_collar_employees" ||
    emp?.sourceTable === "subcontractor_labour" ||
    (!isStaff && emp?.sourceTable !== undefined);

  // Check if terminal is a Labour Shed device
  const isLabourShed =
    termLower.includes("shed") ||
    termLower.includes("labour shed") ||
    termLower.includes("labor shed");

  // A. Staff Working in Factory:
  // Must use "Factory IN Device" (IN) and "Factory OUT Device" (OUT)
  // Labour Shed devices are NOT eligible for Staff
  if (isStaff) {
    if (isLabourShed) {
      return { isEligible: false, state: "0", terminalName: term, isDesignatedDevice: false };
    }

    const isFactoryIn =
      termLower.includes("factory in device") ||
      termLower.includes("factory in_device") ||
      termLower === "factory in" ||
      (termLower.includes("factory") && (termLower.includes("in device") || termLower.endsWith(" in") || termLower.includes("entry")));

    const isFactoryOut =
      termLower.includes("factory out device") ||
      termLower.includes("factory out_device") ||
      termLower === "factory out" ||
      (termLower.includes("factory") && (termLower.includes("out device") || termLower.endsWith(" out") || termLower.includes("exit")));

    if (isFactoryIn && !isFactoryOut) {
      return { isEligible: true, state: "0", terminalName: term, isDesignatedDevice: true };
    }
    if (isFactoryOut) {
      return { isEligible: true, state: "1", terminalName: term, isDesignatedDevice: true };
    }
    if (isFactoryIn) {
      return { isEligible: true, state: "0", terminalName: term, isDesignatedDevice: true };
    }

    return { isEligible: false, state: "0", terminalName: term, isDesignatedDevice: false };
  }

  // B. Blue Collar & Subcontractor Labour Working in Factory:
  // Must use "Factory Labour Shed IN" (IN) and "Factory Labour Shed OUT" (OUT)
  // Main factory gate devices are NOT eligible for Blue Collar / Subcontractor
  if (isBlueCollarOrSubcon) {
    if (!isLabourShed) {
      return { isEligible: false, state: "0", terminalName: term, isDesignatedDevice: false };
    }

    const isShedIn =
      termLower.includes("labour shed in") ||
      termLower.includes("labor shed in") ||
      termLower.includes("shed in") ||
      (isLabourShed && (termLower.includes("in device") || termLower.endsWith(" in") || termLower.includes("entry") || rawState === "0"));

    const isShedOut =
      termLower.includes("labour shed out") ||
      termLower.includes("labor shed out") ||
      termLower.includes("shed out") ||
      (isLabourShed && (termLower.includes("out device") || termLower.endsWith(" out") || termLower.includes("exit") || rawState === "1"));

    if (isShedIn && !isShedOut) {
      return { isEligible: true, state: "0", terminalName: term, isDesignatedDevice: true };
    }
    if (isShedOut) {
      return { isEligible: true, state: "1", terminalName: term, isDesignatedDevice: true };
    }
    if (isShedIn) {
      return { isEligible: true, state: "0", terminalName: term, isDesignatedDevice: true };
    }

    return { isEligible: false, state: "0", terminalName: term, isDesignatedDevice: false };
  }

  // Fallback for unknown category at Factory:
  const isOut = isCheckOutPunch(p);
  const isIn = isCheckInPunch(p);
  if (isIn || isOut) {
    return { isEligible: true, state: isOut ? "1" : "0", terminalName: term, isDesignatedDevice: true };
  }

  return { isEligible: false, state: "0", terminalName: term, isDesignatedDevice: false };
}

export function computeEmployeeAttendanceShifts(
  rawPunches: any[],
  startDateStr: string,
  endDateStr: string,
  isCheckedOutHint?: boolean,
  emp?: DatabaseEmployee | { sourceTable?: string; isStaff?: boolean; location?: string; working_location?: string } | null
): EmployeePeriodShiftSummary {
  if (!rawPunches || rawPunches.length === 0) {
    return {
      firstCheckIn: null,
      lastCheckOut: null,
      checkInStr: "—",
      checkOutStr: "—",
      workTime: "—",
      totalTime: "—",
      totalWorkTimeStr: "—",
      totalGrossTimeStr: "—",
      totalWorkMinutes: 0,
      totalGrossMinutes: 0,
      totalDaysWorked: 0,
      latestTerminal: "—",
      dailyMap: new Map(),
    };
  }

  // 1. Sort punches chronologically and extract valid timestamps (applying designated device filtering if emp is present)
  const validPunches: ShiftPunchItem[] = [];
  rawPunches.forEach((p) => {
    if (!p.punch_time) return;
    const dateObj = typeof p.punch_time === "string" ? new Date(p.punch_time) : p.punch_time;
    if (isNaN(dateObj.getTime())) return;

    const empForPunch = emp || p.dbEmp;
    if (empForPunch) {
      const designated = isDesignatedPunchForEmployee(p, empForPunch);
      if (!designated.isEligible) {
        return; // Exclude non-designated device punch from shift calculations
      }
      validPunches.push({
        time: dateObj,
        state: designated.state,
        rawState: String(p.punch_state ?? p.state ?? ""),
        terminal: p.terminal_alias || p.terminal_sn || p.terminal || "",
        area: p.area_alias || p.area_name || p.area || "",
        raw: p,
      });
      return;
    }

    const rawState = String(p.punch_state ?? p.state ?? "");
    const term = String(p.terminal_alias || p.area_alias || p.terminal || p.area || "").toLowerCase();

    let effectiveState: "0" | "1" = "0";
    if (rawState === "1" || term.includes("out device") || term.includes("out_device") || term.endsWith(" out") || term.includes("exit")) {
      effectiveState = "1";
    } else if (rawState === "0" || term.includes("in device") || term.includes("in_device") || term.endsWith(" in") || term.includes("entry")) {
      effectiveState = "0";
    } else {
      effectiveState = isCheckOutPunch(p) ? "1" : "0";
    }

    validPunches.push({
      time: dateObj,
      state: effectiveState,
      rawState,
      terminal: p.terminal_alias || p.terminal_sn || p.terminal || "",
      area: p.area_alias || p.area_name || p.area || "",
      raw: p,
    });
  });

  validPunches.sort((a, b) => a.time.getTime() - b.time.getTime());

  if (validPunches.length === 0) {
    return {
      firstCheckIn: null,
      lastCheckOut: null,
      checkInStr: "—",
      checkOutStr: "—",
      workTime: "—",
      totalTime: "—",
      totalWorkTimeStr: "—",
      totalGrossTimeStr: "—",
      totalWorkMinutes: 0,
      totalGrossMinutes: 0,
      totalDaysWorked: 0,
      latestTerminal: "—",
      dailyMap: new Map(),
    };
  }

  // 2. Break punches into shifts using the standard 20h and gap boundaries
  type ShiftType = {
    checkIns: ShiftPunchItem[];
    checkOuts: ShiftPunchItem[];
    terminals: Set<string>;
    areas: Set<string>;
  };

  let currentShift: ShiftType | null = null;
  const shifts: ShiftType[] = [];

  for (const p of validPunches) {
    if (!currentShift) {
      currentShift = { checkIns: [], checkOuts: [], terminals: new Set(), areas: new Set() };
    }

    if (currentShift.checkIns.length > 0) {
      const firstIn = currentShift.checkIns[0].time;
      if (p.time.getTime() - firstIn.getTime() > SHIFT_MAX_DURATION_MS) {
        shifts.push(currentShift);
        currentShift = { checkIns: [], checkOuts: [], terminals: new Set(), areas: new Set() };
      }
    }

    if (p.terminal) currentShift.terminals.add(p.terminal);
    if (p.area) currentShift.areas.add(p.area);

    if (p.state === "0") {
      if (currentShift.checkOuts.length > 0) {
        const lastOut = currentShift.checkOuts[currentShift.checkOuts.length - 1].time;
        if (p.time.getTime() - lastOut.getTime() > SHIFT_GAP_MS) {
          shifts.push(currentShift);
          currentShift = { checkIns: [], checkOuts: [], terminals: new Set(), areas: new Set() };
          if (p.terminal) currentShift.terminals.add(p.terminal);
          if (p.area) currentShift.areas.add(p.area);
        }
      }
      currentShift.checkIns.push(p);
    } else {
      currentShift.checkOuts.push(p);
    }
  }

  if (currentShift && (currentShift.checkIns.length > 0 || currentShift.checkOuts.length > 0)) {
    shifts.push(currentShift);
  }

  // 3. Process shifts into Daily Records
  const dailyShifts = new Map<
    string,
    {
      firstCheckIn: Date | null;
      lastCheckOut: Date | null;
      firstCheckInTerminal: string;
      lastCheckOutTerminal: string;
      terminals: Set<string>;
      areas: Set<string>;
      totalMs: number;
    }
  >();

  shifts.forEach((shift) => {
    const checkInsByDate = new Map<string, ShiftPunchItem[]>();
    shift.checkIns.forEach((ci) => {
      const dStr = format(ci.time, "yyyy-MM-dd");
      if (!checkInsByDate.has(dStr)) checkInsByDate.set(dStr, []);
      checkInsByDate.get(dStr)!.push(ci);
    });

    const checkOutsByDate = new Map<string, ShiftPunchItem[]>();
    shift.checkOuts.forEach((co) => {
      const dStr = format(co.time, "yyyy-MM-dd");
      if (!checkOutsByDate.has(dStr)) checkOutsByDate.set(dStr, []);
      checkOutsByDate.get(dStr)!.push(co);
    });

    const inDateKeys = Array.from(checkInsByDate.keys()).sort();
    const outDateKeys = Array.from(checkOutsByDate.keys()).sort();

    const updateDailyShift = (
      dStr: string,
      firstCheckInPunch: ShiftPunchItem | null,
      lastCheckOutPunch: ShiftPunchItem | null
    ) => {
      if (dStr < startDateStr || dStr > endDateStr) return;

      const firstCheckIn = firstCheckInPunch?.time || null;
      const lastCheckOut = lastCheckOutPunch?.time || null;

      let shiftMs = 0;
      if (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn) {
        shiftMs = lastCheckOut.getTime() - firstCheckIn.getTime();
      }

      if (!dailyShifts.has(dStr)) {
        dailyShifts.set(dStr, {
          firstCheckIn,
          lastCheckOut,
          firstCheckInTerminal: firstCheckInPunch?.terminal || "",
          lastCheckOutTerminal: lastCheckOutPunch?.terminal || "",
          terminals: new Set(shift.terminals),
          areas: new Set(shift.areas),
          totalMs: shiftMs,
        });
      } else {
        const existing = dailyShifts.get(dStr)!;
        if (firstCheckIn && (!existing.firstCheckIn || firstCheckIn < existing.firstCheckIn)) {
          existing.firstCheckIn = firstCheckIn;
          existing.firstCheckInTerminal = firstCheckInPunch?.terminal || "";
        }
        if (lastCheckOut && (!existing.lastCheckOut || lastCheckOut > existing.lastCheckOut)) {
          existing.lastCheckOut = lastCheckOut;
          existing.lastCheckOutTerminal = lastCheckOutPunch?.terminal || "";
        }
        shift.terminals.forEach((t) => existing.terminals.add(t));
        shift.areas.forEach((a) => existing.areas.add(a));
        existing.totalMs += shiftMs;
      }
    };

    // 1. Process all Check-In date groups
    inDateKeys.forEach((dStr, idx) => {
      const isLastInGroup = idx === inDateKeys.length - 1;
      const checkInsForDate = checkInsByDate.get(dStr)!;
      const firstCheckIn = checkInsForDate[0];

      let lastCheckOut: ShiftPunchItem | null = null;
      if (isLastInGroup && outDateKeys.length > 0) {
        const firstOutDateStr = outDateKeys[0];
        const checkOutsForFirstOutDate = checkOutsByDate.get(firstOutDateStr)!;
        const candidateOut = checkOutsForFirstOutDate[checkOutsForFirstOutDate.length - 1];

        if (
          candidateOut &&
          candidateOut.time > firstCheckIn.time &&
          candidateOut.time.getTime() - firstCheckIn.time.getTime() <= SHIFT_MAX_DURATION_MS
        ) {
          lastCheckOut = candidateOut;
        }
      }

      updateDailyShift(dStr, firstCheckIn, lastCheckOut);
    });

    // 2. Process all Check-Out date groups
    outDateKeys.forEach((dStr, idx) => {
      const checkOutsForDate = checkOutsByDate.get(dStr)!;
      const lastCheckOut = checkOutsForDate[checkOutsForDate.length - 1];

      let isPairedWithIn = false;
      if (inDateKeys.length > 0) {
        const lastInDateStr = inDateKeys[inDateKeys.length - 1];
        const checkInsForLastInDate = checkInsByDate.get(lastInDateStr)!;
        const firstCheckIn = checkInsForLastInDate[0];
        if (
          idx === 0 &&
          lastCheckOut &&
          firstCheckIn &&
          lastCheckOut.time > firstCheckIn.time &&
          lastCheckOut.time.getTime() - firstCheckIn.time.getTime() <= SHIFT_MAX_DURATION_MS
        ) {
          isPairedWithIn = true;
        }
      }

      if (!isPairedWithIn) {
        updateDailyShift(dStr, null, lastCheckOut);
      }
    });
  });

  // 4. Map dailyShifts into final DayShiftSummary
  // Also collect all raw punches for each day
  const dailyRawPunches = new Map<string, any[]>();
  validPunches.forEach((p) => {
    const dStr = format(p.time, "yyyy-MM-dd");
    if (!dailyRawPunches.has(dStr)) dailyRawPunches.set(dStr, []);
    dailyRawPunches.get(dStr)!.push(p.raw);
  });

  // Ensure dates with punches are represented even if no pairing
  dailyRawPunches.forEach((pList, dStr) => {
    if (dStr >= startDateStr && dStr <= endDateStr && !dailyShifts.has(dStr)) {
      const firstP = pList[0];
      const lastP = pList[pList.length - 1];
      const isIn = isCheckInPunch(firstP);
      const isOut = isCheckOutPunch(lastP);
      dailyShifts.set(dStr, {
        firstCheckIn: isIn ? new Date(firstP.punch_time) : null,
        lastCheckOut: isOut ? new Date(lastP.punch_time) : null,
        firstCheckInTerminal: firstP.terminal_alias || firstP.area_alias || "",
        lastCheckOutTerminal: lastP.terminal_alias || lastP.area_alias || "",
        terminals: new Set(pList.map((x) => x.terminal_alias || x.area_alias || "").filter(Boolean)),
        areas: new Set(pList.map((x) => x.area_alias || x.area_name || "").filter(Boolean)),
        totalMs: 0,
      });
    }
  });

  let totalWorkMinutes = 0;
  let totalGrossMinutes = 0;
  let totalDaysWorked = 0;
  const dailyMap = new Map<string, DayShiftSummary>();

  dailyShifts.forEach((summary, dStr) => {
    const { firstCheckIn, lastCheckOut, totalMs } = summary;
    const dayPunches = dailyRawPunches.get(dStr) || [];

    const effectiveWorkMs =
      totalMs > 0 && totalMs <= SHIFT_MAX_DURATION_MS
        ? totalMs
        : firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn && lastCheckOut.getTime() - firstCheckIn.getTime() <= SHIFT_MAX_DURATION_MS
          ? lastCheckOut.getTime() - firstCheckIn.getTime()
          : 0;

    let grossMs = 0;
    if (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn && lastCheckOut.getTime() - firstCheckIn.getTime() <= SHIFT_MAX_DURATION_MS) {
      grossMs = lastCheckOut.getTime() - firstCheckIn.getTime();
    }

    const workMinutes = Math.floor(effectiveWorkMs / 60000);
    const grossMinutes = Math.floor(grossMs / 60000);

    let workHoursStr = "—";
    if (workMinutes > 0) {
      const hrs = Math.floor(workMinutes / 60);
      const mins = workMinutes % 60;
      workHoursStr = `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}`;
    }

    let totalHoursStr = "—";
    if (grossMinutes > 0) {
      const gHrs = Math.floor(grossMinutes / 60);
      const gMins = grossMinutes % 60;
      totalHoursStr = `${gHrs.toString().padStart(2, "0")}:${gMins.toString().padStart(2, "0")}`;
    }

    if (dayPunches.length > 0 || firstCheckIn || lastCheckOut) {
      totalDaysWorked++;
      totalWorkMinutes += workMinutes;
      totalGrossMinutes += grossMinutes;
    }

    dailyMap.set(dStr, {
      dateStr: dStr,
      firstCheckIn,
      lastCheckOut,
      firstCheckInTerminal: summary.firstCheckInTerminal,
      lastCheckOutTerminal: summary.lastCheckOutTerminal,
      workMs: effectiveWorkMs,
      grossMs,
      workMinutes,
      grossMinutes,
      workHoursStr,
      totalHoursStr,
      punchesCount: dayPunches.length,
      punches: dayPunches,
      terminals: summary.terminals,
      areas: summary.areas,
    });
  });

  const totWorkHrs = Math.floor(totalWorkMinutes / 60);
  const totWorkMins = totalWorkMinutes % 60;
  const totalWorkTimeStr = totalWorkMinutes > 0 ? `${totWorkHrs.toString().padStart(2, "0")}:${totWorkMins.toString().padStart(2, "0")}` : "—";

  const totGrossHrs = Math.floor(totalGrossMinutes / 60);
  const totGrossMins = totalGrossMinutes % 60;
  const totalGrossTimeStr = totalGrossMinutes > 0 ? `${totGrossHrs.toString().padStart(2, "0")}:${totGrossMins.toString().padStart(2, "0")}` : "—";

  const isSingleDay = startDateStr === endDateStr;

  const firstPunch = validPunches[0];
  const lastPunch = validPunches[validPunches.length - 1];

  const formatDateTime = (d: Date | null) => (d ? format(d, "dd/MM/yyyy hh:mm a") : "—");

  let checkInPunchTime: Date | null = null;
  let checkOutPunchTime: Date | null = null;

  if (isSingleDay) {
    const singleDayData = dailyMap.get(startDateStr);
    checkInPunchTime = singleDayData?.firstCheckIn || (firstPunch ? firstPunch.time : null);
    checkOutPunchTime = singleDayData?.lastCheckOut || (isCheckedOutHint && lastPunch ? lastPunch.time : null);
  } else {
    checkInPunchTime = firstPunch ? firstPunch.time : null;
    checkOutPunchTime = lastPunch ? lastPunch.time : null;
  }

  const checkInStr = checkInPunchTime ? formatDateTime(checkInPunchTime) : "—";
  const checkOutStr = checkOutPunchTime ? formatDateTime(checkOutPunchTime) : "—";

  const workTime = totalWorkTimeStr;
  const totalTime = isSingleDay
    ? (totalGrossTimeStr !== "—" ? totalGrossTimeStr : workTime)
    : totalDaysWorked > 0
      ? `${totalDaysWorked} Days (${totalGrossTimeStr !== "—" ? totalGrossTimeStr : totalWorkTimeStr})`
      : "—";

  return {
    firstCheckIn: checkInPunchTime,
    lastCheckOut: checkOutPunchTime,
    checkInStr,
    checkOutStr,
    workTime,
    totalTime,
    totalWorkTimeStr,
    totalGrossTimeStr,
    totalWorkMinutes,
    totalGrossMinutes,
    totalDaysWorked,
    latestTerminal: lastPunch?.terminal || "—",
    dailyMap,
  };
}
