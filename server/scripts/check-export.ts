/**
 * Check the Lovable Cloud / Supabase database export before using it.
 * Owner requirement (MIGRATION.md Q1): it must contain the `public` schema
 * AND auth.users.
 *
 *   npx tsx scripts/check-export.ts <file-or-folder> [...more]
 *
 * Understands plain-SQL dumps (.sql), custom/directory pg_dump archives
 * (read through `pg_restore --list`, needs PG17 client tools on PATH or in
 * PG_BIN) and CSV exports (auth.users as users.csv / auth_users.csv).
 *
 * Prints only object names and counts: never row data, emails or hashes.
 * Exit code 0 = usable, 1 = something required is missing.
 */
import { execFileSync } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Tables no migration creates; their real DDL exists only in the live DB. */
export const UNTRACKED_TABLES = [
  "areas", "blue_collar_employees", "blue_collar_employees_ot", "blue_collar_employees_ot_billing",
  "departments", "designations", "employee_bank_details", "employee_code", "employee_loan_history",
  "employee_salary_details", "holiday_calender", "hr_employee_documents", "location",
  "project_elements_backup", "subcontractor_labour", "vme_management", "vme_staff",
];

/** Columns the Express login needs from auth.users. */
const AUTH_COLUMNS = ["id", "email", "encrypted_password", "raw_user_meta_data", "created_at"];

export interface ExportFindings {
  files: string[];
  publicTables: Set<string>;
  publicFunctions: number;
  publicPolicies: number;
  publicTriggers: number;
  hasPublicData: boolean;
  authUsersDdl: boolean;
  authUsersColumns: Set<string>;
  authUsersRows: number;
  authUsersBcryptRows: number;
  /** auth.users data seen in an archive TOC: present, but not counted. */
  authRowsFromArchive: boolean;
  notes: string[];
}

function emptyFindings(): ExportFindings {
  return {
    files: [], publicTables: new Set(), publicFunctions: 0, publicPolicies: 0, publicTriggers: 0,
    hasPublicData: false, authUsersDdl: false, authUsersColumns: new Set(), authUsersRows: 0,
    authUsersBcryptRows: 0, authRowsFromArchive: false, notes: [],
  };
}

const BCRYPT = /^\$2[aby]\$\d{2}\$.{53}$/;

