import React, { useMemo, useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO, isValid, subDays, addDays } from "date-fns";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { ArrowLeft, Download, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type NmrLabourBill } from "@/lib/nmr-billing";
import { PRESEEDED_NMR_DEPARTMENTS, matchesDepartment } from "@/lib/nmr-auth";
import { fetchVendorTransactions } from "@/lib/attendance-api";
import { computeEmployeeAttendanceShifts } from "@/lib/attendance-shift-calc";
import { fetchDatabaseEmployeesMap, getCanonicalEmpCode, getDatabaseEmployee } from "@/lib/db-employees";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

export type NmrReportType = "count" | "amount" | "labour";

interface DeptDayStat {
  labourCodes: Set<string>;
  hrs: number;
  amount: number;
}

interface LabourDayEntry {
  empCode: string;
  empName: string;
  subcontractor: string;
  department: string;
  date: string;
  inTime: string;
  outTime: string;
  deptInTime: string;
  deptOutTime: string;
  actualHrs: number;
  rate: number;
  cost: number;
}

interface AttTimeInfo {
  inTime: string;
  outTime: string;
  deptInTime: string;
  deptOutTime: string;
}

function normEmpCode(code: string | undefined | null): string {
  const raw = String(code || "").trim();
  if (!raw) return "";
  return !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw.toUpperCase();
}

function fmtDateDMY(isoDate: string): string {
  try {
    const d = parseISO(isoDate);
    if (isValid(d)) return format(d, "dd-MM-yyyy");
  } catch { }
  return isoDate;
}

function fmtDateDMMMYYYY(isoDate: string): string {
  try {
    const d = parseISO(isoDate);
    if (isValid(d)) return format(d, "dd-MMM-yyyy");
  } catch { }
  return isoDate;
}

function fmtMonthYear(isoDate: string): string {
  try {
    const d = parseISO(isoDate);
    if (isValid(d)) return format(d, "MMMM, yyyy");
  } catch { }
  return isoDate.slice(0, 7);
}

