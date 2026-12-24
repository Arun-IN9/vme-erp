/** Roles the application knows (same list as client/src/lib/roles.ts). */
export const ROLES = [
  "Admin",
  "Design Team",
  "Planning Team",
  "Production Team",
  "QC Team",
  "Store Team",
  "Billing Team",
  "Management",
  "HR Admin",
  "Employee",
  "Site Engineer",
  "Accounts",
  "Sales",
] as const;
export type Role = (typeof ROLES)[number];

/** Who may manage logins, roles and module permissions. */
export const USER_ADMIN_ROLES: readonly Role[] = ["Admin"];

/**
 * Shared demo logins of the old system. Their password is readable in the old
 * browser code, so the new login refuses them (owner decision, 2026-12-24).
 */
export const DEMO_EMAILS: ReadonlySet<string> = new Set(
  [
    "admin", "design-team", "planning-team", "production-team", "qc-team", "store-team", "billing-team",
    "management", "hr-admin", "hr.admin", "employee", "site-engineer", "accounts", "sales",
  ].map((name) => `${name}@precast.erp`),
);

export const EMPLOYEE_DOMAIN = "@employee.precast.erp";
export const LABOUR_DOMAIN = "@labour.precast.erp";
export const PORTAL_DOMAIN = "@portal.precast.erp";

/**
 * Logins that never use auth.users.encrypted_password. Supabase holds a password
 * there that can be worked out from the employee code or department name.
 * Employees use the HR password; labour billing uses labour_billing_login.
 */
export function usesPortalPassword(email: string): boolean {
  const e = email.toLowerCase();
  return !e.endsWith(EMPLOYEE_DOMAIN) && !e.endsWith(LABOUR_DOMAIN) && !DEMO_EMAILS.has(e);
}

export function pickRole(roles: readonly string[]): Role | null {
  const known = ROLES.filter((r) => roles.includes(r));
  return known.includes("Admin") ? "Admin" : (known[0] ?? null);
}
