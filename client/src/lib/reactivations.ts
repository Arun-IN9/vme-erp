import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { setEmployeeStatus, getEmployeeEffectiveStatus } from "./hr-status";
import { clearInactivityCache, updateInactivityRecord, parsePunchTime } from "./attendance-inactivity";
import {
  invalidateDatabaseEmployeesCache,
  getCanonicalEmpCode,
  getDatabaseEmployee,
  getCachedDbEmployeesMap,
  resolveEmployeeCategory,
} from "./db-employees";
import { toast } from "sonner";
import { format, differenceInDays, startOfDay } from "date-fns";

export interface ReactivationRequest {
  id: string;
  emp_code: string;
  emp_name: string;
  category: "Staff" | "Blue Collar" | "Others" | "Subcontractor" | "Missing";
  contractor_name?: string;
  department?: string;
  designation?: string;
  days_inactive: number;
  last_punch_date: string | null;
  rejoined_punch_time: string;
  rejoined_punch_device?: string;
  snapshot_url?: string;
  punch_source?: "biometric" | "face_kiosk" | "manual";
  status: "pending" | "approved" | "rejected";
  approved_by?: string;
  approved_at?: string;
  rejected_by?: string;
  rejected_at?: string;
  rejection_reason?: string;
  notes?: string;
  created_at: string;
  updated_at: string;
}

const STORAGE_KEY = "vme_hr_reactivation_requests_v4";
const EVENT_NAME = "vme_reactivations_updated";

function isValidUuid(val?: string): boolean {
  return Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));
}

let inMemoryReactivations: ReactivationRequest[] = [];

function loadStoredRequests(): ReactivationRequest[] {
  return inMemoryReactivations;
}

function saveStoredRequests(list: ReactivationRequest[]) {
  inMemoryReactivations = list;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  }
}

/**
 * Normalizes a client item into exact DB schema columns for hr_reactivation_requests
 */
function toDbPayload(item: Partial<ReactivationRequest>) {
  const dbMap = getCachedDbEmployeesMap();
  const canonicalCode = getCanonicalEmpCode(item.emp_code, dbMap);
  const dbEmp = getDatabaseEmployee(dbMap, canonicalCode);
  const resolvedCategory = resolveEmployeeCategory(canonicalCode, dbEmp, item.category, item.contractor_name);
  const resolvedName = (dbEmp?.name && dbEmp.name !== canonicalCode) ? dbEmp.name : String(item.emp_name || canonicalCode || "Worker").trim();
  const resolvedContractor = (dbEmp?.contractor && dbEmp.contractor !== "—") ? dbEmp.contractor : (item.contractor_name || "—");
  const resolvedDept = (dbEmp?.department && dbEmp.department !== "—") ? dbEmp.department : (item.department || "—");
  const resolvedDesig = (dbEmp?.designation && dbEmp.designation !== "—") ? dbEmp.designation : (item.designation || "—");
  const nowIso = new Date().toISOString();

  const payload: any = {
    emp_code: canonicalCode,
    emp_name: resolvedName,
    category: resolvedCategory,
    contractor_name: resolvedContractor,
    department: resolvedDept,
    designation: resolvedDesig,
    days_inactive: typeof item.days_inactive === "number" ? item.days_inactive : 10,
    last_punch_date: item.last_punch_date || null,
    rejoined_punch_time: item.rejoined_punch_time || nowIso,
    rejoined_punch_device: item.rejoined_punch_device || "Biometric",
    status: item.status || "pending",
    approved_by: item.approved_by || null,
    approved_at: item.approved_at || null,
    rejected_by: item.rejected_by || null,
    rejected_at: item.rejected_at || null,
    rejection_reason: item.rejection_reason || null,
    notes: item.notes || null,
    created_at: item.created_at || nowIso,
    updated_at: nowIso,
  };

  return payload;
}

/**
 * Fetches all reactivation requests from Supabase hr_reactivation_requests table with resilient synchronization,
 * canonical employee code formatting, duplicate removal, and proper category resolution.
 */