function fmtTimeShort(val?: string | null): string {
  if (!val) return "—";
  const s = String(val).trim();
  if (!s || s === "—") return "—";
  if (s.includes("T")) {
    try {
      const d = new Date(s);
      if (!isNaN(d.getTime())) return format(d, "HH:mm");
    } catch { }
  }
  const m = s.match(/(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : s;
}

function fmtINRNum(n: number, decimals = 0): string {
  return n.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function buildReportDataset(
  bills: NmrLabourBill[],
  attTimeMap: Map<string, AttTimeInfo>,
  filterStart?: string,
  filterEnd?: string,
  filterDept?: string
) {
  const deptSet = new Set<string>();
  const dateSet = new Set<string>();
  // date -> dept -> DeptDayStat
  const matrix = new Map<string, Map<string, DeptDayStat>>();
  // date -> dept -> LabourDayEntry[]
  const labourByDateDept = new Map<string, Map<string, LabourDayEntry[]>>();

  bills.forEach((bill) => {
    const dept = String(bill.department || "Other").trim();
    if (filterDept && filterDept !== "all" && !matchesDepartment(dept, filterDept)) return;

    (bill.items || []).forEach((item) => {
      const empCode = String(item.emp_code || "").trim();
      const empName = String(item.emp_name || item.description || empCode || "—").trim();
      const rate = Number(item.rate || item.per_hour_salary || 0);
      const dailyHours = item.daily_hours || {};
      const dates = Object.keys(dailyHours).length > 0
        ? Object.keys(dailyHours)
        : (item.billed_dates || []);

      dates.forEach((dStr) => {
        if (!dStr) return;
        if (filterStart && dStr < filterStart) return;
        if (filterEnd && dStr > filterEnd) return;

        const hrs = Number(dailyHours[dStr] ?? 0);
        if (hrs <= 0 && Object.keys(dailyHours).length > 0) return;
        const effectiveHrs = hrs > 0 ? hrs : Number(item.qty || 0);
        const cost = Math.round(effectiveHrs * rate * 100) / 100;

        deptSet.add(dept);
        dateSet.add(dStr);

        if (!matrix.has(dStr)) matrix.set(dStr, new Map());
        const dMap = matrix.get(dStr)!;
        if (!dMap.has(dept)) dMap.set(dept, { labourCodes: new Set(), hrs: 0, amount: 0 });
        const stat = dMap.get(dept)!;
        stat.labourCodes.add(normEmpCode(empCode) || empName);
        stat.hrs += effectiveHrs;
        stat.amount += cost;

        if (!labourByDateDept.has(dStr)) labourByDateDept.set(dStr, new Map());
        const ldMap = labourByDateDept.get(dStr)!;
        if (!ldMap.has(dept)) ldMap.set(dept, []);

        const attKey = `${normEmpCode(empCode)}::${dStr}::${dept.toLowerCase()}`;
        const attFallbackKey = `${normEmpCode(empCode)}::${dStr}`;
        const attNameKey = `name::${empName.toLowerCase()}::${dStr}`;
        const attInfo =
          attTimeMap.get(attKey) ||
          attTimeMap.get(attFallbackKey) ||
          attTimeMap.get(attNameKey);

        ldMap.get(dept)!.push({
          empCode,
          empName,
          subcontractor: bill.subcontractor_name || "—",
          department: dept,
          date: dStr,
          inTime: attInfo?.inTime || "—",
          outTime: attInfo?.outTime || "—",
          deptInTime: attInfo?.deptInTime || "—",
          deptOutTime: attInfo?.deptOutTime || "—",
          actualHrs: Math.round(effectiveHrs * 100) / 100,
          rate,
          cost,
        });
      });
    });
  });

  const departments = Array.from(deptSet).sort((a, b) => a.localeCompare(b));
  const sortedDates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));

  // Group dates by Month ("MMMM, yyyy")
  const months: Array<{ periodLabel: string; dates: string[] }> = [];
  sortedDates.forEach((dStr) => {
    const label = fmtMonthYear(dStr);
    const last = months[months.length - 1];
    if (!last || last.periodLabel !== label) {
      months.push({ periodLabel: label, dates: [dStr] });
    } else {
      last.dates.push(dStr);
    }
  });

  return { departments, sortedDates, months, matrix, labourByDateDept };
}

export async function fetchAttendanceTimeMapForBills(
  bills: NmrLabourBill[],
  rangeStart?: string,
  rangeEnd?: string
): Promise<Map<string, AttTimeInfo>> {
  const map = new Map<string, AttTimeInfo>();
  let minDate = rangeStart || "";
  let maxDate = rangeEnd || "";
  if (!minDate || !maxDate) {
    bills.forEach((b) => {
      if (!rangeStart && b.billing_period_start && (!minDate || b.billing_period_start < minDate)) {
        minDate = b.billing_period_start;
      }
      if (!rangeEnd && b.billing_period_end && (!maxDate || b.billing_period_end > maxDate)) {
        maxDate = b.billing_period_end;
      }
    });
  }
  if (!minDate || !maxDate) return map;

  try {
    const startObj = parseISO(minDate);
    const endObj = parseISO(maxDate);
    const txStart = isValid(startObj) ? format(subDays(startObj, 1), "yyyy-MM-dd") : minDate;
    const txEnd = isValid(endObj) ? format(addDays(endObj, 1), "yyyy-MM-dd") : maxDate;

    // Fetch all nmr_attendance rows in chunks of 1000 so nothing is truncated
    const fetchAllNmrRows = async () => {
      const all: any[] = [];
      for (let from = 0; from < 20000; from += 1000) {
        const { data } = await (supabase as any)
          .from("nmr_attendance")
          .select("attendance_date, emp_code, emp_name, department, dept_in_time, dept_out_time")
          .gte("attendance_date", minDate)
          .lte("attendance_date", maxDate)
          .range(from, from + 999);
        if (!data || data.length === 0) break;
        all.push(...data);
        if (data.length < 1000) break;
      }
      return all;
    };

    const [nmrRows, txResp, dbMap] = await Promise.all([
      fetchAllNmrRows(),
      fetchVendorTransactions({
        startTime: `${txStart} 00:00:00`,
        endTime: `${txEnd} 23:59:59`,
        pageSize: 10000,
      }).catch(() => ({ data: [] })),
      fetchDatabaseEmployeesMap().catch(() => null),
    ]);

    // Group biometric punches by normalized empCode
    const punchesByEmp = new Map<string, any[]>();
    (txResp?.data || []).forEach((tx: any) => {
      const canonical = getCanonicalEmpCode(tx.emp_code, dbMap);
      const code = normEmpCode(canonical || tx.emp_code);
      if (!code) return;
      if (!punchesByEmp.has(code)) punchesByEmp.set(code, []);
      punchesByEmp.get(code)!.push(tx);
    });

    // Compute biometric In/Out per (empCode, date), falling back to unfiltered punches if designated filter drops all
    const bioTimeMap = new Map<string, { inTime: string; outTime: string }>();
    punchesByEmp.forEach((punches, code) => {
      const dbEmp = dbMap ? getDatabaseEmployee(dbMap, code) : null;
      const empName = String(dbEmp?.name || "").trim().toLowerCase();
      const { dailyMap } = computeEmployeeAttendanceShifts(punches, minDate, maxDate, undefined, dbEmp);
      const rawShiftMap = computeEmployeeAttendanceShifts(punches, minDate, maxDate, undefined, null).dailyMap;

      const allDates = new Set<string>([...dailyMap.keys(), ...rawShiftMap.keys()]);
      allDates.forEach((dStr) => {
        const s = dailyMap.get(dStr);
        const r = rawShiftMap.get(dStr);
        const firstIn = s?.firstCheckIn || r?.firstCheckIn || null;
        const lastOut = s?.lastCheckOut || r?.lastCheckOut || null;
        if (!firstIn && !lastOut) return;
        const bioVal = {
          inTime: firstIn ? format(firstIn, "HH:mm") : "—",
          outTime: lastOut ? format(lastOut, "HH:mm") : "—",
        };
        bioTimeMap.set(`${code}::${dStr}`, bioVal);
        if (empName) bioTimeMap.set(`name::${empName}::${dStr}`, bioVal);
      });
    });

    // Populate Dept In-time / Dept Out-Time from nmr_attendance + merge biometric In/Out
    nmrRows.forEach((r: any) => {
      const code = normEmpCode(r.emp_code);
      const rName = String(r.emp_name || "").trim().toLowerCase();
      const dStr = String(r.attendance_date || "").slice(0, 10);
      if (!dStr || (!code && !rName)) return;
      const deptIn = fmtTimeShort(r.dept_in_time);
      const deptOut = fmtTimeShort(r.dept_out_time);
      const bio =
        (code ? bioTimeMap.get(`${code}::${dStr}`) : undefined) ||
        (rName ? bioTimeMap.get(`name::${rName}::${dStr}`) : undefined);
      const info: AttTimeInfo = {
        inTime: bio?.inTime && bio.inTime !== "—" ? bio.inTime : deptIn,
        outTime: bio?.outTime && bio.outTime !== "—" ? bio.outTime : deptOut,
        deptInTime: deptIn,
        deptOutTime: deptOut,
      };
      const dept = String(r.department || "").trim().toLowerCase();
      if (code && dept) map.set(`${code}::${dStr}::${dept}`, info);
      if (code) map.set(`${code}::${dStr}`, info);
      if (rName) map.set(`name::${rName}::${dStr}`, info);
    });

    // Also store biometric-only entries in case nmr_attendance row didn't exist or had no times
    bioTimeMap.forEach((bio, key) => {
      if (!map.has(key)) {
        map.set(key, {
          inTime: bio.inTime,
          outTime: bio.outTime,
          deptInTime: "—",
          deptOutTime: "—",
        });
      }
    });
  } catch { }
  return map;
}

async function loadVmeLogo(): Promise<HTMLImageElement | null> {
  try {
    const img = new Image();
    img.src = "/vme-logo.png";
    await new Promise((resolve) => {
      img.onload = resolve;
      img.onerror = resolve;
    });
    if (img.complete && img.naturalWidth > 0) return img;
  } catch { }
  return null;
}

export async function downloadNmrReportPdf(
  reportType: NmrReportType,
  bills: NmrLabourBill[],
  attTimeMap: Map<string, AttTimeInfo>,
  filterStart?: string,
  filterEnd?: string,
  filterDept?: string
) {
  const { departments, sortedDates, months, matrix, labourByDateDept } = buildReportDataset(
    bills,
    attTimeMap,
    filterStart,
    filterEnd,
    filterDept
  );

  if (sortedDates.length === 0) {
    throw new Error("No billing date entries found for the selected range.");
  }

  const startLabel = fmtDateDMMMYYYY(filterStart || sortedDates[0]);
  const endLabel = fmtDateDMMMYYYY(filterEnd || sortedDates[sortedDates.length - 1]);
  const logoImg = await loadVmeLogo();

  const drawHeader = (doc: jsPDF, title: string, leftMargin: number) => {
    if (logoImg) {
      doc.addImage(logoImg, "PNG", leftMargin, 12, 54, 21);
    }
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(15, 42, 90);
    doc.text(title, logoImg ? leftMargin + 64 : leftMargin, 26);
  };

  if (reportType === "count") {
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    const LEFT_MARGIN = 12;
    const RIGHT_MARGIN = 12;
    const MAX_DEPTS_PER_SLICE = 8;

    const deptSlices: string[][] = [];
    for (let i = 0; i < departments.length; i += MAX_DEPTS_PER_SLICE) {
      deptSlices.push(departments.slice(i, i + MAX_DEPTS_PER_SLICE));
    }
    if (deptSlices.length === 0) deptSlices.push([]);

    const grandDeptTotals = new Map<string, { labour: number; hrs: number; amount: number }>();
    departments.forEach((d) => grandDeptTotals.set(d, { labour: 0, hrs: 0, amount: 0 }));

    // Precompute totals across all departments for Grand Total columns
    const monthTotalsAll = new Map<string, Map<string, { labour: number; hrs: number; amount: number }>>();
    months.forEach((m) => {
      const mMap = new Map<string, { labour: number; hrs: number; amount: number }>();
      departments.forEach((d) => mMap.set(d, { labour: 0, hrs: 0, amount: 0 }));
      m.dates.forEach((dStr) => {
        const dMap = matrix.get(dStr)!;
        departments.forEach((dept) => {
          const st = dMap.get(dept);
          const lCount = st ? st.labourCodes.size : 0;
          const hrs = st ? Math.round(st.hrs * 100) / 100 : 0;
          const amt = st ? Math.round(st.amount) : 0;
          const mt = mMap.get(dept)!;
          mt.labour += lCount;
          mt.hrs += hrs;
          mt.amount += amt;
          const gt = grandDeptTotals.get(dept)!;
          gt.labour += lCount;
          gt.hrs += hrs;
          gt.amount += amt;
        });
      });
      monthTotalsAll.set(m.periodLabel, mMap);
    });

    deptSlices.forEach((sliceDepts, sliceIdx) => {
      if (sliceIdx > 0) doc.addPage();
      const includeGrandTotal = sliceIdx === deptSlices.length - 1;
      const groupCount = sliceDepts.length + (includeGrandTotal ? 1 : 0);

      const headRow1: any[] = [
        { content: "Period", rowSpan: 2, styles: { valign: "middle", halign: "center" } },
        { content: "Date", rowSpan: 2, styles: { valign: "middle", halign: "center" } },
        ...sliceDepts.map((d) => ({ content: d, colSpan: 3, styles: { halign: "center" } })),
        ...(includeGrandTotal ? [{ content: "Grand Total", colSpan: 3, styles: { halign: "center", fillColor: [226, 232, 240] } }] : []),
      ];
      const headRow2: any[] = [];
      for (let i = 0; i < groupCount; i++) {
        headRow2.push({ content: "Lab", styles: { halign: "right" } });
        headRow2.push({ content: "Hrs", styles: { halign: "right" } });
        headRow2.push({ content: "Amount", styles: { halign: "right" } });
      }

      const body: any[] = [];
      months.forEach((m) => {
        const mMap = monthTotalsAll.get(m.periodLabel)!;

        m.dates.forEach((dStr, idx) => {
          const dMap = matrix.get(dStr)!;
          const row: any[] = [
            idx === 0 ? { content: m.periodLabel, rowSpan: m.dates.length, styles: { valign: "middle", fontStyle: "bold" } } : null,
            fmtDateDMY(dStr),
          ].filter((c) => c !== null);

          sliceDepts.forEach((dept) => {
            const st = dMap.get(dept);
            const lCount = st ? st.labourCodes.size : 0;
            const hrs = st ? Math.round(st.hrs * 100) / 100 : 0;
            const amt = st ? Math.round(st.amount) : 0;
            row.push(lCount > 0 ? String(lCount) : "");
            row.push(hrs > 0 ? fmtINRNum(hrs, hrs % 1 === 0 ? 0 : 1) : "");
            row.push(amt > 0 ? fmtINRNum(amt) : "");
          });

          if (includeGrandTotal) {
            let dayLabour = 0;
            let dayHrs = 0;
            let dayAmt = 0;
            departments.forEach((dept) => {
              const st = dMap.get(dept);
              dayLabour += st ? st.labourCodes.size : 0;
              dayHrs += st ? Math.round(st.hrs * 100) / 100 : 0;
              dayAmt += st ? Math.round(st.amount) : 0;
            });
            row.push({ content: String(dayLabour), styles: { fontStyle: "bold", fillColor: [248, 250, 252] } });
            row.push({ content: fmtINRNum(dayHrs, dayHrs % 1 === 0 ? 0 : 1), styles: { fontStyle: "bold", fillColor: [248, 250, 252] } });
            row.push({ content: fmtINRNum(dayAmt), styles: { fontStyle: "bold", fillColor: [248, 250, 252] } });
          }

          body.push(row);
        });

        // Month total row
        const mRow: any[] = [{ content: `Total ${m.periodLabel}`, colSpan: 2, styles: { fontStyle: "bold", fillColor: [241, 245, 249], halign: "left" } }];
        sliceDepts.forEach((dept) => {
          const mt = mMap.get(dept)!;
          mRow.push({ content: mt.labour > 0 ? fmtINRNum(mt.labour) : "", styles: { fontStyle: "bold", fillColor: [241, 245, 249] } });
          mRow.push({ content: mt.hrs > 0 ? fmtINRNum(mt.hrs, mt.hrs % 1 === 0 ? 0 : 1) : "", styles: { fontStyle: "bold", fillColor: [241, 245, 249] } });
          mRow.push({ content: mt.amount > 0 ? fmtINRNum(mt.amount) : "", styles: { fontStyle: "bold", fillColor: [241, 245, 249] } });
        });
        if (includeGrandTotal) {
          let mLabour = 0, mHrs = 0, mAmt = 0;
          departments.forEach((dept) => {
            const mt = mMap.get(dept)!;
            mLabour += mt.labour;
            mHrs += mt.hrs;
            mAmt += mt.amount;
          });
          mRow.push({ content: fmtINRNum(mLabour), styles: { fontStyle: "bold", fillColor: [241, 245, 249] } });
          mRow.push({ content: fmtINRNum(mHrs, mHrs % 1 === 0 ? 0 : 1), styles: { fontStyle: "bold", fillColor: [241, 245, 249] } });
          mRow.push({ content: fmtINRNum(mAmt), styles: { fontStyle: "bold", fillColor: [241, 245, 249] } });
        }
        body.push(mRow);
      });

      // Grand Total row
      const gRow: any[] = [{ content: "Grand Total", colSpan: 2, styles: { fontStyle: "bold", fillColor: [226, 232, 240], halign: "left" } }];
      sliceDepts.forEach((dept) => {
        const gt = grandDeptTotals.get(dept)!;
        gRow.push({ content: gt.labour > 0 ? fmtINRNum(gt.labour) : "", styles: { fontStyle: "bold", fillColor: [226, 232, 240] } });
        gRow.push({ content: gt.hrs > 0 ? fmtINRNum(gt.hrs, gt.hrs % 1 === 0 ? 0 : 1) : "", styles: { fontStyle: "bold", fillColor: [226, 232, 240] } });
        gRow.push({ content: gt.amount > 0 ? fmtINRNum(gt.amount) : "", styles: { fontStyle: "bold", fillColor: [226, 232, 240] } });
      });
      if (includeGrandTotal) {
        let gLabour = 0, gHrs = 0, gAmt = 0;
        departments.forEach((dept) => {
          const gt = grandDeptTotals.get(dept)!;
          gLabour += gt.labour;
          gHrs += gt.hrs;
          gAmt += gt.amount;
        });
        gRow.push({ content: fmtINRNum(gLabour), styles: { fontStyle: "bold", fillColor: [226, 232, 240] } });
        gRow.push({ content: fmtINRNum(gHrs, gHrs % 1 === 0 ? 0 : 1), styles: { fontStyle: "bold", fillColor: [226, 232, 240] } });
        gRow.push({ content: fmtINRNum(gAmt), styles: { fontStyle: "bold", fillColor: [226, 232, 240] } });
      }
      body.push(gRow);

      // Compact column widths calibrated for A4 landscape (817pt printable)
      const colStyles: Record<number, any> = {
        0: { halign: "left", cellWidth: 44 },
        1: { halign: "center", cellWidth: 40 },
      };
      for (let g = 0; g < groupCount; g++) {
        const base = 2 + g * 3;
        colStyles[base] = { halign: "right", cellWidth: 21 };
        colStyles[base + 1] = { halign: "right", cellWidth: 27 };
        colStyles[base + 2] = { halign: "right", cellWidth: 33 };
      }

      autoTable(doc, {
        startY: 40,
        head: [headRow1, headRow2],
        body,
        theme: "grid",
        margin: { top: 40, left: LEFT_MARGIN, right: RIGHT_MARGIN, bottom: 22 },
        styles: { fontSize: 5.5, cellPadding: 1.5, halign: "right", textColor: [15, 23, 42], overflow: "linebreak" },
        headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 5.3, cellPadding: 1.5 },
        columnStyles: colStyles,
        didDrawPage: () => {
          drawHeader(doc, `NMR Report from ${startLabel} to ${endLabel}`, LEFT_MARGIN);
        },
      });
    });

    const totalPages = (doc as any).internal.getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
      doc.setPage(p);
      doc.setFontSize(7.5);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(71, 85, 105);
      doc.text(
        `Page ${p} of ${totalPages}`,
        doc.internal.pageSize.getWidth() - 56,
        doc.internal.pageSize.getHeight() - 9
      );
    }

    doc.save(`Labour_Report_NMR_${sortedDates[0]}_to_${sortedDates[sortedDates.length - 1]}.pdf`);
    return;
  }

  if (reportType === "amount") {
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    drawHeader(doc, `Labour Billing NMR - Datewise & Department ${startLabel} to ${endLabel}`, 18);

    const head = [["Period", ...departments, "Grand Total"]];
    const body: any[] = [];
    const deptTotals = new Map<string, number>();
    departments.forEach((d) => deptTotals.set(d, 0));

    months.forEach((m) => {
      body.push([
        {
          content: m.periodLabel,
          colSpan: departments.length + 2,
          styles: { fillColor: [186, 214, 247], textColor: [15, 23, 42], fontStyle: "bold", halign: "left" },
        },
      ]);

      m.dates.forEach((dStr) => {
        const dMap = matrix.get(dStr)!;
        let rowTotal = 0;
        const row: any[] = [{ content: fmtDateDMY(dStr), styles: { halign: "center" } }];
        departments.forEach((dept) => {
          const amt = dMap.get(dept)?.amount || 0;
          rowTotal += amt;
          deptTotals.set(dept, (deptTotals.get(dept) || 0) + amt);
          row.push(amt > 0 ? fmtINRNum(amt, 2) : "");
        });
        row.push({ content: fmtINRNum(rowTotal, 2), styles: { fontStyle: "bold" } });
        body.push(row);
      });
    });

    let overallTotal = 0;
    const grandRow: any[] = [{ content: "Grand Total", styles: { fontStyle: "bold", fillColor: [241, 245, 249], halign: "left" } }];
    departments.forEach((dept) => {
      const val = deptTotals.get(dept) || 0;
      overallTotal += val;
      grandRow.push({ content: fmtINRNum(val, 2), styles: { fontStyle: "bold", fillColor: [241, 245, 249] } });
    });
    grandRow.push({ content: fmtINRNum(overallTotal, 2), styles: { fontStyle: "bold", fillColor: [241, 245, 249] } });
    body.push(grandRow);

    autoTable(doc, {
      startY: 42,
      head,
      body,
      theme: "grid",
      margin: { left: 18, right: 18, bottom: 24 },
      horizontalPageBreak: true,
      horizontalPageBreakRepeat: 0,
      styles: { fontSize: 7, cellPadding: 2.5, halign: "right", textColor: [15, 23, 42] },
      headStyles: { fillColor: [248, 250, 252], textColor: [15, 23, 42], fontStyle: "bold", halign: "center" },
      columnStyles: { 0: { halign: "center", cellWidth: 54 } },
      didDrawPage: (data) => {
        if (data.pageNumber > 1) {
          drawHeader(doc, `Labour Billing NMR - Datewise & Department ${startLabel} to ${endLabel}`, 18);
        }
        const pageCount = (doc as any).internal.getNumberOfPages();
        doc.setFontSize(8);
        doc.setFont("helvetica", "normal");
        doc.text(
          `Page ${data.pageNumber} of ${pageCount}`,
          doc.internal.pageSize.getWidth() - 62,
          doc.internal.pageSize.getHeight() - 10
        );
      },
    });

    doc.save(`Labour_Report_NMR_Datewise_Department_${sortedDates[0]}_to_${sortedDates[sortedDates.length - 1]}.pdf`);
    return;
  }

  // Report 3: Labour Wise (Overall Report)
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  drawHeader(doc, `Labour Billing NMR - Datewise ${startLabel} to ${endLabel}`, 18);

  const body: any[] = [];
  const head = [
    ["SNo", "Name", "Sub-Contractor", "In Time", "Out Time", "Dept In-time", "Dept Out-Time", "Actual Hrs", "Rate per hr", "Cost"],
  ];

  sortedDates.forEach((dStr) => {
    const ldMap = labourByDateDept.get(dStr)!;
    body.push([
      {
        content: fmtDateDMMMYYYY(dStr),
        colSpan: 10,
        styles: { fillColor: [134, 181, 134], textColor: [15, 23, 42], fontStyle: "bold", halign: "left" },
      },
    ]);

    let dateTotal = 0;
    Array.from(ldMap.keys())
      .sort((a, b) => a.localeCompare(b))
      .forEach((dept) => {
        body.push([
          {
            content: dept,
            colSpan: 10,
            styles: { fillColor: [189, 174, 212], textColor: [15, 23, 42], fontStyle: "bold", halign: "left" },
          },
        ]);

        const entries = ldMap.get(dept)!;
        let deptTotal = 0;
        entries.forEach((e, idx) => {
          deptTotal += e.cost;
          dateTotal += e.cost;
          body.push([
            { content: String(idx + 1), styles: { halign: "center" } },
            { content: e.empName, styles: { halign: "left" } },
            { content: e.subcontractor, styles: { halign: "left" } },
            { content: e.inTime, styles: { halign: "center" } },
            { content: e.outTime, styles: { halign: "center" } },
            { content: e.deptInTime, styles: { halign: "center" } },
            { content: e.deptOutTime, styles: { halign: "center" } },
            { content: String(e.actualHrs), styles: { halign: "right" } },
            { content: String(e.rate), styles: { halign: "right" } },
            { content: `Rs. ${fmtINRNum(e.cost, 1)}`, styles: { halign: "right" } },
          ]);
        });

        body.push([
          { content: "Total", colSpan: 9, styles: { fontStyle: "bold", halign: "left", fillColor: [248, 250, 252] } },
          { content: `Rs. ${fmtINRNum(deptTotal, 1)}`, styles: { fontStyle: "bold", halign: "right", fillColor: [248, 250, 252] } },
        ]);
      });

    body.push([
      { content: "Grand Total", colSpan: 9, styles: { fontStyle: "bold", halign: "left", fillColor: [241, 245, 249] } },
      { content: `Rs. ${fmtINRNum(dateTotal, 1)}`, styles: { fontStyle: "bold", halign: "right", fillColor: [241, 245, 249] } },
    ]);
  });

  autoTable(doc, {
    startY: 42,
    head,
    body,
    theme: "grid",
    margin: { left: 18, right: 18, bottom: 26 },
    styles: { fontSize: 7, cellPadding: 2.2, textColor: [15, 23, 42] },
    headStyles: { fillColor: [173, 211, 230], textColor: [15, 23, 42], fontStyle: "bold", halign: "center" },
    columnStyles: {
      0: { cellWidth: 26, halign: "center" },
      1: { cellWidth: 96 },
      2: { cellWidth: 88 },
      3: { cellWidth: 40, halign: "center" },
      4: { cellWidth: 40, halign: "center" },
      5: { cellWidth: 44, halign: "center" },
      6: { cellWidth: 44, halign: "center" },
      7: { cellWidth: 44, halign: "right" },
      8: { cellWidth: 48, halign: "right" },
      9: { cellWidth: 62, halign: "right" },
    },
    didDrawPage: (data) => {
      if (data.pageNumber > 1) {
        drawHeader(doc, `Labour Billing NMR - Datewise ${startLabel} to ${endLabel}`, 18);
      }
      const pageCount = (doc as any).internal.getNumberOfPages();
      const pageHeight = doc.internal.pageSize.getHeight();
      const pageWidth = doc.internal.pageSize.getWidth();
      doc.setFontSize(8);
      doc.setFont("helvetica", "normal");
      doc.text(format(new Date(), "dd MMMM yyyy"), 18, pageHeight - 10);
      doc.text(`Page ${data.pageNumber} of ${pageCount}`, pageWidth - 62, pageHeight - 10);
    },
  });

  doc.save(`Labour_NMR_Overall_Report_${sortedDates[0]}_to_${sortedDates[sortedDates.length - 1]}.pdf`);
}

