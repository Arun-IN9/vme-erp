// Attendance Vendor API Client
// Credentials loaded from environment variables (.env)

// All vendor API calls are routed through the existing server-side proxy at
// /api/public/attendance (src/routes/api/public/attendance.$.ts).
//
// How it works:
//   Browser fetch("/api/public/attendance/personnel/api/employees/")
//     → Cloudflare Worker strips "/api/public/attendance"
//     → Forwards to the configured vendor attendance server + Auth Token
//     → Returns response to browser
//
import { supabase } from "@/integrations/supabase/client";

export const ATTENDANCE_BASE_URL = "/api/public/attendance";

export interface VendorApiResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  msg: string;
  code: number;
  data: T[];
}

// ==========================================
// In-Memory & Storage Cache System
// ==========================================
interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes cache TTL
const TRANSACTIONS_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes in-memory TTL for transaction queries
const inMemoryCache = new Map<string, CacheEntry<any>>();
const inFlightRequests = new Map<string, Promise<any>>();
const txInMemoryCache = new Map<string, CacheEntry<VendorApiResponse<Record<string, any>>>>();
const txInFlightRequests = new Map<string, Promise<VendorApiResponse<Record<string, any>>>>();

function getStorageKey(key: string): string {
  return `vme_attend_cache_${key.replace(/[^a-zA-Z0-9_]/g, "_")}`;
}

function getFromCache<T>(key: string): T | null {
  const now = Date.now();
  // 1. Check in-memory
  const mem = inMemoryCache.get(key);
  if (mem && now - mem.timestamp < CACHE_TTL_MS) {
    return mem.data;
  }

  // 2. Check sessionStorage
  if (typeof window !== "undefined") {
    try {
      const raw = sessionStorage.getItem(getStorageKey(key));
      if (raw) {
        const parsed: CacheEntry<T> = JSON.parse(raw);
        if (now - parsed.timestamp < CACHE_TTL_MS) {
          inMemoryCache.set(key, parsed);
          return parsed.data;
        }
      }
    } catch {
      // Ignore storage parse errors
    }
  }
  return null;
}

function getStaleCacheFallback<T>(key: string): T | null {
  const mem = inMemoryCache.get(key);
  if (mem) return mem.data;
  if (typeof window !== "undefined") {
    try {
      const raw = sessionStorage.getItem(getStorageKey(key));
      if (raw) {
        const parsed: CacheEntry<T> = JSON.parse(raw);
        return parsed.data;
      }
    } catch { }
  }
  return null;
}

function setToCache<T>(key: string, data: T) {
  const entry: CacheEntry<T> = { data, timestamp: Date.now() };
  inMemoryCache.set(key, entry);
  if (typeof window !== "undefined") {
    try {
      // Don't save large transaction lists to sessionStorage to avoid quota exceeded errors
      if (key.includes("/transactions/") && Array.isArray((data as any)?.data) && (data as any).data.length > 500) {
        return;
      }
      sessionStorage.setItem(getStorageKey(key), JSON.stringify(entry));
    } catch {
      // Storage might be full, in-memory cache remains active
    }
  }
}

export function clearAttendanceApiCache(prefix?: string) {
  if (!prefix) {
    inMemoryCache.clear();
    txInMemoryCache.clear();
    if (typeof window !== "undefined") {
      try {
        Object.keys(sessionStorage).forEach((k) => {
          if (k.startsWith("vme_attend_cache_")) sessionStorage.removeItem(k);
        });
      } catch { }
    }
    return;
  }
  for (const k of inMemoryCache.keys()) {
    if (k.startsWith(prefix)) inMemoryCache.delete(k);
  }
  if (typeof window !== "undefined") {
    try {
      const pKey = getStorageKey(prefix);
      Object.keys(sessionStorage).forEach((k) => {
        if (k.startsWith(pKey)) sessionStorage.removeItem(k);
      });
    } catch { }
  }
}

