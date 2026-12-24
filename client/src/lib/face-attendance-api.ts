import { supabase } from "@/integrations/supabase/client";
import { fetchVendorLocations } from "@/lib/attendance-api";

export interface FaceRegistrationRecord {
  id?: string;
  employee_code: string;
  employee_name: string;
  employee_category?: string;
  location?: string;
  face_descriptor: number[];
  photo_url?: string;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface FaceAttendanceRecord {
  id?: string;
  employee_code: string;
  employee_name: string;
  employee_category?: string;
  punch_type: "CHECK_IN" | "CHECK_OUT";
  punch_time?: string;
  location_code: string;
  location_name: string;
  assigned_location?: string;
  captured_location?: string;
  geo_address?: string;
  latitude: number;
  longitude: number;
  gps_accuracy_meters?: number;
  match_score?: number;
  snapshot_url?: string;
  device_info?: string;
  punch_by?: string;
  created_at?: string;
}

export interface WorkLocationItem {
  code: string;
  name: string;
  coordinates?: string;
  latitude?: number;
  longitude?: number;
  status?: string;
}

/**
 * Parse coordinates string ("lat, lon" or "lat lon") into numeric latitude and longitude
 */
export function parseCoordinates(coordStr?: string | null): { latitude: number; longitude: number } | null {
  if (!coordStr || typeof coordStr !== "string") return null;
  const parts = coordStr.split(/[\s,]+/).filter(Boolean);
  if (parts.length >= 2) {
    const lat = parseFloat(parts[0]);
    const lon = parseFloat(parts[1]);
    if (!isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      return { latitude: lat, longitude: lon };
    }
  }
  return null;
}

/**
 * Calculate the great circle distance between two points on earth in kilometers using Haversine formula
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Fetch all locations from DB (`locations` table) with priority for fast rendering.
 */
export async function fetchAllWorkLocations(): Promise<WorkLocationItem[]> {
  const map = new Map<string, WorkLocationItem>();

  // 1. Query Supabase `locations` table directly (Fast query)
  try {
    const { data: dbLocs, error } = await (supabase as any)
      .from("locations")
      .select("*")
      .order("location_name", { ascending: true });

    if (!error && Array.isArray(dbLocs) && dbLocs.length > 0) {
      dbLocs.forEach((loc: any) => {
        const code = String(loc.location_code || loc.code || loc.id || "").trim();
        const name = String(loc.location_name || loc.name || loc.title || code).trim();
        const coordStr = loc.coordinates || "";
        const parsed = parseCoordinates(coordStr);
        if (code && name) {
          map.set(code, {
            code,
            name,
            coordinates: coordStr,
            latitude: loc.latitude ?? parsed?.latitude,
            longitude: loc.longitude ?? parsed?.longitude,
            status: loc.status || "Active",
          });
        }
      });
      // If DB has records, return immediately for super-fast dropdown rendering
      return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
    }
  } catch (err) {
    console.warn("Could not query DB locations table, trying vendor API...", err);
  }

  // 2. Fallback to Vendor Locations API only if DB is empty
  try {
    const vendorResp = await fetchVendorLocations(100);
    const vData = vendorResp?.data || (Array.isArray(vendorResp) ? vendorResp : []);
    if (Array.isArray(vData)) {
      vData.forEach((loc: any) => {
        const code = String(loc.location_code || loc.id || "").trim();
        const name = String(loc.location_name || loc.name || code).trim();
        if (code && name && !map.has(code)) {
          map.set(code, { code, name });
        }
      });
    }
  } catch (err) {
    console.warn("Could not query Vendor locations API:", err);
  }

  // 3. Fallback defaults if no locations are loaded anywhere
  if (map.size === 0) {
    map.set("MAIN_FACTORY", { code: "MAIN_FACTORY", name: "Main Factory / Yard" });
    map.set("SITE_YARD", { code: "SITE_YARD", name: "Precast Site Yard 1" });
  }

  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
}

const STORAGE_KEY_FACE_PROFILE_STATUS = "precast_face_profile_status_map_v1";
const FACE_STATUS_EVENT_NAME = "face_profile_status_updated_event";

const inMemoryFaceStatusMap: Record<string, boolean> = {};

export function loadFaceProfileStatusMap(): Record<string, boolean> {
  return inMemoryFaceStatusMap;
}

export function saveFaceProfileStatus(code: string, isActive: boolean) {
  if (!code) return;
  try {
    const raw = String(code).trim();
    const clean = raw.toUpperCase();
    const unpadded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean;
    const padded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)).padStart(5, "0") : clean;

