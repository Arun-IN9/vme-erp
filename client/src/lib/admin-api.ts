import { useServerFn } from "@tanstack/react-start";
import {
  createPortalUser, deletePortalUser, listPortalUsers, resetPortalUserPassword, setPortalUserRole, type PortalUser,
} from "@/lib/admin-users.functions";
import { EXPRESS_AUTH } from "@/lib/auth-mode";
import { apiFetch } from "@/lib/express-auth";

/** User administration on our own server. Used only when EXPRESS_AUTH is on. */

type EmployeeTable = "vme_staff" | "vme_management" | "blue_collar_employees" | "subcontractor_labour";
export interface EmployeeLogin {
  source_table: EmployeeTable;
  emp_code: string;
  emp_name: string | null;
  department: string | null;
  department_id: string | null;
  designation: string | null;
  created_at: string | null;
}
export interface EmployeeAuth {
  id: string;
  email: string;
  last_sign_in_at: string | null;
  roles: string[];
}
export interface LabourLogin {
  s_no: number;
  username: string;
  last_sign_in_at: string | null;
  updated_at: string | null;
}
export interface PermissionRow {
  emp_code: string;
  user_id: string | null;
  module_key: string;
  is_granted: boolean;
}

const post = (path: string, body: unknown) => apiFetch(path, { method: "POST", body });
const seg = encodeURIComponent;

/** Rows in the shape the HR tables have, as the screens expect them. */
export async function fetchEmployeeRows() {
  const { employees } = await apiFetch<{ employees: EmployeeLogin[] }>("/api/admin/employee-logins");
  const of = (table: EmployeeTable) =>
    employees.filter((e) => e.source_table === table).map((e) => ({ ...e, emp_id: e.emp_code, name: e.emp_name }));
  return { staffRows: of("vme_staff"), mgmtRows: of("vme_management"), bcRows: of("blue_collar_employees") };
}
export const fetchEmployeeAuth = async () => (await apiFetch<{ logins: EmployeeAuth[] }>("/api/admin/employee-logins")).logins;
export const fetchLabourLogins = async () => (await apiFetch<{ logins: LabourLogin[] }>("/api/admin/labour-logins")).logins;
export const fetchPermissionRows = async () => (await apiFetch<{ permissions: PermissionRow[] }>("/api/admin/permissions")).permissions;

export const deleteEmployeeLogin = (code: string) => apiFetch(`/api/admin/employees/${seg(code)}/login`, { method: "DELETE" });
export const resetEmployeePassword = (code: string, newPassword: string) => post(`/api/admin/employees/${seg(code)}/password`, { newPassword });
export const createLabourLogin = (username: string, password: string) => post("/api/admin/labour-logins", { username, password });
export const deleteLabourLogin = (sNo: number) => apiFetch(`/api/admin/labour-logins/${sNo}`, { method: "DELETE" });
export async function resetLabourPassword(username: string, newPassword: string) {
  const row = (await fetchLabourLogins()).find((l) => l.username.trim().toLowerCase() === username.trim().toLowerCase());
  if (!row) throw new Error("This labour billing login does not exist.");
  return post(`/api/admin/labour-logins/${row.s_no}/password`, { newPassword });
}
export const savePermissions = (body: { userId: string | null; empCode: string | null; modules: string[] | null }) =>
  apiFetch("/api/admin/permissions", { method: "PUT", body });

/** Portal user actions with the same arguments as the server functions in admin-users.functions.ts. */
interface PortalUserFns {
  list(input: { data: any }): Promise<PortalUser[]>;
  create(input: { data: { email: string; password: string; role: string; empCode?: string; username?: string } }): Promise<unknown>;
  setRole(input: { data: { userId: string; role: string; empCode?: string } }): Promise<unknown>;
  resetPassword(input: { data: { userId: string; newPassword: string } }): Promise<unknown>;
  remove(input: { data: { userId: string } }): Promise<unknown>;
}
const expressFns: PortalUserFns = {
  list: async () => (await apiFetch<{ users: PortalUser[] }>("/api/admin/users")).users,
  create: ({ data }) => post("/api/admin/users", { login: data.email, name: data.username || data.email, password: data.password, role: data.role }),
  setRole: ({ data }) => apiFetch(`/api/admin/users/${data.userId}/role`, { method: "PUT", body: { role: data.role } }),
  resetPassword: ({ data }) => post(`/api/admin/users/${data.userId}/password`, { newPassword: data.newPassword }),
  remove: ({ data }) => apiFetch(`/api/admin/users/${data.userId}`, { method: "DELETE" }),
};

// EXPRESS_AUTH never changes while the app runs, so the hooks are always called in the same order.
export const usePortalUserFns: () => PortalUserFns = EXPRESS_AUTH
  ? () => expressFns
  : () => ({
      list: useServerFn(listPortalUsers),
      create: useServerFn(createPortalUser),
      setRole: useServerFn(setPortalUserRole),
      resetPassword: useServerFn(resetPortalUserPassword),
      remove: useServerFn(deletePortalUser),
    });