// ==========================================
// Robust fetchApi with Timeout & Fallback
// ==========================================
async function fetchApi(path: string, options: RequestInit = {}, timeoutMs = 25000) {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const isGet = !options.method || options.method.toUpperCase() === "GET";

  const endpointsToTry = [
    cleanPath.startsWith(ATTENDANCE_BASE_URL)
      ? cleanPath
      : `${ATTENDANCE_BASE_URL}${cleanPath}`,
  ];

  let lastError: Error | null = null;
  let lastStatus: number | null = null;

  for (const url of endpointsToTry) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        ...(options.headers as Record<string, string>),
      };

      const response = await fetch(url, {
        ...options,
        signal: options.signal || controller.signal,
        headers,
      });
      clearTimeout(timer);

      if (response.ok || response.status === 201 || response.status === 204) {
        if (response.status === 204) return true;
        return await response.json();
      }

      lastStatus = response.status;
      const errJson = await response.json().catch(() => null);
      lastError = new Error(errJson ? JSON.stringify(errJson) : `Request failed with status ${response.status}`);
    } catch (err: any) {
      clearTimeout(timer);
      lastError = err?.name === "AbortError"
        ? new Error(`Attendance API request timed out after ${timeoutMs}ms`)
        : err;
    }
  }

  // If GET request fails and we have stale cached data, fall back to it gracefully
  if (isGet) {
    const stale = getStaleCacheFallback(cleanPath);
    if (stale) {
      console.warn(`[attendance-api] Server error on ${cleanPath}, serving stale cache:`, lastError?.message);
      return stale;
    }
  }

  throw lastError || new Error(`Attendance API request failed (status ${lastStatus || "unknown"})`);
}

/**
 * Executes a cached GET request with in-flight deduplication
 */
async function fetchCachedApi<T>(path: string, timeoutMs = 25000): Promise<T> {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;

  // 1. Check existing fresh cache
  const cached = getFromCache<T>(cleanPath);
  if (cached !== null) {
    return cached;
  }

  // 2. Check if a request for this exact path is currently in flight
  if (inFlightRequests.has(cleanPath)) {
    return inFlightRequests.get(cleanPath)!;
  }

  // 3. Initiate request and register in flight
  const promise = (async () => {
    try {
      const res = await fetchApi(cleanPath, {}, timeoutMs);
      if (res) {
        setToCache(cleanPath, res);
      }
      return res;
    } finally {
      inFlightRequests.delete(cleanPath);
    }
  })();

  inFlightRequests.set(cleanPath, promise);
  return promise;
}

// ==========================================
// Personnel API
// ==========================================

/**
 * Fetch a single employee by employee code
 */
export async function fetchVendorEmployeeByCode(empCode: string): Promise<Record<string, any> | null> {
  const path = `/personnel/api/employees/${empCode}/`;
  try {
    return await fetchCachedApi(path, 15000);
  } catch (e) {
    console.warn(`Failed to fetch vendor employee ${empCode}:`, e);
    return null;
  }
}

/**
 * Fetch vendor employees with auto-pagination across all pages
 */