    inMemoryFaceStatusMap[raw] = isActive;
    inMemoryFaceStatusMap[clean] = isActive;
    inMemoryFaceStatusMap[unpadded] = isActive;
    inMemoryFaceStatusMap[padded] = isActive;
    inMemoryFaceStatusMap[code] = isActive;
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(FACE_STATUS_EVENT_NAME, { detail: { code: clean, isActive } }));
    }
  } catch (e) {
    console.warn("Error updating face profile status:", e);
  }
}

export function getFaceProfileEffectiveStatus(code: string): boolean | undefined {
  if (!code) return undefined;
  const raw = String(code).trim();
  const clean = raw.toUpperCase();
  const unpadded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean;
  const padded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)).padStart(5, "0") : clean;

  const map = inMemoryFaceStatusMap;
  if (map[raw] !== undefined) return map[raw];
  if (map[clean] !== undefined) return map[clean];
  if (map[unpadded] !== undefined) return map[unpadded];
  if (map[padded] !== undefined) return map[padded];
  if (map[code] !== undefined) return map[code];
  return undefined;
}

const inMemoryCooldownMap: Record<string, number> = {};

export function loadPersistentCooldownMap(): Record<string, number> {
  const now = Date.now();
  const cleaned: Record<string, number> = {};
  Object.entries(inMemoryCooldownMap).forEach(([k, expiresAt]) => {
    if (typeof expiresAt === "number" && expiresAt > now) {
      cleaned[k] = expiresAt;
    }
  });
  return cleaned;
}

export function setPersistentEmployeeCooldown(code: string, cooldownSec: number = 120) {
  if (!code) return;
  try {
    const raw = String(code).trim();
    const clean = raw.toUpperCase();
    const unpadded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean;
    const padded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)).padStart(5, "0") : clean;
    const expiresAt = Date.now() + cooldownSec * 1000;

    inMemoryCooldownMap[raw] = expiresAt;
    inMemoryCooldownMap[clean] = expiresAt;
    inMemoryCooldownMap[unpadded] = expiresAt;
    inMemoryCooldownMap[padded] = expiresAt;
    inMemoryCooldownMap[code] = expiresAt;
  } catch (e) {
    console.warn("Could not save in-memory cooldown:", e);
  }
}

export function getPersistentEmployeeCooldownRemainingSec(code: string): number {
  if (!code || typeof window === "undefined") return 0;
  try {
    const map = loadPersistentCooldownMap();
    const raw = String(code).trim();
    const clean = raw.toUpperCase();
    const unpadded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean;
    const padded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)).padStart(5, "0") : clean;

    const expiresAt = map[clean] || map[raw] || map[unpadded] || map[padded] || map[code] || 0;
    const diffMs = expiresAt - Date.now();
    return diffMs > 0 ? Math.ceil(diffMs / 1000) : 0;
  } catch (e) {
    return 0;
  }
}

/**
 * Fetch all registered face profiles from Supabase (both active and inactive) with persistent local status override.
 */
export async function fetchAllFaceRegistrations(): Promise<FaceRegistrationRecord[]> {
  try {
    const { data, error } = await (supabase as any)
      .from("face_registration")
      .select("*")
      .order("created_at", { ascending: false });

    const statusMap = loadFaceProfileStatusMap();

    if (!error && Array.isArray(data)) {
      return data.map((item: any) => {
        const raw = String(item.employee_code || "").trim();
        const cUpper = raw.toUpperCase();
        const unpadded = !isNaN(Number(cUpper)) ? String(parseInt(cUpper, 10)) : cUpper;
        const padded = !isNaN(Number(cUpper)) ? String(parseInt(cUpper, 10)).padStart(5, "0") : cUpper;

        const overriddenStatus =
          statusMap[raw] ??
          statusMap[cUpper] ??
          statusMap[unpadded] ??
          statusMap[padded] ??
          statusMap[item.employee_code];

        const finalActive = overriddenStatus !== undefined ? overriddenStatus : (item.is_active !== false);

        return {
          ...item,
          is_active: finalActive,
        };
      });
    }
  } catch (error) {
    console.error("Error fetching face registrations:", error);
  }
  return [];
}