export async function fetchReactivationRequests(): Promise<ReactivationRequest[]> {
  const localList = loadStoredRequests();
  const dbMap = getCachedDbEmployeesMap();

  try {
    const { data, error } = await (supabase as any)
      .from("hr_reactivation_requests")
      .select("*")
      .order("created_at", { ascending: false });

    if (!error && Array.isArray(data)) {
      const mergedMap = new Map<string, ReactivationRequest>();
      const existingDbCodes = new Set<string>();
      const unpaddedCodesToDelete: string[] = [];
      const bogusIdsToDelete: string[] = [];
      const recordsToUpdateInDb: any[] = [];

      // 1. Add Supabase database rows first with canonicalization & category resolution
      data.forEach((item: any) => {
        if (item && item.emp_code) {
          const isManual = Boolean(item.notes && item.notes.toLowerCase().includes("manually"));
          const daysInact = typeof item.days_inactive === "number" ? item.days_inactive : 10;

          // If record has days_inactive < 10 and was NOT manually deactivated by HR, mark for deletion from DB
          if (!isManual && daysInact < 10) {
            if (item.id) bogusIdsToDelete.push(item.id);
            return;
          }

          const rawCode = String(item.emp_code).trim().toUpperCase();
          const canonicalCode = getCanonicalEmpCode(rawCode, dbMap);
          const dbEmp = getDatabaseEmployee(dbMap, canonicalCode);
          const resolvedCategory = resolveEmployeeCategory(canonicalCode, dbEmp, item.category, item.contractor_name);
          const resolvedName = (dbEmp?.name && dbEmp.name !== canonicalCode) ? dbEmp.name : (item.emp_name || canonicalCode);
          const resolvedContractor = (dbEmp?.contractor && dbEmp.contractor !== "—") ? dbEmp.contractor : (item.contractor_name || "—");
          const resolvedDept = (dbEmp?.department && dbEmp.department !== "—") ? dbEmp.department : (item.department || "—");
          const resolvedDesig = (dbEmp?.designation && dbEmp.designation !== "—") ? dbEmp.designation : (item.designation || "—");

          // Auto-cleanup false positives: registered Active staff or active employees who were erroneously tagged
          const isStaffEmployee = dbEmp?.status === "Active" && (
            resolvedCategory === "Staff" || 
            dbEmp?.sourceTable === "vme_staff" || 
            dbEmp?.sourceTable === "vme_management" ||
            Boolean(dbEmp?.isStaff)
          );
          if (!isManual && item.status === "pending" && isStaffEmployee) {
            if (item.id) bogusIdsToDelete.push(item.id);
            return;
          }

          // Auto-cleanup the historical Oct 14 artifact for any active employee
          if (!isManual && item.status === "pending" && item.last_punch_date === "2026-10-14" && daysInact === 14 && dbEmp?.status === "Active") {
            if (item.id) bogusIdsToDelete.push(item.id);
            return;
          }

          // Option B: Auto-cleanup stale abandoned requests older than 21 days where worker never returned
          // (e.g. September subcontractor punches that have been abandoned for >3 weeks without gate activity)
          if (!isManual && item.status === "pending") {
            const rawPunchDate = item.rejoined_punch_time ? parsePunchTime(item.rejoined_punch_time) : null;
            const refDate = rawPunchDate || (item.created_at ? new Date(item.created_at) : null);
            if (refDate && !isNaN(refDate.getTime())) {
              const daysOld = differenceInDays(startOfDay(new Date()), startOfDay(refDate));
              if (daysOld > 21) {
                if (item.id) bogusIdsToDelete.push(item.id);
                return;
              }
            }
          }

          // Detect unpadded duplicate row in DB to clean up (e.g. "622" when canonical is "00622")
          if (rawCode !== canonicalCode) {
            unpaddedCodesToDelete.push(rawCode);
          }

          existingDbCodes.add(canonicalCode);

          // Preserve any local client-side metadata (like snapshot_url) if matching
          const localMatch = localList.find((l) => getCanonicalEmpCode(l.emp_code, dbMap) === canonicalCode);

          const normalizedItem: ReactivationRequest = {
            ...item,
            id: item.id || localMatch?.id || `react_${Date.now()}`,
            emp_code: canonicalCode,
            emp_name: resolvedName,
            category: resolvedCategory,
            contractor_name: resolvedContractor,
            department: resolvedDept,
            designation: resolvedDesig,
            snapshot_url: localMatch?.snapshot_url,
            punch_source: localMatch?.punch_source || "biometric",
          };

          const existing = mergedMap.get(canonicalCode);
          if (!existing) {
            mergedMap.set(canonicalCode, normalizedItem);
          } else {
            // If duplicate row exists (e.g. unpadded 622 vs 00622), keep the approved one or newer one
            if (normalizedItem.status === "approved" || (!existing.approved_at && normalizedItem.status !== "rejected")) {
              mergedMap.set(canonicalCode, {
                ...normalizedItem,
                id: isValidUuid(existing.id) ? existing.id : normalizedItem.id,
              });
            }
          }

          // If DB category was wrong, queue DB update
          if (item.category !== resolvedCategory || item.emp_code !== canonicalCode) {
            recordsToUpdateInDb.push(toDbPayload(normalizedItem));
          }
        }
      });

      // Background DB cleanups & syncs
      (async () => {
        try {
          if (unpaddedCodesToDelete.length > 0) {
            await (supabase as any)
              .from("hr_reactivation_requests")
              .delete()
              .in("emp_code", unpaddedCodesToDelete);
          }
          if (bogusIdsToDelete.length > 0) {
            await (supabase as any)
              .from("hr_reactivation_requests")
              .delete()
              .in("id", bogusIdsToDelete);
          }
          const toUpsert = [...recordsToUpdateInDb];
          if (toUpsert.length > 0) {
            await (supabase as any)
              .from("hr_reactivation_requests")
              .upsert(toUpsert, { onConflict: "emp_code" });
          }
        } catch (e) {
          console.warn("Background sync/cleanup of reactivations in Supabase:", e);
        }
      })();

      const mergedList = Array.from(mergedMap.values()).sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
      saveStoredRequests(mergedList);
      return mergedList;
    }
  } catch (err) {
    console.warn("hr_reactivation_requests Supabase query failed, using local storage:", err);
  }
  return localList;
}

/**
 * Registers or updates a pending reactivation when an inactive worker punches attendance.
 */