export async function fetchVendorEmployees(pageSize = 1000): Promise<VendorApiResponse<Record<string, any>>> {
  const path = `/personnel/api/employees/?page_size=${pageSize}`;
  try {
    const json: any = await fetchCachedApi(path, 30000);
    if (Array.isArray(json)) {
      return { count: json.length, next: null, previous: null, msg: "", code: 0, data: json };
    }
    if (!json || !Array.isArray(json.data)) {
      return json || { count: 0, next: null, previous: null, msg: "", code: 0, data: [] };
    }

    let allData = [...(json.data || [])];
    const totalCount = json.count || allData.length;
    const firstPageCount = allData.length;

    // Auto-paginate remaining pages if totalCount > firstPageCount
    if (json.next && totalCount > firstPageCount && firstPageCount > 0) {
      const existingCodes = new Set(
        allData.map((d: any) => String(d.emp_code || d.id || "").trim().toLowerCase()).filter(Boolean)
      );
      let currentNext = json.next;
      let pageNum = 2;
      const totalPages = Math.ceil(totalCount / firstPageCount);

      while (pageNum <= totalPages + 1 && allData.length < totalCount) {
        let pathAndQuery = "";
        if (currentNext) {
          try {
            const urlObj = new URL(currentNext, window.location.origin);
            urlObj.searchParams.set("page", String(pageNum));
            urlObj.searchParams.set("page_size", String(pageSize));
            pathAndQuery = urlObj.pathname + urlObj.search;
          } catch {
            pathAndQuery = `/personnel/api/employees/?page_size=${pageSize}&page=${pageNum}`;
          }
        } else {
          pathAndQuery = `/personnel/api/employees/?page_size=${pageSize}&page=${pageNum}`;
        }

        try {
          const nextJson: any = await fetchCachedApi(pathAndQuery, 30000);
          if (nextJson && Array.isArray(nextJson.data) && nextJson.data.length > 0) {
            nextJson.data.forEach((item: any) => {
              const codeKey = String(item.emp_code || item.id || "").trim().toLowerCase();
              if (codeKey && !existingCodes.has(codeKey)) {
                existingCodes.add(codeKey);
                allData.push(item);
              } else if (!codeKey) {
                allData.push(item);
              }
            });
            currentNext = nextJson.next || "";
            if (!currentNext) break;
          } else {
            break;
          }
        } catch (pageErr) {
          console.warn(`[attendance-api] Error fetching employees page ${pageNum}:`, pageErr);
          break;
        }

        pageNum++;
      }
    }

    const fullResult: VendorApiResponse<Record<string, any>> = {
      count: totalCount || allData.length,
      next: null,
      previous: null,
      msg: json.msg || "success",
      code: json.code || 0,
      data: allData,
    };

    // Update cache with the aggregated complete list
    setToCache(path, fullResult);

    return fullResult;
  } catch (e) {
    console.warn("fetchVendorEmployees failed, returning empty dataset:", e);
    return { count: 0, next: null, previous: null, msg: "", code: 0, data: [] };
  }
}

/**
 * Create Employee
 */
export async function createVendorEmployee(payload: Record<string, any>): Promise<any> {
  clearAttendanceApiCache("/personnel/api/employees");
  return fetchApi(`/personnel/api/employees/`, { method: "POST", body: JSON.stringify(payload) });
}

/**
 * Update Employee
 */
export async function updateVendorEmployee(empCode: string, payload: Record<string, any>): Promise<any> {
  clearAttendanceApiCache("/personnel/api/employees");
  return fetchApi(`/personnel/api/employees/${empCode}/`, { method: "PUT", body: JSON.stringify(payload) });
}

/**
 * Delete Employee
 */
export async function deleteVendorEmployee(empCode: string): Promise<boolean> {
  clearAttendanceApiCache("/personnel/api/employees");
  return fetchApi(`/personnel/api/employees/${empCode}/`, { method: "DELETE" });
}

/**
 * Fetch vendor departments
 */
export async function fetchVendorDepartments(pageSize = 1000): Promise<VendorApiResponse<Record<string, any>>> {
  const path = `/personnel/api/departments/?page_size=${pageSize}`;
  try {
    const json: any = await fetchCachedApi(path, 20000);
    if (Array.isArray(json)) {
      return { count: json.length, next: null, previous: null, msg: "", code: 0, data: json };
    }
    return json || { count: 0, next: null, previous: null, msg: "", code: 0, data: [] };
  } catch (e) {
    console.warn("fetchVendorDepartments failed:", e);
    return { count: 0, next: null, previous: null, msg: "", code: 0, data: [] };
  }
}

/**
 * Create Department
 */
export async function createVendorDepartment(payload: Record<string, any>): Promise<any> {
  clearAttendanceApiCache("/personnel/api/departments");
  return fetchApi(`/personnel/api/departments/`, { method: "POST", body: JSON.stringify(payload) });
}

/**
 * Update Department
 */
export async function updateVendorDepartment(deptCode: string, payload: Record<string, any>): Promise<any> {
  clearAttendanceApiCache("/personnel/api/departments");
  return fetchApi(`/personnel/api/departments/${deptCode}/`, { method: "PUT", body: JSON.stringify(payload) });
}