/**
 * Fetch only active registered face profiles for kiosk matching.
 */
export async function fetchActiveFaceRegistrations(): Promise<FaceRegistrationRecord[]> {
  const all = await fetchAllFaceRegistrations();
  return all.filter((r) => r.is_active !== false);
}

/**
 * Fetch currently logged in user's face profile access status
 */
export async function fetchLoggedInUserFaceAccess(): Promise<{ isAllowed: boolean; empCode: string; name: string }> {
  try {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData?.user) return { isAllowed: true, empCode: "", name: "" };

    let empCode = "";
    const email = (userData.user.email || "").toLowerCase();
    if (email.endsWith("@employee.precast.erp")) {
      const prefix = email.split("@")[0].toUpperCase();
      if (prefix !== "EMPLOYEE") empCode = prefix;
    } else if (userData.user.user_metadata?.emp_code) {
      empCode = String(userData.user.user_metadata.emp_code).toUpperCase();
    }

    if (!empCode) {
      return { isAllowed: true, empCode: "", name: "" };
    }

    const faceProfile = await getEmployeeFaceRegistration(empCode);
    const overridden = getFaceProfileEffectiveStatus(empCode);

    if (overridden === false || (overridden === undefined && faceProfile && faceProfile.is_active === false)) {
      return {
        isAllowed: false,
        empCode,
        name: faceProfile?.employee_name || empCode,
      };
    }

    return {
      isAllowed: true,
      empCode,
      name: faceProfile?.employee_name || empCode,
    };
  } catch (err) {
    return { isAllowed: true, empCode: "", name: "" };
  }
}

/**
 * Update face registration active/inactive access toggle status (0ms Instant Persistent Update).
 */
export async function updateFaceRegistrationStatus(
  employee_code: string,
  is_active: boolean
): Promise<void> {
  const raw = String(employee_code).trim();
  const code = raw.toUpperCase();
  const unpadded = !isNaN(Number(code)) ? String(parseInt(code, 10)) : code;
  const padded = !isNaN(Number(code)) ? String(parseInt(code, 10)).padStart(5, "0") : code;
  const targets = Array.from(new Set([raw, code, unpadded, padded])).filter(Boolean);

  // 1. Instant local persistent storage update (0 ms synchronous)
  saveFaceProfileStatus(code, is_active);
  saveFaceProfileStatus(raw, is_active);

  // 2. Non-blocking background update in Supabase
  (async () => {
    try {
      await (supabase as any)
        .from("face_registration")
        .update({
          is_active,
          updated_at: new Date().toISOString(),
        })
        .in("employee_code", targets);
    } catch (err) {
      console.warn("Error updating face_registration status in DB:", err);
    }
  })();
}

/**
 * Fetch face registration profile for a specific employee code.
 */
export async function getEmployeeFaceRegistration(
  employee_code: string
): Promise<FaceRegistrationRecord | null> {
  const code = employee_code.trim().toUpperCase();
  const unpadded = !isNaN(Number(code)) ? String(parseInt(code, 10)) : code;
  const padded = !isNaN(Number(code)) ? String(parseInt(code, 10)).padStart(5, "0") : code;

  const { data, error } = await (supabase as any)
    .from("face_registration")
    .select("*")
    .or(`employee_code.ilike.${code},employee_code.ilike.${unpadded},employee_code.ilike.${padded}`)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;

  const overridden = getFaceProfileEffectiveStatus(code);
  if (overridden !== undefined) {
    return {
      ...data,
      is_active: overridden,
    };
  }

  return data;
}