export async function registerReactivationEvent(params: {
  empCode: string;
  empName: string;
  category: "Staff" | "Blue Collar" | "Others" | "Subcontractor";
  contractorName?: string;
  department?: string;
  designation?: string;
  daysInactive: number;
  lastPunchDate: string | null;
  rejoinedPunchTime: string;
  device?: string;
  snapshotUrl?: string;
  punchSource?: "biometric" | "face_kiosk" | "manual";
}): Promise<ReactivationRequest> {
  const dbMap = getCachedDbEmployeesMap();
  const canonicalCode = getCanonicalEmpCode(params.empCode, dbMap);
  const dbEmp = getDatabaseEmployee(dbMap, canonicalCode);
  const resolvedCategory = resolveEmployeeCategory(canonicalCode, dbEmp, params.category, params.contractorName);
  const resolvedName = (dbEmp?.name && dbEmp.name !== canonicalCode) ? dbEmp.name : (params.empName || canonicalCode);
  const resolvedContractor = (dbEmp?.contractor && dbEmp.contractor !== "—") ? dbEmp.contractor : (params.contractorName || "—");
  const resolvedDept = (dbEmp?.department && dbEmp.department !== "—") ? dbEmp.department : (params.department || "—");
  const resolvedDesig = (dbEmp?.designation && dbEmp.designation !== "—") ? dbEmp.designation : (params.designation || "—");

  const cleanCode = String(params.empCode).trim().toUpperCase();
  const unpaddedCode = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
  const paddedCode = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;
  const existingList = loadStoredRequests();

  // 1. Check if employee is already explicitly Active or has an Approved reactivation
  const isHRActive =
    getEmployeeEffectiveStatus(canonicalCode) === "active" ||
    getEmployeeEffectiveStatus(cleanCode) === "active" ||
    getEmployeeEffectiveStatus(unpaddedCode) === "active" ||
    getEmployeeEffectiveStatus(paddedCode) === "active";

  const existingApproved = existingList.find((r) => {
    const rCanonical = getCanonicalEmpCode(r.emp_code, dbMap);
    return (rCanonical === canonicalCode || r.emp_code === cleanCode || r.emp_code === unpaddedCode || r.emp_code === paddedCode) && r.status === "approved";
  });

  // Strict rule: Only employees absent for >= 10 days can require reactivation review
  if (typeof params.daysInactive === "number" && params.daysInactive < 10) {
    const existing = existingList.find((r) => {
      const rCanonical = getCanonicalEmpCode(r.emp_code, dbMap);
      return rCanonical === canonicalCode || r.emp_code === cleanCode || r.emp_code === unpaddedCode || r.emp_code === paddedCode;
    });
    if (existing) return existing;
    return {
      id: `noop_${canonicalCode}`,
      emp_code: canonicalCode,
      emp_name: resolvedName,
      category: resolvedCategory,
      contractor_name: resolvedContractor,
      department: resolvedDept,
      designation: resolvedDesig,
      days_inactive: params.daysInactive,
      last_punch_date: params.lastPunchDate,
      rejoined_punch_time: params.rejoinedPunchTime,
      status: "approved",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  // Active Staff members working regularly must not be placed into pending reactivation
  const isStaffEmployee = dbEmp?.status === "Active" && (
    resolvedCategory === "Staff" || 
    dbEmp?.sourceTable === "vme_staff" || 
    dbEmp?.sourceTable === "vme_management" ||
    Boolean(dbEmp?.isStaff)
  );
  if (isStaffEmployee) {
    return {
      id: `active_staff_${canonicalCode}`,
      emp_code: canonicalCode,
      emp_name: resolvedName,
      category: resolvedCategory,
      contractor_name: resolvedContractor,
      department: resolvedDept,
      designation: resolvedDesig,
      days_inactive: 0,
      last_punch_date: params.lastPunchDate,
      rejoined_punch_time: params.rejoinedPunchTime,
      status: "approved",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  if (isHRActive && existingApproved) {
    if (params.rejoinedPunchTime && existingApproved.rejoined_punch_time !== params.rejoinedPunchTime) {
      existingApproved.rejoined_punch_time = params.rejoinedPunchTime;
      existingApproved.updated_at = new Date().toISOString();
      saveStoredRequests(existingList);
    }
    return existingApproved;
  }

  // 2. Check if there is already an existing request (pending, approved, OR rejected)
  const existingIndex = existingList.findIndex((r) => {
    const rCanonical = getCanonicalEmpCode(r.emp_code, dbMap);
    return rCanonical === canonicalCode || r.emp_code === cleanCode || r.emp_code === unpaddedCode || r.emp_code === paddedCode;
  });

  if (existingIndex >= 0) {
    const existing = existingList[existingIndex];
    // If request was rejected by HR, it must stay in 'rejected' status until HR explicitly revokes it
    if (existing.status === "rejected") {
      return existing;
    }

    existing.emp_code = canonicalCode;
    existing.category = resolvedCategory;
    existing.status = "pending";
    if (params.rejoinedPunchTime) existing.rejoined_punch_time = params.rejoinedPunchTime;
    if (params.daysInactive) existing.days_inactive = params.daysInactive;
    if (params.lastPunchDate) existing.last_punch_date = params.lastPunchDate;
    if (resolvedName && resolvedName !== canonicalCode) existing.emp_name = resolvedName;
    if (resolvedDept && resolvedDept !== "—") existing.department = resolvedDept;
    if (resolvedDesig && resolvedDesig !== "—") existing.designation = resolvedDesig;
    if (resolvedContractor && resolvedContractor !== "—") existing.contractor_name = resolvedContractor;
    if (params.snapshotUrl) existing.snapshot_url = params.snapshotUrl;
    if (params.punchSource) existing.punch_source = params.punchSource;
    if (params.device) existing.rejoined_punch_device = params.device;
    existing.updated_at = new Date().toISOString();

    saveStoredRequests(existingList);

    // Update in Supabase with valid DB columns for canonicalCode and clean any unpadded row
    try {
      const targets = Array.from(new Set([canonicalCode, cleanCode, unpaddedCode, paddedCode])).filter(Boolean);
      await (supabase as any)
        .from("hr_reactivation_requests")
        .update({
          status: "pending",
          emp_code: canonicalCode,
          emp_name: resolvedName,
          category: resolvedCategory,
          contractor_name: resolvedContractor,
          department: resolvedDept,
          designation: resolvedDesig,
          rejoined_punch_time: params.rejoinedPunchTime || new Date().toISOString(),
          rejoined_punch_device: params.device || existing.rejoined_punch_device || "Main Plant Gate Biometric",
          days_inactive: params.daysInactive ?? existing.days_inactive ?? 10,
          last_punch_date: params.lastPunchDate ?? existing.last_punch_date,
          updated_at: new Date().toISOString(),
        })
        .in("emp_code", targets);

      const unpaddedOnly = targets.filter(t => t !== canonicalCode);
      if (unpaddedOnly.length > 0) {
        await (supabase as any)
          .from("hr_reactivation_requests")
          .delete()
          .in("emp_code", unpaddedOnly);
      }
    } catch (e) {
      console.warn("Supabase update error in registerReactivationEvent:", e);
    }

    return existing;
  }

  const newReq: ReactivationRequest = {
    id: `react_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    emp_code: canonicalCode,
    emp_name: resolvedName,
    category: resolvedCategory,
    contractor_name: resolvedContractor,
    department: resolvedDept,
    designation: resolvedDesig,
    days_inactive: params.daysInactive,
    last_punch_date: params.lastPunchDate,
    rejoined_punch_time: params.rejoinedPunchTime,
    rejoined_punch_device: params.device || "Main Plant Gate Biometric",
    snapshot_url: params.snapshotUrl,
    punch_source: params.punchSource || "biometric",
    status: "pending",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const dbPayload = toDbPayload(newReq);

  try {
    const { data, error } = await (supabase as any)
      .from("hr_reactivation_requests")
      .upsert([dbPayload], { onConflict: "emp_code" })
      .select()
      .maybeSingle();

    if (!error && data) {
      const mergedItem = { ...newReq, ...data, id: data.id || newReq.id, category: resolvedCategory };
      const updated = [mergedItem, ...existingList.filter((r) => r.id !== mergedItem.id && getCanonicalEmpCode(r.emp_code, dbMap) !== canonicalCode)];
      saveStoredRequests(updated);
      return mergedItem;
    } else if (error) {
      console.warn("Supabase insert/upsert to hr_reactivation_requests error:", error);
    }
  } catch (e) {
    console.warn("Error inserting reactivation to Supabase:", e);
  }

  const updated = [newReq, ...existingList.filter(r => getCanonicalEmpCode(r.emp_code, dbMap) !== canonicalCode)];
  saveStoredRequests(updated);
  return newReq;
}

/**
 * React Query Hook for Reactivation Requests
 */
export function useReactivationRequests() {
  return useQuery({
    queryKey: ["hr_reactivation_requests"],
    queryFn: fetchReactivationRequests,
    staleTime: 1000 * 30, // 30 seconds
    refetchOnWindowFocus: true,
  });
}

/**
 * React Query Hook for count of pending reactivations
 */
export function usePendingReactivationsCount() {
  const { data: list = [] } = useReactivationRequests();
  return list.filter((r) => r.status === "pending").length;
}

/**
 * Mutation to Approve a Reactivation Request and save directly to Supabase hr_reactivation_requests
 */
export function useApproveReactivation() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      empCode,
      notes,
    }: {
      id: string;
      empCode: string;
      notes?: string;
    }) => {
      const dbMap = getCachedDbEmployeesMap();
      const canonicalCode = getCanonicalEmpCode(empCode, dbMap);
      const cleanCode = empCode.trim().toUpperCase();
      const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
      const padded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;
      const targets = Array.from(new Set([cleanCode, canonicalCode, unpadded, padded])).filter(Boolean);
      const nowIso = new Date().toISOString();

      // 1. Get current HR User name / email
      let approverName = "HR Admin";
      try {
        const { data: authData } = await supabase.auth.getUser();
        approverName =
          authData?.user?.user_metadata?.full_name ||
          authData?.user?.user_metadata?.name ||
          authData?.user?.email ||
          "HR Admin";
      } catch (e) {
        console.warn("Could not get auth user for approval:", e);
      }

      // 2. Update Supabase record in hr_reactivation_requests
      try {
        let isSaved = false;

        // Try updating by UUID if valid
        if (isValidUuid(id)) {
          const { data: updatedById, error: errById } = await (supabase as any)
            .from("hr_reactivation_requests")
            .update({
              status: "approved",
              approved_by: approverName,
              approved_at: nowIso,
              rejected_by: null,
              rejected_at: null,
              rejection_reason: null,
              notes: notes?.trim() || null,
              updated_at: nowIso,
            })
            .eq("id", id)
            .select();

          if (!errById && updatedById && updatedById.length > 0) {
            isSaved = true;
          }
        }

        // If not updated by UUID, update by emp_code
        if (!isSaved) {
          const { data: updatedByCode, error: errByCode } = await (supabase as any)
            .from("hr_reactivation_requests")
            .update({
              status: "approved",
              approved_by: approverName,
              approved_at: nowIso,
              rejected_by: null,
              rejected_at: null,
              rejection_reason: null,
              notes: notes?.trim() || null,
              updated_at: nowIso,
            })
            .in("emp_code", targets)
            .select();

          if (!errByCode && updatedByCode && updatedByCode.length > 0) {
            isSaved = true;
          }
        }

        // If not updated, upsert complete row into hr_reactivation_requests
        if (!isSaved) {
          const stored = loadStoredRequests().find((r) => r.id === id || targets.includes(r.emp_code.toUpperCase()));
          const upsertPayload = toDbPayload({
            ...stored,
            emp_code: canonicalCode || cleanCode,
            emp_name: stored?.emp_name || cleanCode,
            status: "approved",
            approved_by: approverName,
            approved_at: nowIso,
            rejected_by: undefined,
            rejected_at: undefined,
            rejection_reason: undefined,
            notes: notes?.trim() || stored?.notes || undefined,
          });

          await (supabase as any)
            .from("hr_reactivation_requests")
            .upsert([upsertPayload], { onConflict: "emp_code" });
        }
      } catch (e) {
        console.error("Supabase approval update error in hr_reactivation_requests:", e);
      }

      // 3. Update status to 'Active' and stamp punch_date for 10-day grace period
      try {
        const gracePunchIso = new Date().toISOString();
        await Promise.allSettled([
          (supabase as any).from("vme_staff").update({ status: "Active", punch_date: gracePunchIso }).in("emp_id", targets),
          (supabase as any).from("blue_collar_employees").update({ status: "Active", punch_date: gracePunchIso }).in("emp_id", targets),
          (supabase as any).from("subcontractor_labour").update({ status: "Active", punch_date: gracePunchIso }).in("employee_code", targets),
          (supabase as any).from("vme_management").update({ status: "Active", punch_date: gracePunchIso }).in("emp_id", targets),
        ]);
      } catch (e) {
        console.warn("Employee tables status update error:", e);
      }

      // 4. Update HR status store & in-memory cache
      setEmployeeStatus(cleanCode, "active");
      if (canonicalCode && canonicalCode !== cleanCode) setEmployeeStatus(canonicalCode, "active");
      if (unpadded !== cleanCode) setEmployeeStatus(unpadded, "active");
      if (padded !== cleanCode) setEmployeeStatus(padded, "active");

      // 5. Instantly mark active in attendance inactivity record
      updateInactivityRecord(cleanCode, false, 0);
      if (canonicalCode && canonicalCode !== cleanCode) updateInactivityRecord(canonicalCode, false, 0);

      // 5. Update local storage cache
      const stored = loadStoredRequests();
      const updated = stored.map((r) =>
        r.id === id || targets.includes(r.emp_code.toUpperCase())
          ? {
            ...r,
            status: "approved" as const,
            approved_by: approverName,
            approved_at: nowIso,
            rejected_by: undefined,
            rejected_at: undefined,
            rejection_reason: undefined,
            notes: notes?.trim() || r.notes,
            updated_at: nowIso,
          }
          : r
      );
      saveStoredRequests(updated);

      return { id, empCode, status: "approved" };
    },
    onSuccess: (_, vars) => {
      clearInactivityCache(true);
      invalidateDatabaseEmployeesCache(qc);
      qc.invalidateQueries({ queryKey: ["hr_reactivation_requests"] });
      qc.invalidateQueries({ queryKey: ["workforce_inactivity_subcontractors"] });
      qc.invalidateQueries({ queryKey: ["db_employees_direct_tables"] });
      qc.invalidateQueries({ queryKey: ["database_employees_unified_map"] });
      qc.invalidateQueries({ queryKey: ["db_employees"] });
      qc.invalidateQueries({ queryKey: ["vendor_employees"] });
      toast.success(`Employee ${vars.empCode} approved and reactivated in hr_reactivation_requests!`);
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to approve reactivation.");
    },
  });
}

/**
 * Mutation to Reject a Reactivation Request and save directly to Supabase hr_reactivation_requests
 */
export function useRejectReactivation() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      empCode,
      reason,
    }: {
      id: string;
      empCode: string;
      reason: string;
    }) => {
      const cleanCode = empCode.trim().toUpperCase();
      const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
      const padded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;
      const targets = Array.from(new Set([cleanCode, unpadded, padded])).filter(Boolean);
      const nowIso = new Date().toISOString();

      // 1. Get current HR User name / email
      let rejectorName = "HR Admin";
      try {
        const { data: authData } = await supabase.auth.getUser();
        rejectorName =
          authData?.user?.user_metadata?.full_name ||
          authData?.user?.user_metadata?.name ||
          authData?.user?.email ||
          "HR Admin";
      } catch (e) {
        console.warn("Could not get auth user for rejection:", e);
      }

      // 2. Update Supabase record in hr_reactivation_requests
      try {
        let isSaved = false;

        // Try updating by UUID if valid
        if (isValidUuid(id)) {
          const { data: updatedById, error: errById } = await (supabase as any)
            .from("hr_reactivation_requests")
            .update({
              status: "rejected",
              rejected_by: rejectorName,
              rejected_at: nowIso,
              rejection_reason: reason.trim(),
              updated_at: nowIso,
            })
            .eq("id", id)
            .select();

          if (!errById && updatedById && updatedById.length > 0) {
            isSaved = true;
          }
        }

        // If not updated by UUID, update by emp_code
        if (!isSaved) {
          const { data: updatedByCode, error: errByCode } = await (supabase as any)
            .from("hr_reactivation_requests")
            .update({
              status: "rejected",
              rejected_by: rejectorName,
              rejected_at: nowIso,
              rejection_reason: reason.trim(),
              updated_at: nowIso,
            })
            .in("emp_code", targets)
            .select();

          if (!errByCode && updatedByCode && updatedByCode.length > 0) {
            isSaved = true;
          }
        }

        // If not updated, upsert complete row into hr_reactivation_requests
        if (!isSaved) {
          const stored = loadStoredRequests().find((r) => r.id === id || targets.includes(r.emp_code.toUpperCase()));
          const upsertPayload = toDbPayload({
            ...stored,
            emp_code: cleanCode,
            emp_name: stored?.emp_name || cleanCode,
            status: "rejected",
            rejected_by: rejectorName,
            rejected_at: nowIso,
            rejection_reason: reason.trim(),
          });

          await (supabase as any)
            .from("hr_reactivation_requests")
            .upsert([upsertPayload], { onConflict: "emp_code" });
        }
      } catch (e) {
        console.error("Supabase rejection update error in hr_reactivation_requests:", e);
      }

      // 3. Keep status as inactive in DB Employee tables
      try {
        await Promise.allSettled([
          (supabase as any).from("vme_staff").update({ status: "Inactive" }).in("emp_id", targets),
          (supabase as any).from("blue_collar_employees").update({ status: "Inactive" }).in("emp_id", targets),
          (supabase as any).from("subcontractor_labour").update({ status: "Inactive" }).in("employee_code", targets),
          (supabase as any).from("vme_management").update({ status: "Inactive" }).in("emp_id", targets),
        ]);
      } catch (e) {
        console.warn("Employee status deactivation error:", e);
      }

      // 4. Keep status as inactive in HR status store
      setEmployeeStatus(cleanCode, "inactive");
      if (unpadded !== cleanCode) setEmployeeStatus(unpadded, "inactive");
      if (padded !== cleanCode) setEmployeeStatus(padded, "inactive");

      // 5. Update local storage cache
      const stored = loadStoredRequests();
      const updated = stored.map((r) =>
        r.id === id || targets.includes(r.emp_code.toUpperCase())
          ? {
            ...r,
            status: "rejected" as const,
            rejected_by: rejectorName,
            rejected_at: nowIso,
            rejection_reason: reason.trim(),
            updated_at: nowIso,
          }
          : r
      );
      saveStoredRequests(updated);

      return { id, empCode, status: "rejected" };
    },
    onSuccess: (_, vars) => {
      clearInactivityCache(true);
      invalidateDatabaseEmployeesCache(qc);
      qc.invalidateQueries({ queryKey: ["hr_reactivation_requests"] });
      qc.invalidateQueries({ queryKey: ["workforce_inactivity_subcontractors"] });
      qc.invalidateQueries({ queryKey: ["db_employees_direct_tables"] });
      qc.invalidateQueries({ queryKey: ["database_employees_unified_map"] });
      qc.invalidateQueries({ queryKey: ["db_employees"] });
      qc.invalidateQueries({ queryKey: ["vendor_employees"] });
      toast.info(`Reactivation for ${vars.empCode} rejected in hr_reactivation_requests. Worker remains Inactive.`);
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to reject reactivation.");
    },
  });
}

/**
 * Mutation to Move a Reactivation Request back to Pending (e.g. from Rejected)
 */
export function useMoveToPendingReactivation() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      empCode,
    }: {
      id: string;
      empCode: string;
    }) => {
      const cleanCode = empCode.trim().toUpperCase();
      const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
      const padded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;
      const targets = Array.from(new Set([cleanCode, unpadded, padded])).filter(Boolean);
      const nowIso = new Date().toISOString();

      // 1. Update Supabase record in hr_reactivation_requests
      try {
        let isSaved = false;
        if (isValidUuid(id)) {
          const { data, error } = await (supabase as any)
            .from("hr_reactivation_requests")
            .update({
              status: "pending",
              approved_by: null,
              approved_at: null,
              rejected_by: null,
              rejected_at: null,
              rejection_reason: null,
              notes: "Moved back to pending for HR review",
              updated_at: nowIso,
            })
            .eq("id", id)
            .select();
          if (!error && data && data.length > 0) isSaved = true;
        }

        if (!isSaved) {
          await (supabase as any)
            .from("hr_reactivation_requests")
            .update({
              status: "pending",
              approved_by: null,
              approved_at: null,
              rejected_by: null,
              rejected_at: null,
              rejection_reason: null,
              notes: "Moved back to pending for HR review",
              updated_at: nowIso,
            })
            .in("emp_code", targets);
        }
      } catch (e) {
        console.warn("Supabase update error in useMoveToPendingReactivation:", e);
      }

      // 2. Update local storage cache
      const stored = loadStoredRequests();
      const updated = stored.map((r) =>
        r.id === id || targets.includes(r.emp_code.toUpperCase())
          ? {
            ...r,
            status: "pending" as const,
            approved_by: undefined,
            approved_at: undefined,
            rejected_by: undefined,
            rejected_at: undefined,
            rejection_reason: undefined,
            notes: "Moved back to pending for HR review",
            updated_at: nowIso,
          }
          : r
      );
      saveStoredRequests(updated);

      return { id, empCode, status: "pending" };
    },
    onSuccess: (_, vars) => {
      clearInactivityCache(true);
      invalidateDatabaseEmployeesCache(qc);
      qc.invalidateQueries({ queryKey: ["hr_reactivation_requests"] });
      qc.invalidateQueries({ queryKey: ["workforce_inactivity_subcontractors"] });
      toast.success(`Worker ${vars.empCode} moved back to Pending Review in hr_reactivation_requests.`);
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to move worker to pending.");
    },
  });
}

/**
 * Direct approval function for HR manually toggling a worker active in Workforce / Employee tabs
 */
export async function registerAndApproveReactivation(params: {
  empCode: string;
  empName?: string;
  category?: "Staff" | "Blue Collar" | "Others" | "Subcontractor";
  contractorName?: string;
  department?: string;
  designation?: string;
}) {
  const dbMap = getCachedDbEmployeesMap();
  const canonicalCode = getCanonicalEmpCode(params.empCode, dbMap);
  const dbEmp = getDatabaseEmployee(dbMap, canonicalCode);
  const resolvedCategory = resolveEmployeeCategory(canonicalCode, dbEmp, params.category, params.contractorName);
  const resolvedName = (dbEmp?.name && dbEmp.name !== canonicalCode) ? dbEmp.name : (params.empName || canonicalCode);
  const resolvedContractor = (dbEmp?.contractor && dbEmp.contractor !== "—") ? dbEmp.contractor : (params.contractorName || "—");
  const resolvedDept = (dbEmp?.department && dbEmp.department !== "—") ? dbEmp.department : (params.department || "—");
  const resolvedDesig = (dbEmp?.designation && dbEmp.designation !== "—") ? dbEmp.designation : (params.designation || "—");

  const cleanCode = String(params.empCode).trim().toUpperCase();
  const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
  const padded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;
  const nowIso = new Date().toISOString();

  // 1. Instant local storage cache update
  const stored = loadStoredRequests();
  const existingIndex = stored.findIndex((r) => {
    const rCanonical = getCanonicalEmpCode(r.emp_code, dbMap);
    return rCanonical === canonicalCode || r.emp_code === cleanCode || r.emp_code === unpadded || r.emp_code === padded;
  });

  if (existingIndex >= 0) {
    stored[existingIndex].emp_code = canonicalCode;
    stored[existingIndex].emp_name = resolvedName;
    stored[existingIndex].category = resolvedCategory;
    stored[existingIndex].contractor_name = resolvedContractor;
    stored[existingIndex].department = resolvedDept;
    stored[existingIndex].designation = resolvedDesig;
    stored[existingIndex].status = "approved";
    stored[existingIndex].approved_by = "HR Admin";
    stored[existingIndex].approved_at = nowIso;
    stored[existingIndex].updated_at = nowIso;
  } else {
    stored.unshift({
      id: `react_direct_${Date.now()}`,
      emp_code: canonicalCode,
      emp_name: resolvedName,
      category: resolvedCategory,
      contractor_name: resolvedContractor,
      department: resolvedDept,
      designation: resolvedDesig,
      days_inactive: 0,
      last_punch_date: null,
      rejoined_punch_time: format(new Date(), "yyyy-MM-dd hh:mm a"),
      status: "approved",
      approved_by: "HR Admin",
      approved_at: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
    });
  }
  saveStoredRequests(stored);

  // 2. Instant HR status store update
  setEmployeeStatus(canonicalCode, "active");
  if (cleanCode !== canonicalCode) setEmployeeStatus(cleanCode, "active");
  if (unpadded !== canonicalCode) setEmployeeStatus(unpadded, "active");
  if (padded !== canonicalCode) setEmployeeStatus(padded, "active");

  // 3. Instant local inactivity record update
  try {
    const { updateInactivityRecord, clearInactivityCache } = await import("./attendance-inactivity");
    updateInactivityRecord(canonicalCode, false, 0);
    if (cleanCode !== canonicalCode) updateInactivityRecord(cleanCode, false, 0);
    if (unpadded !== canonicalCode) updateInactivityRecord(unpadded, false, 0);
    if (padded !== canonicalCode) updateInactivityRecord(padded, false, 0);
    clearInactivityCache(true);
  } catch (e) { }

  // 4. Background Supabase upsert (non-blocking)
  (async () => {
    try {
      let approverName = "HR Admin";
      try {
        const { data: authData } = await supabase.auth.getUser();
        approverName =
          authData?.user?.user_metadata?.full_name ||
          authData?.user?.user_metadata?.name ||
          authData?.user?.email ||
          "HR Admin";
      } catch (e) { }

      const targets = Array.from(new Set([canonicalCode, cleanCode, unpadded, padded])).filter(Boolean);

      // Upsert ONLY single canonical row
      const payload = toDbPayload({
        emp_code: canonicalCode,
        emp_name: resolvedName,
        category: resolvedCategory,
        contractor_name: resolvedContractor,
        department: resolvedDept,
        designation: resolvedDesig,
        days_inactive: 0,
        last_punch_date: null,
        rejoined_punch_time: nowIso,
        rejoined_punch_device: "Biometric",
        status: "approved",
        approved_by: approverName,
        approved_at: nowIso,
        created_at: nowIso,
        updated_at: nowIso,
      });

      await (supabase as any)
        .from("hr_reactivation_requests")
        .upsert([payload], { onConflict: "emp_code" });

      // Clean up any unpadded row from hr_reactivation_requests
      const unpaddedOnly = targets.filter(t => t !== canonicalCode);
      if (unpaddedOnly.length > 0) {
        await (supabase as any)
          .from("hr_reactivation_requests")
          .delete()
          .in("emp_code", unpaddedOnly);
      }

      // Update actual DB employee tables status to 'Active' and stamp punch_date for 10-day grace period
      const gracePunchIso = new Date().toISOString();
      await Promise.allSettled([
        (supabase as any).from("vme_staff").update({ status: "Active", punch_date: gracePunchIso }).in("emp_id", targets),
        (supabase as any).from("blue_collar_employees").update({ status: "Active", punch_date: gracePunchIso }).in("emp_id", targets),
        (supabase as any).from("vme_management").update({ status: "Active", punch_date: gracePunchIso }).in("emp_id", targets),
        (supabase as any).from("subcontractor_labour").update({ status: "Active", punch_date: gracePunchIso }).in("employee_code", targets),
      ]);
    } catch (e) {
      console.warn("Background reactivation upsert error:", e);
    }
  })();
}

/**
 * Direct deactivation function for HR manually toggling a worker inactive
 */
export async function deactivateWorkerDirectly(empCode: string) {
  const dbMap = getCachedDbEmployeesMap();
  const canonicalCode = getCanonicalEmpCode(empCode, dbMap);
  const dbEmp = getDatabaseEmployee(dbMap, canonicalCode);
  const resolvedCategory = resolveEmployeeCategory(canonicalCode, dbEmp, undefined, dbEmp?.contractor);
  const resolvedName = (dbEmp?.name && dbEmp.name !== canonicalCode) ? dbEmp.name : canonicalCode;
  const resolvedContractor = (dbEmp?.contractor && dbEmp.contractor !== "—") ? dbEmp.contractor : "—";
  const resolvedDept = (dbEmp?.department && dbEmp.department !== "—") ? dbEmp.department : "—";
  const resolvedDesig = (dbEmp?.designation && dbEmp.designation !== "—") ? dbEmp.designation : "—";

  const cleanCode = String(empCode).trim().toUpperCase();
  const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
  const padded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;
  const targets = Array.from(new Set([canonicalCode, cleanCode, unpadded, padded])).filter(Boolean);
  const nowIso = new Date().toISOString();

  // 1. Instant local storage cache update: Set / Create status as "pending" for HR review
  const stored = loadStoredRequests();
  const existingIndex = stored.findIndex((r) => {
    const rCanonical = getCanonicalEmpCode(r.emp_code, dbMap);
    return rCanonical === canonicalCode || targets.includes(r.emp_code.toUpperCase());
  });

  if (existingIndex >= 0) {
    stored[existingIndex].emp_code = canonicalCode;
    stored[existingIndex].emp_name = resolvedName;
    stored[existingIndex].category = resolvedCategory;
    stored[existingIndex].status = "pending";
    stored[existingIndex].notes = "Manually deactivated by HR - Pending reactivation review";
    stored[existingIndex].updated_at = nowIso;
  } else {
    stored.unshift({
      id: `react_deact_${Date.now()}`,
      emp_code: canonicalCode,
      emp_name: resolvedName,
      category: resolvedCategory,
      contractor_name: resolvedContractor,
      department: resolvedDept,
      designation: resolvedDesig,
      days_inactive: 10,
      last_punch_date: null,
      rejoined_punch_time: format(new Date(), "yyyy-MM-dd hh:mm a"),
      status: "pending",
      notes: "Manually deactivated by HR - Pending reactivation review",
      created_at: nowIso,
      updated_at: nowIso,
    });
  }
  saveStoredRequests(stored);

  // 2. Instant HR status store update
  setEmployeeStatus(canonicalCode, "inactive");
  if (cleanCode !== canonicalCode) setEmployeeStatus(cleanCode, "inactive");
  if (unpadded !== canonicalCode) setEmployeeStatus(unpadded, "inactive");
  if (padded !== canonicalCode) setEmployeeStatus(padded, "inactive");

  // 3. Instant local inactivity record update
  try {
    const { updateInactivityRecord, clearInactivityCache } = await import("./attendance-inactivity");
    updateInactivityRecord(canonicalCode, true, 10);
    if (cleanCode !== canonicalCode) updateInactivityRecord(cleanCode, true, 10);
    if (unpadded !== canonicalCode) updateInactivityRecord(unpadded, true, 10);
    if (padded !== canonicalCode) updateInactivityRecord(padded, true, 10);
    clearInactivityCache(true);
  } catch (e) { }

  // 4. Background Supabase update (non-blocking)
  (async () => {
    try {
      const payload = toDbPayload({
        emp_code: canonicalCode,
        emp_name: resolvedName,
        category: resolvedCategory,
        contractor_name: resolvedContractor,
        department: resolvedDept,
        designation: resolvedDesig,
        days_inactive: 10,
        last_punch_date: null,
        rejoined_punch_time: nowIso,
        rejoined_punch_device: "Biometric",
        status: "pending",
        notes: "Manually deactivated by HR - Pending review",
        updated_at: nowIso,
      });

      await (supabase as any)
        .from("hr_reactivation_requests")
        .upsert([payload], { onConflict: "emp_code" });

      const unpaddedOnly = targets.filter(t => t !== canonicalCode);
      if (unpaddedOnly.length > 0) {
        await (supabase as any)
          .from("hr_reactivation_requests")
          .delete()
          .in("emp_code", unpaddedOnly);
      }

      // Update actual DB employee tables status to 'Inactive'
      await Promise.allSettled([
        (supabase as any).from("vme_staff").update({ status: "Inactive" }).in("emp_id", targets),
        (supabase as any).from("blue_collar_employees").update({ status: "Inactive" }).in("emp_id", targets),
        (supabase as any).from("vme_management").update({ status: "Inactive" }).in("emp_id", targets),
        (supabase as any).from("subcontractor_labour").update({ status: "Inactive" }).in("employee_code", targets),
      ]);
    } catch (e) {
      console.warn("Background reactivation deactivation update error:", e);
    }
  })();
}