/**
 * Delete Department
 */
export async function deleteVendorDepartment(deptCode: string): Promise<boolean> {
  clearAttendanceApiCache("/personnel/api/departments");
  return fetchApi(`/personnel/api/departments/${deptCode}/`, { method: "DELETE" });
}

/**
 * Fetch attendance transactions with parallel auto-pagination and approved missing punches
 */
export async function fetchVendorTransactions(params?: {
  startTime?: string;
  endTime?: string;
  pageSize?: number;
  empCode?: string;
  terminalAlias?: string;
  ordering?: string;
}): Promise<VendorApiResponse<Record<string, any>>> {
  const pageSize = params?.pageSize || 10000;
  const startTime = params?.startTime || "";
  const endTime = params?.endTime || "";
  const empCode = params?.empCode || "";
  const terminalAlias = params?.terminalAlias || "";
  const ordering = params?.ordering !== undefined ? params.ordering : "-punch_time";

  let queryStr = `page_size=${pageSize}`;
  if (ordering) queryStr += `&ordering=${encodeURIComponent(ordering)}`;
  if (startTime) queryStr += `&start_time=${encodeURIComponent(startTime)}`;
  if (endTime) queryStr += `&end_time=${encodeURIComponent(endTime)}`;
  if (empCode) queryStr += `&emp_code=${encodeURIComponent(empCode)}`;
  if (terminalAlias) queryStr += `&terminal_alias=${encodeURIComponent(terminalAlias)}`;

  // In-memory cache + in-flight deduplication so repeated exports (Excel/PDF) don't re-paginate
  const cacheKey = `tx|${queryStr}`;
  const cached = txInMemoryCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < TRANSACTIONS_CACHE_TTL_MS) {
    return cached.data;
  }
  const existingInFlight = txInFlightRequests.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const fetchPromise = (async (): Promise<VendorApiResponse<Record<string, any>>> => {
  // 1. Initiate page 1 fetch, Supabase missing punches, and Face Attendance concurrently
  const transactionsPromise = fetchApi(`/iclock/api/transactions/?${queryStr}`, {}, 45000).catch((e) => {
    console.warn("Vendor transactions fetch failed:", e);
    return { count: 0, next: null, previous: null, msg: "", code: 0, data: [] };
  });

  const missingPunchPromise = (async () => {
    try {
      let query = (supabase as any)
        .from("hr_missing_punch_requests")
        .select("*")
        .eq("status", "approved");

      if (empCode) {
        query = query.eq("employee_id", empCode);
      }
      if (startTime) {
        const sDate = startTime.split(" ")[0].split("T")[0];
        query = query.gte("request_date", sDate);
      }
      if (endTime) {
        const eDate = endTime.split(" ")[0].split("T")[0];
        query = query.lte("request_date", eDate);
      }

      const { data } = await query;
      return data || [];
    } catch (e) {
      console.error("Error fetching approved missing punch requests:", e);
      return [];
    }
  })();

  const faceAttendancePromise = (async () => {
    try {
      let query = (supabase as any)
        .from("face_attendance")
        .select("*");

      if (empCode) {
        const raw = empCode.trim();
        const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
        const padded = !isNaN(Number(raw)) ? raw.padStart(5, "0") : raw;
        const codes = Array.from(new Set([raw, raw.toUpperCase(), unpadded, padded]));
        query = query.in("employee_code", codes);
      }
      if (startTime) {
        const sDate = startTime.split(" ")[0].split("T")[0];
        query = query.gte("punch_time", `${sDate}T00:00:00`);
      }
      if (endTime) {
        const eDate = endTime.split(" ")[0].split("T")[0];
        query = query.lte("punch_time", `${eDate}T23:59:59.999`);
      }

      const { data } = await query;
      return data || [];
    } catch (e) {
      console.warn("Error fetching face attendance records:", e);
      return [];
    }
  })();

  const [rawTxResult, approvedMp, faceAttendanceLogs] = await Promise.all([
    transactionsPromise,
    missingPunchPromise,
    faceAttendancePromise,
  ]);

  let json: any = rawTxResult;
  if (Array.isArray(json)) {
    json = { count: json.length, next: null, previous: null, msg: "", code: 0, data: json };
  }

  let allData = [...(json.data || [])];
  const totalCount = json.count || allData.length;
  const firstPageCount = allData.length;

  // 2. Auto-paginate remaining pages if totalCount > firstPageCount (dynamic up to 100 pages)
  if (json.next && totalCount > firstPageCount && firstPageCount > 0) {
    const MAX_PAGES = 100;
    const totalPages = Math.min(Math.ceil(totalCount / firstPageCount), MAX_PAGES);

    try {
      const existingIds = new Set(allData.map((d: any) => d.id || `${d.emp_code}_${d.punch_time}`));

      let basePath = "/iclock/api/transactions/";
      if (json.next) {
        try {
          const urlObj = new URL(json.next, window.location.origin);
          basePath = urlObj.pathname;
        } catch { }
      }

      const remainingPages: number[] = [];
      for (let p = 2; p <= totalPages; p++) {
        remainingPages.push(p);
      }

      const mergePageData = (items: any[]) => {
        items.forEach((item: any) => {
          const idKey = item.id || `${item.emp_code}_${item.punch_time}`;
          if (!existingIds.has(idKey)) {
            existingIds.add(idKey);
            allData.push(item);
          }
        });
      };

      // Fetch remaining pages in smaller batches of 3 to avoid proxy saturation, and retry failed pages
      const BATCH_SIZE = 3;
      let pagesToFetch = remainingPages;
      for (let attempt = 0; attempt < 3 && pagesToFetch.length > 0; attempt++) {
        if (attempt > 0) {
          await new Promise((r) => setTimeout(r, 350 * attempt));
        }
        const failedPages: number[] = [];
        for (let i = 0; i < pagesToFetch.length; i += BATCH_SIZE) {
          const batch = pagesToFetch.slice(i, i + BATCH_SIZE);
          const results = await Promise.allSettled(
            batch.map(async (p) => {
              const pagePath = `${basePath}?${queryStr}&page=${p}`;
              return fetchApi(pagePath, {}, 45000);
            })
          );

          results.forEach((res, idx) => {
            if (res.status === "fulfilled" && res.value && Array.isArray(res.value.data)) {
              mergePageData(res.value.data);
            } else {
              failedPages.push(batch[idx]);
              if (res.status === "rejected") {
                console.warn("[attendance-api] Error fetching transaction page:", batch[idx], res.reason);
              }
            }
          });
        }
        pagesToFetch = failedPages;
      }
    } catch (e) {
      console.warn("[attendance-api] Pagination error:", e);
    }
  }

  // 3. Merge approved missing punch requests into transactions list
  if (approvedMp && approvedMp.length > 0) {
    approvedMp.forEach((mp: any) => {
      const formatPt = (ts: string, reqDate?: string) => {
        if (!ts) return "";
        const str = String(ts).trim();
        if (str.includes("T") || (str.includes("-") && str.includes(":"))) {
          return str.replace("T", " ").slice(0, 19);
        }
        const baseDate = reqDate || new Date().toISOString().slice(0, 10);
        return `${baseDate} ${str}`.slice(0, 19);
      };

      if (mp.missing_check_in) {
        const pt = formatPt(mp.missing_check_in, mp.request_date);
        if (pt) {
          allData.push({
            id: `mp-in-${mp.id}`,
            emp_code: mp.employee_id,
            employee_name: mp.employee_name,
            punch_time: pt,
            punch_state: "0",
            punch_state_display: "Check In",
            punch_state_label: "Check In",
            area_alias: "Manual Punch",
            area_name: "Manual Punch",
            terminal_alias: "Regularization Approved",
            is_manual: true,
          });
        }
      }
      if (mp.missing_check_out) {
        const pt = formatPt(mp.missing_check_out, mp.request_date);
        if (pt) {
          allData.push({
            id: `mp-out-${mp.id}`,
            emp_code: mp.employee_id,
            employee_name: mp.employee_name,
            punch_time: pt,
            punch_state: "1",
            punch_state_display: "Check Out",
            punch_state_label: "Check Out",
            area_alias: "Manual Punch",
            area_name: "Manual Punch",
            terminal_alias: "Regularization Approved",
            is_manual: true,
          });
        }
      }
    });
  }

  // 4. Merge Face Attendance logs into transactions list
  if (faceAttendanceLogs && faceAttendanceLogs.length > 0) {
    const existingPunchKeys = new Set(allData.map((d: any) => `${d.emp_code}_${d.punch_time}`));
    faceAttendanceLogs.forEach((fa: any) => {
      let pt = "";
      if (fa.punch_time) {
        const str = String(fa.punch_time).trim();
        if (str.includes("T")) {
          pt = str.replace("T", " ").slice(0, 19);
        } else {
          pt = str.slice(0, 19);
        }
      }

      if (pt) {
        const rawCode = String(fa.employee_code || "").trim();
        const punchKey = `${rawCode}_${pt}`;
        if (!existingPunchKeys.has(punchKey)) {
          existingPunchKeys.add(punchKey);
          allData.push({
            id: `fa-${fa.id || rawCode + "_" + pt}`,
            emp_code: rawCode,
            employee_name: fa.employee_name || rawCode,
            punch_time: pt,
            punch_state: fa.punch_type === "CHECK_OUT" ? "1" : "0",
            punch_state_display: fa.punch_type === "CHECK_OUT" ? "Check Out" : "Check In",
            punch_state_label: fa.punch_type === "CHECK_OUT" ? "Check Out" : "Check In",
            area_alias: fa.location_name || fa.captured_location || "Face Attendance",
            area_name: fa.location_name || fa.captured_location || "Face Attendance",
            terminal_alias: "Face Attendance",
            is_face_attendance: true,
            snapshot_url: fa.snapshot_url || null,
          });
        }
      }
    });
  }

  // Sort all merged records descending by punch_time
  allData.sort((a, b) => {
    const timeA = new Date(String(a.punch_time || "").replace(" ", "T")).getTime() || 0;
    const timeB = new Date(String(b.punch_time || "").replace(" ", "T")).getTime() || 0;
    return timeB - timeA;
  });

  json.data = allData;
  json.count = allData.length;
  json.next = null;

  txInMemoryCache.set(cacheKey, { data: json, timestamp: Date.now() });
  return json;
  })();

  txInFlightRequests.set(cacheKey, fetchPromise);
  try {
    return await fetchPromise;
  } finally {
    txInFlightRequests.delete(cacheKey);
  }
}

