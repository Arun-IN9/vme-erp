import { createFileRoute } from "@tanstack/react-router";
import React, { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, subDays, parseISO } from "date-fns";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { DateRange } from "react-day-picker";
import { supabase } from "@/integrations/supabase/client";
import { employeeCodeFromLogin } from "@/lib/login-employee";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { fetchVendorTransactions, fetchVendorEmployeeByCode } from "@/lib/attendance-api";
import { isDesignatedPunchForEmployee } from "@/lib/attendance-shift-calc";
import { fetchDatabaseEmployeesMap, getDatabaseEmployee } from "@/lib/db-employees";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/StatusBadge";
import { CalendarDays, CalendarRange, Clock, AlertTriangle, CheckCircle2, XCircle, MapPin, User, Building2, Briefcase, BadgeCheck, PartyPopper } from "lucide-react";
import { useCompanyHolidays, createHolidayMap } from "@/lib/holidays";

export const Route = createFileRoute("/me/attendance")({
  head: () => ({ meta: [{ title: "My Attendance · ESS" }] }),
  component: MyAttendancePage,
});

const TABS = [
  { id: "daily", label: "Daily View", icon: CalendarDays },
  { id: "monthly", label: "Monthly Calendar", icon: CalendarRange },
  { id: "tracker", label: "Punching Request Tracker", icon: Clock },
];

const isValidId = (str: string | undefined): boolean => {
  return !!str && str.trim().length > 0;
};

function formatCompOffReasonText(reason: string | null | undefined): string {
  if (!reason) return "—";
  return reason.replace(/\[(?:Earned|Comp Off Date):\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(\d+(?:\.\d+)?)\s*hrs\]/gi, (match, date, hrsStr) => {
    const hrsNum = parseFloat(hrsStr);
    if (!isNaN(hrsNum)) {
      const h = Math.floor(hrsNum);
      const m = Math.round((hrsNum - h) * 60);
      const formattedTime = m > 0 ? `${h}h ${m}m` : `${h}h`;
      return `[Earned: ${date} | ${formattedTime}]`;
    }
    return match;
  });
}

const parsePunchDate = (pt: string | Date | null | undefined): Date => {
  if (!pt) return new Date();
  if (pt instanceof Date) return pt;
  const str = String(pt).trim();

  if (str.endsWith("Z") || (str.includes("+") && str.length > 15)) {
    return new Date(str);
  }

  const match = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (match) {
    const y = parseInt(match[1], 10);
    const m = parseInt(match[2], 10) - 1;
    const d = parseInt(match[3], 10);
    const hh = match[4] ? parseInt(match[4], 10) : 0;
    const mm = match[5] ? parseInt(match[5], 10) : 0;
    const ss = match[6] ? parseInt(match[6], 10) : 0;
    return new Date(y, m, d, hh, mm, ss);
  }

  return new Date(str);
};

export const parseAnyTimeToIso = (
  timeStr: string | null | undefined,
  dateStr?: string | null,
  fallbackPeriod?: "AM" | "PM"
): string | null => {
  if (!timeStr || timeStr === "—" || timeStr.trim() === "") return null;
  const str = timeStr.trim();

  // If already a full ISO or Date string with date (e.g. 2026-08-29T... or 2026-08-29 18:21:00)
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(str)) {
    try {
      const d = parsePunchDate(str);
      if (!isNaN(d.getTime())) {
        return format(d, "yyyy-MM-dd'T'HH:mm:ss");
      }
    } catch (e) { }
  }

  // Base date
  const baseDate = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? dateStr
    : format(new Date(), "yyyy-MM-dd");

  // Check 12-hour or 24-hour time: e.g. "06:21 PM", "18:21", "6:21:00 am", "6.21 PM", "6:21"
  const timeMatch = str.match(/(?:T|\s|^)?(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*(am|pm)?/i);
  if (timeMatch) {
    let hours = parseInt(timeMatch[1], 10);
    const minutes = parseInt(timeMatch[2], 10);
    const seconds = timeMatch[3] ? parseInt(timeMatch[3], 10) : 0;
    const explicitPeriod = timeMatch[4]?.toUpperCase() as "AM" | "PM" | undefined;
    const period = explicitPeriod || fallbackPeriod;

    if (period === "PM" && hours < 12) {
      hours += 12;
    } else if (period === "AM" && hours === 12) {
      hours = 0;
    }

    const hh = String(hours).padStart(2, "0");
    const mm = String(minutes).padStart(2, "0");
    const ss = String(seconds).padStart(2, "0");
    return `${baseDate}T${hh}:${mm}:${ss}`;
  }

  // Check 4 digit time like "0621", "1821"
  const digitsMatch = str.match(/^(\d{2})(\d{2})\s*(am|pm)?$/i);
  if (digitsMatch) {
    let hours = parseInt(digitsMatch[1], 10);
    const minutes = parseInt(digitsMatch[2], 10);
    const explicitPeriod = digitsMatch[3]?.toUpperCase() as "AM" | "PM" | undefined;
    const period = explicitPeriod || fallbackPeriod;

    if (period === "PM" && hours < 12) {
      hours += 12;
    } else if (period === "AM" && hours === 12) {
      hours = 0;
    }

    const hh = String(hours).padStart(2, "0");
    const mm = String(minutes).padStart(2, "0");
    return `${baseDate}T${hh}:${mm}:00`;
  }

  try {
    const d = new Date(`${baseDate} ${str}`);
    if (!isNaN(d.getTime())) {
      return format(d, "yyyy-MM-dd'T'HH:mm:ss");
    }
  } catch (e) { }

  return null;
};

export const formatTimeOnly = (val: string | null | undefined) => {
  if (!val || val === "—") return "—";
  const str = String(val).trim();
  if (str.includes("AM") || str.includes("PM") || str.includes("am") || str.includes("pm")) {
    const match = str.match(/(?:T|\s|^)?(\d{1,2})[:.](\d{2})\s*(am|pm)/i);
    if (match) {
      const h = parseInt(match[1], 10);
      const m = match[2];
      const period = match[3].toUpperCase();
      return `${String(h).padStart(2, "0")}:${m} ${period}`;
    }
    return str.toUpperCase();
  }
  const match = str.match(/(?:T|\s|^)(\d{1,2})[:.](\d{2})/);
  if (match) {
    let h = parseInt(match[1], 10);
    const m = match[2];
    const period = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    return `${String(h).padStart(2, "0")}:${m} ${period}`;
  }
  try {
    const d = parsePunchDate(val);
    if (!isNaN(d.getTime())) {
      return format(d, "hh:mm a");
    }
    return val;
  } catch (e) {
    return val;
  }
};

/** Returns decimal hours between two time strings (kept for backward compat) */
const calculatePunchHours = (inStr?: string, outStr?: string): number => {
  if (!inStr || !outStr || inStr === "—" || outStr === "—") return 0;
  try {
    const parseTime = (t: string) => {
      if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(t)) {
        const d = parsePunchDate(t);
        if (!isNaN(d.getTime())) {
          return d.getHours() + d.getMinutes() / 60;
        }
      }
      const match = t.match(/(\d{1,2})[:.](\d{2})\s*(AM|PM)?/i);
      if (!match) return null;
      let h = parseInt(match[1], 10);
      const m = parseInt(match[2], 10);
      const period = match[3]?.toUpperCase();
      if (period === "PM" && h < 12) h += 12;
      if (period === "AM" && h === 12) h = 0;
      return h + m / 60;
    };
    const tIn = parseTime(inStr);
    const tOut = parseTime(outStr);
    if (tIn !== null && tOut !== null && tOut > tIn) {
      return tOut - tIn;
    }
  } catch (e) { }
  return 0;
};

/** Returns integer total minutes between two time strings */
export const calculatePunchMinutes = (inStr?: string, outStr?: string): number => {
  const hrs = calculatePunchHours(inStr, outStr);
  return Math.floor(hrs * 60);
};

/**
 * Converts total minutes to a readable "HH:mm hrs" string.
 * e.g. 657 minutes → "10:57 hrs"
 * Minutes always stay in 0–59 range.
 */
