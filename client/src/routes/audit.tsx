import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { Fragment, useEffect, useMemo, useState } from "react";
import {
  History, Search, Download, RotateCcw, ChevronDown, ChevronRight, ChevronLeft, ShieldAlert,
  PlusCircle, PencilLine, Trash2, Lock, ArrowLeft, Layers, Users as UsersIcon, X,
  Activity, ArrowUpRight,
} from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
} from "recharts";
import { format, subDays, startOfDay, endOfDay } from "date-fns";
import type { DateRange } from "react-day-picker";
import { exportRowsToExcel } from "@/lib/excel";
import { useRoleState } from "@/lib/roles";

export const Route = createFileRoute("/audit")({
  head: () => ({ meta: [{ title: "Audit Log · Precast ERP" }] }),
  component: AuditPage,
});

// ---------------------------------------------------------------------------
// Types & helpers
// ---------------------------------------------------------------------------
type AuditAction = "INSERT" | "UPDATE" | "DELETE";
type ViewStep = "crud" | "users" | "table" | "history";

type AuditEvent = {
  id: number;
  occurred_at: string;
  user_id: string | null;
  user_name: string | null;
  user_email: string | null;
  user_roles: string[] | null;
  module: string;
  table_name: string;
  record_id: string | null;
  record_label: string | null;
  action: AuditAction;
  changes: Record<string, { old: unknown; new: unknown }> | null;
  row_data: Record<string, unknown> | null;
  reason: string | null;
};

type AuditTable = { table_name: string; module: string; display_name: string };
type AuditUserCard = {
  user_key: string;
  user_id: string | null;
  user_name: string | null;
  user_email: string | null;
  user_roles: string[] | null;
  events: number;
};
type RecordFilter = { table: string; id: string; label: string };

const MODULES: { value: string; label: string; adminOnly?: boolean }[] = [
  { value: "overview", label: "Overview", adminOnly: true },
  { value: "design", label: "Design", adminOnly: true },
  { value: "planning_costing", label: "Planning & Costing", adminOnly: true },
  { value: "production", label: "Production", adminOnly: true },
  { value: "inventory_logistics", label: "Inventory & Logistics", adminOnly: true },
  { value: "sales", label: "Sales" },
  { value: "billing", label: "Billing" },
  { value: "site_daily", label: "Site Daily Reports", adminOnly: true },
  { value: "accounts", label: "Accounts & Ledger" },
  { value: "purchase", label: "Purchase" },
  { value: "masters", label: "Masters", adminOnly: true },
  { value: "system", label: "System", adminOnly: true },
  { value: "hr", label: "Human Resources", adminOnly: true },
  { value: "payroll", label: "Payroll", adminOnly: true },
  { value: "administration", label: "Administration", adminOnly: true },
  { value: "self_service", label: "Employee Self-Service", adminOnly: true },
];

const ACTIONS: Record<AuditAction, { label: string; cls: string; Icon: typeof PlusCircle }> = {
  INSERT: { label: "Created", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-300/40", Icon: PlusCircle },
  UPDATE: { label: "Edited", cls: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-300/40", Icon: PencilLine },
  DELETE: { label: "Deleted", cls: "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-300/40", Icon: Trash2 },
};

const isPasswordField = (key: string) => /password|salt/i.test(key);

const FIELD_NAMES: Record<string, string> = {
  id: "ID", ifsc: "IFSC", gstin: "GSTIN", pan: "PAN", utr_no: "UTR No", dd_no: "DD No",
  entry_no: "Voucher No", voucher_no: "Voucher No", contra_no: "Contra No",
  period_id: "Period", year_id: "Fiscal Year",
};

const TABLE_FIELD_NAMES: Record<string, Record<string, string>> = {
  ledger_accounts: {
    account_code: "Ledger Code", account_name: "Ledger Name", sub_group: "Group",
    account_group: "Nature", account_type: "Dr / Cr",
  },
};

const isUuid = (v: unknown): boolean =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.trim());

const ACRONYMS = new Set([
  "id", "ifsc", "gstin", "pan", "utr", "dd", "grn", "uom", "bom", "boq",
  "bbs", "nmr", "mrp", "po", "wo", "qc", "sku", "erp", "no", "qty",
]);

function humanizeKey(key: string): string {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .trim();
  return spaced
    .split(/\s+/)
    .map((w) => {
      const lower = w.toLowerCase();
      if (ACRONYMS.has(lower)) return lower === "qty" ? "Qty" : lower === "no" ? "No" : lower.toUpperCase();
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(" ");
}

function fieldLabel(key: string, table?: string) {
  const own = table ? TABLE_FIELD_NAMES[table]?.[key] : undefined;
  if (own) return own;
  if (FIELD_NAMES[key]) return FIELD_NAMES[key];
  return humanizeKey(key);
}

function tryParseJson(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const trimmed = v.trim();
  if ((trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]"))) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return v;
    }
  }
  return v;
}

type FkResolver = (key: string, v: unknown) => string | null;

function formatNestedObject(obj: Record<string, unknown>, resolveFk?: FkResolver, depth = 0): string {
  if ("_truncated" in obj && typeof obj.bytes === "number") {
    return `Large data (${obj.bytes.toLocaleString("en-IN")} bytes)`;
  }
  const parts: string[] = [];
  for (const [k, raw] of Object.entries(obj)) {
    if (raw === null || raw === undefined || raw === "") continue;
    if (isPasswordField(k)) {
      parts.push(`${humanizeKey(k)}: ••••••••`);
      continue;
    }
    if ((k === "id" || k.endsWith("_id")) && isUuid(raw) && !resolveFk?.(k, raw)) {
      continue;
    }
    const formatted = formatValue(raw, k, resolveFk, depth + 1);
    if (formatted !== "—") {
      parts.push(`${humanizeKey(k)}: ${formatted}`);
    }
    if (parts.length >= 8) break;
  }
  return parts.length > 0 ? parts.join(" · ") : "—";
}

function formatValue(v: unknown, key = "", resolveFk?: FkResolver, depth = 0): string {
  if (v === null || v === undefined || v === "") return "—";
  if (isPasswordField(key)) return "••••••••";

  const fkName = resolveFk?.(key, v);
  if (fkName) return fkName;

  const parsed = depth < 2 ? tryParseJson(v) : v;

  if (typeof parsed === "boolean") return parsed ? "Yes" : "No";
  if (typeof parsed === "number") return parsed.toLocaleString("en-IN", { maximumFractionDigits: 4 });
  if (typeof parsed === "string") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(parsed)) return format(new Date(`${parsed}T00:00:00`), "dd MMM yyyy");
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(parsed)) {
      const d = new Date(parsed);
      if (!isNaN(d.getTime())) return format(d, "dd MMM yyyy, hh:mm a");
    }
    return parsed;
  }
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) return "None";
    if (parsed.every((item) => item === null || typeof item !== "object")) {
      const items = parsed.filter((x) => x !== null && x !== "").map((x) => formatValue(x, key, resolveFk, depth + 1));
      return items.length <= 6 ? items.join(", ") : `${items.slice(0, 5).join(", ")} (+${items.length - 5} more)`;
    }
    const rendered = parsed
      .slice(0, 3)
      .map((item) =>
        item && typeof item === "object"
          ? formatNestedObject(item as Record<string, unknown>, resolveFk, depth + 1)
          : formatValue(item, key, resolveFk, depth + 1),
      );
    return parsed.length > 3 ? `${rendered.join(" | ")} (+${parsed.length - 3} more)` : rendered.join(" | ");
  }
  if (typeof parsed === "object") {
    return formatNestedObject(parsed as Record<string, unknown>, resolveFk, depth + 1);
  }
  return String(parsed);
}