// ==========================================
// Areas API
// ==========================================

export async function fetchVendorAreas(pageSize = 1000): Promise<VendorApiResponse<Record<string, any>>> {
  const path = `/personnel/api/areas/?page_size=${pageSize}`;
  try {
    const json: any = await fetchCachedApi(path, 20000);
    if (Array.isArray(json)) return { count: json.length, next: null, previous: null, msg: "", code: 0, data: json };
    return json || { count: 0, next: null, previous: null, msg: "", code: 0, data: [] };
  } catch (e) {
    return { count: 0, next: null, previous: null, msg: "", code: 0, data: [] };
  }
}

export async function createVendorArea(payload: Record<string, any>): Promise<any> {
  clearAttendanceApiCache("/personnel/api/areas");
  return fetchApi(`/personnel/api/areas/`, { method: "POST", body: JSON.stringify(payload) });
}

export async function updateVendorArea(areaCode: string, payload: Record<string, any>): Promise<any> {
  clearAttendanceApiCache("/personnel/api/areas");
  return fetchApi(`/personnel/api/areas/${areaCode}/`, { method: "PUT", body: JSON.stringify(payload) });
}

export async function deleteVendorArea(areaCode: string): Promise<boolean> {
  clearAttendanceApiCache("/personnel/api/areas");
  return fetchApi(`/personnel/api/areas/${areaCode}/`, { method: "DELETE" });
}

