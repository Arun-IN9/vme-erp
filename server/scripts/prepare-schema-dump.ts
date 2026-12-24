/**
 * Turn a plain-SQL schema dump of Supabase `public` into
 * db/migrations/0001_public_schema.sql.
 *
 *   npx tsx scripts/prepare-schema-dump.ts <input.sql> [output.sql]
 *
 * Input: `pg_dump --schema-only -n public` (plain format). For a custom-format
 * file, first run: pg_restore --schema-only -n public -f input.sql export.dump
 *
 * The table, column, view, function, trigger, policy and index DDL is copied
 * UNCHANGED (AGENTS.md: same structure as Supabase). Only statements that
 * cannot run on plain PostgreSQL, or that belong to 0000_supabase_compat.sql,
 * are removed, and every removal is counted in the report:
 *   - psql meta-commands (\restrict, \connect ...)
 *   - CREATE/ALTER/COMMENT ON SCHEMA public (the schema already exists)
 *   - ALTER ... OWNER TO ... (objects belong to the migration user)
 *   - GRANT/REVOKE involving roles other than anon/authenticated/service_role/PUBLIC
 *   - ALTER DEFAULT PRIVILEGES, CREATE EXTENSION / COMMENT ON EXTENSION,
 *     CREATE PUBLICATION, CREATE EVENT TRIGGER (Supabase platform objects)
 * A dump that contains table data (COPY ... FROM stdin) is refused.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KEPT_ROLES = new Set(["anon", "authenticated", "service_role", "public"]);

export interface PrepareReport {
  removed: Record<string, number>;
  removedRoles: Record<string, number>;
  extensions: string[];
  statementsKept: number;
}

/** Split into top-level statements. pg_dump puts function bodies in $tag$...$tag$, so track those. */
export function splitStatements(sql: string): string[] {
  const out: string[] = [];
  let buf = "";
  let i = 0;
  let dollarTag: string | null = null;
  let inSingle = false;
  let inLineComment = false;
  while (i < sql.length) {
    const ch = sql[i]!;
    if (inLineComment) {
      buf += ch;
      if (ch === "\n") inLineComment = false;
      i++;
      continue;
    }
    if (dollarTag) {
      if (sql.startsWith(dollarTag, i)) {
        buf += dollarTag;
        i += dollarTag.length;
        dollarTag = null;
      } else {
        buf += ch;
        i++;
      }
      continue;
    }
    if (inSingle) {
      buf += ch;
      if (ch === "'") inSingle = false; // '' escapes re-enter on the next quote
      i++;
      continue;
    }
    if (ch === "-" && sql[i + 1] === "-") {
      inLineComment = true;
      buf += ch;
      i++;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      buf += ch;
      i++;
      continue;
    }
    if (ch === "$") {
      const m = /^\$[A-Za-z_]*\$/.exec(sql.slice(i, i + 64));
      if (m) {
        dollarTag = m[0];
        buf += m[0];
        i += m[0].length;
        continue;
      }
    }
    buf += ch;
    i++;
    if (ch === ";") {
      out.push(buf);
      buf = "";
    }
  }
  if (buf.trim()) out.push(buf);
  return out;
}

/** The statement without leading comment lines / blank lines. */
function body(stmt: string): string {
  return stmt
    .split("\n")
    .filter((l) => !/^\s*--/.test(l) && l.trim() !== "")
    .join("\n")
    .trim();
}

function grantees(b: string): string[] {
  const m = /\s(?:TO|FROM)\s+(.+?)(?:\s+WITH\s+GRANT\s+OPTION)?;$/is.exec(b);
  if (!m) return [];
  return m[1]!
    .split(",")
    .map((r) => r.trim().replace(/^"|"$/g, "").toLowerCase());
}