const RECORD_LABEL_KEYS = [
  "reference_no", "entry_no", "voucher_no", "contra_no", "imprest_no",
  "invoice_number", "invoice_no", "bill_no", "note_no", "order_no",
  "quote_no", "enquiry_no", "challan_no", "wo_no", "transfer_no",
  "document_no", "period_name", "year_name", "project_code", "project_name",
  "element_code", "element_name", "material_name", "item_name", "account_name",
  "bank_name", "vendor_name", "client_name", "employee_name", "emp_name",
  "name", "title", "username", "emp_id", "emp_code", "employee_code",
  "batch_lot_no", "lot_no",
];

function extractRecordLabel(e: AuditEvent): string {
  if (e.record_label && !isUuid(e.record_label)) return e.record_label;
  const source: Record<string, unknown> = { ...(e.row_data || {}) };
  if (e.changes) {
    for (const [k, c] of Object.entries(e.changes)) {
      source[k] = c.new ?? c.old;
    }
  }
  const parts: string[] = [];
  for (const k of RECORD_LABEL_KEYS) {
    const val = source[k];
    if (typeof val === "string" && val.trim() && !isUuid(val)) {
      parts.push(val.trim());
      if (parts.length >= 2) break;
    }
  }
  if (parts.length > 0) return parts.join(" · ");
  if (e.record_label) return e.record_label;
  return e.record_id || "—";
}

function shouldHideTechnicalField(
  key: string,
  val: unknown,
  allData: Record<string, unknown>,
  resolveFk?: FkResolver,
): boolean {
  if (key === "id" && isUuid(val)) return true;
  if (["created_by", "updated_by", "user_id"].includes(key) && isUuid(val)) return true;
  if (key.endsWith("_id") && isUuid(val)) {
    if (resolveFk?.(key, val)) return false;
    const stem = key.slice(0, -3);
    const hasReadableSibling =
      Boolean(allData[`${stem}_name`]) ||
      Boolean(allData[`${stem}_code`]) ||
      Boolean(allData[`${stem}_no`]);
    return hasReadableSibling || key === "reference_id" || key === "material_id" || key === "item_id";
  }
  return false;
}

const cleanSearch = (s: string) => s.replace(/[,()%*\\]/g, " ").trim();

const HR_EMP_TABLES = new Set([
  "vme_staff",
  "vme_management",
  "blue_collar_employees",
  "subcontractor_labour",
]);