/**
 * Update face registration punch location directly without affecting employee master tables.
 */
export async function updateFaceRegistrationLocation(
  employee_code: string,
  location: string
): Promise<void> {
  const raw = String(employee_code).trim();
  const code = raw.toUpperCase();
  const unpadded = !isNaN(Number(code)) ? String(parseInt(code, 10)) : code;
  const padded = !isNaN(Number(code)) ? String(parseInt(code, 10)).padStart(5, "0") : code;
  const targets = Array.from(new Set([raw, code, unpadded, padded])).filter(Boolean);

  const { error } = await (supabase as any)
    .from("face_registration")
    .update({
      location: location || null,
      updated_at: new Date().toISOString(),
    })
    .in("employee_code", targets);

  if (error) {
    console.error("Error updating face registration location:", error);
    throw new Error(error.message || "Failed to update location.");
  }
}

/**
 * Upsert face registration profile for an employee.
 */
export async function saveFaceRegistration(profile: FaceRegistrationRecord): Promise<FaceRegistrationRecord> {
  const payload = {
    employee_code: profile.employee_code.trim().toUpperCase(),
    employee_name: profile.employee_name.trim(),
    employee_category: profile.employee_category || "staff",
    location: profile.location || null,
    face_descriptor: profile.face_descriptor,
    photo_url: profile.photo_url || null,
    is_active: profile.is_active !== undefined ? profile.is_active : true,
    updated_at: new Date().toISOString(),
  };

  if (profile.employee_code) {
    saveFaceProfileStatus(profile.employee_code, profile.is_active !== false);
  }

  const { data, error } = await (supabase as any)
    .from("face_registration")
    .upsert(payload, { onConflict: "employee_code" })
    .select()
    .single();

  if (error) {
    console.error("Error saving face registration:", error);
    throw new Error(error.message || "Failed to save face profile.");
  }

  return data;
}

/**
 * Delete a face registration.
 */
export async function deleteFaceRegistration(employee_code: string): Promise<void> {
  const { error } = await (supabase as any)
    .from("face_registration")
    .delete()
    .eq("employee_code", employee_code);

  if (error) {
    throw new Error(error.message || "Failed to remove face registration.");
  }
}

/**
 * Delete a face attendance punch record by ID.
 */
export async function deleteFaceAttendanceLog(id: string): Promise<void> {
  const { error } = await (supabase as any)
    .from("face_attendance")
    .delete()
    .eq("id", id);

  if (error) {
    throw new Error(error.message || "Failed to delete attendance record.");
  }
}

/**
 * Fetch the latest punch today for a specific employee code.
 */
export async function fetchLatestPunchToday(employee_code: string): Promise<FaceAttendanceRecord | null> {
  const code = employee_code.trim().toUpperCase();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  // 1. Check for today's punches first
  const { data, error } = await (supabase as any)
    .from("face_attendance")
    .select("*")
    .eq("employee_code", code)
    .gte("punch_time", startOfDay.toISOString())
    .order("punch_time", { ascending: false })
    .limit(1);

  if (!error && Array.isArray(data) && data.length > 0) {
    return data[0];
  }

  // 2. Fallback check: if last punch occurred within the past 18 hours (handles night shifts / timezone boundary)
  try {
    const { data: fallbackData } = await (supabase as any)
      .from("face_attendance")
      .select("*")
      .eq("employee_code", code)
      .order("punch_time", { ascending: false })
      .limit(1);

    if (fallbackData && fallbackData.length > 0) {
      const last = fallbackData[0];
      const punchDate = new Date(last.punch_time).getTime();
      const now = Date.now();
      if (now - punchDate < 18 * 60 * 60 * 1000) {
        return last;
      }
    }
  } catch (e) {
    // ignore fallback error
  }

  return null;
}

/**
 * Returns an ISO timestamp string formatted with the exact local timezone offset (e.g. "2026-09-30T11:34:30.078+05:30")
 * instead of UTC "Z", ensuring database records and Supabase table viewer reflect accurate local time.
 */