export function prepareDump(input: string): { sql: string; report: PrepareReport } {
  if (/^COPY\s+\S+.*FROM\s+stdin;/m.test(input)) {
    throw new Error("The dump contains table data (COPY ... FROM stdin). Give a schema-only dump (pg_dump --schema-only).");
  }
  const report: PrepareReport = { removed: {}, removedRoles: {}, extensions: [], statementsKept: 0 };
  const drop = (kind: string) => {
    report.removed[kind] = (report.removed[kind] ?? 0) + 1;
  };

  // psql meta-commands are whole lines, not statements.
  const lines = input.split(/\r?\n/);
  const withoutMeta = lines
    .filter((l) => {
      if (/^\\/.test(l)) {
        drop("psql meta-command");
        return false;
      }
      return true;
    })
    .join("\n");

  const kept: string[] = [];
  for (const stmt of splitStatements(withoutMeta)) {
    const b = body(stmt);
    if (b === "") {
      kept.push(stmt); // comments / whitespace only
      continue;
    }
    if (/^CREATE SCHEMA (IF NOT EXISTS )?public;$/i.test(b)) { drop("CREATE SCHEMA public"); continue; }
    if (/^(ALTER|COMMENT ON) SCHEMA public\b/i.test(b)) { drop("ALTER/COMMENT ON SCHEMA public"); continue; }
    if (/^ALTER\s+.+\s+OWNER TO\s+\S+;$/is.test(b)) { drop("OWNER TO"); continue; }
    if (/^ALTER DEFAULT PRIVILEGES\b/i.test(b)) { drop("ALTER DEFAULT PRIVILEGES"); continue; }
    if (/^CREATE EXTENSION\b/i.test(b)) {
      const name = /EXTENSION\s+(?:IF NOT EXISTS\s+)?"?([\w-]+)"?/i.exec(b)?.[1];
      if (name) report.extensions.push(name);
      drop("CREATE EXTENSION");
      continue;
    }
    if (/^COMMENT ON EXTENSION\b/i.test(b)) { drop("COMMENT ON EXTENSION"); continue; }
    if (/^CREATE PUBLICATION\b/i.test(b)) { drop("CREATE PUBLICATION"); continue; }
    if (/^(CREATE|ALTER) EVENT TRIGGER\b/i.test(b)) { drop("EVENT TRIGGER"); continue; }
    if (/^(GRANT|REVOKE)\b/i.test(b)) {
      const roles = grantees(b);
      const foreign = roles.filter((r) => !KEPT_ROLES.has(r));
      if (foreign.length > 0) {
        for (const r of foreign) report.removedRoles[r] = (report.removedRoles[r] ?? 0) + 1;
        drop("GRANT/REVOKE to non-Supabase-API role");
        continue;
      }
    }
    kept.push(stmt);
    report.statementsKept++;
  }
  return { sql: kept.join(""), report };
}

// --- CLI ---------------------------------------------------------------------
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [inputPath, outArg] = process.argv.slice(2);
  if (!inputPath) {
    console.error("usage: tsx scripts/prepare-schema-dump.ts <input.sql> [output.sql]");
    process.exit(1);
  }
  const outPath =
    outArg ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations", "0001_public_schema.sql");
  const input = await readFile(inputPath, "utf8");
  const { sql, report } = prepareDump(input);
  const sha = createHash("sha256").update(input).digest("hex");
  const header =
    `-- 0001 Supabase public schema, copied from the live dump (MIGRATION.md D1).\n` +
    `-- Generated by scripts/prepare-schema-dump.ts. DO NOT EDIT BY HAND.\n` +
    `-- Source: ${path.basename(inputPath)}  sha256=${sha}\n` +
    `-- Removed: ${JSON.stringify(report.removed)}\n` +
    `-- Roles whose grants were removed: ${JSON.stringify(report.removedRoles)}\n` +
    `-- Extensions in dump (provided by 0000 or not needed): ${JSON.stringify(report.extensions)}\n\n`;
  await writeFile(outPath, header + sql, "utf8");
  console.log(`wrote ${outPath}`);
  console.log(`kept ${report.statementsKept} statements`);
  console.log(`removed: ${JSON.stringify(report.removed, null, 2)}`);
  if (Object.keys(report.removedRoles).length) console.log(`grants removed for roles: ${JSON.stringify(report.removedRoles)}`);
  if (report.extensions.length) console.log(`extensions in dump: ${report.extensions.join(", ")} (check 0000 covers them)`);
}
