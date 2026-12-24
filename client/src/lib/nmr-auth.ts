import { supabase } from "@/integrations/supabase/client";
import { EXPRESS_AUTH } from "@/lib/auth-mode";

// Left out of the build when the login runs on our own server.
const DEFAULT_NMR_PASSWORD = EXPRESS_AUTH ? "" : "Vme@123";

// List of 12 default departments and initial usernames
export const PRESEEDED_NMR_DEPARTMENTS = [
  { s_no: 1, department: "Wall Panel", username: "WP", defaultPass: DEFAULT_NMR_PASSWORD },
  { s_no: 2, department: "Column Beam", username: "CB", defaultPass: DEFAULT_NMR_PASSWORD },
  { s_no: 3, department: "Hollow Core Slab", username: "HCS", defaultPass: DEFAULT_NMR_PASSWORD },
  { s_no: 4, department: "3rd Phase", username: "3 Phase", defaultPass: DEFAULT_NMR_PASSWORD },
  { s_no: 5, department: "QC Lab", username: "QC Lab", defaultPass: DEFAULT_NMR_PASSWORD },
  { s_no: 6, department: "Batching Plant", username: "B Plant", defaultPass: DEFAULT_NMR_PASSWORD },
  { s_no: 7, department: "Logistics", username: "Logistics", defaultPass: DEFAULT_NMR_PASSWORD },
  { s_no: 8, department: "4th Phase", username: "4 Phase", defaultPass: DEFAULT_NMR_PASSWORD },
  { s_no: 9, department: "Maintenance", username: "Maint", defaultPass: DEFAULT_NMR_PASSWORD },
  { s_no: 10, department: "House Keeping", username: "HK", defaultPass: DEFAULT_NMR_PASSWORD },
  { s_no: 11, department: "Store", username: "Store", defaultPass: DEFAULT_NMR_PASSWORD },
  { s_no: 12, department: "Production", username: "Production", defaultPass: DEFAULT_NMR_PASSWORD },
  { s_no: 13, department: "KPR", username: "KPR", defaultPass: DEFAULT_NMR_PASSWORD },
];

/**
 * Generate a random hex salt string
 */