interface NmrLabourReportViewProps {
  bills: NmrLabourBill[];
  onBack: () => void;
  initialStart?: string;
  initialEnd?: string;
}

export function NmrLabourReportView({
  bills,
  onBack,
  initialStart = "",
  initialEnd = "",
}: NmrLabourReportViewProps) {
  const [reportType, setReportType] = useState<NmrReportType>("count");
  const [filterStart, setFilterStart] = useState(initialStart);
  const [filterEnd, setFilterEnd] = useState(initialEnd);
  const [filterDept, setFilterDept] = useState("all");

  useEffect(() => {
    if (filterStart && filterEnd) return;
    let minD = "";
    let maxD = "";
    bills.forEach((b) => {
      if (b.billing_period_start && (!minD || b.billing_period_start < minD)) minD = b.billing_period_start;
      if (b.billing_period_end && (!maxD || b.billing_period_end > maxD)) maxD = b.billing_period_end;
    });
    if (!filterStart && minD) setFilterStart(minD);
    if (!filterEnd && maxD) setFilterEnd(maxD);
  }, [bills, filterStart, filterEnd]);

  const { data: attTimeMap = new Map<string, AttTimeInfo>(), isFetching: isFetchingTimes } = useQuery({
    queryKey: ["nmr_report_att_times", bills.length, filterStart, filterEnd, reportType],
    enabled: reportType === "labour" && bills.length > 0,
    queryFn: () => fetchAttendanceTimeMapForBills(bills, filterStart || undefined, filterEnd || undefined),
  });

  const allDepartments = useMemo(() => {
    const s = new Set<string>(PRESEEDED_NMR_DEPARTMENTS.map((d) => d.department));
    bills.forEach((b) => {
      if (b.department) s.add(b.department);
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [bills]);

  const { departments, sortedDates, months, matrix, labourByDateDept } = useMemo(
    () => buildReportDataset(bills, attTimeMap, filterStart || undefined, filterEnd || undefined, filterDept),
    [bills, attTimeMap, filterStart, filterEnd, filterDept]
  );

  const startLabel = sortedDates.length > 0 ? fmtDateDMMMYYYY(filterStart || sortedDates[0]) : "—";
  const endLabel = sortedDates.length > 0 ? fmtDateDMMMYYYY(filterEnd || sortedDates[sortedDates.length - 1]) : "—";

  const reportTitle =
    reportType === "count"
      ? `NMR Report from ${startLabel} to ${endLabel}`
      : reportType === "amount"
      ? `Labour Billing NMR - Datewise & Department ${startLabel} to ${endLabel}`
      : `Labour Billing NMR - Datewise ${startLabel} to ${endLabel}`;

  const handleDownload = () => {
    downloadNmrReportPdf(
      reportType,
      bills,
      attTimeMap,
      filterStart || undefined,
      filterEnd || undefined,
      filterDept
    );
  };

  return (
    <div className="space-y-3 animate-in fade-in w-full">
      <div className="bg-card border border-border rounded-xl p-3 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={onBack}
            className="h-8 px-2.5 gap-1.5 text-xs cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Bills List
          </Button>
          <div className="flex items-center gap-2">
            <img src="/vme-logo.png" alt="VME Logo" className="h-6 w-auto object-contain shrink-0" />
            <h2 className="text-sm font-bold text-foreground">{reportTitle}</h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-border bg-muted p-0.5">
            <button
              type="button"
              onClick={() => setReportType("count")}
              className={cn(
                "px-2.5 py-1 text-xs font-semibold rounded cursor-pointer",
                reportType === "count" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              Count Wise
            </button>
            <button
              type="button"
              onClick={() => setReportType("amount")}
              className={cn(
                "px-2.5 py-1 text-xs font-semibold rounded cursor-pointer",
                reportType === "amount" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              Amount Wise
            </button>
            <button
              type="button"
              onClick={() => setReportType("labour")}
              className={cn(
                "px-2.5 py-1 text-xs font-semibold rounded cursor-pointer",
                reportType === "labour" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              Labour Wise
            </button>
          </div>

          <Input
            type="date"
            value={filterStart}
            onChange={(e) => setFilterStart(e.target.value)}
            className="h-8 w-36 text-xs font-mono"
            title="From Date"
          />
          <Input
            type="date"
            value={filterEnd}
            onChange={(e) => setFilterEnd(e.target.value)}
            className="h-8 w-36 text-xs font-mono"
            title="To Date"
          />
          <Select value={filterDept} onValueChange={setFilterDept}>
            <SelectTrigger className="h-8 w-44 text-xs">
              <SelectValue placeholder="All Departments" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Departments</SelectItem>
              {allDepartments.map((d) => (
                <SelectItem key={d} value={d}>{d}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            size="sm"
            onClick={handleDownload}
            disabled={sortedDates.length === 0 || isFetchingTimes}
            className="h-8 gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Download PDF
          </Button>
        </div>
      </div>

      <div className="bg-card border border-border rounded-xl p-3 shadow-xs">
          {sortedDates.length === 0 ? (
            <div className="text-center py-12 text-xs text-muted-foreground">
              No labour billing entries found for the selected filters.
            </div>
          ) : reportType === "count" ? (
            <div className="border border-border rounded-lg overflow-x-auto bg-card">
              <table className="w-full text-[11px] text-right border-collapse">
                <thead className="bg-muted border-b border-border font-bold text-foreground sticky top-0 z-10">
                  <tr>
                    <th rowSpan={2} className="px-2.5 py-2 border border-border text-left bg-muted">Period</th>
                    <th rowSpan={2} className="px-2.5 py-2 border border-border text-center bg-muted">Date</th>
                    {departments.map((d) => (
                      <th key={d} colSpan={3} className="px-2 py-1.5 border border-border text-center bg-muted whitespace-nowrap">
                        {d}
                      </th>
                    ))}
                    <th colSpan={3} className="px-2 py-1.5 border border-border text-center bg-slate-200 dark:bg-slate-800 whitespace-nowrap">
                      Grand Total
                    </th>
                  </tr>
                  <tr>
                    {[...departments, "Grand Total"].map((d) => (
                      <React.Fragment key={`${d}-sub`}>
                        <th className="px-1.5 py-1 border border-border bg-muted/80 whitespace-nowrap">Labour</th>
                        <th className="px-1.5 py-1 border border-border bg-muted/80 whitespace-nowrap">Dept Hrs</th>
                        <th className="px-1.5 py-1 border border-border bg-muted/80 whitespace-nowrap">Amount</th>
                      </React.Fragment>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {months.map((m) => {
                    const mTotals = new Map<string, { labour: number; hrs: number; amount: number }>();
                    departments.forEach((d) => mTotals.set(d, { labour: 0, hrs: 0, amount: 0 }));

                    return (
                      <React.Fragment key={m.periodLabel}>
                        {m.dates.map((dStr, idx) => {
                          const dMap = matrix.get(dStr)!;
                          let dayL = 0;
                          let dayH = 0;
                          let dayA = 0;
                          return (
                            <tr key={dStr} className="hover:bg-muted/20">
                              {idx === 0 && (
                                <td rowSpan={m.dates.length} className="px-2.5 py-1.5 border border-border text-left font-bold align-middle bg-card">
                                  {m.periodLabel}
                                </td>
                              )}
                              <td className="px-2.5 py-1.5 border border-border text-center font-mono whitespace-nowrap">
                                {fmtDateDMY(dStr)}
                              </td>
                              {departments.map((dept) => {
                                const st = dMap.get(dept);
                                const l = st ? st.labourCodes.size : 0;
                                const h = st ? Math.round(st.hrs * 100) / 100 : 0;
                                const a = st ? Math.round(st.amount) : 0;
                                dayL += l;
                                dayH += h;
                                dayA += a;
                                const mt = mTotals.get(dept)!;
                                mt.labour += l;
                                mt.hrs += h;
                                mt.amount += a;
                                return (
                                  <React.Fragment key={`${dStr}-${dept}`}>
                                    <td className="px-1.5 py-1 border border-border font-mono">{l > 0 ? l : ""}</td>
                                    <td className="px-1.5 py-1 border border-border font-mono">{h > 0 ? fmtINRNum(h, h % 1 === 0 ? 0 : 1) : ""}</td>
                                    <td className="px-1.5 py-1 border border-border font-mono">{a > 0 ? fmtINRNum(a) : ""}</td>
                                  </React.Fragment>
                                );
                              })}
                              <td className="px-1.5 py-1 border border-border font-mono font-semibold bg-muted/20">{dayL}</td>
                              <td className="px-1.5 py-1 border border-border font-mono font-semibold bg-muted/20">{fmtINRNum(dayH, dayH % 1 === 0 ? 0 : 1)}</td>
                              <td className="px-1.5 py-1 border border-border font-mono font-semibold bg-muted/20">{fmtINRNum(dayA)}</td>
                            </tr>
                          );
                        })}
                        <tr className="bg-slate-100 dark:bg-slate-900 font-bold">
                          <td colSpan={2} className="px-2.5 py-1.5 border border-border text-left">
                            Total {m.periodLabel}
                          </td>
                          {departments.map((dept) => {
                            const mt = mTotals.get(dept)!;
                            return (
                              <React.Fragment key={`${m.periodLabel}-tot-${dept}`}>
                                <td className="px-1.5 py-1.5 border border-border font-mono">{mt.labour > 0 ? fmtINRNum(mt.labour) : ""}</td>
                                <td className="px-1.5 py-1.5 border border-border font-mono">{mt.hrs > 0 ? fmtINRNum(mt.hrs, mt.hrs % 1 === 0 ? 0 : 1) : ""}</td>
                                <td className="px-1.5 py-1.5 border border-border font-mono">{mt.amount > 0 ? fmtINRNum(mt.amount) : ""}</td>
                              </React.Fragment>
                            );
                          })}
                          {(() => {
                            let ml = 0, mh = 0, ma = 0;
                            mTotals.forEach((v) => { ml += v.labour; mh += v.hrs; ma += v.amount; });
                            return (
                              <>
                                <td className="px-1.5 py-1.5 border border-border font-mono">{fmtINRNum(ml)}</td>
                                <td className="px-1.5 py-1.5 border border-border font-mono">{fmtINRNum(mh, mh % 1 === 0 ? 0 : 1)}</td>
                                <td className="px-1.5 py-1.5 border border-border font-mono">{fmtINRNum(ma)}</td>
                              </>
                            );
                          })()}
                        </tr>
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : reportType === "amount" ? (
            <div className="border border-border rounded-lg overflow-x-auto bg-card">
              <table className="w-full text-xs text-right border-collapse">
                <thead className="bg-muted border-b border-border font-bold text-foreground sticky top-0 z-10">
                  <tr>
                    <th className="px-2.5 py-2 border border-border text-center bg-muted">Period</th>
                    {departments.map((d) => (
                      <th key={d} className="px-2.5 py-2 border border-border text-center bg-muted whitespace-nowrap">{d}</th>
                    ))}
                    <th className="px-2.5 py-2 border border-border text-center bg-slate-200 dark:bg-slate-800 whitespace-nowrap">Grand Total</th>
                  </tr>
                </thead>
                <tbody>
                  {months.map((m) => (
                    <React.Fragment key={m.periodLabel}>
                      <tr>
                        <td colSpan={departments.length + 2} className="px-3 py-1.5 border border-border text-left font-bold bg-sky-200/70 dark:bg-sky-950 text-foreground">
                          {m.periodLabel}
                        </td>
                      </tr>
                      {m.dates.map((dStr) => {
                        const dMap = matrix.get(dStr)!;
                        let rTot = 0;
                        return (
                          <tr key={dStr} className="hover:bg-muted/20">
                            <td className="px-2.5 py-1.5 border border-border text-center font-mono whitespace-nowrap">{fmtDateDMY(dStr)}</td>
                            {departments.map((dept) => {
                              const amt = dMap.get(dept)?.amount || 0;
                              rTot += amt;
                              return (
                                <td key={`${dStr}-${dept}`} className="px-2.5 py-1.5 border border-border font-mono">
                                  {amt > 0 ? fmtINRNum(amt, 2) : ""}
                                </td>
                              );
                            })}
                            <td className="px-2.5 py-1.5 border border-border font-mono font-bold bg-muted/20">
                              {fmtINRNum(rTot, 2)}
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  ))}
                  <tr className="bg-slate-100 dark:bg-slate-900 font-bold">
                    <td className="px-2.5 py-2 border border-border text-left">Grand Total</td>
                    {(() => {
                      let overall = 0;
                      const cells = departments.map((dept) => {
                        let dSum = 0;
                        sortedDates.forEach((dStr) => {
                          dSum += matrix.get(dStr)?.get(dept)?.amount || 0;
                        });
                        overall += dSum;
                        return (
                          <td key={`gt-${dept}`} className="px-2.5 py-2 border border-border font-mono">
                            {fmtINRNum(dSum, 2)}
                          </td>
                        );
                      });
                      return (
                        <>
                          {cells}
                          <td className="px-2.5 py-2 border border-border font-mono">{fmtINRNum(overall, 2)}</td>
                        </>
                      );
                    })()}
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            <div className="border border-border rounded-lg overflow-x-auto bg-card">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-sky-100 dark:bg-sky-950 border-b border-border font-bold text-foreground sticky top-0 z-10">
                  <tr>
                    <th className="px-2.5 py-2 border border-border text-center">SNo</th>
                    <th className="px-2.5 py-2 border border-border text-left">Name</th>
                    <th className="px-2.5 py-2 border border-border text-left">Sub-Contractor</th>
                    <th className="px-2.5 py-2 border border-border text-center">In Time</th>
                    <th className="px-2.5 py-2 border border-border text-center">Out Time</th>
                    <th className="px-2.5 py-2 border border-border text-center">Dept In-time</th>
                    <th className="px-2.5 py-2 border border-border text-center">Dept Out-Time</th>
                    <th className="px-2.5 py-2 border border-border text-right">Actual Hrs</th>
                    <th className="px-2.5 py-2 border border-border text-right">Rate per hr</th>
                    <th className="px-2.5 py-2 border border-border text-right">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedDates.map((dStr) => {
                    const ldMap = labourByDateDept.get(dStr)!;
                    let dateTotal = 0;
                    return (
                      <React.Fragment key={dStr}>
                        <tr>
                          <td colSpan={10} className="px-3 py-1.5 border border-border font-bold bg-emerald-200/70 dark:bg-emerald-950 text-foreground">
                            {fmtDateDMMMYYYY(dStr)}
                          </td>
                        </tr>
                        {Array.from(ldMap.keys())
                          .sort((a, b) => a.localeCompare(b))
                          .map((dept) => {
                            const entries = ldMap.get(dept)!;
                            let deptTotal = 0;
                            return (
                              <React.Fragment key={`${dStr}-${dept}`}>
                                <tr>
                                  <td colSpan={10} className="px-3 py-1 border border-border font-bold bg-purple-200/70 dark:bg-purple-950 text-foreground">
                                    {dept}
                                  </td>
                                </tr>
                                {entries.map((e, idx) => {
                                  deptTotal += e.cost;
                                  dateTotal += e.cost;
                                  return (
                                    <tr key={`${dStr}-${dept}-${e.empCode}-${idx}`} className="hover:bg-muted/20">
                                      <td className="px-2.5 py-1.5 border border-border text-center">{idx + 1}</td>
                                      <td className="px-2.5 py-1.5 border border-border font-medium">{e.empName}</td>
                                      <td className="px-2.5 py-1.5 border border-border">{e.subcontractor}</td>
                                      <td className="px-2.5 py-1.5 border border-border text-center font-mono">{e.inTime}</td>
                                      <td className="px-2.5 py-1.5 border border-border text-center font-mono">{e.outTime}</td>
                                      <td className="px-2.5 py-1.5 border border-border text-center font-mono">{e.deptInTime}</td>
                                      <td className="px-2.5 py-1.5 border border-border text-center font-mono">{e.deptOutTime}</td>
                                      <td className="px-2.5 py-1.5 border border-border text-right font-mono">{e.actualHrs}</td>
                                      <td className="px-2.5 py-1.5 border border-border text-right font-mono">{e.rate}</td>
                                      <td className="px-2.5 py-1.5 border border-border text-right font-mono">₹ {fmtINRNum(e.cost, 1)}</td>
                                    </tr>
                                  );
                                })}
                                <tr className="bg-muted/30 font-bold">
                                  <td colSpan={9} className="px-2.5 py-1.5 border border-border text-left">Total</td>
                                  <td className="px-2.5 py-1.5 border border-border text-right font-mono">₹ {fmtINRNum(deptTotal, 1)}</td>
                                </tr>
                              </React.Fragment>
                            );
                          })}
                        <tr className="bg-slate-100 dark:bg-slate-900 font-bold">
                          <td colSpan={9} className="px-2.5 py-1.5 border border-border text-left">Grand Total</td>
                          <td className="px-2.5 py-1.5 border border-border text-right font-mono">₹ {fmtINRNum(dateTotal, 1)}</td>
                        </tr>
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
      </div>
    </div>
  );
}