function isHrStatusNoise(e: AuditEvent): boolean {
  if (e.reason?.startsWith("Auto-")) return true;
  if (e.table_name === "hr_reactivation_requests" && (e.action === "INSERT" || e.action === "DELETE")) {
    return true;
  }
  if (e.action !== "UPDATE" || !e.changes) return false;
  const keys = Object.keys(e.changes);
  if (HR_EMP_TABLES.has(e.table_name)) {
    return keys.length === 1 && keys[0] === "status";
  }
  if (e.table_name === "labour_billing_login") {
    return keys.length === 1 && keys[0] === "last_sign_in_at";
  }
  return false;
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
function AuditPage() {
  const { role, isLoading: roleLoading } = useRoleState();
  const canView = role === "Admin" || role === "Accounts";
  const isAdmin = role === "Admin";

  // 3-step drill-down + dedicated Full History view
  const [step, setStep] = useState<ViewStep>("crud");
  const [selectedCrud, setSelectedCrud] = useState<"ALL" | AuditAction>("ALL");

  // Table filters (used only in Step 3)
  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => ({
    from: startOfDay(subDays(new Date(), 1)),
    to: endOfDay(new Date()),
  }));
  const [moduleFilter, setModuleFilter] = useState("all");
  const [tableFilter, setTableFilter] = useState("all");
  const [actionFilter, setActionFilter] = useState("all");
  const [userFilter, setUserFilter] = useState("all");
  const [userSearch, setUserSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [recordFilter, setRecordFilter] = useState<RecordFilter | null>(null);
  const [pageSize, setPageSize] = useState("50");
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  useEffect(() => {
    const t = setTimeout(() => setSearch(cleanSearch(searchInput)), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [dateRange?.from, dateRange?.to, moduleFilter, tableFilter, actionFilter, userFilter, search, recordFilter, pageSize]);

  // ---- Lookups -------------------------------------------------------------
  const { data: auditTables = [] } = useQuery({
    queryKey: ["audit_tables"],
    enabled: canView,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("audit_tables")
        .select("table_name, module, display_name")
        .order("display_name");
      if (error) throw error;
      return (data || []) as AuditTable[];
    },
  });
  const tableName = useMemo(() => new Map(auditTables.map((t) => [t.table_name, t.display_name])), [auditTables]);

  // Master FK UUID -> Human Name lookups
  const { data: fkMaps } = useQuery({
    queryKey: ["audit_fk_lookups"],
    enabled: canView,
    staleTime: 60_000,
    queryFn: async () => {
      const safeSelect = async (table: string, cols: string) => {
        try {
          const { data } = await (supabase as any).from(table).select(cols).limit(500);
          return Array.isArray(data) ? data : [];
        } catch {
          return [];
        }
      };
      const [depts, projs, projMaster, banks, ledgers, years, vendors, staff, mgmt, blueCollar, subcon] = await Promise.all([
        safeSelect("departments", "id, department_name, name"),
        safeSelect("projects", "id, name, project_code"),
        safeSelect("project_master", "id, project_name, project_code"),
        safeSelect("bank_master", "id, bank_name, account_number"),
        safeSelect("ledger_accounts", "id, account_name, account_code"),
        safeSelect("fiscal_years", "id, year_name"),
        safeSelect("vendor_master", "id, vendor_name, vendor_code"),
        safeSelect("vme_staff", "emp_id, name"),
        safeSelect("vme_management", "emp_id, name"),
        safeSelect("blue_collar_employees", "emp_id, name"),
        safeSelect("subcontractor_labour", "employee_code, employee_name"),
      ]);
      const employees = new Map<string, string>();
      const addEmp = (rawCode: unknown, rawName: unknown) => {
        const code = String(rawCode || "").trim().toUpperCase();
        const name = String(rawName || "").trim();
        if (!code || !name) return;
        employees.set(code, name);
        if (/^\d+$/.test(code)) {
          employees.set(String(parseInt(code, 10)), name);
          employees.set(String(parseInt(code, 10)).padStart(5, "0"), name);
        }
      };
      [...staff, ...mgmt, ...blueCollar].forEach((r: any) => addEmp(r.emp_id, r.name));
      subcon.forEach((r: any) => addEmp(r.employee_code, r.employee_name));
      const toMap = (rows: any[], fmt: (r: any) => string) => {
        const m = new Map<string, string>();
        rows.forEach((r) => {
          if (r?.id) {
            const label = fmt(r).trim();
            if (label) m.set(String(r.id), label);
          }
        });
        return m;
      };
      const projectMap = toMap([...projs, ...projMaster], (r) =>
        [r.project_code, r.project_name || r.name].filter(Boolean).join(" · "),
      );
      return {
        department: toMap(depts, (r) => r.department_name || r.name || ""),
        project: projectMap,
        bank: toMap(banks, (r) => [r.bank_name, r.account_number ? String(r.account_number).slice(-4) : ""].filter(Boolean).join(" · ")),
        ledger: toMap(ledgers, (r) => [r.account_code, r.account_name].filter(Boolean).join(" · ")),
        year: toMap(years, (r) => r.year_name || ""),
        vendor: toMap(vendors, (r) => r.vendor_name || r.vendor_code || ""),
        employees,
      };
    },
  });

  const userDisplayLabel = (u: { user_name?: string | null; user_email?: string | null; user_roles?: string[] | null }) => {
    const baseName = u.user_name || "System / database";
    const email = (u.user_email || "").toLowerCase();
    const isEmployee =
      email.endsWith("@employee.precast.erp") ||
      (u.user_roles || []).includes("Employee") ||
      /^\d+$/.test(baseName.trim());
    if (isEmployee && fkMaps?.employees) {
      const codeFromEmail = email.endsWith("@employee.precast.erp") ? email.split("@")[0].toUpperCase() : "";
      const code = /^\d+$/.test(baseName.trim()) ? baseName.trim().toUpperCase() : codeFromEmail || baseName.trim().toUpperCase();
      const empName = fkMaps.employees.get(code);
      if (empName && !baseName.toLowerCase().includes(empName.toLowerCase())) {
        return `${code} - ${empName}`;
      }
    }
    return baseName;
  };

  const resolveFk: FkResolver = (key, v) => {
    if (!fkMaps || typeof v !== "string" || !isUuid(v)) return null;
    if (key === "department_id") return fkMaps.department.get(v) || null;
    if (key === "project_id") return fkMaps.project.get(v) || null;
    if (key === "bank_account_id") return fkMaps.bank.get(v) || null;
    if (key === "ledger_account_id" || key === "account_id") return fkMaps.ledger.get(v) || null;
    if (key === "year_id" || key === "fiscal_year_id") return fkMaps.year.get(v) || null;
    if (key === "vendor_id") return fkMaps.vendor.get(v) || null;
    return null;
  };

  // ---- Step 1: CRUD Operation KPI Counts -----------------------------------
  const { data: crudCounts, isLoading: loadingCrud } = useQuery({
    queryKey: ["audit_action_counts"],
    enabled: canView,
    staleTime: 15_000,
    queryFn: async () => {
      const { data: rpcData, error: rpcErr } = await (supabase as any).rpc("audit_action_counts");
      if (!rpcErr && Array.isArray(rpcData)) {
        const map = { INSERT: 0, UPDATE: 0, DELETE: 0, ALL: 0 };
        rpcData.forEach((r: any) => {
          const act = String(r.action) as AuditAction;
          const cnt = Number(r.total) || 0;
          if (act === "INSERT" || act === "UPDATE" || act === "DELETE") {
            map[act] = cnt;
            map.ALL += cnt;
          }
        });
        return map;
      }

      // Fallback exact head-count queries if RPC not yet deployed
      const countAction = async (act?: AuditAction) => {
        let q = (supabase as any).from("audit_events").select("id", { count: "exact", head: true });
        if (act) q = q.eq("action", act);
        const { count, error } = await q;
        if (error) throw error;
        return count ?? 0;
      };
      const [ins, upd, del] = await Promise.all([
        countAction("INSERT"),
        countAction("UPDATE"),
        countAction("DELETE"),
      ]);
      return { INSERT: ins, UPDATE: upd, DELETE: del, ALL: ins + upd + del };
    },
  });

  // ---- Step 2: User Account KPI Cards for Selected CRUD --------------------
  const { data: userCards = [], isLoading: loadingUsers } = useQuery({
    queryKey: ["audit_user_counts_by_action", selectedCrud],
    enabled: canView && (step === "crud" || step === "users" || step === "table"),
    staleTime: 15_000,
    queryFn: async () => {
      const { data: rpcData, error: rpcErr } = await (supabase as any).rpc("audit_user_counts_by_action", {
        p_action: selectedCrud,
      });
      if (!rpcErr && Array.isArray(rpcData)) {
        return rpcData.map((u: any) => ({
          user_key: String(u.user_key || "system"),
          user_id: u.user_id || null,
          user_name: u.user_name || "System / database",
          user_email: u.user_email || null,
          user_roles: Array.isArray(u.user_roles) ? u.user_roles : [],
          events: Number(u.events) || 0,
        })) as AuditUserCard[];
      }

      // Fallback via audit_event_users view
      const { data: viewData } = await (supabase as any)
        .from("audit_event_users")
        .select("user_id, user_name, events")
        .order("events", { ascending: false });
      return ((viewData || []) as any[]).map((u) => ({
        user_key: u.user_id || "system",
        user_id: u.user_id || null,
        user_name: u.user_name || "System / database",
        user_email: null,
        user_roles: [],
        events: Number(u.events) || 0,
      })) as AuditUserCard[];
    },
  });

  // ---- Step 1 Overview Analytics: 14-day Trend, Module Breakdown, Recent Critical ----
  type DailyTrendRow = { day: string; label: string; inserts: number; updates: number; deletes: number };
  const { data: dailyTrend = [] } = useQuery({
    queryKey: ["audit_daily_trend"],
    enabled: canView && step === "crud",
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("audit_daily_trend", { p_days: 14 });
      if (error || !Array.isArray(data)) return [] as DailyTrendRow[];
      return data.map((r: any) => ({
        day: String(r.day),
        label: format(new Date(`${r.day}T00:00:00`), "dd MMM"),
        inserts: Number(r.inserts) || 0,
        updates: Number(r.updates) || 0,
        deletes: Number(r.deletes) || 0,
      })) as DailyTrendRow[];
    },
  });

  type ModuleBreakdownRow = { module: string; total: number; inserts: number; updates: number; deletes: number };
  const { data: moduleBreakdown = [] } = useQuery({
    queryKey: ["audit_module_breakdown"],
    enabled: canView && step === "crud",
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("audit_module_breakdown");
      if (error || !Array.isArray(data)) return [] as ModuleBreakdownRow[];
      return data.map((r: any) => ({
        module: String(r.module),
        total: Number(r.total) || 0,
        inserts: Number(r.inserts) || 0,
        updates: Number(r.updates) || 0,
        deletes: Number(r.deletes) || 0,
      })) as ModuleBreakdownRow[];
    },
  });

  const { data: recentCritical = [] } = useQuery({
    queryKey: ["audit_recent_critical"],
    enabled: canView && step === "crud",
    staleTime: 20_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("audit_events")
        .select("*")
        .or("action.eq.DELETE,user_id.is.null")
        .order("occurred_at", { ascending: false })
        .limit(12);
      if (error || !Array.isArray(data)) return [] as AuditEvent[];
      return (data as AuditEvent[]).filter((e) => !isHrStatusNoise(e)).slice(0, 6);
    },
  });

  // ---- Step 3 & Step 4 (Full History): Filtered Audit Table ----------------
  const applyFilters = (q: any) => {
    if (step === "history" && recordFilter) {
      return q.eq("table_name", recordFilter.table).eq("record_id", recordFilter.id);
    }
    if (dateRange?.from) q = q.gte("occurred_at", startOfDay(dateRange.from).toISOString());
    if (dateRange?.to) q = q.lte("occurred_at", endOfDay(dateRange.to).toISOString());
    if (moduleFilter !== "all") q = q.eq("module", moduleFilter);
    if (tableFilter !== "all") q = q.eq("table_name", tableFilter);
    if (actionFilter !== "all") q = q.eq("action", actionFilter);
    if (userFilter === "system") q = q.is("user_id", null);
    else if (userFilter !== "all") q = q.eq("user_id", userFilter);
    if (search) {
      const s = `%${search}%`;
      q = q.or(`record_label.ilike.${s},user_name.ilike.${s},reason.ilike.${s},record_id.ilike.${s}`);
    }
    return q;
  };

  const isAllPageSize = pageSize === "all";
  const rowsPerPage = isAllPageSize ? 5000 : Number(pageSize);
  const filterKey = [
    step,
    dateRange?.from?.toISOString() ?? "",
    dateRange?.to?.toISOString() ?? "",
    moduleFilter,
    tableFilter,
    actionFilter,
    userFilter,
    search,
    recordFilter?.table ?? "",
    recordFilter?.id ?? "",
  ];

  const { data: result, isLoading, error } = useQuery({
    queryKey: ["audit_events", ...filterKey, page, pageSize],
    enabled: canView && (step === "table" || step === "history"),
    queryFn: async () => {
      const start = isAllPageSize ? 0 : (page - 1) * rowsPerPage;
      let q = (supabase as any).from("audit_events").select("*", { count: "exact" });
      q = applyFilters(q)
        .order("occurred_at", { ascending: false })
        .order("id", { ascending: false })
        .range(start, start + rowsPerPage - 1);
      const { data, error, count } = await q;
      if (error) throw error;
      return { rows: (data || []) as AuditEvent[], total: count ?? 0 };
    },
  });
  const rows = (result?.rows ?? []).filter((e) => !isHrStatusNoise(e));
  const total = result?.total ?? 0;
  const totalPages = isAllPageSize ? 1 : Math.max(1, Math.ceil(total / rowsPerPage));

  // ---- Navigation & Actions ------------------------------------------------
  const openCrudUsers = (crud: "ALL" | AuditAction) => {
    setSelectedCrud(crud);
    setActionFilter(crud === "ALL" ? "all" : crud);
    setUserFilter("all");
    setUserSearch("");
    setExpanded(new Set());
    setStep("users");
  };

  const openUserTable = (u: AuditUserCard) => {
    setUserFilter(u.user_id ? u.user_id : "system");
    setActionFilter(selectedCrud === "ALL" ? "all" : selectedCrud);
    setExpanded(new Set());
    setPage(1);
    setStep("table");
  };

  const openModuleTable = (mod: string) => {
    setSelectedCrud("ALL");
    setModuleFilter(mod);
    setTableFilter("all");
    setActionFilter("all");
    setUserFilter("all");
    setDateRange({
      from: startOfDay(subDays(new Date(), 29)),
      to: endOfDay(new Date()),
    });
    setExpanded(new Set());
    setPage(1);
    setStep("table");
  };

  const showHistory = (e: AuditEvent) => {
    if (!e.record_id) return;
    setRecordFilter({
      table: e.table_name,
      id: e.record_id,
      label: `${tableName.get(e.table_name) || e.table_name} · ${extractRecordLabel(e)}`,
    });
    setExpanded(new Set());
    setPage(1);
    setStep("history");
  };

  const toggle = (id: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const filtersActive =
    moduleFilter !== "all" ||
    tableFilter !== "all" ||
    actionFilter !== (selectedCrud === "ALL" ? "all" : selectedCrud) ||
    searchInput !== "";

  const resetFilters = () => {
    setDateRange({
      from: startOfDay(subDays(new Date(), 1)),
      to: endOfDay(new Date()),
    });
    setModuleFilter("all");
    setTableFilter("all");
    setActionFilter(selectedCrud === "ALL" ? "all" : selectedCrud);
    setSearchInput("");
    setSearch("");
  };

  const [exporting, setExporting] = useState(false);
  const handleExport = async () => {
    setExporting(true);
    try {
      let q = (supabase as any).from("audit_events").select("*");
      q = applyFilters(q).order("occurred_at", { ascending: false }).limit(5000);
      const { data, error } = await q;
      if (error) throw error;
      type Row = {
        time: string;
        user: string;
        role: string;
        module: string;
        type: string;
        record: string;
        action: string;
        field: string;
        before: string;
        after: string;
        reason: string;
      };
      const out: Row[] = [];
      for (const e of ((data || []) as AuditEvent[]).filter((ev) => !isHrStatusNoise(ev))) {
        const base = {
          time: format(new Date(e.occurred_at), "dd-MM-yyyy HH:mm:ss"),
          user: e.user_name || "",
          role: (e.user_roles || []).join(", "),
          module: e.module,
          type: tableName.get(e.table_name) || e.table_name,
          record: extractRecordLabel(e),
          action: ACTIONS[e.action]?.label || e.action,
          reason: e.reason || "",
        };
        if (e.action === "UPDATE" && e.changes) {
          for (const [k, c] of Object.entries(e.changes)) {
            out.push({
              ...base,
              field: fieldLabel(k, e.table_name),
              before: formatValue(c.old, k, resolveFk),
              after: formatValue(c.new, k, resolveFk),
            });
          }
        } else {
          out.push({
            ...base,
            field: "",
            before: e.action === "DELETE" ? "Record deleted" : "",
            after: e.action === "INSERT" ? "Record created" : "",
          });
        }
      }
      const fromLabel = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : "all";
      const toLabel = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : "all";
      exportRowsToExcel(
        out,
        [
          { header: "Time", key: "time" },
          { header: "User", key: "user" },
          { header: "Role", key: "role" },
          { header: "Module", key: "module" },
          { header: "Record type", key: "type" },
          { header: "Record", key: "record" },
          { header: "Action", key: "action" },
          { header: "Field", key: "field" },
          { header: "Before", key: "before" },
          { header: "After", key: "after" },
          { header: "Reason", key: "reason" },
        ],
        `audit_log_${fromLabel}_to_${toLabel}.xlsx`,
      );
      toast.success(`Exported ${(data || []).length} changes`);
    } catch (err: any) {
      toast.error(err.message || "Export failed");
    } finally {
      setExporting(false);
    }
  };

  // ---- Render helpers ------------------------------------------------------
  const summary = (e: AuditEvent) => {
    if (e.action === "INSERT") return <span className="text-muted-foreground">New record</span>;
    if (e.action === "DELETE") return <span className="text-muted-foreground">Record deleted</span>;
    const entries = Object.entries(e.changes || {});
    return (
      <span className="block min-w-0">
        {entries.slice(0, 2).map(([k, c]) => (
          <span key={k} className="block truncate">
            <span className="text-muted-foreground">{fieldLabel(k, e.table_name)}:</span>{" "}
            <span className="line-through decoration-muted-foreground/50 text-muted-foreground">{formatValue(c.old, k, resolveFk)}</span>
            {" → "}
            <span className="font-medium">{formatValue(c.new, k, resolveFk)}</span>
          </span>
        ))}
        {entries.length > 2 && (
          <span className="text-[10px] text-muted-foreground">
            +{entries.length - 2} more field{entries.length - 2 === 1 ? "" : "s"}
          </span>
        )}
      </span>
    );
  };

  const renderDetailValue = (v: unknown, key: string) => {
    const parsed = tryParseJson(v);
    if (Array.isArray(parsed) && parsed.length > 0 && parsed.some((x) => x && typeof x === "object")) {
      return (
        <ul className="space-y-0.5 list-disc list-inside">
          {parsed.slice(0, 10).map((item, idx) => (
            <li key={idx} className="text-foreground">
              {item && typeof item === "object"
                ? formatNestedObject(item as Record<string, unknown>, resolveFk)
                : formatValue(item, key, resolveFk)}
            </li>
          ))}
          {parsed.length > 10 && (
            <li className="text-muted-foreground list-none">+{parsed.length - 10} more items</li>
          )}
        </ul>
      );
    }
    return formatValue(v, key, resolveFk);
  };

  const details = (e: AuditEvent) => {
    if (e.action === "UPDATE") {
      const allChanges: Record<string, unknown> = {};
      for (const [k, c] of Object.entries(e.changes || {})) allChanges[k] = c.new ?? c.old;
      const entries = Object.entries(e.changes || {})
        .filter(([k, c]) => !shouldHideTechnicalField(k, c.new ?? c.old, allChanges, resolveFk))
        .sort(([a], [b]) => fieldLabel(a, e.table_name).localeCompare(fieldLabel(b, e.table_name)));
      return (
        <table className="w-full text-xs">
          <thead className="bg-muted/40 text-[10px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="py-1.5 px-3 text-left w-56">Field</th>
              <th className="py-1.5 px-3 text-left">Before</th>
              <th className="py-1.5 px-3 text-left">After</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {entries.map(([k, c]) => (
              <tr key={k}>
                <td className="py-1.5 px-3 font-medium align-top">{fieldLabel(k, e.table_name)}</td>
                <td className="py-1.5 px-3 text-rose-700 dark:text-rose-400 break-words align-top">{renderDetailValue(c.old, k)}</td>
                <td className="py-1.5 px-3 text-emerald-700 dark:text-emerald-400 break-words align-top">{renderDetailValue(c.new, k)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }
    const rowObj = e.row_data || {};
    const entries = Object.entries(rowObj)
      .filter(([k, v]) => v !== null && v !== "" && v !== undefined && !shouldHideTechnicalField(k, v, rowObj, resolveFk))
      .sort(([a], [b]) => fieldLabel(a, e.table_name).localeCompare(fieldLabel(b, e.table_name)));
    return (
      <div className="p-3">
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">
          {e.action === "DELETE" ? "Values of the deleted record" : "Values when created"}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1.5">
          {entries.map(([k, v]) => (
            <div key={k} className="flex gap-2 text-xs min-w-0">
              <span className="text-muted-foreground shrink-0">{fieldLabel(k, e.table_name)}:</span>
              <span className="font-medium break-words min-w-0">{renderDetailValue(v, k)}</span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // ---- Access --------------------------------------------------------------
  if (roleLoading) {
    return <div className="p-12 text-center text-xs text-muted-foreground">Loading…</div>;
  }
  if (!canView) {
    return (
      <div className="p-12 text-center space-y-3 max-w-md mx-auto">
        <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center mx-auto">
          <Lock className="h-5 w-5 text-muted-foreground" />
        </div>
        <div className="font-semibold text-sm text-foreground">Audit log access</div>
        <p className="text-xs text-muted-foreground">Only Admin and Accounts users can view the audit log.</p>
      </div>
    );
  }

  const visibleModules = MODULES.filter((m) => isAdmin || !m.adminOnly);
  const visibleTables = auditTables.filter(
    (t) => (moduleFilter === "all" || t.module === moduleFilter) && (isAdmin || t.module !== "payroll"),
  );
  const selectedUserObj = userCards.find((u) => (u.user_id ? u.user_id === userFilter : userFilter === "system"));

  return (
    <div className="p-2 w-full space-y-2">
      {/* ================= STEP 1: ENTERPRISE AUDIT OVERVIEW (NO FILTERS) ================= */}
      {step === "crud" && (() => {
        const totalOps = crudCounts?.ALL || 0;
        const maxModuleTotal = moduleBreakdown[0]?.total || 1;
        const moduleLabelMap = new Map(MODULES.map((m) => [m.value, m.label]));

        return (
          <div className="space-y-2 lg:h-[calc(100vh-72px)] lg:flex lg:flex-col lg:gap-2 lg:space-y-0">
            {/* Row 1: 4 Interactive CRUD KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 shrink-0">
              {[
                {
                  key: "ALL" as const,
                  label: "All Operations",
                  count: crudCounts?.ALL,
                  tone: "border-l-primary hover:border-primary/60",
                  iconCls: "bg-primary/10 text-primary",
                  Icon: Layers,
                },
                {
                  key: "INSERT" as const,
                  label: "Created",
                  count: crudCounts?.INSERT,
                  tone: "border-l-emerald-500 hover:border-emerald-500/60",
                  iconCls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                  Icon: PlusCircle,
                },
                {
                  key: "UPDATE" as const,
                  label: "Edited",
                  count: crudCounts?.UPDATE,
                  tone: "border-l-amber-500 hover:border-amber-500/60",
                  iconCls: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
                  Icon: PencilLine,
                },
                {
                  key: "DELETE" as const,
                  label: "Deleted",
                  count: crudCounts?.DELETE,
                  tone: "border-l-rose-500 hover:border-rose-500/60",
                  iconCls: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
                  Icon: Trash2,
                },
              ].map((card) => {
                const pct =
                  card.key === "ALL"
                    ? "100% of logged events"
                    : totalOps > 0 && card.count !== undefined
                      ? `${Math.round((card.count / totalOps) * 100)}% of total`
                      : "Click to inspect users";
                return (
                  <button
                    key={card.key}
                    type="button"
                    onClick={() => openCrudUsers(card.key)}
                    className={`group text-left bg-card border border-border border-l-4 ${card.tone} rounded-lg px-3.5 py-2.5 shadow-xs transition-all hover:shadow-sm cursor-pointer flex items-center justify-between gap-2.5`}
                  >
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {card.label}
                      </div>
                      <div className="mt-0.5 text-xl font-bold text-foreground font-mono leading-tight">
                        {loadingCrud || card.count === undefined ? "…" : card.count.toLocaleString("en-IN")}
                      </div>
                      <div className="mt-0.5 text-[10px] text-muted-foreground flex items-center gap-1">
                        <span>{pct}</span>
                        <ArrowUpRight className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                      </div>
                    </div>
                    <div className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${card.iconCls}`}>
                      <card.Icon className="h-4 w-4" />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Row 2: 14-Day Activity Trend + ERP Module Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 lg:flex-1 lg:min-h-0">
              <div className="lg:col-span-7 bg-card border border-border rounded-lg p-3 shadow-xs flex flex-col min-h-0">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div>
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-foreground flex items-center gap-1.5">
                      <Activity className="h-3.5 w-3.5 text-primary" /> 14-Day Audit Activity Trend
                    </h2>
                    <p className="text-[10px] text-muted-foreground">
                      Daily Created, Edited &amp; Deleted volume across all ERP modules
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-xs bg-emerald-500" /> Created</span>
                    <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-xs bg-amber-500" /> Edited</span>
                    <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-xs bg-rose-500" /> Deleted</span>
                  </div>
                </div>
                <div className="h-40 lg:h-auto lg:flex-1 lg:min-h-0 w-full">
                  {dailyTrend.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                      No activity trend data available yet.
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={dailyTrend} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                        <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} allowDecimals={false} />
                        <Tooltip
                          contentStyle={{
                            fontSize: "11px",
                            borderRadius: "8px",
                            border: "1px solid hsl(var(--border))",
                            backgroundColor: "hsl(var(--card))",
                          }}
                        />
                        <Bar dataKey="inserts" name="Created" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                        <Bar dataKey="updates" name="Edited" stackId="a" fill="#f59e0b" radius={[0, 0, 0, 0]} />
                        <Bar dataKey="deletes" name="Deleted" stackId="a" fill="#f43f5e" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 bg-card border border-border rounded-lg p-3 shadow-xs flex flex-col min-h-0">
                <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
                  <div>
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-foreground">
                      Activity by ERP Module
                    </h2>
                    <p className="text-[10px] text-muted-foreground">
                      Click any module to inspect its audit records
                    </p>
                  </div>
                  <span className="text-[10px] font-mono text-muted-foreground">
                    {moduleBreakdown.length} active
                  </span>
                </div>
                <div className="space-y-1 max-h-40 lg:max-h-none lg:flex-1 lg:min-h-0 overflow-y-auto pr-1">
                  {moduleBreakdown.length === 0 ? (
                    <div className="py-10 text-center text-xs text-muted-foreground">
                      No module activity recorded yet.
                    </div>
                  ) : (
                    moduleBreakdown.map((m) => {
                      const pct = Math.max(4, Math.round((m.total / maxModuleTotal) * 100));
                      const label = moduleLabelMap.get(m.module) || m.module.replace(/_/g, " ");
                      return (
                        <button
                          key={m.module}
                          type="button"
                          onClick={() => openModuleTable(m.module)}
                          className="w-full text-left group rounded-md px-2 py-1.5 hover:bg-muted/50 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-medium text-foreground capitalize group-hover:text-primary transition-colors">
                              {label}
                            </span>
                            <div className="flex items-center gap-2 font-mono text-[11px]">
                              {m.deletes > 0 && (
                                <span className="text-rose-600 dark:text-rose-400">
                                  {m.deletes} del
                                </span>
                              )}
                              <span className="font-semibold text-foreground">{m.total.toLocaleString("en-IN")}</span>
                            </div>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full rounded-full bg-primary/80 group-hover:bg-primary transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Row 3: Recent Critical / Deletion Feed + Top Active Users */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 lg:flex-1 lg:min-h-0">
              <div className="lg:col-span-7 bg-card border border-border rounded-lg p-3 shadow-xs flex flex-col min-h-0">
                <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
                  <div>
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-foreground flex items-center gap-1.5">
                      <ShieldAlert className="h-3.5 w-3.5 text-rose-500" /> Recent Deletions &amp; System Changes
                    </h2>
                    <p className="text-[10px] text-muted-foreground">
                      High-priority removals and direct database events requiring oversight
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCrudUsers("DELETE")}
                    className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                  >
                    View all deletions →
                  </button>
                </div>
                {recentCritical.length === 0 ? (
                  <div className="py-6 text-center text-xs text-muted-foreground">
                    No deletions or system-level events recorded.
                  </div>
                ) : (
                  <div className="divide-y divide-border lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
                    {recentCritical.slice(0, 6).map((ev) => {
                      const a = ACTIONS[ev.action];
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => (ev.record_id ? showHistory(ev) : openCrudUsers(ev.action))}
                          className="w-full text-left py-1.5 px-1 hover:bg-muted/40 rounded transition-colors flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="min-w-0 flex items-center gap-2.5">
                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${a?.cls || ""}`}>
                              {a && <a.Icon className="h-3 w-3" />} {a?.label || ev.action}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-foreground truncate">
                                {extractRecordLabel(ev)}
                              </div>
                              <div className="text-[10px] text-muted-foreground truncate">
                                {tableName.get(ev.table_name) || ev.table_name} · {ev.user_name || "System / database"}
                              </div>
                            </div>
                          </div>
                          <div className="text-[10px] font-mono text-muted-foreground whitespace-nowrap shrink-0">
                            {format(new Date(ev.occurred_at), "dd MMM, hh:mm a")}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 bg-card border border-border rounded-lg p-3 shadow-xs flex flex-col min-h-0">
                <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
                  <div>
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-foreground">
                      Top Active Actors
                    </h2>
                    <p className="text-[10px] text-muted-foreground">
                      Click a user to open their audit trail
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCrudUsers("ALL")}
                    className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                  >
                    All {userCards.length} users →
                  </button>
                </div>
                {userCards.length === 0 ? (
                  <div className="py-6 text-center text-xs text-muted-foreground">No user activity yet.</div>
                ) : (
                  <div className="divide-y divide-border lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
                    {userCards.slice(0, 6).map((u) => {
                      const initials = (u.user_name || "SY").slice(0, 2).toUpperCase();
                      return (
                        <button
                          key={u.user_key}
                          type="button"
                          onClick={() => openUserTable(u)}
                          className="w-full text-left flex items-center justify-between gap-2.5 py-1.5 px-1 hover:bg-muted/50 rounded transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="h-6 w-6 rounded-full bg-primary/10 text-primary text-[10px] font-bold flex items-center justify-center shrink-0">
                              {initials}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-foreground truncate">
                                {userDisplayLabel(u)}
                              </div>
                              <div className="text-[10px] text-muted-foreground truncate">
                                {(u.user_roles || []).join(", ") || u.user_email || "System"}
                              </div>
                            </div>
                          </div>
                          <span className="text-xs font-bold font-mono text-foreground shrink-0">
                            {u.events.toLocaleString("en-IN")}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ================= STEP 2: USER ACCOUNTS KPI CARDS ================= */}
      {step === "users" && (() => {
        const q = userSearch.trim().toLowerCase();
        const filteredUserCards = !q
          ? userCards
          : userCards.filter((u) => {
            const label = userDisplayLabel(u).toLowerCase();
            const email = (u.user_email || "").toLowerCase();
            const roles = (u.user_roles || []).join(", ").toLowerCase();
            return label.includes(q) || email.includes(q) || roles.includes(q);
          });
        return (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-card border border-border rounded-lg px-3 py-2">
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setStep("crud")}>
                  <ArrowLeft className="h-3.5 w-3.5" /> Back
                </Button>
                <span className="text-xs font-semibold text-foreground">
                  {selectedCrud === "ALL" ? "All Operations" : ACTIONS[selectedCrud].label} — Select User
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative w-56 sm:w-64">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search user, role, email…"
                  className="h-7 pl-8 pr-7 text-xs bg-background"
                />
                {userSearch && (
                  <button
                    type="button"
                    onClick={() => setUserSearch("")}
                    aria-label="Clear user search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <span className="text-xs text-muted-foreground font-mono">{filteredUserCards.length} users</span>
            </div>
          </div>

            {
          loadingUsers ? (
            <div className="p-12 text-center text-xs text-muted-foreground">Loading users…</div>
          ) : filteredUserCards.length === 0 ? (
            <div className="p-12 text-center text-xs text-muted-foreground bg-card border border-border rounded-lg">
              No user activity recorded for this operation yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
              {filteredUserCards.map((u) => (
                <button
                  key={u.user_key}
                  type="button"
                  onClick={() => openUserTable(u)}
                  className="text-left bg-card border border-border border-l-4 border-l-primary rounded-lg p-3.5 shadow-xs hover:shadow-sm hover:border-primary/60 transition-all cursor-pointer flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-foreground truncate">
                      {userDisplayLabel(u)}
                    </div>
                    <div className="text-[11px] text-muted-foreground truncate mt-0.5">
                      {(u.user_roles || []).join(", ") || u.user_email || "System"}
                    </div>
                    <div className="mt-2 text-lg font-bold font-mono text-foreground">
                      {u.events.toLocaleString("en-IN")}
                    </div>
                  </div>
                  <div className="h-9 w-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <UsersIcon className="h-4 w-4" />
                  </div>
                </button>
              ))}
            </div>
          )
        }
          </div>
  );
}) ()}

{/* ================= STEP 3 (TABLE) & STEP 4 (FULL HISTORY) ================= */ }
{
  (step === "table" || step === "history") && (
    <div className="space-y-2.5">
      {/* Navigation & Export Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-card border border-border rounded-lg px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          {step === "history" ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs gap-1 shrink-0"
                onClick={() => {
                  setRecordFilter(null);
                  setExpanded(new Set());
                  setStep("table");
                }}
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </Button>
              <span className="text-xs font-medium text-foreground truncate">
                Full history: <b>{recordFilter?.label}</b>
              </span>
            </>
          ) : (
            <>
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1 shrink-0" onClick={() => setStep("users")}>
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </Button>
              <span className="text-xs font-semibold text-foreground truncate">
                {selectedCrud === "ALL" ? "All Operations" : ACTIONS[selectedCrud].label}
                {selectedUserObj ? ` · ${selectedUserObj.user_name}` : ""}
              </span>
            </>
          )}
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs gap-1.5 shrink-0"
          onClick={handleExport}
          disabled={exporting || total === 0}
        >
          <Download className="h-3.5 w-3.5" /> {exporting ? "Exporting…" : "Export"}
        </Button>
      </div>

      {/* Filter Section (Step 3 only) */}
      {step === "table" && (
        <div className="bg-card border border-border rounded-lg p-2.5 shadow-xs flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-60">
            <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search record, user, reason…"
              className="h-8 pl-8 text-xs bg-background"
            />
          </div>

          <DateRangePicker date={dateRange} setDate={setDateRange} className="w-full sm:w-auto" />

          <Select value={moduleFilter} onValueChange={(v) => { setModuleFilter(v); setTableFilter("all"); }}>
            <SelectTrigger className="h-8 w-full sm:w-40 text-xs bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-xs">All modules</SelectItem>
              {visibleModules.map((m) => (
                <SelectItem key={m.value} value={m.value} className="text-xs">{m.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={actionFilter} onValueChange={setActionFilter}>
            <SelectTrigger className="h-8 w-full sm:w-32 text-xs bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-xs">All actions</SelectItem>
              <SelectItem value="INSERT" className="text-xs">Created</SelectItem>
              <SelectItem value="UPDATE" className="text-xs">Edited</SelectItem>
              <SelectItem value="DELETE" className="text-xs">Deleted</SelectItem>
            </SelectContent>
          </Select>

          <Select value={userFilter} onValueChange={setUserFilter}>
            <SelectTrigger className="h-8 w-full sm:w-44 text-xs bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-xs">All users</SelectItem>
              {userCards.filter((u) => u.user_id).map((u) => (
                <SelectItem key={u.user_id!} value={u.user_id!} className="text-xs">
                  {userDisplayLabel(u)}
                </SelectItem>
              ))}
              {userCards.some((u) => !u.user_id) && (
                <SelectItem value="system" className="text-xs">System / database</SelectItem>
              )}
            </SelectContent>
          </Select>

          {filtersActive && (
            <Button size="sm" variant="ghost" onClick={resetFilters} className="h-8 text-xs gap-1">
              <RotateCcw className="h-3 w-3" /> Reset
            </Button>
          )}
        </div>
      )}

      {/* Scrollable Table Section */}
      <div className="border border-border rounded-lg bg-card overflow-hidden shadow-xs">
        {isLoading ? (
          <div className="p-12 text-center text-muted-foreground text-xs">Loading audit log…</div>
        ) : error ? (
          <div className="p-12 text-center text-xs text-rose-600">
            Could not load the audit log: {(error as any).message}
          </div>
        ) : rows.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary mx-auto">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div className="font-semibold text-sm text-foreground">No changes found</div>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              {filtersActive ? "Nothing matches these filters." : "No audit entries found for this selection."}
            </p>
            {filtersActive && step === "table" && (
              <Button size="sm" variant="outline" onClick={resetFilters} className="gap-1.5 text-xs">
                <RotateCcw className="h-3.5 w-3.5" /> Reset filters
              </Button>
            )}
          </div>
        ) : (
          <div className={`overflow-auto ${step === "history" ? "max-h-[calc(100vh-185px)]" : "max-h-[calc(100vh-250px)]"}`}>
            <table className="w-full text-xs text-left border-collapse">
              <thead className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 border-b border-border text-black dark:text-white font-bold uppercase tracking-wider text-[11px] whitespace-nowrap shadow-[0_1px_0_0_hsl(var(--border))]">
                <tr>
                  <th className="py-2.5 px-2 w-8 bg-slate-100 dark:bg-slate-800"></th>
                  <th className="py-2.5 px-3 bg-slate-100 dark:bg-slate-800">When</th>
                  <th className="py-2.5 px-3 bg-slate-100 dark:bg-slate-800">User</th>
                  <th className="py-2.5 px-3 bg-slate-100 dark:bg-slate-800">Action</th>
                  <th className="py-2.5 px-3 bg-slate-100 dark:bg-slate-800">Record</th>
                  <th className="py-2.5 px-3 bg-slate-100 dark:bg-slate-800">What changed</th>
                  <th className="py-2.5 px-3 bg-slate-100 dark:bg-slate-800">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-foreground">
                {rows.map((e) => {
                  const open = expanded.has(e.id);
                  const a = ACTIONS[e.action];
                  return (
                    <Fragment key={e.id}>
                      <tr
                        onClick={() => toggle(e.id)}
                        className={`cursor-pointer transition-colors ${open ? "bg-muted/30" : "hover:bg-muted/30"}`}
                      >
                        <td className="py-2 px-2 text-center text-muted-foreground">
                          {open ? <ChevronDown className="h-3.5 w-3.5 inline" /> : <ChevronRight className="h-3.5 w-3.5 inline" />}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <div className="font-mono">{format(new Date(e.occurred_at), "dd MMM yyyy")}</div>
                          <div className="text-[10px] text-muted-foreground font-mono">
                            {format(new Date(e.occurred_at), "hh:mm:ss a")}
                          </div>
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <div className="font-medium">{e.user_name || "Unknown user"}</div>
                          <div className="text-[10px] text-muted-foreground">
                            {(e.user_roles || []).join(", ") || (e.user_id ? "" : "No login")}
                          </div>
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${a?.cls || ""}`}>
                              {a && <a.Icon className="h-3 w-3" />} {a?.label || e.action}
                            </span>
                            {(e.reason?.startsWith("Auto-") || (e.table_name === "hr_reactivation_requests" && (e.action === "INSERT" || e.action === "DELETE"))) && (
                              <span
                                title="Automatically triggered by system sync"
                                className="inline-flex items-center px-1.5 py-0.5 rounded border border-sky-300/60 bg-sky-500/10 text-sky-700 dark:text-sky-300 text-[10px] font-semibold"
                              >
                                Auto
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3 max-w-[260px]">
                          <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                            {tableName.get(e.table_name) || e.table_name} · {e.module}
                          </div>
                          <div className="font-medium truncate">{extractRecordLabel(e)}</div>
                        </td>
                        <td className="py-2 px-3 max-w-[360px]">{summary(e)}</td>
                        <td className="py-2 px-3 max-w-[200px]">
                          <span className="line-clamp-2 text-muted-foreground">
                            {e.reason || (e.table_name === "hr_reactivation_requests" && e.action === "INSERT"
                              ? "Auto-detected (HR Attendance Sync)"
                              : e.table_name === "hr_reactivation_requests" && e.action === "DELETE"
                                ? "Auto-cleanup (HR Reactivation Sync)"
                                : "—")}
                          </span>
                        </td>
                      </tr>
                      {open && (
                        <tr className="bg-muted/20">
                          <td></td>
                          <td colSpan={6} className="py-3 pr-4">
                            <div className="rounded-md border border-border bg-background overflow-hidden">
                              {details(e)}
                              <div className="px-3 py-2 border-t border-border flex flex-wrap items-center gap-x-6 gap-y-1 text-[11px] text-muted-foreground">
                                <span>
                                  <b className="text-foreground">When:</b> {format(new Date(e.occurred_at), "dd MMM yyyy, hh:mm:ss a")}
                                </span>
                                {e.user_email && (
                                  <span>
                                    <b className="text-foreground">Login:</b> {e.user_email}
                                  </span>
                                )}
                                {e.reason && (
                                  <span>
                                    <b className="text-foreground">Reason:</b> {e.reason}
                                  </span>
                                )}
                                {e.record_id && step !== "history" && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-[11px] gap-1 ml-auto"
                                    onClick={(ev: { stopPropagation: () => void }) => {
                                      ev.stopPropagation();
                                      showHistory(e);
                                    }}
                                  >
                                    <History className="h-3.5 w-3.5" /> Full history of this record
                                  </Button>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {total > 0 && (
          <div className="px-3.5 py-2 border-t border-border bg-card flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <span className="text-[11px]">Rows per page:</span>
              <Select value={pageSize} onValueChange={setPageSize}>
                <SelectTrigger className="h-7 w-20 text-xs bg-background"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["25", "50", "100", "200"].map((v) => (
                    <SelectItem key={v} value={v} className="text-xs">{v}</SelectItem>
                  ))}
                  <SelectItem value="all" className="text-xs">All</SelectItem>
                </SelectContent>
              </Select>
              <span className="text-[11px]">
                {isAllPageSize
                  ? `1–${total.toLocaleString("en-IN")} of ${total.toLocaleString("en-IN")}`
                  : `${(page - 1) * rowsPerPage + 1}–${Math.min(page * rowsPerPage, total)} of ${total.toLocaleString("en-IN")}`}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="h-7 px-2 text-xs">
                <ChevronLeft className="h-3.5 w-3.5 mr-1" /> Previous
              </Button>
              <span className="px-2 font-mono text-[11px] font-medium text-foreground">
                Page {page} of {totalPages}
              </span>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="h-7 px-2 text-xs">
                Next <ChevronRight className="h-3.5 w-3.5 ml-1" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
    </div >
  );
}