export function generateSalt(length = 16): string {
  const array = new Uint8Array(length);
  if (typeof window !== "undefined" && window.crypto) {
    window.crypto.getRandomValues(array);
  } else {
    for (let i = 0; i < length; i++) array[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(array, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Hash password with salt using PBKDF2 (SHA-256) via Web Crypto API
 */
export async function hashPasswordWithSalt(password: string, salt: string): Promise<string> {
  const encoder = new TextEncoder();
  const passwordBuffer = encoder.encode(password);
  const saltBuffer = encoder.encode(salt);

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    passwordBuffer,
    { name: "PBKDF2" },
    false,
    ["deriveBits", "deriveKey"]
  );

  const derivedKey = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: saltBuffer,
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );

  const exportedKey = await crypto.subtle.exportKey("raw", derivedKey);
  const hashArray = Array.from(new Uint8Array(exportedKey));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Ensure `nmr` table is pre-seeded with the 11 default departments
 */
export async function seedNmrTableIfEmpty(): Promise<void> {
  if (EXPRESS_AUTH) return; // logins are created by an administrator
  try {
    const { data: existing, error } = await (supabase as any)
      .from("labour_billing_login")
      .select("s_no, username")
      .limit(20);

    if (error) {
      console.warn("Could not query labour_billing_login table:", error.message);
      return;
    }

    if (!existing || existing.length === 0) {
      console.log("Seeding labour_billing_login table with default departments...");
      for (const item of PRESEEDED_NMR_DEPARTMENTS) {
        const salt = generateSalt();
        const password_hash = await hashPasswordWithSalt(item.defaultPass, salt);
        await (supabase as any).from("labour_billing_login").insert({
          s_no: item.s_no,
          username: item.department,
          password_hash,
          salt,
        });
      }
    }
  } catch (err) {
    console.error("Error seeding nmr table:", err);
  }
}

export const MASTER_UNIQUE_DEPARTMENTS = [
  "Mould",
  "QC",
  "Steel",
  "Concrete",
  "Erection",
  "Surveyor",
  "Security",
  "Plant",
  "Grouting",
  "Internship",
  "Transport",
  "Hydra",
  "Water Proof",
  "Wall Panel",
  "Column Beam",
  "Hollow Core Slab",
  "3rd Phase",
  "QC Lab",
  "Batching Plant",
  "Logistics",
  "4th Phase",
  "Maintenance",
  "House Keeping",
  "Store",
  "Accounts",
  "Admin",
  "HR & Admin",
  "Planning",
];

export async function seedDepartmentsTableIfEmpty(): Promise<void> {
  try {
    const { data: existing, error } = await (supabase as any)
      .from("departments")
      .select("id, department_id, department_name");

    if (error) {
      console.warn("Could not query departments table:", error.message);
    }

    const existingNames = new Set<string>();
    (existing || []).forEach((d: any) => {
      const n = (d.department_name || d.dept_name || d.name || "").trim().toLowerCase();
      if (n) existingNames.add(n);
    });

    let sNoCounter = (existing?.length || 0) + 1;
    for (const dept of MASTER_UNIQUE_DEPARTMENTS) {
      if (!existingNames.has(dept.toLowerCase())) {
        const deptId = `D${String(sNoCounter).padStart(3, "0")}`;
        const { error: insErr } = await (supabase as any).from("departments").insert({
          department_id: deptId,
          department_name: dept,
        });

        if (insErr) {
          console.error(`Failed to insert department ${dept}:`, insErr.message);
        } else {
          sNoCounter++;
          existingNames.add(dept.toLowerCase());
        }
      }
    }
  } catch (err) {
    console.error("Error seeding departments table:", err);
  }
}

/**
 * Interface for active NMR session
 */
export interface NmrUserSession {
  s_no: number;
  department: string;
  username: string;
}

const STORAGE_KEY = "nmr_user_session";
const STORAGE_KEY_PREFIX = "nmr_user_session_";

export function getStoredNmrSessionForDept(deptName: string): NmrUserSession | null {
  if (!deptName) return null;
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${deptName.toLowerCase().trim()}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredNmrSessionForDept(deptName: string, session: NmrUserSession | null): void {
  if (!deptName) return;
  const key = `${STORAGE_KEY_PREFIX}${deptName.toLowerCase().trim()}`;
  if (session) {
    localStorage.setItem(key, JSON.stringify(session));
    localStorage.setItem("nmr_last_active_dept", deptName);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } else {
    localStorage.removeItem(key);
    const lastDept = localStorage.getItem("nmr_last_active_dept");
    if (lastDept?.toLowerCase().trim() === deptName.toLowerCase().trim()) {
      localStorage.removeItem("nmr_last_active_dept");
      localStorage.removeItem(STORAGE_KEY);
    }
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("nmr-auth-change"));
  }
}

export function getStoredNmrSession(): NmrUserSession | null {
  try {
    const lastDept = localStorage.getItem("nmr_last_active_dept");
    if (lastDept) {
      const sess = getStoredNmrSessionForDept(lastDept);
      if (sess) return sess;
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredNmrSession(session: NmrUserSession | null): void {
  if (session) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    if (session.department) {
      setStoredNmrSessionForDept(session.department, session);
    }
  } else {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem("nmr_last_active_dept");
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORAGE_KEY_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("nmr-auth-change"));
  }
}

import { useState, useEffect } from "react";

export function useNmrSession(): NmrUserSession | null {
  const [session, setSession] = useState<NmrUserSession | null>(() => getStoredNmrSession());
  useEffect(() => {
    const handleUpdate = () => setSession(getStoredNmrSession());
    window.addEventListener("nmr-auth-change", handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener("nmr-auth-change", handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, []);
  return session;
}

/**
 * Verify NMR department login credentials (used by the main /auth page & login cards)
 */
export async function verifyNmrLogin(
  usernameOrDept: string,
  passwordInput: string
): Promise<{ success: boolean; session?: NmrUserSession; error?: string }> {
  const cleanInput = usernameOrDept.trim();
  if (!cleanInput || !passwordInput) {
    return { success: false, error: "Username and password required" };
  }

  try {
    // 1. Check DB `labour_billing_login` table via secure RPCs (password hash never leaves the server)
    const { data: lookupRows, error } = await (supabase as any).rpc("nmr_login_lookup", {
      _input: cleanInput,
    });
    if (error) {
      console.error("[LabourBillingAuth] nmr_login_lookup error:", error);
    }
    const match = Array.isArray(lookupRows) ? lookupRows[0] : lookupRows;
    const matchKey = match?.username;

    if (!error && matchKey) {
      const hashedInput = await hashPasswordWithSalt(passwordInput, match.salt || "");
      const { data: verifiedRows, error: verifyErr } = await (supabase as any).rpc("nmr_verify_hash", {
        _username: matchKey,
        _hash: hashedInput,
      });
      if (verifyErr) {
        console.error("[LabourBillingAuth] nmr_verify_hash error:", verifyErr);
      }
      const verified = Array.isArray(verifiedRows) ? verifiedRows[0] : verifiedRows;
      const resolvedDept = verified?.username || verified?.department;

      if (resolvedDept) {
        return {
          success: true,
          session: {
            s_no: Number(verified.s_no) || 1,
            department: resolvedDept,
            username: resolvedDept,
          },
        };
      }
      return { success: false, error: "Incorrect password for this Labour Billing login" };
    }

    // 2. Fallback to PRESEEDED_NMR_DEPARTMENTS
    const pre = PRESEEDED_NMR_DEPARTMENTS.find(
      (p) =>
        p.username.toLowerCase() === cleanInput.toLowerCase() ||
        p.department.toLowerCase() === cleanInput.toLowerCase()
    );

    if (pre) {
      if (passwordInput === pre.defaultPass || passwordInput === DEFAULT_NMR_PASSWORD) {
        return {
          success: true,
          session: {
            s_no: pre.s_no,
            department: pre.department,
            username: pre.username,
          },
        };
      } else {
        return { success: false, error: "Incorrect password for this NMR department" };
      }
    }

    return { success: false, error: "Invalid NMR department username" };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to verify credentials" };
  }
}

/**
 * Helper to match an employee's resolved department with the current NMR session department
 */
export function matchesDepartment(empDept: string, sessionDept: string, empLocation?: string): boolean {
  if (!sessionDept) return false;
  const loc = String(empLocation || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  const d1 = String(empDept || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  const d2 = sessionDept.trim().toLowerCase().replace(/[^a-z0-9]/g, "");

  // Site KPR matching: include labours with location = "KPR" (or department = "KPR")
  if (d2 === "kpr") {
    return loc === "kpr" || d1 === "kpr";
  }
  // Exclude KPR-located labours from Factory departments so they don't double-count
  if (loc === "kpr") {
    return false;
  }

  if (!empDept) return false;
  if (d1 === d2) return true;

  // Aliases / common abbreviations
  const aliases: Record<string, string[]> = {
    wallpanel: ["wallpanel", "wp"],
    columnbeam: ["columnbeam", "cb"],
    hollowcoreslab: ["hollowcoreslab", "hcs"],
    "3rdphase": ["3rdphase", "3phase"],
    "4thphase": ["4thphase", "4phase"],
    qclab: ["qclab", "qc"],
    batchingplant: ["batchingplant", "bplant"],
    housekeeping: ["housekeeping", "hsk"],
    maintenance: ["maintenance", "maint"],
    store: ["store", "stores"],
    logistics: ["logistics"],
    production: ["production"],
  };

  for (const [key, list] of Object.entries(aliases)) {
    const matches1 = key === d1 || list.includes(d1);
    const matches2 = key === d2 || list.includes(d2);
    if (matches1 && matches2) {
      return true;
    }
  }

  return false;
}