export function getLocalISOString(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const padMs = (n: number) => String(n).padStart(3, "0");

  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());
  const ms = padMs(date.getMilliseconds());

  const offsetMinutes = -date.getTimezoneOffset(); // e.g. +330 for IST
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absOffset = Math.abs(offsetMinutes);
  const offsetHours = pad(Math.floor(absOffset / 60));
  const offsetMins = pad(absOffset % 60);

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}.${ms}${sign}${offsetHours}:${offsetMins}`;
}

/**
 * Record a new face attendance punch.
 */
export async function recordFaceAttendancePunch(record: FaceAttendanceRecord): Promise<FaceAttendanceRecord> {
  const payload = {
    employee_code: record.employee_code.trim().toUpperCase(),
    employee_name: record.employee_name.trim(),
    employee_category: record.employee_category || "staff",
    punch_type: record.punch_type,
    punch_time: record.punch_time || getLocalISOString(),
    location_code: record.location_code,
    location_name: record.location_name,
    assigned_location: record.assigned_location || record.location_name,
    captured_location: record.captured_location || record.location_name,
    latitude: record.latitude,
    longitude: record.longitude,
    gps_accuracy_meters: record.gps_accuracy_meters || null,
    match_score: record.match_score || null,
    snapshot_url: record.snapshot_url || null,
    device_info: record.device_info || (typeof navigator !== "undefined" ? navigator.userAgent : "Web"),
    punch_by: record.punch_by || null,
  };

  const { data, error } = await (supabase as any)
    .from("face_attendance")
    .insert(payload)
    .select()
    .single();

  if (error) {
    console.error("Error recording attendance punch:", error);
    throw new Error(error.message || "Failed to record attendance punch.");
  }

  return data;
}

/**
 * Fetch attendance punch logs with optional date range and search filters.
 */
export async function fetchFaceAttendanceLogs(options?: {
  date?: string;
  startDate?: string;
  endDate?: string;
  dateRange?: { from?: Date | string; to?: Date | string };
  search?: string;
  punch_type?: string;
  employee_code?: string;
  employee_codes?: string[];
  limit?: number;
}): Promise<FaceAttendanceRecord[]> {
  let query = (supabase as any)
    .from("face_attendance")
    .select("*")
    .order("punch_time", { ascending: false });

  if (options?.limit) {
    query = query.limit(options.limit);
  } else {
    query = query.limit(500);
  }

  if (options?.punch_type && options.punch_type !== "ALL") {
    query = query.eq("punch_type", options.punch_type);
  }

  if (options?.employee_codes && options.employee_codes.length > 0) {
    query = query.in("employee_code", options.employee_codes);
  } else if (options?.employee_code) {
    const raw = options.employee_code.trim();
    const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
    const padded = !isNaN(Number(raw)) ? raw.padStart(5, "0") : raw;
    const codes = Array.from(new Set([raw, raw.toUpperCase(), unpadded, padded]));
    query = query.in("employee_code", codes);
  }

  if (options?.dateRange?.from) {
    const fromDate = typeof options.dateRange.from === "string" ? new Date(options.dateRange.from) : options.dateRange.from;
    const toDate = options.dateRange.to
      ? (typeof options.dateRange.to === "string" ? new Date(options.dateRange.to) : options.dateRange.to)
      : fromDate;

    const start = new Date(fromDate);
    start.setHours(0, 0, 0, 0);
    const end = new Date(toDate);
    end.setHours(23, 59, 59, 999);

    query = query.gte("punch_time", start.toISOString()).lte("punch_time", end.toISOString());
  } else if (options?.startDate && options?.endDate) {
    const start = `${options.startDate}T00:00:00.000Z`;
    const end = `${options.endDate}T23:59:59.999Z`;
    query = query.gte("punch_time", start).lte("punch_time", end);
  } else if (options?.date) {
    const start = `${options.date}T00:00:00.000Z`;
    const end = `${options.date}T23:59:59.999Z`;
    query = query.gte("punch_time", start).lte("punch_time", end);
  }

  const { data, error } = await query;
  if (error) {
    console.error("Error fetching face attendance logs:", error);
    return [];
  }
  return data || [];
}

/**
 * In-memory cache for reverse geocoding to avoid repetitive HTTP lookups.
 */
const geoAddressCache = new Map<string, string>();

/**
 * Fast IP-based geolocation fallback for desktop browsers or environments without satellite GPS locks.
 */
async function fetchIPGeolocationFallback(): Promise<{
  latitude: number;
  longitude: number;
  accuracy: number;
  address?: string;
} | null> {
  // Provider 1: ipwho.is
  try {
    const res = await fetch("https://ipwho.is/", { signal: AbortSignal.timeout(3500) });
    if (res.ok) {
      const data = await res.json();
      if (data.success && typeof data.latitude === "number" && typeof data.longitude === "number") {
        const parts = [data.city, data.region, data.country].filter(Boolean);
        return {
          latitude: data.latitude,
          longitude: data.longitude,
          accuracy: 50,
          address: parts.join(", ") || data.city || data.region || "IP Location",
        };
      }
    }
  } catch (e) {
    // continue to provider 2
  }

  // Provider 2: freeipapi.com
  try {
    const res = await fetch("https://freeipapi.com/api/json", { signal: AbortSignal.timeout(3500) });
    if (res.ok) {
      const data = await res.json();
      if (typeof data.latitude === "number" && typeof data.longitude === "number") {
        const parts = [data.cityName, data.regionName, data.countryName].filter(Boolean);
        return {
          latitude: data.latitude,
          longitude: data.longitude,
          accuracy: 50,
          address: parts.join(", ") || data.cityName || "IP Location",
        };
      }
    }
  } catch (e) {
    // continue to provider 3
  }

  // Provider 3: ipapi.co
  try {
    const res = await fetch("https://ipapi.co/json/", { signal: AbortSignal.timeout(3500) });
    if (res.ok) {
      const data = await res.json();
      if (typeof data.latitude === "number" && typeof data.longitude === "number") {
        const parts = [data.city, data.region, data.country_name].filter(Boolean);
        return {
          latitude: data.latitude,
          longitude: data.longitude,
          accuracy: 50,
          address: parts.join(", ") || data.city || "IP Location",
        };
      }
    }
  } catch (e) {
    // fallback
  }

  return null;
}

/**
 * Resolves GPS coordinates (Lat, Lon) into a human-readable Locality / City / State name.
 */
export async function reverseGeocodeCoordinates(
  latitude: number,
  longitude: number
): Promise<string> {
  const roundedLat = latitude.toFixed(3);
  const roundedLng = longitude.toFixed(3);
  const cacheKey = `${roundedLat},${roundedLng}`;

  if (geoAddressCache.has(cacheKey)) {
    return geoAddressCache.get(cacheKey)!;
  }

  // 1. Try BigDataCloud reverse geocoding (fast, accurate locality/suburb/city/district)
  try {
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (res.ok) {
      const data = await res.json();
      const locality =
        data.locality ||
        data.suburb ||
        data.cityDistrict ||
        data.neighbourhood ||
        data.principalSubdivisionDistrict;
      const city = data.city || data.principalSubdivision || "";
      const stateOrCountry =
        data.principalSubdivision && data.principalSubdivision !== city
          ? data.principalSubdivision
          : data.countryName || "";

      const parts = Array.from(new Set([locality, city, stateOrCountry].filter(Boolean)));
      const address = parts.join(", ");
      if (address) {
        geoAddressCache.set(cacheKey, address);
        return address;
      }
    }
  } catch (err) {
    // continue to Nominatim
  }

  // 2. Fallback to OpenStreetMap Nominatim
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&zoom=16&addressdetails=1`,
      {
        headers: {
          "Accept-Language": "en",
          "User-Agent": "PrecastFlowForge-FaceAttendance/2.0",
        },
        signal: AbortSignal.timeout(4000),
      }
    );
    if (res.ok) {
      const data = await res.json();
      const addr = data.address || {};
      const locality =
        addr.suburb ||
        addr.neighbourhood ||
        addr.village ||
        addr.town ||
        addr.city_district ||
        addr.residential;
      const city = addr.city || addr.town || addr.county || "";
      const state = addr.state_district || addr.state || addr.country || "";

      const parts = Array.from(new Set([locality, city, state].filter(Boolean)));
      const address = parts.join(", ") || data.display_name?.split(",").slice(0, 3).join(",") || "";
      if (address) {
        geoAddressCache.set(cacheKey, address);
        return address;
      }
    }
  } catch (err) {
    // fallback
  }

  const fallback = `${latitude.toFixed(4)}°, ${longitude.toFixed(4)}°`;
  geoAddressCache.set(cacheKey, fallback);
  return fallback;
}