/** Scan plain SQL text (pg_dump plain format, schema and/or data). */
export function scanSql(sql: string, f: ExportFindings): void {
  for (const m of sql.matchAll(/^CREATE (?:UNLOGGED )?TABLE (?:IF NOT EXISTS )?(?:"?public"?\.)"?([\w]+)"?\s*\(/gim)) {
    f.publicTables.add(m[1]!.toLowerCase());
  }
  f.publicFunctions += (sql.match(/^CREATE (?:OR REPLACE )?FUNCTION (?:"?public"?\.)/gim) ?? []).length;
  f.publicPolicies += (sql.match(/^CREATE POLICY .+ ON (?:"?public"?\.)/gim) ?? []).length;
  f.publicTriggers += (sql.match(/^CREATE (?:CONSTRAINT )?TRIGGER .+ ON (?:"?public"?\.)/gim) ?? []).length;
  if (/^COPY (?:"?public"?\.)\S+ .*FROM stdin;/im.test(sql)) f.hasPublicData = true;

  const ddl = /^CREATE TABLE (?:IF NOT EXISTS )?"?auth"?\."?users"?\s*\(([\s\S]*?)\n\);/im.exec(sql);
  if (ddl) {
    f.authUsersDdl = true;
    for (const line of ddl[1]!.split("\n")) {
      const col = /^\s*"?(\w+)"?\s+\S/.exec(line)?.[1];
      if (col && !/^(CONSTRAINT|PRIMARY|UNIQUE|CHECK)$/i.test(col)) f.authUsersColumns.add(col.toLowerCase());
    }
  }

  // Data section: COPY auth.users (col, ...) FROM stdin; rows tab-separated until "\."
  const copy = /^COPY (?:"?auth"?\.)"?users"? \(([^)]*)\) FROM stdin;\n([\s\S]*?)^\\\.$/im.exec(sql);
  if (copy) {
    const cols = copy[1]!.split(",").map((c) => c.trim().replace(/"/g, "").toLowerCase());
    cols.forEach((c) => f.authUsersColumns.add(c));
    const pwIdx = cols.indexOf("encrypted_password");
    const rows = copy[2]!.split("\n").filter((l) => l.length > 0);
    f.authUsersRows += rows.length;
    if (pwIdx >= 0) f.authUsersBcryptRows += rows.filter((r) => BCRYPT.test(r.split("\t")[pwIdx] ?? "")).length;
  }
  // INSERT-style data (pg_dump --inserts)
  const inserts = sql.match(/^INSERT INTO (?:"?auth"?\.)"?users"?/gim);
  if (inserts) {
    f.authUsersRows += inserts.length;
    f.notes.push("auth.users data is in INSERT form; bcrypt count not computed for INSERT rows");
  }
}

/** Minimal CSV parser (quoted fields, "" escapes, newlines inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((v) => v !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((v) => v !== "")) rows.push(row);
  return rows;
}

export function scanAuthUsersCsv(text: string, f: ExportFindings): void {
  const [header, ...rows] = parseCsv(text);
  if (!header) return;
  const cols = header.map((c) => c.trim().toLowerCase());
  cols.forEach((c) => f.authUsersColumns.add(c));
  const pwIdx = cols.indexOf("encrypted_password");
  f.authUsersRows += rows.length;
  if (pwIdx >= 0) f.authUsersBcryptRows += rows.filter((r) => BCRYPT.test(r[pwIdx] ?? "")).length;
}

function pgRestoreList(file: string): string {
  const bin = process.env.PG_BIN ? path.join(process.env.PG_BIN, "pg_restore") : "pg_restore";
  return execFileSync(bin, ["--list", file], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

/** Scan a pg_restore --list table of contents. */
export function scanToc(toc: string, f: ExportFindings): void {
  for (const line of toc.split("\n")) {
    // "<id>; <classid> <oid> <KIND> <schema> <name...> <owner>"; names of
    // functions/policies contain spaces, so match the known kinds explicitly.
    const m = /^\d+;\s*\d+\s+\d+\s+(TABLE DATA|TABLE|FUNCTION|POLICY|TRIGGER)\s+(\S+)\s+(\S+)(?:\s.*)?$/.exec(line.trim());
    if (!m) continue;
    const [, kind, schema, name] = m;
    if (schema === "public" && kind === "TABLE") f.publicTables.add(name!.toLowerCase());
    if (schema === "public" && kind === "FUNCTION") f.publicFunctions++;
    if (schema === "public" && kind === "POLICY") f.publicPolicies++;
    if (schema === "public" && kind === "TRIGGER") f.publicTriggers++;
    if (schema === "public" && kind === "TABLE DATA") f.hasPublicData = true;
    if (schema === "auth" && name === "users" && kind === "TABLE") f.authUsersDdl = true;
    if (schema === "auth" && name === "users" && kind === "TABLE DATA") {
      f.notes.push("auth.users data present in archive (row count needs a restore; run pg_restore -t users -n auth to a scratch DB)");
      f.authUsersRows = Math.max(f.authUsersRows, 1);
      f.authRowsFromArchive = true;
    }
  }
}

async function scanPath(p: string, f: ExportFindings): Promise<void> {
  const s = await stat(p);
  if (s.isDirectory()) {
    if ((await readdir(p)).includes("toc.dat")) {
      f.files.push(`${p} (directory-format archive)`);
      scanToc(pgRestoreList(p), f);
      return;
    }
    for (const name of await readdir(p)) await scanPath(path.join(p, name), f);
    return;
  }
  const base = path.basename(p).toLowerCase();
  const head = (await readFile(p)).subarray(0, 5).toString("latin1");
  if (head === "PGDMP") {
    f.files.push(`${p} (custom-format archive)`);
    scanToc(pgRestoreList(p), f);
  } else if (base.endsWith(".sql")) {
    f.files.push(p);
    scanSql(await readFile(p, "utf8"), f);
  } else if (base.endsWith(".csv") && /(^|_|\.)users\.csv$/.test(base)) {
    f.files.push(`${p} (auth.users CSV)`);
    scanAuthUsersCsv(await readFile(p, "utf8"), f);
  } else {
    f.notes.push(`skipped ${base} (not .sql, .csv or a pg_dump archive)`);
  }
}

export interface Verdict {
  ok: boolean;
  lines: string[];
}

export function verdict(f: ExportFindings): Verdict {
  const lines: string[] = [];
  let ok = true;
  const missingUntracked = UNTRACKED_TABLES.filter((t) => !f.publicTables.has(t));
  const authMissingCols = AUTH_COLUMNS.filter((c) => !f.authUsersColumns.has(c));

  const pub = f.publicTables.size > 0;
  lines.push(`${pub ? "OK  " : "FAIL"} public schema: ${f.publicTables.size} tables, ${f.publicFunctions} functions, ${f.publicTriggers} triggers, ${f.publicPolicies} policies`);
  if (!pub) ok = false;
  if (pub && f.publicTables.size < 150) lines.push(`WARN only ${f.publicTables.size} public tables; the migrations alone produce 174`);

  lines.push(`${missingUntracked.length === 0 ? "OK  " : "FAIL"} the ${UNTRACKED_TABLES.length} tables no migration creates${missingUntracked.length ? `: missing ${missingUntracked.join(", ")}` : " are all present"}`);
  if (missingUntracked.length) ok = false;

  const hasAuth = f.authUsersDdl || f.authUsersRows > 0;
  const rowText = f.authRowsFromArchive ? "data present (not counted)" : `${f.authUsersRows} row(s)`;
  lines.push(`${hasAuth ? "OK  " : "FAIL"} auth.users: ${f.authUsersDdl ? "table definition present" : "no table definition"}, ${rowText}`);
  if (!hasAuth) ok = false;
  if (f.authUsersRows === 0) {
    lines.push("FAIL auth.users has no rows: without them every portal user needs a new password at cutover");
    ok = false;
  }
  if (f.authUsersColumns.size > 0) {
    lines.push(`${authMissingCols.length === 0 ? "OK  " : "FAIL"} auth.users columns needed for login${authMissingCols.length ? `: missing ${authMissingCols.join(", ")}` : " present"}`);
    if (authMissingCols.length) ok = false;
  }
  if (f.authUsersRows > 0 && !f.authRowsFromArchive && f.authUsersColumns.has("encrypted_password")) {
    lines.push(`INFO ${f.authUsersBcryptRows} auth.users row(s) carry a bcrypt password hash (existing passwords keep working)`);
  }
  if (f.hasPublicData) lines.push("INFO the export also contains public table data (keep it out of git; use it for the data-load rehearsal)");
  for (const n of f.notes) lines.push(`NOTE ${n}`);
  return { ok, lines };
}

// --- CLI ---------------------------------------------------------------------
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const inputs = process.argv.slice(2);
  if (inputs.length === 0) {
    console.error("usage: tsx scripts/check-export.ts <file-or-folder> [...more]");
    process.exit(1);
  }
  const f = emptyFindings();
  try {
    for (const p of inputs) await scanPath(p, f);
  } catch (err) {
    console.error(`could not read the export: ${(err as Error).message}`);
    process.exit(1);
  }
  console.log(`scanned: ${f.files.join("; ") || "(nothing)"}`);
  const v = verdict(f);
  for (const l of v.lines) console.log(l);
  console.log(v.ok ? "\nRESULT: usable for Phase 1 (public schema + auth.users present)." : "\nRESULT: NOT usable yet; ask Lovable for the missing parts.");
  process.exit(v.ok ? 0 : 1);
}

export { emptyFindings };