// ==========================================
// Locations API
// ==========================================

export async function fetchVendorLocations(pageSize = 1000): Promise<VendorApiResponse<Record<string, any>>> {
  const path = `/personnel/api/locations/?page_size=${pageSize}`;
  try {
    const json: any = await fetchCachedApi(path, 20000);
    if (Array.isArray(json)) return { count: json.length, next: null, previous: null, msg: "", code: 0, data: json };
    return json || { count: 0, next: null, previous: null, msg: "", code: 0, data: [] };
  } catch (e) {
    return { count: 0, next: null, previous: null, msg: "", code: 0, data: [] };
  }
}

export async function createVendorLocation(payload: Record<string, any>): Promise<any> {
  clearAttendanceApiCache("/personnel/api/locations");
  return fetchApi(`/personnel/api/locations/`, { method: "POST", body: JSON.stringify(payload) });
}

export async function updateVendorLocation(locationCode: string, payload: Record<string, any>): Promise<any> {
  clearAttendanceApiCache("/personnel/api/locations");
  return fetchApi(`/personnel/api/locations/${locationCode}/`, { method: "PUT", body: JSON.stringify(payload) });
}

export async function deleteVendorLocation(locationCode: string): Promise<boolean> {
  clearAttendanceApiCache("/personnel/api/locations");
  return fetchApi(`/personnel/api/locations/${locationCode}/`, { method: "DELETE" });
}