export const formatWorkHoursHHmm = (totalMinutes: number): string => {
  if (!totalMinutes || totalMinutes <= 0) return "—";
  const h = Math.floor(totalMinutes / 60);
  const m = Math.floor(totalMinutes % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")} hrs`;
};

function useMyEmployee() {
  return useQuery({
    queryKey: ["me-employee-att-db-calculated"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;

      const empCode = employeeCodeFromLogin(u.user);
      if (!empCode) return null;

      // Load from the database employees map
      const dbMap = await fetchDatabaseEmployeesMap();
      const resolvedCode = empCode;
      // Match against the 3 database tables for correct metadata
      const dbEmp = getDatabaseEmployee(dbMap, resolvedCode || empCode);
      const data: any = null;
      const resolvedName = dbEmp?.name || data?.full_name || u.user.user_metadata?.full_name || resolvedCode;
      const resolvedDept = dbEmp?.department || (typeof data?.department === "object" ? data.department.name : data?.department) || "—";
      const resolvedContractor = dbEmp?.contractor || (data?.category === "staff" ? "Staff" : data?.category || "—");
      const resolvedDesignation = dbEmp?.designation || data?.designation || "—";

      return {
        ...data,
        employee_id: resolvedCode,
        emp_code: resolvedCode,
        full_name: resolvedName,
        name: resolvedName,
        department: resolvedDept,
        contractor: resolvedContractor,
        designation: resolvedDesignation,
        id: data?.id || resolvedCode,
      } as any;
    },
  });
}

function MyAttendancePage() {
  const { data: me } = useMyEmployee();
  const [activeTab, setActiveTab] = useState("daily");

  return (
    <div className="space-y-6">
      {/* Tab Bar */}
      <div className="flex items-center gap-1 p-1.5 bg-card border border-border rounded-lg overflow-x-auto">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm whitespace-nowrap transition-all ${activeTab === tab.id
              ? "bg-primary text-primary-foreground font-medium shadow-sm"
              : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              }`}
          >
            <tab.icon className="w-4 h-4" /> {tab.label}
          </button>
        ))}
      </div>
      {activeTab === "daily" && <DailyView employee={me} />}
      {activeTab === "monthly" && <MonthlyView employeeId={me?.id} />}
      {activeTab === "tracker" && <MissingPunchTrackerTab employee={me} />}
    </div>
  );
}

function MissingPunchTrackerTab({ employee }: { employee?: any }) {
  const empCode = employee?.employee_id || employee?.emp_code || "";
  const employeeName = employee?.full_name || empCode;
  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: subDays(new Date(), 30),
    to: new Date(),
  });
  const [searchTerm, setSearchTerm] = useState("");

  const { data: requests = [], isLoading } = useQuery({
    queryKey: ["me-missing-punch-tracker", empCode, dateRange],
    enabled: !!empCode,
    queryFn: async () => {
      if (!empCode) return [];
      let query = (supabase as any)
        .from("hr_missing_punch_requests")
        .select("*")
        .eq("employee_id", empCode)
        .order("created_at", { ascending: false });

      if (dateRange?.from) {
        query = query.gte("request_date", format(dateRange.from, "yyyy-MM-dd"));
      }
      if (dateRange?.to) {
        query = query.lte("request_date", format(dateRange.to, "yyyy-MM-dd"));
      }

      const { data } = await query;
      return data || [];
    },
  });

  const formatTimeOnly = (val: string | null | undefined) => {
    if (!val || val === "—") return "—";
    const str = String(val).trim();
    if (str.includes("AM") || str.includes("PM") || str.includes("am") || str.includes("pm")) {
      const match = str.match(/(?:T|\s|^)?(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*(am|pm)/i);
      if (match) {
        let h = parseInt(match[1], 10);
        const m = match[2];
        const period = match[3].toUpperCase();
        if (h > 12) h = h % 12 || 12;
        return `${String(h).padStart(2, "0")}:${m} ${period}`;
      }
      return str.toUpperCase();
    }
    const match = str.match(/(?:T|\s|^)(\d{1,2})[:.](\d{2})/);
    if (match) {
      let h = parseInt(match[1], 10);
      const m = match[2];
      const period = h >= 12 ? "PM" : "AM";
      h = h % 12 || 12;
      return `${String(h).padStart(2, "0")}:${m} ${period}`;
    }
    return str;
  };

  const formatDateTime = (val: string | null | undefined, defaultDate?: string | null) => {
    if (!val || val === "—" || val.trim() === "") return "—";
    const str = String(val).trim();

    // Extract date part (YYYY-MM-DD or DD-MM-YYYY or DD/MM/YYYY) literally
    let dateFormatted: string | null = null;
    const dateMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (dateMatch) {
      const y = dateMatch[1];
      const m = dateMatch[2].padStart(2, "0");
      const d = dateMatch[3].padStart(2, "0");
      dateFormatted = `${d}/${m}/${y}`;
    } else if (/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/.test(str)) {
      const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
      if (dmyMatch) {
        const d = dmyMatch[1].padStart(2, "0");
        const m = dmyMatch[2].padStart(2, "0");
        const y = dmyMatch[3];
        dateFormatted = `${d}/${m}/${y}`;
      }
    }

    // If no date found in string, use defaultDate if available
    if (!dateFormatted && defaultDate && defaultDate !== "—") {
      const defMatch = String(defaultDate).trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
      if (defMatch) {
        const y = defMatch[1];
        const m = defMatch[2].padStart(2, "0");
        const d = defMatch[3].padStart(2, "0");
        dateFormatted = `${d}/${m}/${y}`;
      } else {
        dateFormatted = String(defaultDate).split("T")[0];
      }
    }

    // Extract time part literally (without UTC shifting)
    const timeFormatted = formatTimeOnly(str);

    if (timeFormatted && timeFormatted !== "—") {
      if (dateFormatted) {
        return `${dateFormatted} ${timeFormatted}`;
      }
      return timeFormatted;
    }

    if (dateFormatted) {
      return dateFormatted;
    }

    return str;
  };

  const filteredRequests = useMemo(() => {
    return requests.filter((r: any) => {
      if (!searchTerm.trim()) return true;
      const term = searchTerm.toLowerCase();
      return (
        r.request_date?.toLowerCase().includes(term) ||
        r.reason?.toLowerCase().includes(term) ||
        r.status?.toLowerCase().includes(term) ||
        r.employee_id?.toLowerCase().includes(term)
      );
    });
  }, [requests, searchTerm]);

  const pendingList = filteredRequests.filter((r: any) => r.status === "pending");
  const historyList = filteredRequests.filter((r: any) => r.status !== "pending");

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
      <div className="flex flex-wrap gap-3 bg-card p-4 rounded-md border border-border shadow-xs items-center justify-between">
        <div className="flex items-center gap-3 flex-wrap">
          <DateRangePicker date={dateRange} setDate={setDateRange} className="w-64" />
          <Input
            placeholder="Search date, reason, status..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-56 text-xs h-9"
          />
        </div>
      </div>

      {/* Pending Approval Table */}
      <div className="bg-card border border-border rounded-lg p-5">
        <h3 className="font-semibold text-sm mb-4 text-amber-600 flex items-center gap-2">
          <Clock className="w-4 h-4" /> Pending Punch Requests ({pendingList.length})
        </h3>
        <div className="overflow-x-auto max-h-[350px] overflow-y-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead className="bg-muted/30 border-b border-border sticky top-0 z-10">
              <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                <th className="px-3 py-2 text-center w-10">S.No</th>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Emp Code</th>
                <th className="px-3 py-2">Emp Name</th>
                <th className="px-3 py-2">Department</th>
                <th className="px-3 py-2">Designation</th>
                <th className="px-3 py-2 text-center whitespace-nowrap">Actual In / Out</th>
                <th className="px-3 py-2 text-center whitespace-nowrap">Check In / Out</th>
                <th className="px-3 py-2">Reason</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={10} className="text-center py-6 text-muted-foreground">Loading pending requests...</td></tr>
              ) : pendingList.length === 0 ? (
                <tr><td colSpan={10} className="text-center py-6 text-muted-foreground bg-muted/5">No pending punching requests.</td></tr>
              ) : (
                pendingList.map((r: any, idx: number) => {
                  const actIn = formatDateTime(r.actual_check_in, r.request_date);
                  const actOut = formatDateTime(r.actual_check_out, r.request_date);
                  const misIn = formatDateTime(r.missing_check_in, r.request_date);
                  const misOut = formatDateTime(r.missing_check_out, r.request_date);
                  const actDisplay = actIn !== "—" || actOut !== "—" ? `${actIn} - ${actOut}` : "—";
                  const misDisplay = misIn !== "—" || misOut !== "—" ? `${misIn} - ${misOut}` : "—";
                  return (
                    <tr key={r.id} className="border-b border-border/60 hover:bg-accent/5">
                      <td className="px-3 py-2.5 text-center mono text-muted-foreground">{idx + 1}</td>
                      <td className="px-3 py-2.5 mono font-medium">{r.request_date}</td>
                      <td className="px-3 py-2.5 mono text-primary font-semibold">{r.employee_id}</td>
                      <td className="px-3 py-2.5 font-medium">{r.employee_name || employeeName || r.employee_id}</td>
                      <td className="px-3 py-2.5 text-muted-foreground">{r.department || employee?.department || "—"}</td>
                      <td className="px-3 py-2.5 text-muted-foreground">{r.designation || employee?.designation || "—"}</td>
                      <td className="px-3 py-2.5 text-center mono text-xs text-muted-foreground whitespace-nowrap">{actDisplay}</td>
                      <td className="px-3 py-2.5 text-center mono text-xs font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">{misDisplay}</td>
                      <td className="px-3 py-2.5 text-muted-foreground max-w-[200px] truncate">{r.reason}</td>
                      <td className="px-3 py-2.5"><StatusBadge status={r.status} /></td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Approval History Table */}
      <div className="bg-card border border-border rounded-lg p-5">
        <h3 className="font-semibold text-sm mb-4 text-emerald-600 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> Approval History ({historyList.length})
        </h3>
        <div className="overflow-x-auto max-h-[350px] overflow-y-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead className="bg-muted/30 border-b border-border sticky top-0 z-10">
              <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                <th className="px-3 py-2 text-center w-10">S.No</th>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Emp Code</th>
                <th className="px-3 py-2">Emp Name</th>
                <th className="px-3 py-2">Department</th>
                <th className="px-3 py-2">Designation</th>
                <th className="px-3 py-2 text-center whitespace-nowrap">Actual In / Out</th>
                <th className="px-3 py-2 text-center whitespace-nowrap">Check In / Out</th>
                <th className="px-3 py-2">Reason</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={10} className="text-center py-6 text-muted-foreground">Loading approval history...</td></tr>
              ) : historyList.length === 0 ? (
                <tr><td colSpan={10} className="text-center py-6 text-muted-foreground bg-muted/5">No punching request approval history.</td></tr>
              ) : (
                historyList.map((r: any, idx: number) => {
                  const actIn = formatDateTime(r.actual_check_in, r.request_date);
                  const actOut = formatDateTime(r.actual_check_out, r.request_date);
                  const misIn = formatDateTime(r.missing_check_in, r.request_date);
                  const misOut = formatDateTime(r.missing_check_out, r.request_date);
                  const actDisplay = actIn !== "—" || actOut !== "—" ? `${actIn} - ${actOut}` : "—";
                  const misDisplay = misIn !== "—" || misOut !== "—" ? `${misIn} - ${misOut}` : "—";
                  return (
                    <tr key={r.id} className="border-b border-border/60 hover:bg-accent/5">
                      <td className="px-3 py-2.5 text-center mono text-muted-foreground">{idx + 1}</td>
                      <td className="px-3 py-2.5 mono font-medium">{r.request_date}</td>
                      <td className="px-3 py-2.5 mono text-primary font-semibold">{r.employee_id}</td>
                      <td className="px-3 py-2.5 font-medium">{r.employee_name || employeeName || r.employee_id}</td>
                      <td className="px-3 py-2.5 text-muted-foreground">{r.department || employee?.department || "—"}</td>
                      <td className="px-3 py-2.5 text-muted-foreground">{r.designation || employee?.designation || "—"}</td>
                      <td className="px-3 py-2.5 text-center mono text-xs text-muted-foreground whitespace-nowrap">{actDisplay}</td>
                      <td className="px-3 py-2.5 text-center mono text-xs font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">{misDisplay}</td>
                      <td className="px-3 py-2.5 text-muted-foreground max-w-[200px] truncate">{r.reason}</td>
                      <td className="px-3 py-2.5"><StatusBadge status={r.status} /></td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function DailyView({ employee }: { employee?: any }) {
  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    to: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0),
  });
  const [searchTerm, setSearchTerm] = useState("");
  const [viewType, setViewType] = useState<"summary" | "all_transactions">("summary");

  // Automatically fetch emp_code from the logged in user profile
  const empCode = employee?.employee_id || employee?.emp_code || "";

  const { data = { logs: [], allTransactions: [] }, isLoading } = useQuery({
    queryKey: ["me-attendance-daily-iclock-api", empCode, dateRange?.from, dateRange?.to],
    enabled: !!empCode,
    queryFn: async () => {
      let start = "";
      let end = "";
      if (dateRange?.from && dateRange?.to) {
        start = format(dateRange.from, "yyyy-MM-dd") + " 00:00:00";
        end = format(dateRange.to, "yyyy-MM-dd") + " 23:59:59";
      } else if (dateRange?.from) {
        start = format(dateRange.from, "yyyy-MM-dd") + " 00:00:00";
        end = format(dateRange.from, "yyyy-MM-dd") + " 23:59:59";
      } else {
        const today = new Date();
        start = format(new Date(today.getFullYear(), today.getMonth(), 1), "yyyy-MM-dd") + " 00:00:00";
        end = format(new Date(today.getFullYear(), today.getMonth() + 1, 0), "yyyy-MM-dd") + " 23:59:59";
      }

      // Calls API: GET /iclock/api/transactions/?emp_code={empCode}&start_time=...&end_time=...
      const txResp = await fetchVendorTransactions({ empCode, startTime: start, endTime: end, pageSize: 10000 });
      const rawTxList = txResp.data || [];
      const empTx = rawTxList.filter((tx: any) => !empCode || String(tx.emp_code || "").toUpperCase() === String(empCode).toUpperCase());

      // Sort punches chronologically for shift calculation (applying designated device filtering)
      const chronologicalPunches = [...empTx]
        .filter((tx: any) => isDesignatedPunchForEmployee(tx, { sourceTable: "vme_staff", isStaff: true, location: "Factory" }).isEligible)
        .map((tx: any) => ({
          time: parsePunchDate(tx.punch_time),
          state: isDesignatedPunchForEmployee(tx, { sourceTable: "vme_staff", isStaff: true, location: "Factory" }).state,
          area: tx.area_alias || tx.area_name || tx.terminal_alias || "Main Office",
        }))
        .filter(p => !isNaN(p.time.getTime()))
        .sort((a, b) => a.time.getTime() - b.time.getTime());

      const SHIFT_GAP_MS = 0;
      const SHIFT_MAX_DURATION_MS = 20 * 60 * 60 * 1000;

      type ShiftType = { checkIns: Date[]; checkOuts: Date[]; area: string };
      let currentShift: ShiftType | null = null;
      const shifts: ShiftType[] = [];

      for (const p of chronologicalPunches) {
        if (!currentShift) {
          currentShift = { checkIns: [], checkOuts: [], area: p.area };
        }

        if (currentShift.checkIns.length > 0) {
          const firstIn = currentShift.checkIns[0];
          if (p.time.getTime() - firstIn.getTime() > SHIFT_MAX_DURATION_MS) {
            shifts.push(currentShift);
            currentShift = { checkIns: [], checkOuts: [], area: p.area };
          }
        }

        if (p.state === "0") {
          if (currentShift.checkOuts.length > 0) {
            const lastOut = currentShift.checkOuts[currentShift.checkOuts.length - 1];
            if (p.time.getTime() - lastOut.getTime() > SHIFT_GAP_MS) {
              shifts.push(currentShift);
              currentShift = { checkIns: [], checkOuts: [], area: p.area };
            }
          }
          currentShift.checkIns.push(p.time);
        } else if (p.state === "1") {
          currentShift.checkOuts.push(p.time);
        } else {
          currentShift.checkIns.push(p.time);
        }
      }
      if (currentShift && (currentShift.checkIns.length > 0 || currentShift.checkOuts.length > 0)) {
        shifts.push(currentShift);
      }

      const dailyShifts = new Map<string, { firstCheckIn: Date | null, lastCheckOut: Date | null, totalMs: number, area: string, count: number }>();

      shifts.forEach((shift) => {
        const inDate = shift.checkIns.length > 0 ? format(shift.checkIns[0], "yyyy-MM-dd") : null;
        const outDate = shift.checkOuts.length > 0 ? format(shift.checkOuts[0], "yyyy-MM-dd") : null;
        const dStr = inDate ?? outDate;
        if (!dStr) return;

        const fIn = shift.checkIns.length > 0 ? shift.checkIns[0] : null;
        const lOut = shift.checkOuts.length > 0 ? shift.checkOuts[shift.checkOuts.length - 1] : null;
        let shiftMs = 0;
        if (fIn && lOut && lOut > fIn) {
          shiftMs = lOut.getTime() - fIn.getTime();
        }

        if (!dailyShifts.has(dStr)) {
          dailyShifts.set(dStr, { firstCheckIn: fIn, lastCheckOut: lOut, totalMs: shiftMs, area: shift.area, count: 1 });
        } else {
          const existing = dailyShifts.get(dStr)!;
          if (fIn && (!existing.firstCheckIn || fIn < existing.firstCheckIn)) existing.firstCheckIn = fIn;
          if (lOut && (!existing.lastCheckOut || lOut > existing.lastCheckOut)) existing.lastCheckOut = lOut;
          existing.totalMs += shiftMs;
          existing.count += 1;
        }
      });

      // Fetch employee's Comp Off leave requests to check which dates were used & applied
      const { data: coLeaves } = await (supabase as any)
        .from("hr_leave_requests")
        .select("days, reason, start_date, end_date, hr_leave_types!inner(code)")
        .eq("employee_id", empCode)
        .eq("hr_leave_types.code", "CO")
        .neq("status", "rejected");

      const usedCompOffDates = new Map<string, number>();
      const appliedCompOffDates = new Map<string, number>();

      (coLeaves || []).forEach((req: any) => {
        const match = req.reason?.match(/\[(?:Earned|Comp Off Date):\s*(\d{4}\s*[-/]\s*\d{1,2}\s*[-/]\s*\d{1,2})/i);
        if (match && match[1]) {
          const parts = match[1].split(/[-/]/).map((s: string) => s.trim());
          const earnedDateStr = parts.length === 3 ? `${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}` : match[1].replace(/\s+/g, "");
          usedCompOffDates.set(earnedDateStr, req.days || 1.0);
        }

        if (req.start_date && req.end_date) {
          const s = req.start_date.split("T")[0];
          const e = req.end_date.split("T")[0];
          const startD = new Date(s);
          const endD = new Date(e);
          for (let d = new Date(startD); d <= endD; d.setDate(d.getDate() + 1)) {
            const curStr = format(d, "yyyy-MM-dd");
            appliedCompOffDates.set(curStr, req.days || 1.0);
          }
        }
      });

      const rangeStartStr = start.split(" ")[0];
      const rangeEndStr = end.split(" ")[0];

      appliedCompOffDates.forEach((days, dStr) => {
        if (!dailyShifts.has(dStr)) {
          if (dStr >= rangeStartStr && dStr <= rangeEndStr) {
            dailyShifts.set(dStr, {
              firstCheckIn: null,
              lastCheckOut: null,
              totalMs: 0,
              area: "Comp Off Leave",
              count: 0
            });
          }
        }
      });

      const summaryLogs: any[] = [];
      Array.from(dailyShifts.entries()).forEach(([dStr, summary]) => {
        const { firstCheckIn, lastCheckOut, totalMs, area, count } = summary;

        let workTime = "—";
        if (totalMs > 0 && totalMs <= SHIFT_MAX_DURATION_MS) {
          const hrs = Math.floor(totalMs / (1000 * 60 * 60));
          const mins = Math.floor((totalMs % (1000 * 60 * 60)) / (1000 * 60));
          workTime = `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}`;
        }

        let totalTime = "—";
        let compOffMs = 0;
        let compOffTime = "—";
        const NINE_HOURS_MS = 9 * 60 * 60 * 1000;
        const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;
        const dateObj = new Date(dStr + "T12:00:00");
        const isSunday = dateObj.getDay() === 0;

        if (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn) {
          const grossMs = lastCheckOut.getTime() - firstCheckIn.getTime();
          if (grossMs <= SHIFT_MAX_DURATION_MS) {
            const gHrs = Math.floor(grossMs / (1000 * 60 * 60));
            const gMins = Math.floor((grossMs % (1000 * 60 * 60)) / (1000 * 60));
            totalTime = `${gHrs.toString().padStart(2, "0")}:${gMins.toString().padStart(2, "0")}`;

            // Sunday rule: all Sunday hours count as Comp Off. Normal days: gross > 9h
            if (isSunday) {
              compOffMs = grossMs;
            } else if (grossMs > NINE_HOURS_MS) {
              compOffMs = grossMs - NINE_HOURS_MS;
            }

            if (compOffMs >= FOUR_HOURS_MS) {
              const cHrs = Math.floor(compOffMs / (1000 * 60 * 60));
              const cMins = Math.floor((compOffMs % (1000 * 60 * 60)) / (1000 * 60));
              compOffTime = `${cHrs.toString().padStart(2, "0")}:${cMins.toString().padStart(2, "0")}`;
            }
          }
        }

        const isUsed = usedCompOffDates.has(dStr);
        const usedDays = usedCompOffDates.get(dStr);
        const isApplied = appliedCompOffDates.has(dStr);
        const appliedDays = appliedCompOffDates.get(dStr);

        summaryLogs.push({
          id: `${dStr}-${area}`,
          log_date: dStr,
          isSunday,
          area: isApplied && area === "Comp Off Leave" ? "Comp Off Leave" : area,
          inTime: firstCheckIn,
          outTime: lastCheckOut,
          work_time: workTime,
          total_time: totalTime,
          comp_off_time: compOffTime,
          comp_off_ms: compOffMs,
          is_comp_off_used: isUsed,
          used_days: usedDays,
          is_comp_off_applied: isApplied,
          applied_days: appliedDays,
          total_hours: totalMs / (1000 * 60 * 60),
          punchCount: count,
        });
      });

      const sortedTx = [...empTx].sort((a: any, b: any) => parsePunchDate(b.punch_time).getTime() - parsePunchDate(a.punch_time).getTime());

      return { logs: summaryLogs, allTransactions: sortedTx };
    },
  });

  const { logs, allTransactions } = data;

  const filteredLogs = useMemo(() => {
    if (!searchTerm.trim()) return logs;
    const term = searchTerm.toLowerCase();
    return logs.filter((row: any) =>
      row.log_date.toLowerCase().includes(term) ||
      row.area.toLowerCase().includes(term)
    );
  }, [logs, searchTerm]);

  const filteredTx = useMemo(() => {
    if (!searchTerm.trim()) return allTransactions;
    const term = searchTerm.toLowerCase();
    return allTransactions.filter((tx: any) => {
      const stateStr = String(tx.punch_state ?? "");
      const isCheckIn = stateStr === "0" || tx.punch_state_display === "Check In" || tx.punch_state_label === "Check In";
      const isCheckOut = stateStr === "1" || tx.punch_state_display === "Check Out" || tx.punch_state_label === "Check Out";
      const stateLabel = isCheckIn ? "check in" : isCheckOut ? "check out" : (tx.punch_state_label || tx.punch_state_display || "").toLowerCase();

      return (
        String(tx.punch_time || "").toLowerCase().includes(term) ||
        String(tx.area_alias || "").toLowerCase().includes(term) ||
        String(tx.terminal_alias || "").toLowerCase().includes(term) ||
        String(tx.emp_code || "").toLowerCase().includes(term) ||
        String(tx.id || "").toLowerCase().includes(term) ||
        stateLabel.includes(term)
      );
    });
  }, [allTransactions, searchTerm]);

  const { data: companyHolidays = [] } = useCompanyHolidays();
  const holidayMap = useMemo(() => createHolidayMap(companyHolidays), [companyHolidays]);

  const { data: requestCounts = { leaves: 0, ods: 0, perms: 0, rawLeaves: [], rawOds: [], rawPerms: [], rawMPReqs: [], rawOverrides: [] } } = useQuery({
    queryKey: ["me-attendance-request-counts-extended", empCode, dateRange?.from, dateRange?.to],
    enabled: !!empCode,
    queryFn: async () => {
      if (!empCode) return { leaves: 0, ods: 0, perms: 0, rawLeaves: [], rawOds: [], rawPerms: [], rawMPReqs: [], rawOverrides: [] };
      let sDate = format(dateRange?.from || new Date(new Date().getFullYear(), new Date().getMonth(), 1), "yyyy-MM-dd");
      let eDate = format(dateRange?.to || new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0), "yyyy-MM-dd");

      const [leavesRes, odsRes, permsRes, mpRes, ovRes] = await Promise.all([
        (supabase as any).from("hr_leave_requests").select("*, type:hr_leave_types(code, name)").eq("employee_id", empCode).eq("status", "approved").lte("start_date", eDate).gte("end_date", sDate),
        (supabase as any).from("hr_od_requests").select("*").eq("employee_id", empCode).eq("status", "approved").gte("od_date", sDate).lte("od_date", eDate),
        (supabase as any).from("hr_permission_requests").select("*").eq("employee_id", empCode).eq("status", "approved").gte("perm_date", sDate).lte("perm_date", eDate),
        (supabase as any).from("hr_missing_punch_requests").select("*").eq("employee_id", empCode).gte("request_date", sDate).lte("request_date", eDate),
        (supabase as any).from("hr_attendance_overrides").select("*").eq("employee_id", empCode).gte("attendance_date", sDate).lte("attendance_date", eDate),
      ]);

      const leaveDays = (leavesRes.data || []).reduce((sum: number, r: any) => sum + (Number(r.days) || 1), 0);
      const odDays = (odsRes.data || []).reduce((sum: number, r: any) => sum + (String(r.purpose || '').includes('[Half Day]') ? 0.5 : 1.0), 0);
      const permCount = (permsRes.data || []).length;

      return {
        leaves: leaveDays,
        ods: odDays,
        perms: permCount,
        rawLeaves: leavesRes.data || [],
        rawOds: odsRes.data || [],
        rawPerms: permsRes.data || [],
        rawMPReqs: mpRes.data || [],
        rawOverrides: ovRes.data || []
      };
    },
  });

  const summaryStats = useMemo(() => {
    let presentDays = 0;
    let leaveDays = 0;
    let absentDays = 0;
    let odDays = 0;
    let missingPunches = 0;
    const permissionCount = requestCounts.perms;

    const fromDate = dateRange?.from || new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const toDate = dateRange?.to || new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0);

    const todayStr = format(new Date(), "yyyy-MM-dd");

    // Build fast lookup maps using exact date strings
    const leavesMap = new Map<string, any>();
    (requestCounts.rawLeaves || []).forEach((l: any) => {
      const s = (l.start_date || "").split("T")[0];
      const e = (l.end_date || "").split("T")[0];
      if (s && e) {
        let curStr = s;
        while (curStr <= e) {
          leavesMap.set(curStr, l);
          const [y, m, d] = curStr.split("-").map(Number);
          const nextD = new Date(y, m - 1, d + 1);
          curStr = format(nextD, "yyyy-MM-dd");
        }
      }
    });

    const odsMap = new Map<string, any>();
    (requestCounts.rawOds || []).forEach((o: any) => {
      const d = (o.od_date || "").split("T")[0];
      if (d) odsMap.set(d, o);
    });

    const permsMap = new Map<string, any>();
    (requestCounts.rawPerms || []).forEach((p: any) => {
      const d = (p.perm_date || "").split("T")[0];
      if (d) permsMap.set(d, p);
    });

    const overridesMap = new Map<string, any>();
    (requestCounts.rawOverrides || []).forEach((ov: any) => {
      const d = (ov.attendance_date || "").split("T")[0];
      if (d) overridesMap.set(d, ov);
    });

    // Build standard shift-based punch engine matching Monthly Calendar
    const presentSet = new Set<string>();
    const halfDaySet = new Set<string>();
    const missedPunchSet = new Set<string>();
    const dailyPunches = new Map<string, { in: string; out: string; workHrs: number; totalMinutes: number }>();

    const chronologicalPunches = [...allTransactions]
      .map((tx: any) => ({
        time: parsePunchDate(tx.punch_time),
        state: String(tx.punch_state ?? ""),
        area: tx.area_alias || tx.area_name || tx.terminal_alias || "Main Office",
      }))
      .filter(p => !isNaN(p.time.getTime()))
      .sort((a, b) => a.time.getTime() - b.time.getTime());

    const SHIFT_GAP_MS = 0;
    const SHIFT_MAX_DURATION_MS = 20 * 60 * 60 * 1000;

    type ShiftType = { checkIns: Date[]; checkOuts: Date[]; area: string };
    let currentShift: ShiftType | null = null;
    const shifts: ShiftType[] = [];

    for (const p of chronologicalPunches) {
      if (!currentShift) {
        currentShift = { checkIns: [], checkOuts: [], area: p.area };
      }

      if (currentShift.checkIns.length > 0) {
        const firstIn = currentShift.checkIns[0];
        if (p.time.getTime() - firstIn.getTime() > SHIFT_MAX_DURATION_MS) {
          shifts.push(currentShift);
          currentShift = { checkIns: [], checkOuts: [], area: p.area };
        }
      }

      if (p.state === "0") {
        if (currentShift.checkOuts.length > 0) {
          const lastOut = currentShift.checkOuts[currentShift.checkOuts.length - 1];
          if (p.time.getTime() - lastOut.getTime() > SHIFT_GAP_MS) {
            shifts.push(currentShift);
            currentShift = { checkIns: [], checkOuts: [], area: p.area };
          }
        }
        currentShift.checkIns.push(p.time);
      } else if (p.state === "1") {
        currentShift.checkOuts.push(p.time);
      } else {
        currentShift.checkIns.push(p.time);
      }
    }
    if (currentShift && (currentShift.checkIns.length > 0 || currentShift.checkOuts.length > 0)) {
      shifts.push(currentShift);
    }

    const dailyShifts = new Map<string, { firstIn: Date | null; lastOut: Date | null; totalMs: number }>();

    shifts.forEach((shift) => {
      const inDate = shift.checkIns.length > 0 ? format(shift.checkIns[0], "yyyy-MM-dd") : null;
      const outDate = shift.checkOuts.length > 0 ? format(shift.checkOuts[0], "yyyy-MM-dd") : null;
      const dStr = inDate ?? outDate;
      if (!dStr) return;

      const fIn = shift.checkIns.length > 0 ? shift.checkIns[0] : null;
      const lOut = shift.checkOuts.length > 0 ? shift.checkOuts[shift.checkOuts.length - 1] : null;
      let shiftMs = 0;
      if (fIn && lOut && lOut > fIn) {
        shiftMs = lOut.getTime() - fIn.getTime();
      }

      if (!dailyShifts.has(dStr)) {
        dailyShifts.set(dStr, { firstIn: fIn, lastOut: lOut, totalMs: shiftMs });
      } else {
        const existing = dailyShifts.get(dStr)!;
        if (fIn && (!existing.firstIn || fIn < existing.firstIn)) existing.firstIn = fIn;
        if (lOut && (!existing.lastOut || lOut > existing.lastOut)) existing.lastOut = lOut;
        existing.totalMs += shiftMs;
      }
    });

    dailyShifts.forEach((s, dStr) => {
      const firstIn = s.firstIn ? format(s.firstIn, "hh:mm a") : null;
      const lastOut = s.lastOut ? format(s.lastOut, "hh:mm a") : null;
      const hrs = s.totalMs / (1000 * 60 * 60);
      const totalMinutes = Math.floor(s.totalMs / (1000 * 60));

      dailyPunches.set(dStr, {
        in: firstIn || "—",
        out: lastOut || "—",
        workHrs: hrs,
        totalMinutes,
      });

      if ((firstIn && !lastOut) || (!firstIn && lastOut)) {
        missedPunchSet.add(dStr);
      } else if (firstIn && lastOut) {
        if (hrs >= 5.0) {
          presentSet.add(dStr);
        } else if (hrs >= 1.0) {
          halfDaySet.add(dStr);
        } else {
          missedPunchSet.add(dStr);
        }
      }
    });

    // Apply approved punching requests
    (requestCounts.rawMPReqs || []).forEach((r: any) => {
      const dStr = (r.request_date || "").split("T")[0];
      if (dStr && r.status === "approved") {
        const pInfo = dailyPunches.get(dStr) || { in: "—", out: "—", workHrs: 0, totalMinutes: 0 };
        const finalIn = pInfo.in !== "—" ? pInfo.in : formatTimeOnly(r.missing_check_in);
        const finalOut = pInfo.out !== "—" ? pInfo.out : formatTimeOnly(r.missing_check_out);

        let workHrs = pInfo.workHrs;
        let totalMinutes = pInfo.totalMinutes;
        if (workHrs === 0) {
          workHrs = calculatePunchHours(finalIn, finalOut);
          totalMinutes = Math.floor(workHrs * 60);
        }

        dailyPunches.set(dStr, { in: finalIn, out: finalOut, workHrs, totalMinutes });
        missedPunchSet.delete(dStr);

        const hasOtherApproval = odsMap.has(dStr) || leavesMap.has(dStr) || permsMap.has(dStr);
        if (workHrs >= 5.0 || hasOtherApproval) {
          halfDaySet.delete(dStr);
          presentSet.add(dStr);
        } else {
          presentSet.delete(dStr);
          halfDaySet.add(dStr);
        }
      }
    });

    const startD = new Date(fromDate);
    const endD = new Date(toDate);

    for (let cur = new Date(startD); cur <= endD; cur.setDate(cur.getDate() + 1)) {
      const dStr = format(cur, "yyyy-MM-dd");
      const isSunday = cur.getDay() === 0;
      const holiday = holidayMap.get(dStr);
      const isPastOrToday = dStr <= todayStr;

      const pInfo = dailyPunches.get(dStr);
      const hasIn = Boolean(pInfo?.in && pInfo.in !== "—");
      const hasOut = Boolean(pInfo?.out && pInfo.out !== "—");
      const isMissedPunch = missedPunchSet.has(dStr) || (hasIn && !hasOut) || (!hasIn && hasOut);
      const isHalfDay = halfDaySet.has(dStr) || (hasIn && hasOut && pInfo && pInfo.workHrs > 0 && pInfo.workHrs < 5.0);
      const isPresent = presentSet.has(dStr) || (hasIn && hasOut && pInfo && pInfo.workHrs >= 5.0);

      const ov = overridesMap.get(dStr);
      const leave = leavesMap.get(dStr);
      const od = odsMap.get(dStr);
      const perm = permsMap.get(dStr);

      const isCO = leave && (leave.type?.code === 'CO' || leave.leave_type?.code === 'CO');
      const isHalfDayLeave = leave && !isCO && leave.days === 0.5;
      const isHalfDayCO = isCO && leave.days === 0.5;
      const isHalfDayOD = Boolean(od && (String(od.purpose || '').includes('[Half Day]') || (pInfo && pInfo.workHrs > 0 && pInfo.workHrs < 5.0)));

      let stType = "none";
      if (ov) {
        const st = ov.updated_status;
        if (st === "Present") stType = "present";
        else if (st === "Half Day") stType = "half_day";
        else if (st === "Leave") stType = "leave";
        else if (st === "On Duty" || st === "OD") stType = "od";
        else if (st === "Permission") stType = "permission";
        else if (st === "Missed Punch") stType = "missed_punch";
        else if (st === "Absent") stType = "absent";
        else stType = "present";
      } else if (isCO) {
        stType = isHalfDayCO ? "comp_off_hd" : "comp_off";
      } else if (isHalfDayLeave) {
        stType = "half_day_leave";
      } else if (isHalfDayOD) {
        stType = "od_hd";
      } else if (leave) {
        stType = "leave";
      } else if (od) {
        stType = "od";
      } else if (perm) {
        stType = "permission";
      } else if (holiday) {
        if (isMissedPunch) stType = "missed_punch";
        else if (isHalfDay) stType = "half_day";
        else if (isPresent) stType = "holiday_present";
        else stType = "holiday";
      } else if (isSunday) {
        stType = "week_off";
      } else if (isHalfDay) {
        stType = "half_day";
      } else if (isMissedPunch) {
        stType = "missed_punch";
      } else if (isPresent) {
        stType = "present";
      } else if (isPastOrToday) {
        stType = "absent";
      }

      // Map resolved day status directly to summary cards
      if (stType === "present" || stType === "holiday_present" || stType === "permission" || stType === "od") {
        presentDays += 1.0;
      } else if (stType === "half_day" || stType === "od_hd" || stType === "half_day_leave" || stType === "comp_off_hd") {
        presentDays += 0.5;
      }

      if (stType === "leave" || stType === "comp_off" || (leave && leave.days !== 0.5)) {
        leaveDays += 1.0;
      } else if (stType === "half_day_leave" || stType === "comp_off_hd" || (leave && leave.days === 0.5)) {
        leaveDays += 0.5;
      }

      if (stType === "absent") {
        absentDays += 1.0;
      }

      if (stType === "missed_punch") {
        missingPunches += 1;
      }

      if (stType === "od" || (od && !isHalfDayOD)) {
        odDays += 1.0;
      } else if (stType === "od_hd" || (od && isHalfDayOD)) {
        odDays += 0.5;
      }
    }

    return {
      presentDays: Number(presentDays.toFixed(1)),
      leaveDays: Number(leaveDays.toFixed(1)),
      absentDays: Number(absentDays.toFixed(1)),
      odDays: Number(odDays.toFixed(1)),
      permissionCount,
      missingPunches,
      totalTransactions: allTransactions.length,
    };
  }, [logs, allTransactions, dateRange, requestCounts, holidayMap]);

  const formatFull = (d: Date | null) => {
    if (!d) return "--:--";
    try {
      return format(d, "dd/MM/yy hh:mm a");
    } catch (e) {
      return "--:--";
    }
  };

  return (
    <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard icon={<CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />} label="Present Days" value={summaryStats.presentDays} color="emerald" />
        <StatCard icon={<CalendarDays className="w-4 h-4 text-rose-500" />} label="Leave Days" value={summaryStats.leaveDays} color="rose" />
        <StatCard icon={<XCircle className="w-4 h-4 text-red-600" />} label="Absent Days" value={summaryStats.absentDays} color="red" />
        <StatCard icon={<AlertTriangle className="w-4 h-4 text-amber-500 dark:text-amber-400" />} label="Missed Punches" value={summaryStats.missingPunches} color="amber" />
        <StatCard icon={<MapPin className="w-4 h-4 text-indigo-500" />} label="OD Days" value={summaryStats.odDays} color="indigo" />
        <StatCard icon={<Clock className="w-4 h-4 text-cyan-600" />} label="Permission" value={summaryStats.permissionCount} color="cyan" />
      </div>

      <div className="flex flex-wrap gap-3 bg-card p-3.5 rounded-md border border-border shadow-xs items-center justify-between">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-primary/10 border border-primary/20 rounded-md text-xs font-semibold text-primary">
            <User className="w-3.5 h-3.5" /> Emp Code: <span className="mono font-bold">{empCode || "Loading..."}</span>
          </div>
          {employee?.full_name && employee.full_name !== empCode && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-muted/60 border border-border rounded-md text-xs font-medium">
              <span className="text-muted-foreground text-[11px]">Name:</span> <span className="font-semibold">{employee.full_name}</span>
            </div>
          )}
          {employee?.contractor && employee.contractor !== "—" && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/10 border border-amber-500/20 rounded-md text-xs font-medium text-amber-700 dark:text-amber-300">
              <Briefcase className="w-3.5 h-3.5" /> <span className="text-muted-foreground text-[11px]">Contractor:</span> <span className="font-semibold">{employee.contractor}</span>
            </div>
          )}
          {employee?.department && employee.department !== "—" && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-muted/60 border border-border rounded-md text-xs font-medium">
              <Building2 className="w-3.5 h-3.5 text-muted-foreground" /> <span className="text-muted-foreground text-[11px]">Dept:</span> <span className="font-semibold">{employee.department}</span>
            </div>
          )}
          <DateRangePicker
            date={dateRange}
            setDate={setDateRange}
            className="w-full sm:w-64"
          />
          <Input
            placeholder="Search area, date, time..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full sm:w-52 text-xs h-9"
          />
          <div className="flex items-center bg-muted p-0.5 rounded-md border border-border">
            <button
              onClick={() => setViewType("summary")}
              className={`px-3 py-1 text-xs font-medium rounded-sm transition-colors ${viewType === "summary" ? "bg-background text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground"}`}
            >
              Daily Summary
            </button>
            <button
              onClick={() => setViewType("all_transactions")}
              className={`px-3 py-1 text-xs font-medium rounded-sm transition-colors ${viewType === "all_transactions" ? "bg-background text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground"}`}
            >
              All Transactions ({allTransactions.length})
            </button>
          </div>
        </div>
        <span className="text-xs text-muted-foreground font-medium">
          {viewType === "summary" ? `Showing ${filteredLogs.length} of ${logs.length} day(s)` : `Showing ${filteredTx.length} of ${allTransactions.length} transaction(s)`}
        </span>
      </div>

      {viewType === "summary" ? (
        <div className="bg-card border border-border rounded-sm overflow-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-muted/30 border-b border-border sticky top-0 z-10">
              <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Area</th>
                <th className="px-4 py-3 text-right">Check In</th>
                <th className="px-4 py-3 text-right">Check Out</th>
                <th className="px-4 py-3 text-right">Work Hours</th>
                <th className="px-4 py-3 text-right">Total Hours</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={6} className="text-center py-8 text-muted-foreground">Loading attendance data from GET /iclock/api/transactions/?emp_code={empCode}...</td></tr>
              ) : filteredLogs.length === 0 ? (
                <tr><td colSpan={6} className="text-center py-8 text-muted-foreground">No attendance records found matching emp_code {empCode} for the selected dates.</td></tr>
              ) : (
                filteredLogs.map((row: any) => {
                  const inTime = formatFull(row.inTime);
                  const outTime = formatFull(row.outTime);

                  return (
                    <tr key={row.id} className="border-b border-border/60 hover:bg-accent/5 transition-colors">
                      <td className="px-4 py-2.5 mono font-semibold text-foreground whitespace-nowrap">
                        {row.log_date} {row.isSunday && <span className="text-[10px] bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-bold px-1.5 py-0.5 rounded border border-indigo-500/20 ml-1">SUN</span>}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground max-w-[200px] truncate" title={row.area}>{row.area}</td>
                      <td className="px-4 py-2.5 mono text-right font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">{inTime}</td>
                      <td className="px-4 py-2.5 mono text-right font-medium text-rose-500 dark:text-rose-400 whitespace-nowrap">{outTime}</td>
                      <td className="px-4 py-2.5 mono text-right font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">{row.work_time}</td>
                      <td className="px-4 py-2.5 mono text-right font-bold text-primary whitespace-nowrap">{row.total_time}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-sm overflow-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-muted/30 border-b border-border sticky top-0 z-10">
              <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                <th className="px-3 py-3">Punch ID</th>
                <th className="px-3 py-3">Emp Code</th>
                <th className="px-3 py-3 text-center">Punch Time</th>
                <th className="px-3 py-3">Punch State</th>
                <th className="px-3 py-3">Area / Terminal</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={5} className="text-center py-8 text-muted-foreground">Loading raw transactions...</td></tr>
              ) : filteredTx.length === 0 ? (
                <tr><td colSpan={5} className="text-center py-8 text-muted-foreground">No transaction records found matching emp_code {empCode}.</td></tr>
              ) : (
                filteredTx.map((tx: any) => {
                  const areaStr = tx.area_alias || tx.area_name || tx.terminal_alias || "Main Office";
                  let pTimeStr = "—";
                  try {
                    pTimeStr = format(parsePunchDate(tx.punch_time), "dd/MM/yyyy hh:mm:ss a");
                  } catch (e) {
                    pTimeStr = String(tx.punch_time || "—");
                  }

                  return (
                    <tr key={tx.id || `${tx.punch_time}-${tx.emp_code}`} className="border-b border-border/60 hover:bg-accent/5 transition-colors">
                      <td className="px-3 py-2.5 mono text-xs text-muted-foreground">{tx.id || "—"}</td>
                      <td className="px-3 py-2.5 mono font-semibold text-primary">{tx.emp_code}</td>
                      <td className="px-3 py-2.5 mono text-center font-medium">{pTimeStr}</td>
                      <td className="px-3 py-2.5">
                        {(() => {
                          const stateStr = String(tx.punch_state ?? "");
                          const isCheckIn = stateStr === "0" || tx.punch_state_display === "Check In" || tx.punch_state_label === "Check In";
                          const isCheckOut = stateStr === "1" || tx.punch_state_display === "Check Out" || tx.punch_state_label === "Check Out";

                          if (isCheckIn) {
                            return (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                                Check In
                              </span>
                            );
                          }
                          if (isCheckOut) {
                            return (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                                Check Out
                              </span>
                            );
                          }
                          return (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] mono font-medium bg-muted text-muted-foreground border border-border">
                              {tx.punch_state_label || tx.punch_state_display || (stateStr ? `State ${stateStr}` : "Punch")}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground max-w-[200px] truncate" title={areaStr}>{areaStr}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function MonthlyView({ employeeId }: { employeeId?: string }) {
  const [month, setMonth] = useState(format(new Date(), "yyyy-MM"));
  const [dialogState, setDialogState] = useState<{
    isOpen: boolean;
    dateStr: string;
    actualIn: string;
    actualOut: string;
    statusType: string;
    statusLabel: string;
    workHrs: number;
    totalMinutes: number;
    compOffInfo?: any | null;
    halfDayLeaveInfo?: any | null;
    odInfo?: any | null;
    holidayInfo?: any | null;
  }>({
    isOpen: false,
    dateStr: "",
    actualIn: "—",
    actualOut: "—",
    statusType: "none",
    statusLabel: "—",
    workHrs: 0,
    totalMinutes: 0,
    compOffInfo: null,
    halfDayLeaveInfo: null,
    odInfo: null,
    holidayInfo: null,
  });

  const [missingIn, setMissingIn] = useState("");
  const [inPeriod, setInPeriod] = useState<"AM" | "PM">("AM");
  const [missingOut, setMissingOut] = useState("");
  const [outPeriod, setOutPeriod] = useState<"AM" | "PM">("PM");
  const [inDate, setInDate] = useState("");
  const [outDate, setOutDate] = useState("");
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { data: me } = useMyEmployee();
  const empCode = me?.employee_id || me?.emp_code || "";
  const { data: companyHolidays = [] } = useCompanyHolidays();
  const holidayMap = useMemo(() => createHolidayMap(companyHolidays), [companyHolidays]);

  const { data: monthData, isLoading, refetch } = useQuery({
    queryKey: ["me-attendance-monthly-iclock", empCode, month],
    enabled: !!empCode,
    queryFn: async () => {
      if (!empCode) return { presentDays: new Set<number>(), halfDays: new Set<number>(), missedPunches: new Set<number>(), leaves: new Set<number>(), ods: new Set<number>(), perms: new Set<number>(), dailyPunches: new Map<number, { in: string; out: string; workHrs: number; totalMinutes: number }>(), compOffDays: new Set<number>(), halfDayCompOffDays: new Set<number>(), compOffRequestsMap: new Map<number, any>(), approvedPunchReqs: new Set<number>(), overrides: new Map<number, any>() };

      const [yearStr, monthStr] = month.split("-");
      const yearNum = parseInt(yearStr, 10);
      const monthNum = parseInt(monthStr, 10);
      const daysInMonth = new Date(yearNum, monthNum, 0).getDate();

      const startDateOnly = `${month}-01`;
      const endDateOnly = `${month}-${String(daysInMonth).padStart(2, "0")}`;
      const startDateTime = `${startDateOnly} 00:00:00`;
      const endDateTime = `${endDateOnly} 23:59:59`;

      const presentDays = new Set<number>();
      const halfDays = new Set<number>();
      const missedPunches = new Set<number>();
      const leaves = new Set<number>();
      const ods = new Set<number>();
      const perms = new Set<number>();
      const dailyPunches = new Map<number, { in: string; out: string; workHrs: number; totalMinutes: number }>();

      if (empCode) {
        try {
          const res = await fetchVendorTransactions({ empCode, startTime: startDateTime, endTime: endDateTime, pageSize: 10000 });
          const rawTxList = res.data || [];
          const empTx = rawTxList.filter((tx: any) => String(tx.emp_code || "").toUpperCase() === empCode.toUpperCase());
          const chronologicalPunches = [...empTx]
            .map((tx: any) => ({
              time: parsePunchDate(tx.punch_time),
              state: String(tx.punch_state ?? ""),
              area: tx.area_alias || tx.area_name || tx.terminal_alias || "Main Office",
            }))
            .filter(p => !isNaN(p.time.getTime()))
            .sort((a, b) => a.time.getTime() - b.time.getTime());

          const SHIFT_MAX_DURATION_MS = 20 * 60 * 60 * 1000;
          type ShiftType = { checkIns: Date[]; checkOuts: Date[]; area: string };
          let currentShift: ShiftType | null = null;
          const shifts: ShiftType[] = [];

          for (const p of chronologicalPunches) {
            if (!currentShift) {
              currentShift = { checkIns: [], checkOuts: [], area: p.area };
            }

            if (currentShift.checkIns.length > 0) {
              const firstIn = currentShift.checkIns[0];
              if (p.time.getTime() - firstIn.getTime() > SHIFT_MAX_DURATION_MS) {
                shifts.push(currentShift);
                currentShift = { checkIns: [], checkOuts: [], area: p.area };
              }
            }

            if (p.state === "0") {
              if (currentShift.checkOuts.length > 0) {
                shifts.push(currentShift);
                currentShift = { checkIns: [], checkOuts: [], area: p.area };
              }
              currentShift.checkIns.push(p.time);
            } else if (p.state === "1") {
              currentShift.checkOuts.push(p.time);
            } else {
              currentShift.checkIns.push(p.time);
            }
          }
          if (currentShift && (currentShift.checkIns.length > 0 || currentShift.checkOuts.length > 0)) {
            shifts.push(currentShift);
          }

          const dailyShifts = new Map<number, { firstIn: Date | null; lastOut: Date | null; totalMs: number }>();

          shifts.forEach((shift) => {
            const inDay = shift.checkIns.length > 0 ? shift.checkIns[0].getDate() : null;
            const outDay = shift.checkOuts.length > 0 ? shift.checkOuts[0].getDate() : null;
            const dayKey = inDay ?? outDay;
            if (dayKey === null) return;

            const fIn = shift.checkIns.length > 0 ? shift.checkIns[0] : null;
            const lOut = shift.checkOuts.length > 0 ? shift.checkOuts[shift.checkOuts.length - 1] : null;
            let shiftMs = 0;
            if (fIn && lOut && lOut > fIn) {
              shiftMs = lOut.getTime() - fIn.getTime();
            }

            if (!dailyShifts.has(dayKey)) {
              dailyShifts.set(dayKey, { firstIn: fIn, lastOut: lOut, totalMs: shiftMs });
            } else {
              const existing = dailyShifts.get(dayKey)!;
              if (fIn && (!existing.firstIn || fIn < existing.firstIn)) existing.firstIn = fIn;
              if (lOut && (!existing.lastOut || lOut > existing.lastOut)) existing.lastOut = lOut;
              existing.totalMs += shiftMs;
            }
          });

          dailyShifts.forEach((s, day) => {
            const firstIn = s.firstIn ? format(s.firstIn, "hh:mm a") : null;
            const lastOut = s.lastOut ? format(s.lastOut, "hh:mm a") : null;
            const hrs = s.totalMs / (1000 * 60 * 60);
            const totalMinutes = Math.floor(s.totalMs / (1000 * 60));

            dailyPunches.set(day, {
              in: firstIn || "—",
              out: lastOut || "—",
              workHrs: hrs,
              totalMinutes,
            });

            // Missed punch: exactly one of in/out is missing or punches are < 1 hr
            if ((firstIn && !lastOut) || (!firstIn && lastOut)) {
              missedPunches.add(day);
            } else if (firstIn && lastOut) {
              if (hrs >= 5.0) {
                presentDays.add(day);
              } else if (hrs >= 1.0) {
                halfDays.add(day);
              } else {
                missedPunches.add(day);
              }
            }
          });
        } catch (e) {
          console.error("Error fetching transactions for monthly calendar:", e);
        }
      }

      if (empCode) {
        const [leavesRes, odsRes, permsRes, mpReqsRes] = await Promise.all([
          (supabase as any).from("hr_leave_requests").select("*, type:hr_leave_types(code, name)").eq("employee_id", empCode).eq("status", "approved").lte("start_date", endDateOnly).gte("end_date", startDateOnly),
          (supabase as any).from("hr_od_requests").select("*").eq("employee_id", empCode).eq("status", "approved").gte("od_date", startDateOnly).lte("od_date", endDateOnly),
          (supabase as any).from("hr_permission_requests").select("*").eq("employee_id", empCode).eq("status", "approved").gte("perm_date", startDateOnly).lte("perm_date", endDateOnly),
          (supabase as any).from("hr_missing_punch_requests").select("request_date, status, missing_check_in, missing_check_out, actual_check_in, actual_check_out").eq("employee_id", empCode).gte("request_date", startDateOnly).lte("request_date", endDateOnly),
        ]);

        const compOffDays = new Set<number>();
        const halfDayCompOffDays = new Set<number>();
        const compOffRequestsMap = new Map<number, any>();
        const approvedPunchReqs = new Set<number>();
        const approvedHalfDayLeavesMap = new Map<number, any>();

        (leavesRes.data || []).forEach((l: any) => {
          const sDateOnly = l.start_date.split('T')[0];
          const eDateOnly = l.end_date.split('T')[0];
          const isCO = l.type?.code === 'CO' || l.leave_type?.code === 'CO';
          const isHalfDay = l.days === 0.5;

          for (let d = 1; d <= daysInMonth; d++) {
            const currentDateStr = `${month}-${String(d).padStart(2, "0")}`;
            if (currentDateStr >= sDateOnly && currentDateStr <= eDateOnly) {
              leaves.add(d);
              if (isCO) {
                compOffDays.add(d);
                compOffRequestsMap.set(d, l);
                if (isHalfDay) halfDayCompOffDays.add(d);
              } else if (isHalfDay) {
                approvedHalfDayLeavesMap.set(d, l);
              }
            }
          }
        });

        const halfDayODs = new Set<number>();
        const odRequestsMap = new Map<number, any>();

        (odsRes.data || []).forEach((o: any) => {
          const odDateOnly = o.od_date.split('T')[0];
          const d = parseInt(odDateOnly.split("-")[2]);
          if (!isNaN(d) && odDateOnly.startsWith(month)) {
            ods.add(d);
            odRequestsMap.set(d, o);
            const pInfo = dailyPunches.get(d);
            const isHalfDay = String(o.purpose || "").includes("[Half Day]") || (pInfo && pInfo.workHrs > 0 && pInfo.workHrs < 5.0);
            if (isHalfDay) halfDayODs.add(d);
          }
        });

        (permsRes.data || []).forEach((p: any) => {
          const permDateOnly = p.perm_date.split('T')[0];
          const d = parseInt(permDateOnly.split("-")[2]);
          if (!isNaN(d) && permDateOnly.startsWith(month)) perms.add(d);
        });

        (mpReqsRes.data || []).forEach((r: any) => {
          const rDateOnly = r.request_date.split('T')[0];
          const d = parseInt(rDateOnly.split("-")[2]);
          if (!isNaN(d) && rDateOnly.startsWith(month)) {
            if (r.status === "approved") {
              approvedPunchReqs.add(d);
              const pInfo = dailyPunches.get(d) || { in: "—", out: "—", workHrs: 0, totalMinutes: 0 };
              const finalIn = pInfo.in !== "—" ? pInfo.in : formatTimeOnly(r.missing_check_in);
              const finalOut = pInfo.out !== "—" ? pInfo.out : formatTimeOnly(r.missing_check_out);

              let workHrs = pInfo.workHrs;
              let totalMinutes = pInfo.totalMinutes;
              if (workHrs === 0) {
                workHrs = calculatePunchHours(finalIn, finalOut);
                totalMinutes = Math.floor(workHrs * 60);
              }

              dailyPunches.set(d, {
                in: finalIn,
                out: finalOut,
                workHrs,
                totalMinutes,
              });

              missedPunches.delete(d);

              const hasOtherApproval = ods.has(d) || leaves.has(d) || perms.has(d);

              if (workHrs >= 5.0 || hasOtherApproval) {
                halfDays.delete(d);
                presentDays.add(d);
              } else {
                presentDays.delete(d);
                halfDays.add(d);
              }
            } else if (r.status === "pending") {
              if (!halfDays.has(d)) {
                missedPunches.add(d);
              }
            }
          }
        });

        // Fetch HR attendance overrides for this employee + month
        const overrides = new Map<number, any>();
        try {
          const { data: overridesRes } = await (supabase as any)
            .from("hr_attendance_overrides")
            .select("*")
            .eq("employee_id", empCode)
            .gte("attendance_date", startDateOnly)
            .lte("attendance_date", endDateOnly);

          (overridesRes || []).forEach((ov: any) => {
            const ovDate = (ov.attendance_date || "").split("T")[0];
            const d = parseInt(ovDate.split("-")[2]);
            if (!isNaN(d) && ovDate.startsWith(month)) {
              overrides.set(d, ov);
              // Apply override to dailyPunches for display
              dailyPunches.set(d, {
                in: ov.updated_check_in || "—",
                out: ov.updated_check_out || "—",
                workHrs: (ov.updated_total_minutes || 0) / 60,
                totalMinutes: ov.updated_total_minutes || 0,
              });
            }
          });
        } catch (e) {
          console.error("Error fetching attendance overrides:", e);
        }

        return { presentDays, halfDays, missedPunches, leaves, compOffDays, halfDayCompOffDays, compOffRequestsMap, approvedHalfDayLeavesMap, ods, halfDayODs, odRequestsMap, perms, dailyPunches, approvedPunchReqs, overrides };
      }

      return { presentDays, halfDays, missedPunches, leaves, compOffDays: new Set<number>(), halfDayCompOffDays: new Set<number>(), compOffRequestsMap: new Map<number, any>(), approvedHalfDayLeavesMap: new Map<number, any>(), ods, halfDayODs: new Set<number>(), odRequestsMap: new Map<number, any>(), perms, dailyPunches, approvedPunchReqs: new Set<number>(), overrides: new Map<number, any>() };
    },
  });

  const getDayStatus = (day: number) => {
    const today = new Date();
    const dayDateStr = `${month}-${String(day).padStart(2, "0")}`;
    const todayStr = format(today, "yyyy-MM-dd");

    const [yNum, mNum] = month.split("-").map(Number);
    const dateObj = new Date(yNum, mNum - 1, day);
    const isSunday = dateObj.getDay() === 0;

    const holiday = holidayMap.get(dayDateStr);
    const pInfo = monthData?.dailyPunches?.get(day);
    const hasIn = Boolean(pInfo?.in && pInfo.in !== "—");
    const hasOut = Boolean(pInfo?.out && pInfo.out !== "—");
    const isMissedPunch = monthData?.missedPunches?.has(day) || (hasIn && !hasOut) || (!hasIn && hasOut);
    const isHalfDay = monthData?.halfDays?.has(day) || (hasIn && hasOut && pInfo && pInfo.workHrs > 0 && pInfo.workHrs < 5.0);
    const isPresent = monthData?.presentDays?.has(day) || (hasIn && hasOut && pInfo && pInfo.workHrs >= 5.0);

    // 1. HR override takes highest priority (HD or MP → corrected status)
    const override = monthData?.overrides?.get(day);
    if (override) {
      const st = override.updated_status;
      if (st === "Present") return { type: "present", label: "Present", color: "bg-emerald-500 text-white font-bold border-emerald-600", holidayInfo: holiday };
      if (st === "Half Day") return { type: "half_day", label: "Half Day (HD)", color: "bg-amber-800 text-white font-bold border-amber-900", holidayInfo: holiday };
      if (st === "Leave") return { type: "leave", label: "Leave", color: "bg-rose-500 text-white font-bold border-rose-600", holidayInfo: holiday };
      if (st === "On Duty" || st === "OD") return { type: "od", label: "On Duty", color: "bg-indigo-600 text-white font-bold border-indigo-700", holidayInfo: holiday };
      if (st === "Permission") return { type: "permission", label: "Permission", color: "bg-cyan-600 text-white font-bold border-cyan-700", holidayInfo: holiday };
      if (st === "Missed Punch") return { type: "missed_punch", label: "Missed Punch (MP)", color: "bg-orange-500 text-white font-bold border-orange-600", holidayInfo: holiday };
      return { type: "present", label: st, color: "bg-emerald-500 text-white font-bold border-emerald-600", holidayInfo: holiday };
    }

    // 2. Comp Off (Approved): Counted as Present / Half Day
    if (monthData?.compOffDays?.has(day)) {
      if (monthData?.halfDayCompOffDays?.has(day)) {
        return { type: "comp_off_hd", label: "Half Day (CO)", color: "bg-amber-800 text-white font-bold border-amber-900", holidayInfo: holiday };
      }
      return { type: "comp_off", label: "Present (CO)", color: "bg-emerald-500 text-white font-bold border-emerald-600", holidayInfo: holiday };
    }

    // 3. Half Day Approved Leave (CL, EL, SL with 0.5 days)
    if (monthData?.approvedHalfDayLeavesMap?.has(day)) {
      const hLeave = monthData.approvedHalfDayLeavesMap.get(day);
      const lCode = hLeave?.type?.code || "Leave";
      return { type: "half_day_leave", label: `Half Day (${lCode})`, color: "bg-amber-800 text-white font-bold border-amber-900", holidayInfo: holiday };
    }

    // 4. Half Day OD
    if (monthData?.halfDayODs?.has(day)) {
      return { type: "od_hd", label: "Half Day (OD)", color: "bg-indigo-700 text-white font-bold border-indigo-800", holidayInfo: holiday };
    }

    // 5. Full Day Leave: only when employee has an approved other leave request for this date
    if (monthData?.leaves?.has(day)) {
      return { type: "leave", label: "Leave", color: "bg-rose-500 text-white font-bold border-rose-600", holidayInfo: holiday };
    }

    // 6. On Duty: only when employee has an approved OD request for this date
    if (monthData?.ods?.has(day)) {
      return { type: "od", label: "On Duty", color: "bg-indigo-600 text-white font-bold border-indigo-700", holidayInfo: holiday };
    }

    // 7. Permission: only when employee has an approved permission request for this date
    if (monthData?.perms?.has(day)) {
      if (hasIn || hasOut) {
        return { type: "permission", label: "Present & Permission", color: "bg-cyan-600 text-white font-bold border-cyan-700", holidayInfo: holiday };
      }
      return { type: "permission", label: "Permission", color: "bg-cyan-600 text-white font-bold border-cyan-700", holidayInfo: holiday };
    }

    // 8. Holiday handling with all punch variants
    if (holiday) {
      if (isMissedPunch) {
        return {
          type: "missed_punch",
          label: "Missed Punch (MP)",
          color: "bg-orange-500 text-white font-bold border-orange-600",
          holidayInfo: holiday,
        };
      }
      if (isHalfDay) {
        return {
          type: "half_day",
          label: "Half Day (HD)",
          color: "bg-amber-800 text-white font-bold border-amber-900",
          holidayInfo: holiday,
        };
      }
      if (isPresent) {
        return {
          type: "holiday_present",
          label: "Holiday (Present)",
          color: "bg-emerald-600 text-white font-bold border-emerald-700 ring-2 ring-purple-400",
          holidayInfo: holiday,
        };
      }
      // Unworked holiday
      return {
        type: "holiday",
        label: "Holiday",
        color: "bg-purple-600 text-white font-bold border-purple-700",
        holidayInfo: holiday,
      };
    }

    // 9. Standard non-holiday evaluation
    if (isSunday) return { type: "week_off", label: "Week Off (WO)", color: "bg-slate-600 text-slate-100 font-bold border-slate-700" };
    if (isHalfDay) return { type: "half_day", label: "Half Day (HD)", color: "bg-amber-800 text-white font-bold border-amber-900" };
    if (isMissedPunch) return { type: "missed_punch", label: "Missed Punch (MP)", color: "bg-orange-500 text-white font-bold border-orange-600" };
    if (isPresent) return { type: "present", label: "Present", color: "bg-emerald-500 text-white font-bold border-emerald-600" };

    if (dayDateStr <= todayStr) return { type: "absent", label: "Absent (A)", color: "bg-red-600 text-white font-bold border-red-700" };
    return { type: "none", label: "—", color: "bg-muted/15 text-muted-foreground border-border/40" };
  };

  const parseFormattedTime = (tStr: string) => {
    if (!tStr || tStr === "—") return { time: "", period: "AM" as "AM" | "PM" };
    const str = tStr.trim();
    const matchAmpm = str.match(/(?:T|\s|^)?(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*(am|pm)/i);
    if (matchAmpm) {
      let h = parseInt(matchAmpm[1], 10);
      const m = matchAmpm[2];
      const period = matchAmpm[3].toUpperCase() as "AM" | "PM";
      return { time: `${String(h).padStart(2, "0")}:${m}`, period };
    }
    const matchTime = str.match(/(?:T|\s|^)?(\d{1,2})[:.](\d{2})/);
    if (matchTime) {
      let h = parseInt(matchTime[1], 10);
      const m = matchTime[2];
      const period: "AM" | "PM" = h >= 12 ? "PM" : "AM";
      h = h % 12 || 12;
      return { time: `${String(h).padStart(2, "0")}:${m}`, period };
    }
    return { time: "", period: "AM" as "AM" | "PM" };
  };

  const handleDayClick = (day: number) => {
    const dStr = `${month}-${String(day).padStart(2, "0")}`;
    const pInfo = monthData?.dailyPunches?.get(day);
    const st = getDayStatus(day);
    const compOffReq = monthData?.compOffRequestsMap?.get(day) || null;
    const approvedHalfLeave = monthData?.approvedHalfDayLeavesMap?.get(day) || null;
    const approvedOD = monthData?.odRequestsMap?.get(day) || null;
    const holidayDetails = holidayMap.get(dStr) || null;

    const inParsed = parseFormattedTime(pInfo?.in || "—");
    const outParsed = parseFormattedTime(pInfo?.out || "—");

    setDialogState({
      isOpen: true,
      dateStr: dStr,
      actualIn: pInfo?.in || "—",
      actualOut: pInfo?.out || "—",
      statusType: st.type,
      statusLabel: st.label,
      workHrs: pInfo?.workHrs || 0,
      totalMinutes: pInfo?.totalMinutes || 0,
      compOffInfo: compOffReq,
      halfDayLeaveInfo: approvedHalfLeave,
      odInfo: approvedOD,
      holidayInfo: holidayDetails,
    });
    setInDate(dStr);
    setOutDate(dStr);
    setMissingIn(inParsed.time);
    setInPeriod(inParsed.period);
    setMissingOut(outParsed.time);
    setOutPeriod(outParsed.period || "PM");
    setReason("");
  };

  const handleSendPunchRequest = async () => {
    if (!reason.trim()) {
      toast.error("Please enter a reason for the punching request");
      return;
    }

    const targetInDate = inDate || dialogState.dateStr;
    const targetOutDate = outDate || dialogState.dateStr;

    const checkInIso = parseAnyTimeToIso(missingIn, targetInDate, inPeriod);
    const checkOutIso = parseAnyTimeToIso(missingOut, targetOutDate, outPeriod);

    if (!checkInIso && !checkOutIso) {
      toast.error("Please provide check in or check out time");
      return;
    }

    const actualInIso = parseAnyTimeToIso(dialogState.actualIn, targetInDate);
    const actualOutIso = parseAnyTimeToIso(dialogState.actualOut, targetOutDate);

    setIsSubmitting(true);
    try {
      const { error } = await (supabase as any).from("hr_missing_punch_requests").insert([{
        employee_id: empCode,
        employee_name: me?.full_name || me?.name || empCode,
        department: me?.department || "—",
        designation: me?.designation || "—",
        request_date: dialogState.dateStr,
        actual_check_in: actualInIso,
        actual_check_out: actualOutIso,
        missing_check_in: checkInIso,
        missing_check_out: checkOutIso,
        reason: reason.trim(),
        status: "pending"
      }]);

      if (error) throw error;

      toast.success("Punching request submitted");
      setDialogState(prev => ({ ...prev, isOpen: false }));
      refetch();
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || "Failed to submit request");
    } finally {
      setIsSubmitting(false);
    }
  };

  const firstDayOfMonth = new Date(parseInt(month.split("-")[0]), parseInt(month.split("-")[1]) - 1, 1).getDay();
  const [yStr, mStr] = month.split("-");
  const daysInMonthCount = new Date(parseInt(yStr, 10), parseInt(mStr, 10), 0).getDate();
  const days = Array.from({ length: daysInMonthCount }, (_, i) => i + 1);

  const isPunchRequestDay = ["missed_punch", "absent", "half_day"].includes(dialogState.statusType);

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
      <div className="flex flex-col gap-4 bg-card p-4 rounded-md border border-border shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight">Monthly Attendance Calendar</h1>
          </div>
          <div className="flex items-center gap-2">
            <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-48" />
          </div>
        </div>

        {/* Color Legend */}
        <div className="flex items-center gap-2 sm:gap-4 text-[10px] sm:text-xs font-medium flex-wrap pt-2 border-t border-border">
          <span className="flex items-center gap-1.5"><span className="w-3 sm:w-3.5 h-3 sm:h-3.5 bg-emerald-500 rounded-xs sm:rounded-sm shadow-2xs shrink-0" /> <span className="hidden sm:inline">Green = </span>Present (P)</span>
          <span className="flex items-center gap-1.5"><span className="w-3 sm:w-3.5 h-3 sm:h-3.5 bg-purple-600 rounded-xs sm:rounded-sm shadow-2xs shrink-0" /> <span className="hidden sm:inline">Purple = </span>Holiday (H)</span>
          <span className="flex items-center gap-1.5"><span className="w-3 sm:w-3.5 h-3 sm:h-3.5 bg-slate-600 rounded-xs sm:rounded-sm shadow-2xs shrink-0" /> <span className="hidden sm:inline">Slate = </span>Week Off (WO)</span>
          <span className="flex items-center gap-1.5"><span className="w-3 sm:w-3.5 h-3 sm:h-3.5 bg-red-600 rounded-xs sm:rounded-sm shadow-2xs shrink-0" /> <span className="hidden sm:inline">Dark Red = </span>Absent (A)</span>
          <span className="flex items-center gap-1.5"><span className="w-3 sm:w-3.5 h-3 sm:h-3.5 bg-orange-500 rounded-xs sm:rounded-sm shadow-2xs shrink-0" /> <span className="hidden sm:inline">Orange = </span>Missed Punch (MP)</span>
          <span className="flex items-center gap-1.5"><span className="w-3 sm:w-3.5 h-3 sm:h-3.5 bg-amber-800 rounded-xs sm:rounded-sm shadow-2xs shrink-0" /> <span className="hidden sm:inline">Brown = </span>Half Day (HD)</span>
          <span className="flex items-center gap-1.5"><span className="w-3 sm:w-3.5 h-3 sm:h-3.5 bg-rose-500 rounded-xs sm:rounded-sm shadow-2xs shrink-0" /> <span className="hidden sm:inline">Pink = </span>Leave (L)</span>
          <span className="flex items-center gap-1.5"><span className="w-3 sm:w-3.5 h-3 sm:h-3.5 bg-indigo-600 rounded-xs sm:rounded-sm shadow-2xs shrink-0" /> <span className="hidden sm:inline">Indigo = </span>On Duty (OD)</span>
          <span className="flex items-center gap-1.5"><span className="w-3 sm:w-3.5 h-3 sm:h-3.5 bg-cyan-600 rounded-xs sm:rounded-sm shadow-2xs shrink-0" /> <span className="hidden sm:inline">Cyan = </span>Permission (PRM)</span>
          <span className="flex items-center gap-1 text-amber-500 dark:text-amber-400 font-semibold"><BadgeCheck className="w-3 sm:w-4 h-3 sm:h-4 shrink-0" /> (CO)</span>
          <span className="flex items-center gap-1 text-purple-600 dark:text-purple-400 font-semibold"><BadgeCheck className="w-3 sm:w-4 h-3 sm:h-4 shrink-0" /> (HD Leave)</span>
          <span className="flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-semibold"><BadgeCheck className="w-3 sm:w-4 h-3 sm:h-4 shrink-0" /> (HD OD)</span>
          <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold"><BadgeCheck className="w-3 sm:w-4 h-3 sm:h-4 shrink-0" /> (PR)</span>
        </div>
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-muted-foreground">Loading calendar...</div>
      ) : (
        <div className="bg-card border border-border rounded-lg p-3 sm:p-6 shadow-xs">
          <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-2 sm:mb-3 text-center">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="text-[10px] sm:text-xs uppercase tracking-wider mono text-muted-foreground font-bold py-0.5 sm:py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {Array.from({ length: firstDayOfMonth }).map((_, i) => (
              <div key={`empty-${i}`} className="min-h-[42px] sm:min-h-[58px]" />
            ))}
            {days.map((day) => {
              const st = getDayStatus(day);
              const isApprovedPR = monthData?.approvedPunchReqs?.has(day);
              const isApprovedCO = monthData?.compOffDays?.has(day);
              const isHalfDayOD = monthData?.halfDayODs?.has(day);
              const approvedHalfLeave = monthData?.approvedHalfDayLeavesMap?.get(day);

              // Compact symbolic code for small screen / mobile devices
              const getSymbolicRepresentation = () => {
                if (st.type === "holiday") return "H";
                if (st.type === "holiday_present") return "P+H";
                if (st.type === "week_off") return "WO";
                if (st.type === "absent") return "A";
                if (st.type === "half_day_leave") return st.label.includes("(") ? `HD-${st.label.split("(")[1].replace(")", "")}` : "HD-L";
                if (st.type === "leave") return "L";
                if (st.type === "comp_off_hd") return "HD-CO";
                if (st.type === "half_day") return "HD";
                if (st.type === "od_hd") return "HD-OD";
                if (st.type === "od") return "OD";
                if (st.type === "permission") return "P+P";
                if (st.type === "missed_punch") return "MP";
                if (st.type === "comp_off") return "CO";
                return "P";
              };

              return (
                <div
                  key={day}
                  onClick={() => handleDayClick(day)}
                  className={`rounded-md border p-1 sm:p-2 min-h-[44px] sm:min-h-[58px] flex flex-col items-center justify-between transition-all hover:scale-[1.02] cursor-pointer shadow-2xs relative ${st.color}`}
                >
                  <div className="w-full flex items-center justify-between">
                    <span className="text-[10px] sm:text-xs mono font-bold">{day}</span>
                    <div className="flex items-center gap-0.5 sm:gap-1">
                      {st.holidayInfo && (
                        <span
                          className="flex items-center gap-0.5 bg-purple-950/80 text-purple-200 text-[8px] sm:text-[9px] px-1 py-0.5 rounded-full font-bold border border-purple-400/60 shadow-xs"
                          title={`Holiday: ${st.holidayInfo.name} (${st.holidayInfo.type})`}
                        >
                          <PartyPopper className="w-2 sm:w-2.5 h-2 sm:h-2.5 text-purple-300 shrink-0" />
                          <span className="hidden sm:inline truncate max-w-[65px]">{st.holidayInfo.name}</span>
                        </span>
                      )}
                      {isApprovedCO && (
                        <span
                          className="flex items-center gap-0.5 bg-black/40 text-amber-300 text-[8px] sm:text-[9px] px-1 py-0.5 rounded-full font-bold border border-amber-400/50 shadow-xs"
                          title="Comp Off (Approved - Credited as Present)"
                        >
                          <BadgeCheck className="w-2 sm:w-2.5 h-2 sm:h-2.5 text-amber-300 shrink-0" />
                          <span className="hidden sm:inline">CO</span>
                        </span>
                      )}
                      {approvedHalfLeave && !isApprovedCO && (
                        <span
                          className="flex items-center gap-0.5 bg-black/40 text-purple-200 text-[8px] sm:text-[9px] px-1 py-0.5 rounded-full font-bold border border-purple-400/50 shadow-xs"
                          title={`Approved Half Day Leave (${approvedHalfLeave.type?.name || approvedHalfLeave.type?.code || 'Leave'})`}
                        >
                          <BadgeCheck className="w-2 sm:w-2.5 h-2 sm:h-2.5 text-purple-300 shrink-0" />
                          <span className="hidden sm:inline">{approvedHalfLeave.type?.code ? `${approvedHalfLeave.type.code} 0.5` : 'HD Leave'}</span>
                        </span>
                      )}
                      {isHalfDayOD && !isApprovedCO && !approvedHalfLeave && (
                        <span
                          className="flex items-center gap-0.5 bg-black/40 text-indigo-200 text-[8px] sm:text-[9px] px-1 py-0.5 rounded-full font-bold border border-indigo-400/50 shadow-xs"
                          title="Approved Half Day On Duty (HD OD)"
                        >
                          <BadgeCheck className="w-2 sm:w-2.5 h-2 sm:h-2.5 text-indigo-300 shrink-0" />
                          <span className="hidden sm:inline">HD OD</span>
                        </span>
                      )}
                      {isApprovedPR && (
                        <span
                          className="flex items-center gap-0.5 bg-black/35 text-emerald-300 text-[8px] sm:text-[9px] px-1 py-0.5 rounded-full font-bold border border-emerald-400/50 shadow-xs"
                          title="Punches regularized via approved Punching Request"
                        >
                          <BadgeCheck className="w-2 sm:w-2.5 h-2 sm:h-2.5 text-emerald-300 shrink-0" />
                          <span className="hidden sm:inline">PR</span>
                        </span>
                      )}
                    </div>
                  </div>
                  {/* Symbolic representation on mobile (<sm), Full label on desktop (sm+) */}
                  <span className="sm:hidden text-[10px] font-black tracking-tight mono uppercase">
                    {getSymbolicRepresentation()}
                  </span>
                  <span className="hidden sm:inline text-[11px] font-semibold tracking-tight text-center leading-tight line-clamp-1">
                    {st.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Attendance Day Dialog */}
      <Dialog open={dialogState.isOpen} onOpenChange={(open) => setDialogState(prev => ({ ...prev, isOpen: open }))}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {dialogState.compOffInfo
                ? "Comp Off Leave Details (Approved)"
                : dialogState.halfDayLeaveInfo
                  ? "Half Day Leave Details (Approved)"
                  : dialogState.odInfo
                    ? (dialogState.statusType === 'od_hd' ? "Half Day On Duty Details (Approved)" : "On Duty (OD) Details (Approved)")
                    : isPunchRequestDay
                      ? "Punching Request"
                      : "Daily Attendance Details"}
            </DialogTitle>
            <DialogDescription>
              {dialogState.compOffInfo
                ? "View approved Comp Off leave details credited for this date."
                : dialogState.halfDayLeaveInfo
                  ? "View approved Half Day leave details credited for this date."
                  : dialogState.odInfo
                    ? "View approved On Duty (OD) details credited for this date."
                    : isPunchRequestDay
                      ? "Submit a punching request to regularize punch times for this date."
                      : "View attendance punch details for this date."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-sm">
            {dialogState.holidayInfo && (
              <div className="p-3 rounded-lg bg-purple-50 dark:bg-purple-950/50 border border-purple-300 dark:border-purple-800 text-purple-900 dark:text-purple-200 text-xs font-medium space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-sm text-purple-950 dark:text-purple-100">
                  <PartyPopper className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
                  <span>{dialogState.holidayInfo.name}</span>
                </div>
                <div className="text-[11px] text-purple-700 dark:text-purple-300">
                  <span className="font-semibold">{dialogState.holidayInfo.type}</span> • {dialogState.holidayInfo.plantClosed ? "Plant Closed (Full Paid Holiday)" : "Restricted / Optional Holiday"}
                </div>
                {dialogState.holidayInfo.description && (
                  <div className="text-[11px] text-muted-foreground mt-0.5">{dialogState.holidayInfo.description}</div>
                )}
                {dialogState.statusType === "holiday_present" && (
                  <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 text-[10px] font-bold border border-emerald-400">
                    <BadgeCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Worked on Holiday — Recorded as Holiday (Present)
                  </div>
                )}
              </div>
            )}

            {dialogState.compOffInfo ? (
              <div className="space-y-3 py-1 text-xs">
                <div className="flex items-center gap-2 p-2.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-medium">
                  <BadgeCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>This date is an approved Comp Off leave, credited as <strong>{dialogState.compOffInfo.days === 0.5 ? "Half Day" : "Present"}</strong> in your attendance.</span>
                </div>

                {(() => {
                  const earnedMatch = dialogState.compOffInfo.reason?.match(/\[(?:Earned|Comp Off Date):\s*(\d{4}\s*[-/]\s*\d{1,2}\s*[-/]\s*\d{1,2})/i);
                  let earnedDateStr: string | null = null;
                  if (earnedMatch) {
                    const parts = earnedMatch[1].split(/[-/]/).map((s: string) => s.trim());
                    if (parts.length === 3) {
                      earnedDateStr = `${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}`;
                    } else {
                      earnedDateStr = earnedMatch[1].replace(/\s+/g, "");
                    }
                  }
                  const earnedDayNum = earnedDateStr ? parseInt(earnedDateStr.split("-")[2], 10) : null;
                  const earnedPunch = earnedDayNum ? monthData?.dailyPunches?.get(earnedDayNum) : null;

                  return (
                    <div className="grid grid-cols-2 gap-2 bg-muted/40 p-3 rounded-md border border-border">
                      <div>
                        <span className="text-muted-foreground block text-[11px]">Comp Off Applied Date</span>
                        <span className="font-mono font-semibold text-foreground">{dialogState.dateStr}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[11px]">Leave Type</span>
                        <span className="font-semibold text-foreground">Comp Off (CO)</span>
                      </div>
                      {earnedDateStr && (
                        <div>
                          <span className="text-muted-foreground block text-[11px]">Earned Comp Off Date</span>
                          <span className="font-mono font-semibold text-foreground">{earnedDateStr}</span>
                        </div>
                      )}
                      {earnedPunch && (
                        <div>
                          <span className="text-muted-foreground block text-[11px]">Earned Day Punches</span>
                          <span className="font-mono text-xs font-medium">
                            <span className="text-emerald-600 dark:text-emerald-400">{earnedDateStr} {earnedPunch.in}</span> – <span className="text-rose-500 dark:text-rose-400">{earnedDateStr} {earnedPunch.out}</span>
                          </span>
                        </div>
                      )}
                      <div>
                        <span className="text-muted-foreground block text-[11px]">Granted Attendance</span>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          {dialogState.compOffInfo.days === 0.5 ? "0.5 Half Day (Considered Half Day)" : "1.0 Full Day (Considered Present)"}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[11px]">Approval Status</span>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">Approved</span>
                      </div>
                    </div>
                  );
                })()}

                <div className="p-3 bg-muted/30 rounded-md border border-border space-y-1">
                  <span className="text-muted-foreground block text-[11px] font-medium">Reason & Earned Shift:</span>
                  <p className="text-foreground font-medium text-xs whitespace-pre-wrap">
                    {formatCompOffReasonText(dialogState.compOffInfo.reason)}
                  </p>
                </div>

                <DialogFooter className="pt-2">
                  <Button variant="outline" size="sm" onClick={() => setDialogState(prev => ({ ...prev, isOpen: false }))}>
                    Close
                  </Button>
                </DialogFooter>
              </div>
            ) : dialogState.halfDayLeaveInfo ? (
              <div className="space-y-3 py-1 text-xs">
                <div className="flex items-center gap-2 p-2.5 rounded-md bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-purple-800 dark:text-purple-200 font-medium">
                  <BadgeCheck className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
                  <span>This date has an approved <strong>Half Day ({dialogState.halfDayLeaveInfo.type?.name || dialogState.halfDayLeaveInfo.type?.code || 'Leave'})</strong>, credited as 0.5 Day Leave with no LOP deduction.</span>
                </div>

                <div className="grid grid-cols-2 gap-2 bg-muted/40 p-3 rounded-md border border-border">
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Leave Date</span>
                    <span className="font-mono font-semibold text-foreground">{dialogState.dateStr}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Leave Type</span>
                    <span className="font-semibold text-foreground">{dialogState.halfDayLeaveInfo.type?.name || 'Leave'} ({dialogState.halfDayLeaveInfo.type?.code || 'HD'})</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Leave Duration</span>
                    <span className="font-semibold text-purple-600 dark:text-purple-400">0.5 Day (Half Day)</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Approval Status</span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">Approved</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Recorded Check In</span>
                    <span className={`font-mono text-xs font-medium ${dialogState.actualIn !== "—" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>
                      {dialogState.actualIn !== "—" ? dialogState.actualIn : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Recorded Check Out</span>
                    <span className={`font-mono text-xs font-medium ${dialogState.actualOut !== "—" ? "text-rose-500 dark:text-rose-400" : "text-muted-foreground"}`}>
                      {dialogState.actualOut !== "—" ? dialogState.actualOut : "—"}
                    </span>
                  </div>
                </div>

                <div className="p-3 bg-muted/30 rounded-md border border-border space-y-1">
                  <span className="text-muted-foreground block text-[11px] font-medium">Reason for Leave:</span>
                  <p className="text-foreground font-medium text-xs whitespace-pre-wrap">
                    {dialogState.halfDayLeaveInfo.reason || "—"}
                  </p>
                </div>

                <DialogFooter className="pt-2">
                  <Button variant="outline" size="sm" onClick={() => setDialogState(prev => ({ ...prev, isOpen: false }))}>
                    Close
                  </Button>
                </DialogFooter>
              </div>
            ) : dialogState.odInfo ? (
              <div className="space-y-3 py-1 text-xs">
                <div className="flex items-center gap-2 p-2.5 rounded-md bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200 font-medium">
                  <BadgeCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>This date has an approved <strong>{dialogState.statusType === 'od_hd' ? "Half Day On Duty (OD)" : "On Duty (OD)"}</strong>, credited with no LOP deduction.</span>
                </div>

                <div className="grid grid-cols-2 gap-2 bg-muted/40 p-3 rounded-md border border-border">
                  <div>
                    <span className="text-muted-foreground block text-[11px]">OD Date</span>
                    <span className="font-mono font-semibold text-foreground">{dialogState.dateStr}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Location</span>
                    <span className="font-semibold text-foreground">{dialogState.odInfo.location || "—"}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Granted Duration</span>
                    <span className="font-semibold text-indigo-600 dark:text-indigo-400">{dialogState.statusType === 'od_hd' ? "0.5 Day (Half Day OD)" : "1.0 Day (Full Day OD)"}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Approval Status</span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">Approved</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Recorded Check In</span>
                    <span className={`font-mono text-xs font-medium ${dialogState.actualIn !== "—" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>
                      {dialogState.actualIn !== "—" ? dialogState.actualIn : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Recorded Check Out</span>
                    <span className={`font-mono text-xs font-medium ${dialogState.actualOut !== "—" ? "text-rose-500 dark:text-rose-400" : "text-muted-foreground"}`}>
                      {dialogState.actualOut !== "—" ? dialogState.actualOut : "—"}
                    </span>
                  </div>
                </div>

                <div className="p-3 bg-muted/30 rounded-md border border-border space-y-1">
                  <span className="text-muted-foreground block text-[11px] font-medium">Purpose / Task:</span>
                  <p className="text-foreground font-medium text-xs whitespace-pre-wrap">
                    {dialogState.odInfo.purpose || "—"}
                  </p>
                </div>

                <DialogFooter className="pt-2">
                  <Button variant="outline" size="sm" onClick={() => setDialogState(prev => ({ ...prev, isOpen: false }))}>
                    Close
                  </Button>
                </DialogFooter>
              </div>
            ) : (
              <>
                {monthData?.approvedPunchReqs?.has(parseInt(dialogState.dateStr.split("-")[2], 10)) && (
                  <div className="flex items-center gap-2 p-2.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-medium">
                    <BadgeCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>This date was regularized through an approved Punching Request (PR).</span>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 bg-muted/40 p-3 rounded-md border border-border">
                  <div>
                    <span className="text-xs text-muted-foreground block">Date</span>
                    <span className="mono font-semibold">{dialogState.dateStr}</span>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground block">Actual Check In</span>
                    <span className={`mono font-medium ${dialogState.actualIn !== "—" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>
                      {dialogState.actualIn !== "—" ? dialogState.actualIn : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground block">Actual Check Out</span>
                    <span className={`mono font-medium ${dialogState.actualOut !== "—" ? "text-rose-500 dark:text-rose-400" : "text-muted-foreground"}`}>
                      {dialogState.actualOut !== "—" ? dialogState.actualOut : "—"}
                    </span>
                  </div>
                </div>

                {isPunchRequestDay ? (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-medium text-muted-foreground mb-1 block">
                          Check In Time ({inDate || dialogState.dateStr})
                        </label>
                        <div className="space-y-1.5">
                          <Input
                            type="date"
                            value={inDate || dialogState.dateStr}
                            onChange={(e) => {
                              const v = e.target.value;
                              setInDate(v);
                              setOutDate(prev => prev || v);
                            }}
                            className="h-7 text-xs font-mono"
                          />
                          <div className="flex gap-1">
                            <Input
                              type="text"
                              placeholder="e.g. 09:30 or 06:21"
                              value={missingIn}
                              onChange={(e) => {
                                const val = e.target.value;
                                setMissingIn(val);
                                if (/pm/i.test(val)) setInPeriod("PM");
                                else if (/am/i.test(val)) setInPeriod("AM");
                              }}
                              className="flex-1 text-xs font-mono"
                            />
                            <Select
                              value={inPeriod}
                              onValueChange={(v) => setInPeriod(v as "AM" | "PM")}
                            >
                              <SelectTrigger className="w-20 text-xs"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="AM">AM</SelectItem>
                                <SelectItem value="PM">PM</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </div>
                      <div>
                        <label className="text-xs font-medium text-muted-foreground mb-1 block">
                          Check Out Time ({outDate || dialogState.dateStr})
                        </label>
                        <div className="space-y-1.5">
                          <Input
                            type="date"
                            value={outDate || dialogState.dateStr}
                            onChange={(e) => setOutDate(e.target.value)}
                            className="h-7 text-xs font-mono"
                          />
                          <div className="flex gap-1">
                            <Input
                              type="text"
                              placeholder="e.g. 06:30 or 18:30"
                              value={missingOut}
                              onChange={(e) => {
                                const val = e.target.value;
                                setMissingOut(val);
                                if (/pm/i.test(val)) setOutPeriod("PM");
                                else if (/am/i.test(val)) setOutPeriod("AM");
                              }}
                              className="flex-1 text-xs font-mono"
                            />
                            <Select
                              value={outPeriod}
                              onValueChange={(v) => setOutPeriod(v as "AM" | "PM")}
                            >
                              <SelectTrigger className="w-20 text-xs"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="AM">AM</SelectItem>
                                <SelectItem value="PM">PM</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-medium text-muted-foreground mb-1 block">Reason for Punching Request *</label>
                      <Textarea
                        placeholder="Please explain reason for punching request..."
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        className="text-xs resize-none"
                        rows={3}
                      />
                    </div>
                  </>
                ) : (
                  <div className="space-y-2">
                    <div className="flex justify-between items-center py-1.5 border-b border-border/50 text-xs">
                      <span className="text-muted-foreground">Status:</span>
                      <span className="font-semibold">{dialogState.statusLabel}</span>
                    </div>
                    <div className="flex justify-between items-center py-1.5 border-b border-border/50 text-xs">
                      <span className="text-muted-foreground">Recorded Work Hours:</span>
                      <span className="font-mono font-medium">
                        {dialogState.totalMinutes > 0
                          ? formatWorkHoursHHmm(dialogState.totalMinutes)
                          : dialogState.workHrs > 0
                            ? formatWorkHoursHHmm(Math.round(dialogState.workHrs * 60))
                            : "—"}
                      </span>
                    </div>
                    {/* HR Override History Card */}
                    {(() => {
                      const dayNum = parseInt(dialogState.dateStr.split("-")[2], 10);
                      const ov = monthData?.overrides?.get(dayNum);
                      if (!ov) return null;
                      return (
                        <div className="mt-3 rounded-md border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 p-3 space-y-2">
                          <div className="text-xs font-bold text-indigo-700 dark:text-indigo-300 mb-1 flex items-center gap-1">
                            <BadgeCheck className="w-3.5 h-3.5" /> Attendance Adjustment (HR Correction)
                          </div>
                          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                            <div><span className="text-muted-foreground">Original Status:</span> <span className="font-semibold text-amber-700 dark:text-amber-400">{ov.original_status}</span></div>
                            <div><span className="text-muted-foreground">Updated Status:</span> <span className="font-semibold text-emerald-700 dark:text-emerald-400">{ov.updated_status}</span></div>
                            <div><span className="text-muted-foreground">Orig. Check In:</span> <span className="mono font-medium">{ov.original_check_in && ov.original_check_in !== "—" ? `${dialogState.dateStr} ${ov.original_check_in}` : "—"}</span></div>
                            <div><span className="text-muted-foreground">Updated Check In:</span> <span className="mono font-medium text-emerald-600 dark:text-emerald-400">{ov.updated_check_in && ov.updated_check_in !== "—" ? `${dialogState.dateStr} ${ov.updated_check_in}` : "—"}</span></div>
                            <div><span className="text-muted-foreground">Orig. Check Out:</span> <span className="mono font-medium">{ov.original_check_out && ov.original_check_out !== "—" ? `${dialogState.dateStr} ${ov.original_check_out}` : "—"}</span></div>
                            <div><span className="text-muted-foreground">Updated Check Out:</span> <span className="mono font-medium text-rose-500 dark:text-rose-400">{ov.updated_check_out && ov.updated_check_out !== "—" ? `${dialogState.dateStr} ${ov.updated_check_out}` : "—"}</span></div>
                            <div className="col-span-2"><span className="text-muted-foreground">Updated Total Hours:</span> <span className="mono font-bold">{ov.updated_total_hours}</span></div>
                            <div className="col-span-2"><span className="text-muted-foreground">Reason:</span> <span className="italic">{ov.reason}</span></div>
                            <div><span className="text-muted-foreground">Updated By:</span> <span className="font-medium">{ov.updated_by_name || "HR"}</span></div>
                            <div><span className="text-muted-foreground">Updated At:</span> <span className="mono">{ov.updated_at ? format(new Date(ov.updated_at), "dd/MM/yy HH:mm") : "—"}</span></div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                <DialogFooter className="gap-2 sm:gap-0">
                  <Button variant="outline" size="sm" onClick={() => setDialogState(prev => ({ ...prev, isOpen: false }))}>
                    {isPunchRequestDay ? "Cancel" : "Close"}
                  </Button>
                  {isPunchRequestDay && (
                    <Button size="sm" onClick={handleSendPunchRequest} disabled={isSubmitting}>
                      {isSubmitting ? "Submitting..." : "Submit Punching Request"}
                    </Button>
                  )}
                </DialogFooter>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SummaryView({ employeeId }: { employeeId?: string }) {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const daysInMonth = new Date(parseInt(month.split("-")[0]), parseInt(month.split("-")[1]), 0).getDate();

  const { data: logsData = { logs: [], leaves: [], perms: [], ods: [] }, isLoading } = useQuery({
    queryKey: ["me-attendance-summary-extended", employeeId, month],
    enabled: !!employeeId && isValidId(employeeId),
    queryFn: async () => {
      if (!employeeId || !isValidId(employeeId)) return { logs: [], leaves: [], perms: [], ods: [] };
      const start = `${month}-01`;
      const end = `${month}-${String(daysInMonth).padStart(2, "0")}T23:59:59`;
      const [logsRes, leavesRes, permsRes, odsRes] = await Promise.all([
        (supabase as any).from("hr_attendance_logs").select("*").eq("employee_id", employeeId).gte("log_date", start).lte("log_date", end),
        (supabase as any).from("hr_leave_requests").select("*").eq("employee_id", employeeId).eq("status", "approved").lte("start_date", end).gte("end_date", start),
        (supabase as any).from("hr_permission_requests").select("*").eq("employee_id", employeeId).eq("status", "approved").gte("perm_date", start).lte("perm_date", end),
        (supabase as any).from("hr_od_requests").select("*").eq("employee_id", employeeId).eq("status", "approved").gte("od_date", start).lte("od_date", end),
      ]);
      return { logs: logsRes.data || [], leaves: leavesRes.data || [], perms: permsRes.data || [], ods: odsRes.data || [] };
    },
  });

  const stats = useMemo(() => {
    const s = { present: 0, absent: 0, halfDay: 0, leave: 0, late: 0, earlyExit: 0, missingPunch: 0, totalHours: 0, overtime: 0, od: 0, permission: 0 };

    // Process base logs
    logsData.logs.forEach((l: any) => {
      if (l.status === "present") s.present++;
      else if (l.status === "absent") s.absent++;
      else if (l.status === "half_day") s.halfDay++;
      else if (l.status === "leave" || l.status === "on_leave") s.leave++;

      if (l.is_late) s.late++;
      if (l.in_time && !l.out_time) s.missingPunch++;
      s.totalHours += l.total_hours || 0;
      s.overtime += Math.max(0, (l.total_hours || 0) - 8);
    });

    // Add Leaves
    logsData.leaves.forEach((l: any) => {
      const sDateOnly = l.start_date.split('T')[0];
      const eDateOnly = l.end_date.split('T')[0];
      for (let d = 1; d <= daysInMonth; d++) {
        const currentDateStr = `${month}-${String(d).padStart(2, "0")}`;
        if (currentDateStr >= sDateOnly && currentDateStr <= eDateOnly) {
          s.leave++;
          // If they were marked absent in logs, subtract it
          const logForDay = logsData.logs.find((log: any) => parseInt(log.log_date.split('T')[0].split("-")[2]) === d);
          if (logForDay?.status === "absent") s.absent--;
        }
      }
    });

    // Add OD
    logsData.ods.forEach((o: any) => {
      s.od++;
      const d = parseInt(o.od_date.split("-")[2]);
      const logForDay = logsData.logs.find((log: any) => parseInt(log.log_date.split("-")[2]) === d);
      if (logForDay?.status === "absent") s.absent--;
    });

    // Add Permissions
    s.permission = logsData.perms.length;

    return s;
  }, [logsData, month, daysInMonth]);

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
      <div className="flex gap-3 bg-card p-3 rounded-md border border-border shadow-sm items-center">
        <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-48" />
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-muted-foreground">Loading summary...</div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
          <StatCard icon={<CheckCircle2 className="w-5 h-5 text-green-500 dark:text-green-400" />} label="Present Days" value={stats.present} color="green" />
          <StatCard icon={<XCircle className="w-5 h-5 text-red-500 dark:text-red-400" />} label="Absent Days" value={stats.absent} color="red" />
          <StatCard icon={<Clock className="w-5 h-5 text-amber-500" />} label="Half Days" value={stats.halfDay} color="amber" />
          <StatCard icon={<CalendarDays className="w-5 h-5 text-blue-500 dark:text-blue-400" />} label="Leave Days" value={stats.leave} color="blue" />
          <StatCard icon={<MapPin className="w-5 h-5 text-indigo-500 dark:text-indigo-400" />} label="On Duty Days" value={stats.od} color="indigo" />

          <StatCard icon={<Clock className="w-5 h-5 text-amber-500" />} label="Permissions" value={stats.permission} color="amber" />
          <StatCard icon={<AlertTriangle className="w-5 h-5 text-red-400" />} label="Late Arrivals" value={stats.late} color="red" />
          <StatCard icon={<AlertTriangle className="w-5 h-5 text-amber-400" />} label="Missing Punches" value={stats.missingPunch} color="amber" />
          <StatCard icon={<Clock className="w-5 h-5 text-primary" />} label="Total Hrs" value={stats.totalHours.toFixed(1)} color="primary" />
          <StatCard icon={<Clock className="w-5 h-5 text-blue-400" />} label="Overtime Hrs" value={stats.overtime.toFixed(1)} color="blue" />
        </div>
      )}
    </div>
  );
}

function StatCard({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string | number; color: string }) {
  return (
    <Card className="overflow-hidden">
      <CardContent className="p-4 flex items-center gap-4">
        <div className={`p-2.5 rounded-lg bg-${color}-500/10`}>{icon}</div>
        <div>
          <div className="text-xs text-muted-foreground font-medium mb-0.5">{label}</div>
          <div className="text-2xl font-bold tabular">{value}</div>
        </div>
      </CardContent>
    </Card>
  );
}
