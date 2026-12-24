/**
 * Employee code of a signed-in user. Logins are not linked by a user_id column:
 * an employee's login email is <employee code>@employee.precast.erp.
 * An empty result means "not linked to an employee". Never replace it with a default
 * code: that shows one employee's leave and payslips to someone else.
 */
type LoginUser = { email?: string | null; user_metadata?: Record<string, any> | null } | null | undefined;

export const UNLINKED_LOGIN_MESSAGE = "This login is not linked to an employee. Please contact HR.";

export function employeeCodeFromEmail(user: LoginUser): string {
  const email = String(user?.email || "").toLowerCase();
  if (!email.endsWith("@employee.precast.erp")) return "";
  const code = email.split("@")[0].trim().toUpperCase();
  return code === "EMPLOYEE" ? "" : code;
}

/** Also accepts the code stored when an administrator created the login. */
export function employeeCodeFromLogin(user: LoginUser): string {
  return employeeCodeFromEmail(user) || String(user?.user_metadata?.emp_code || "").trim().toUpperCase();
}
