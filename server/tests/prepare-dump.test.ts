import { describe, expect, it } from "vitest";
import { prepareDump, splitStatements } from "../scripts/prepare-schema-dump.js";

const DUMP = `--
-- PostgreSQL database dump
--

\\restrict abc123

SET statement_timeout = 0;
SELECT pg_catalog.set_config('search_path', '', false);

CREATE SCHEMA public;
ALTER SCHEMA public OWNER TO pg_database_owner;
COMMENT ON SCHEMA public IS 'standard public schema';
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE FUNCTION public.f() RETURNS text
    LANGUAGE plpgsql
    AS $_$
BEGIN
  -- a comment; with a semicolon
  RETURN 'it''s; fine';
END;
$_$;
ALTER FUNCTION public.f() OWNER TO postgres;

CREATE TABLE public.t (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    note text DEFAULT 'a;b'::text
);
ALTER TABLE public.t OWNER TO postgres;

GRANT ALL ON TABLE public.t TO anon;
GRANT ALL ON TABLE public.t TO authenticated;
GRANT ALL ON TABLE public.t TO service_role;
GRANT ALL ON TABLE public.t TO supabase_admin;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon;

\\unrestrict abc123
`;

describe("splitStatements", () => {
  it("keeps semicolons inside dollar quotes, strings and comments", () => {
    const stmts = splitStatements(DUMP.replace(/^\\.*$/gm, "")).map((s) => s.trim()).filter(Boolean);
    const fn = stmts.find((s) => s.includes("CREATE FUNCTION"));
    expect(fn).toContain("RETURN 'it''s; fine';");
    expect(fn).toMatch(/\$_\$;$/);
    const table = stmts.find((s) => s.includes("CREATE TABLE"));
    expect(table).toContain("DEFAULT 'a;b'::text");
  });
});

describe("prepareDump", () => {
  const { sql, report } = prepareDump(DUMP);

  it("keeps the DDL unchanged", () => {
    expect(sql).toContain("CREATE TABLE public.t (");
    expect(sql).toContain("RETURN 'it''s; fine';");
    expect(sql).toContain("GRANT ALL ON TABLE public.t TO anon;");
    expect(sql).toContain("GRANT ALL ON TABLE public.t TO authenticated;");
    expect(sql).toContain("GRANT ALL ON TABLE public.t TO service_role;");
  });

  it("removes what plain PostgreSQL cannot run, and counts it", () => {
    expect(sql).not.toMatch(/^\\/m);
    expect(sql).not.toMatch(/OWNER TO/);
    expect(sql).not.toMatch(/CREATE SCHEMA public/);
    expect(sql).not.toMatch(/supabase_admin/);
    expect(sql).not.toMatch(/ALTER DEFAULT PRIVILEGES/);
    expect(sql).not.toMatch(/CREATE EXTENSION/);
    expect(report.removed).toMatchObject({
      "psql meta-command": 2,
      "OWNER TO": 2,
      "CREATE SCHEMA public": 1,
      "ALTER/COMMENT ON SCHEMA public": 2,
      "GRANT/REVOKE to non-Supabase-API role": 1,
      "ALTER DEFAULT PRIVILEGES": 1,
      "CREATE EXTENSION": 1,
    });
    expect(report.removedRoles).toEqual({ supabase_admin: 1 });
    expect(report.extensions).toEqual(["pgcrypto"]);
  });

  it("refuses a dump that contains data", () => {
    expect(() => prepareDump("COPY public.t (id) FROM stdin;\n1\n\\.\n")).toThrow(/schema-only/);
  });
});