// ==========================================
// Positions API
// ==========================================

export async function fetchVendorPositions(pageSize = 1000): Promise<VendorApiResponse<Record<string, any>>> {
  const path = `/personnel/api/positions/?page_size=${pageSize}`;
  try {
    const json: any = await fetchCachedApi(path, 20000);
    if (Array.isArray(json)) return { count: json.length, next: null, previous: null, msg: "", code: 0, data: json };
    return json || { count: 0, next: null, previous: null, msg: "", code: 0, data: [] };
  } catch (e) {
    return { count: 0, next: null, previous: null, msg: "", code: 0, data: [] };
  }
}

export async function createVendorPosition(payload: Record<string, any>): Promise<any> {
  clearAttendanceApiCache("/personnel/api/positions");
  return fetchApi(`/personnel/api/positions/`, { method: "POST", body: JSON.stringify(payload) });
}

export async function updateVendorPosition(positionCode: string, payload: Record<string, any>): Promise<any> {
  clearAttendanceApiCache("/personnel/api/positions");
  return fetchApi(`/personnel/api/positions/${positionCode}/`, { method: "PUT", body: JSON.stringify(payload) });
}

export async function deleteVendorPosition(positionCode: string): Promise<boolean> {
  clearAttendanceApiCache("/personnel/api/positions");
  return fetchApi(`/personnel/api/positions/${positionCode}/`, { method: "DELETE" });
}

// ==========================================
// Terminals (Biometric Machines) API
// ==========================================

export async function fetchVendorTerminals(pageSize = 1000): Promise<VendorApiResponse<Record<string, any>>> {
  const path = `/iclock/api/terminals/?page_size=${pageSize}`;
  try {
    const json: any = await fetchCachedApi(path, 20000);
    if (Array.isArray(json)) return { count: json.length, next: null, previous: null, msg: "", code: 0, data: json };
    return json || { count: 0, next: null, previous: null, msg: "", code: 0, data: [] };
  } catch (e) {
    return { count: 0, next: null, previous: null, msg: "", code: 0, data: [] };
  }
}

/**
 * Format any JSON key's value into readable text/React node
 */
export function formatJsonValue(value: any): string {
  if (value === null || value === undefined || value === "") {
    return "—";
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (typeof value === "object") {
    if (Array.isArray(value)) {
      if (value.length === 0) return "[]";
      return value
        .map((item) => {
          if (typeof item === "object" && item !== null) {
            return item.area_name || item.name || item.dept_name || item.id || JSON.stringify(item);
          }
          return String(item);
        })
        .join(", ");
    }
    // Simple object representation
    if (value.dept_name) return value.dept_name;
    if (value.position_name) return value.position_name;
    if (value.name) return value.name;
    return JSON.stringify(value);
  }
  return String(value);
}

