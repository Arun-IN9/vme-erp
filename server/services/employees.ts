import type { Pool, PoolClient } from "../config/db.js";
import { EMPLOYEE_DOMAIN } from "../config/permissions.js";

type Db = Pick<Pool | PoolClient, "query">;

/** The four HR tables that hold employees, in the order verify_employee_code uses. */
export const EMPLOYEE_TABLES = [
  { table: "vme_staff", codeColumn: "emp_id", nameColumn: "name", kind: "staff" },
  { table: "blue_collar_employees", codeColumn: "emp_id", nameColumn: "name", kind: "blue_collar" },
  { table: "vme_management", codeColumn: "emp_id", nameColumn: "name", kind: "management" },
  { table: "subcontractor_labour", codeColumn: "employee_code", nameColumn: "employee_name", kind: "subcontractor" },
] as const;
export type EmployeeKind = (typeof EMPLOYEE_TABLES)[number]["kind"];

export interface EmployeeRecord {
  id: string;
  table: (typeof EMPLOYEE_TABLES)[number]["table"];
  kind: EmployeeKind;
  code: string;
  name: string | null;
  password: string | null;
  status: string | null;
}

/** "1", "0001" and "00001" are the same employee. Upper case, as stored in login emails. */
export function codeVariants(code: string): string[] {
  const clean = code.trim().toUpperCase();
  if (!clean) return [];
  if (!/^\d+$/.test(clean)) return [clean];
  const unpadded = clean.replace(/^0+(?=\d)/, "");
  return [...new Set([clean, unpadded, unpadded.padStart(5, "0")])];
}

/** The form new rows are stored in: numbers padded to five digits. */
export function canonicalCode(code: string): string {
  const clean = code.trim().toUpperCase();
  return /^\d+$/.test(clean) ? clean.replace(/^0+(?=\d)/, "").padStart(5, "0") : clean;
}

/** Employee code of a login, taken only from its email. User metadata is not trusted. */
export function employeeCodeFromEmail(email: string | null | undefined): string | null {
  const e = (email ?? "").toLowerCase();
  if (!e.endsWith(EMPLOYEE_DOMAIN)) return null;
  const code = e.slice(0, -EMPLOYEE_DOMAIN.length).trim().toUpperCase();
  return code && code !== "EMPLOYEE" ? code : null;
}

const EMPLOYEES_SQL = EMPLOYEE_TABLES.map(
  (t, i) => `SELECT ${i} AS ord, id::text AS id, '${t.table}' AS "table", '${t.kind}' AS kind, trim(${t.codeColumn}) AS code,
     ${t.nameColumn} AS name, password, status FROM public.${t.table} WHERE upper(trim(${t.codeColumn})) = ANY($1)`,
).join(" UNION ALL ");

/** Every HR record for a code, in table order. */
export async function findEmployees(db: Db, code: string): Promise<EmployeeRecord[]> {
  const variants = codeVariants(code);
  if (variants.length === 0) return [];
  const { rows } = await db.query<EmployeeRecord>(`SELECT * FROM (${EMPLOYEES_SQL}) e ORDER BY ord, id`, [variants]);
  return rows;
}

/**
 * Same rule as the old login: the newest reactivation request decides, then the HR status.
 * A pending request counts as inactive when it was entered by hand or after 10 or more days away.
 */
export async function isEmployeeActive(db: Db, code: string, records?: EmployeeRecord[]): Promise<boolean> {
  const { rows } = await db.query<{ status: string | null; notes: string | null; days_inactive: number | null }>(
    `SELECT status, notes, days_inactive FROM public.hr_reactivation_requests
      WHERE upper(trim(emp_code)) = ANY($1) ORDER BY updated_at DESC NULLS LAST LIMIT 1`,
    [codeVariants(code)],
  );
  const request = rows[0];
  if (request?.status === "approved") return true;
  if (request?.status === "rejected") return false;
  if (request?.status === "pending") {
    const byHand = (request.notes ?? "").toLowerCase().includes("manually");
    if (byHand || (request.days_inactive ?? 10) >= 10) return false;
  }
  const statuses = (records ?? (await findEmployees(db, code))).map((r) => (r.status ?? "").trim().toLowerCase());
  return statuses.includes("active") || !statuses.includes("inactive");
}

/** For a session that is already open: the HR record must still exist, have a password and be active. */
export async function mayStaySignedIn(db: Db, code: string): Promise<boolean> {
  const records = await findEmployees(db, code);
  return records.some((r) => r.password) && isEmployeeActive(db, code, records);
}

/** Sets (or, with null, removes) the password on every HR record of this code. Returns how many changed. */
export async function setEmployeePassword(db: Db, code: string, hash: string | null): Promise<number> {
  const variants = codeVariants(code);
  let changed = 0;
  for (const t of EMPLOYEE_TABLES) {
    const res = await db.query(`UPDATE public.${t.table} SET password = $2 WHERE upper(trim(${t.codeColumn})) = ANY($1)`, [
      variants,
      hash,
    ]);
    changed += res.rowCount ?? 0;
  }
  return changed;
}