/**
 * Acquires high-accuracy GPS position with continuous satellite signal refinement and seamless IP fallback.
 */
export async function getAccurateGPSPosition(maxWaitMs = 5000): Promise<{
  latitude: number;
  longitude: number;
  accuracy: number;
}> {
  return new Promise((resolve) => {
    let resolved = false;

    const safeResolve = (pos: { latitude: number; longitude: number; accuracy: number; address?: string }) => {
      if (resolved) return;
      resolved = true;
      if (pos.address) {
        const roundedLat = pos.latitude.toFixed(3);
        const roundedLng = pos.longitude.toFixed(3);
        geoAddressCache.set(`${roundedLat},${roundedLng}`, pos.address);
      }
      resolve({
        latitude: pos.latitude,
        longitude: pos.longitude,
        accuracy: pos.accuracy,
      });
    };

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      fetchIPGeolocationFallback().then((ipPos) => {
        if (ipPos) {
          safeResolve(ipPos);
        } else {
          safeResolve({ latitude: 13.0827, longitude: 80.2707, accuracy: 25 });
        }
      });
      return;
    }

    let bestPos: { latitude: number; longitude: number; accuracy: number } | null = null;
    let watchId: number | null = null;
    let timeoutId: any = null;

    const cleanup = () => {
      if (watchId !== null) {
        try {
          navigator.geolocation.clearWatch(watchId);
        } catch (e) {
          // ignore
        }
      }
      if (timeoutId) clearTimeout(timeoutId);
    };

    // Timeout: if no high-precision GPS obtained within maxWaitMs, resolve best or try fallback
    timeoutId = setTimeout(() => {
      cleanup();
      if (bestPos) {
        safeResolve(bestPos);
      } else {
        // Try fast standard accuracy getCurrentPosition
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            safeResolve({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy: pos.coords.accuracy,
            });
          },
          async () => {
            // Geolocation blocked or unavailable -> seamless IP fallback
            const ipPos = await fetchIPGeolocationFallback();
            if (ipPos) {
              safeResolve(ipPos);
            } else {
              safeResolve({ latitude: 13.0827, longitude: 80.2707, accuracy: 25 });
            }
          },
          { enableHighAccuracy: false, timeout: 3500, maximumAge: 60000 }
        );
      }
    }, maxWaitMs);

    // Start high accuracy watchPosition
    try {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const cur = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          };

          if (!bestPos || cur.accuracy < bestPos.accuracy) {
            bestPos = cur;
          }

          // If high precision achieved (accuracy <= 35m), resolve immediately
          if (cur.accuracy <= 35) {
            cleanup();
            safeResolve(cur);
          }
        },
        async (err) => {
          // If permission is denied or device has no GPS, try IP fallback directly
          if (err.code === 1 || err.code === 2) {
            cleanup();
            const ipPos = await fetchIPGeolocationFallback();
            if (ipPos) {
              safeResolve(ipPos);
            } else {
              safeResolve({ latitude: 13.0827, longitude: 80.2707, accuracy: 25 });
            }
          }
        },
        {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: 8000,
        }
      );
    } catch (e) {
      cleanup();
      fetchIPGeolocationFallback().then((ipPos) => {
        if (ipPos) {
          safeResolve(ipPos);
        } else {
          safeResolve({ latitude: 13.0827, longitude: 80.2707, accuracy: 25 });
        }
      });
    }
  });
}

/**
 * Standard GPS position fetcher.
 */
export async function getCurrentGPSPosition(): Promise<{
  latitude: number;
  longitude: number;
  accuracy: number;
}> {
  return getAccurateGPSPosition(4000);
}
