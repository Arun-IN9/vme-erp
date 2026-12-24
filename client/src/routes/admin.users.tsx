import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import bcrypt from "bcryptjs";
import { supabase } from "@/integrations/supabase/client";
import { authClient } from "@/lib/auth-client";
import { EXPRESS_AUTH } from "@/lib/auth-mode";
import {
  createLabourLogin, deleteEmployeeLogin, deleteLabourLogin, fetchEmployeeAuth, fetchEmployeeRows, fetchLabourLogins,
  resetEmployeePassword, resetLabourPassword, usePortalUserFns,
} from "@/lib/admin-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  KeyRound, Users, Search, UserPlus, Trash2, Factory, IdCard, Loader2, ShieldCheck, Eye, EyeOff, Plus, Copy, Check, ExternalLink
} from "lucide-react";
import { ROLES, useRoleState } from "@/lib/roles";

const PORTAL_ROLES = ROLES.filter((r) => r !== "Employee");
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import { generateSalt, hashPasswordWithSalt } from "@/lib/nmr-auth";
import type { PortalUser } from "@/lib/admin-users.functions";

export const Route = createFileRoute("/admin/users")({
  head: () => ({
    meta: [
      { title: "User Management · VME Precast ERP" },
      { name: "description", content: "Administrator console to manage ERP logins, roles and password resets." },
      { property: "og:title", content: "User Management · VME Precast ERP" },
      { property: "og:description", content: "Administrator console to manage ERP logins, roles and password resets." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: UserManagementPage,
});

async function fetchSupabaseEmployeeRows() {
  const [staffRows, mgmtRows, bcRows] = await Promise.all([
    fetchAllRange(() => (supabase as any).from("vme_staff").select("emp_id, name, department, department_id, designation, created_at").order("emp_id")),
    fetchAllRange(() => (supabase as any).from("vme_management").select("emp_id, name, department, department_id, designation, created_at").order("emp_id")),
    fetchAllRange(() => (supabase as any).from("blue_collar_employees").select("emp_id, name, department, department_id, designation, created_at").order("emp_id")),
  ]);
  return { staffRows, mgmtRows, bcRows };
}

type ResetTarget =
  | { kind: "portal"; id: string; label: string }
  | { kind: "employee"; id: string; label: string }
  | { kind: "nmr"; id: string; label: string };

// Server functions on this page require a bearer token. Wait for the Supabase
// session to hydrate before firing them, otherwise they throw "Unauthorized".
function useSessionReady() {
  const [state, setState] = useState<"loading" | "in" | "out">("loading");
  useEffect(() => {
    let active = true;
    authClient.getSession().then(({ data }) => {
      if (active) setState(data.session ? "in" : "out");
    });
    const { data: sub } = authClient.onAuthStateChange((_e, session) => {
      if (active) setState(session ? "in" : "out");
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);
  return state;
}

function useTablePagination<T>(items: T[], defaultSize: number | "all" = 20) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number | "all">(defaultSize);

  const total = items.length;
  const totalPages = pageSize === "all" ? 1 : Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    if (page !== safePage) setPage(safePage);
  }, [page, safePage]);

  const pagedItems = useMemo(() => {
    if (pageSize === "all") return items;
    const start = (safePage - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, pageSize, safePage]);

  const startIdx = total === 0 ? 0 : pageSize === "all" ? 1 : (safePage - 1) * pageSize + 1;
  const endIdx = pageSize === "all" ? total : Math.min(total, safePage * pageSize);

  return {
    page: safePage,
    setPage,
    pageSize,
    setPageSize: (next: number | "all") => {
      setPageSize(next);
      setPage(1);
    },
    total,
    totalPages,
    startIdx,
    endIdx,
    pagedItems,
  };
}

function TablePaginationBar({
  page,
  totalPages,
  pageSize,
  total,
  startIdx,
  endIdx,
  onPageChange,
  onPageSizeChange,
}: {
  page: number;
  totalPages: number;
  pageSize: number | "all";
  total: number;
  startIdx: number;
  endIdx: number;
  onPageChange: (p: number) => void;
  onPageSizeChange: (s: number | "all") => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 mt-2 border-t border-border text-xs text-muted-foreground">
      <div className="flex items-center gap-2">
        <span>Rows:</span>
        <Select
          value={String(pageSize)}
          onValueChange={(v) => onPageSizeChange(v === "all" ? "all" : Number(v))}
        >
          <SelectTrigger className="h-7 w-20 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="20">20</SelectItem>
            <SelectItem value="50">50</SelectItem>
            <SelectItem value="100">100</SelectItem>
            <SelectItem value="all">All</SelectItem>
          </SelectContent>
        </Select>
        <span>
          {total === 0 ? "0 results" : `Showing ${startIdx}–${endIdx} of ${total}`}
        </span>
      </div>
      {pageSize !== "all" && totalPages > 1 && (
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-2 text-xs"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            Prev
          </Button>
          <span className="px-1.5">
            Page {page} of {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-2 text-xs"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}

function UserManagementPage() {
  const { role } = useRoleState();
  const isAdmin = role === "Admin";
  const [resetTarget, setResetTarget] = useState<ResetTarget | null>(null);

  return (
    <div className="w-full px-2 sm:px-3 py-2">
      <Tabs defaultValue="portal" className="w-full">
        <TabsList className="w-full sm:w-auto overflow-x-auto justify-start flex-nowrap">
          <TabsTrigger value="portal" className="gap-1.5 whitespace-nowrap"><Users className="w-4 h-4 shrink-0" /> Portal Logins</TabsTrigger>
          <TabsTrigger value="employees" className="gap-1.5 whitespace-nowrap"><IdCard className="w-4 h-4 shrink-0" /> Employee Logins</TabsTrigger>
          <TabsTrigger value="nmr" className="gap-1.5 whitespace-nowrap"><Factory className="w-4 h-4 shrink-0" /> Labour Billing Logins</TabsTrigger>
        </TabsList>

        <TabsContent value="portal" className="mt-2">
          <PortalUsersTab onReset={setResetTarget} isAdmin={isAdmin} />
        </TabsContent>
        <TabsContent value="employees" className="mt-2">
          <EmployeeLoginsTab onReset={setResetTarget} isAdmin={isAdmin} />
        </TabsContent>
        <TabsContent value="nmr" className="mt-2">
          <NmrLoginsTab onReset={setResetTarget} isAdmin={isAdmin} />
        </TabsContent>
      </Tabs>

      <ResetPasswordDialog target={resetTarget} onClose={() => setResetTarget(null)} />
    </div>
  );
}

/* ---------------- Portal users ---------------- */

type EnrichedPortalUser = PortalUser & {
  displayUsername: string;
};

function PortalUsersTab({ onReset, isAdmin }: { onReset: (t: ResetTarget) => void; isAdmin: boolean }) {
  const qc = useQueryClient();
  const { list: fetchUsers, setRole: changeRole, remove: removeUser } = usePortalUserFns();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [addOpen, setAddOpen] = useState(false);
  const session = useSessionReady();

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin_portal_users"],
    queryFn: () => fetchUsers({ data: undefined as any }),
    enabled: session === "in",
    retry: false,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  const enrichedUsers = useMemo<EnrichedPortalUser[]>(() => {
    const rawList = (data || []) as PortalUser[];
    return rawList
      .filter((u) => {
        const emailLower = (u.email || "").trim().toLowerCase();
        return !emailLower.endsWith("@employee.precast.erp") && !emailLower.endsWith("@labour.precast.erp");
      })
      .map((u) => {
        const displayUsername =
          (u.username && u.username.trim()) ||
          (u.user_metadata?.username && String(u.user_metadata.username).trim()) ||
          (u.user_metadata?.full_name && String(u.user_metadata.full_name).trim()) ||
          (u.email ? u.email.split("@")[0] : "User");

        return {
          ...u,
          displayUsername,
        };
      });
  }, [data]);

  const accessor = (u: EnrichedPortalUser, key: string) => {
    if (key === "username") return u.displayUsername || "";
    if (key === "role") return u.roles[0] || "No role";
    if (key === "last") return u.last_sign_in_at ? new Date(u.last_sign_in_at).toLocaleString() : "Never";
    if (key === "email") return u.email || "";
    return "";
  };

  const baseList = useMemo(() => {
    const list = enrichedUsers;
    const q = search.trim().toLowerCase();
    const searched = q
      ? list.filter((u) =>
          u.displayUsername.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.roles.join(" ").toLowerCase().includes(q)
        )
      : list;
    if (roleFilter === "all") return searched;
    if (roleFilter === "__none__") return searched.filter((u) => u.roles.length === 0);
    return searched.filter((u) => u.roles.includes(roleFilter));
  }, [enrichedUsers, search, roleFilter]);

  const optionsFor = (key: string) =>
    Array.from(new Set(baseList.map((u) => accessor(u, key)))).sort((a, b) => a.localeCompare(b));

  const users = useMemo(
    () => applyColumnFilters(baseList, colState, accessor),
    [baseList, colState],
  );
  const portalPag = useTablePagination(users, 20);

  const handleRole = async (userId: string, role: string, empCode?: string) => {
    try {
      await changeRole({ data: { userId, role, empCode } });
      toast.success(`Role updated to ${role}`);
      qc.invalidateQueries({ queryKey: ["admin_employee_auth"] });
      qc.invalidateQueries({ queryKey: ["admin_portal_users"] });
      qc.invalidateQueries({ queryKey: ["user_module_permissions_all"] });
    } catch (e: any) {
      toast.error(e?.message || "Could not update role");
    }
  };

  const handleDelete = async (u: PortalUser) => {
    if (!isAdmin) {
      toast.error("Only Admin can delete logins");
      return;
    }
    if (!confirm(`Delete login ${u.email}? This cannot be undone.`)) return;
    try {
      await removeUser({ data: { userId: u.id } });
      toast.success("User deleted");
      qc.invalidateQueries({ queryKey: ["admin_employee_auth"] });
      qc.invalidateQueries({ queryKey: ["admin_portal_users"] });
    } catch (e: any) {
      toast.error(e?.message || "Could not delete user");
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Filter Section */}
      <Card className="p-2.5 sm:p-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search user name, email or role" className="h-9 pl-8 w-full" />
            </div>
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger className="h-9 w-full sm:w-44"><SelectValue placeholder="All roles" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All roles</SelectItem>
                <SelectItem value="__none__">No role</SelectItem>
                {PORTAL_ROLES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Button size="sm" className="gap-2 w-full sm:w-auto shrink-0" onClick={() => setAddOpen(true)}>
            <UserPlus className="w-4 h-4" /> New User
          </Button>
        </div>
      </Card>

      {/* Table Section */}
      <Card className="overflow-hidden">
        <CardContent className="p-0">
          {session === "out" ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              Please sign in as an administrator to manage users.
            </div>
          ) : isLoading || session === "loading" ? (
            <div className="py-10 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading users…
            </div>
          ) : error ? (
            <div className="py-10 text-center text-sm text-destructive">{(error as any)?.message || "Could not load users"}</div>
          ) : (
            <>
              <div className="overflow-auto max-h-[calc(100vh-250px)]">
                <table className="w-full caption-bottom text-sm">
                  <TableHeader className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 shadow-[0_1px_0_0_hsl(var(--border))]">
                    <TableRow className="bg-slate-100 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-800 [&_th]:font-bold [&_th]:text-black dark:[&_th]:text-white [&_th]:bg-slate-100 dark:[&_th]:bg-slate-800">
                      <TableHead className="w-12 text-center">S.no</TableHead>
                      <TableHead className="min-w-[180px]">
                        <ColumnFilterHeader label="User name / Email" columnKey="username" options={optionsFor("username")} state={colState} onChange={setColState} alwaysShowSearch />
                      </TableHead>
                      <TableHead className="min-w-[160px]">
                        <ColumnFilterHeader label="Role" columnKey="role" options={optionsFor("role")} state={colState} onChange={setColState} alwaysShowSearch />
                      </TableHead>
                      <TableHead className="min-w-[160px]">
                        <ColumnFilterHeader label="Last sign-in" columnKey="last" options={optionsFor("last")} state={colState} onChange={setColState} alwaysShowSearch />
                      </TableHead>
                      <TableHead className="text-right whitespace-nowrap">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {portalPag.pagedItems.map((u, idx) => (
                      <TableRow key={u.id}>
                        <TableCell className="text-center font-medium text-xs text-muted-foreground">
                          {(portalPag.pageSize === "all" ? 0 : (portalPag.page - 1) * portalPag.pageSize) + idx + 1}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-sm">{u.displayUsername}</div>
                          <div className="text-[11px] text-muted-foreground">{u.email}</div>
                        </TableCell>
                        <TableCell>
                          <Select value={u.roles[0] || ""} onValueChange={(v) => handleRole(u.id, v, u.displayUsername)}>
                            <SelectTrigger className="h-8 w-40 sm:w-44">
                              <SelectValue placeholder="No role" />
                            </SelectTrigger>
                            <SelectContent>
                              {PORTAL_ROLES.map((r) => (
                                <SelectItem key={r} value={r}>{r}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                          {u.last_sign_in_at ? new Date(u.last_sign_in_at).toLocaleString() : "Never"}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost" size="sm"
                              className="gap-1 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                              onClick={() => onReset({ kind: "portal", id: u.id, label: u.email })}
                            >
                              <KeyRound className="w-4 h-4" /> <span className="hidden sm:inline">Reset Password</span>
                            </Button>
                            {isAdmin && (
                              <Button
                                variant="ghost" size="icon"
                                className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                                onClick={() => handleDelete(u)}
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                    {users.length === 0 && (
                      <TableRow><TableCell colSpan={5} className="text-center text-sm text-muted-foreground py-8">No portal users found</TableCell></TableRow>
                    )}
                  </TableBody>
                </table>
              </div>
              <div className="px-3 pb-2.5">
                <TablePaginationBar
                  page={portalPag.page}
                  totalPages={portalPag.totalPages}
                  pageSize={portalPag.pageSize}
                  total={portalPag.total}
                  startIdx={portalPag.startIdx}
                  endIdx={portalPag.endIdx}
                  onPageChange={portalPag.setPage}
                  onPageSizeChange={portalPag.setPageSize}
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <NewUserDialog open={addOpen} onOpenChange={setAddOpen} />
    </div>
  );
}

function NewUserDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const { create: addUser } = usePortalUserFns();
  const [userName, setUserName] = useState("");
  const [usernameOrEmail, setUsernameOrEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<string>(PORTAL_ROLES[0] || "Admin");
  const [saving, setSaving] = useState(false);

  const resetForm = () => {
    setUserName("");
    setUsernameOrEmail("");
    setPassword("");
    setShowPassword(false);
    setRole(PORTAL_ROLES[0] || "Admin");
  };

  const submit = async () => {
    const cleanUserName = userName.trim();
    const raw = usernameOrEmail.trim();
    if (!cleanUserName) {
      toast.error("Please enter a user name");
      return;
    }
    if (!raw) {
      toast.error("Please enter a login ID or email address");
      return;
    }
    if (!password || password.length < 5) {
      toast.error("Password must be at least 5 characters");
      return;
    }
    setSaving(true);
    let created = false;
    let lastError: any = null;

    let cleanEmail = raw.toLowerCase();
    let loginHandle = "";
    if (raw.includes("@")) {
      cleanEmail = raw.toLowerCase();
      loginHandle = raw.split("@")[0];
    } else {
      loginHandle = raw;
      cleanEmail = `${raw.toLowerCase()}@portal.precast.erp`;
    }

    // 1. Try server function
    try {
      await addUser({ data: { email: cleanEmail, password, role, empCode: loginHandle, username: cleanUserName } });
      created = true;
    } catch (e: any) {
      lastError = e;
      console.warn("createPortalUser server fn failed, attempting client fallback:", e);
    }

    // 2. Client fallback via signUp + role assign
    if (!EXPRESS_AUTH && !created) {
      try {
        const { data: suData, error: suErr } = await supabase.auth.signUp({
          email: cleanEmail,
          password: password,
          options: {
            data: {
              username: cleanUserName,
              emp_code: loginHandle,
              role: role,
            },
          },
        });
        if (suErr) throw suErr;
        const uid = suData.user?.id;
        if (uid) {
          await supabase.from("user_roles").delete().eq("user_id", uid);
          const { error: insErr } = await (supabase as any)
            .from("user_roles")
            .insert({ user_id: uid, role: role as any, username: cleanUserName });
          if (insErr && /username/i.test(insErr.message || "")) {
            await supabase.from("user_roles").insert({ user_id: uid, role: role as any });
          }
        }
        created = true;
      } catch (err: any) {
        lastError = err;
      }
    }

    if (created) {
      toast.success(`User "${cleanUserName}" created successfully`);
      resetForm();
      qc.invalidateQueries({ queryKey: ["admin_employee_auth"] });
      qc.invalidateQueries({ queryKey: ["admin_portal_users"] });
      qc.invalidateQueries({ queryKey: ["user_module_permissions_all"] });
      onOpenChange(false);
    } else {
      toast.error(lastError?.message || "Could not create user");
    }
    setSaving(false);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) resetForm(); onOpenChange(v); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Portal User</DialogTitle>
          <DialogDescription>Accepts either login ID or email. The account is confirmed immediately and can sign in right away.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block font-medium">User Name</label>
            <Input
              type="text"
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              placeholder="e.g. Rajesh Kumar"
              className="h-9"
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block font-medium">Login ID / Email</label>
            <Input
              type="text"
              value={usernameOrEmail}
              onChange={(e) => setUsernameOrEmail(e.target.value)}
              placeholder="e.g. planner1 or user@precast.erp"
              className="h-9"
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block font-medium">Temporary Password</label>
            <div className="relative">
              <Input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 5 digits"
                className="h-9 pr-10"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-9 w-9 text-muted-foreground hover:text-foreground"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </Button>
            </div>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block font-medium">Role</label>
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PORTAL_ROLES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={saving}>{saving ? "Creating…" : "Create User"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Employee code logins ---------------- */

type EmployeeLoginRow = {
  emp_code: string;
  emp_name: string;
  department: string;
  designation: string;
  role: string;
  source_table: "vme_staff" | "vme_management" | "blue_collar_employees";
  auth_user_id: string | null;
  auth_email: string;
  last_sign_in_at: string | null;
  created_at: string;
};

async function fetchAllRange<T = any>(
  buildQuery: () => any,
): Promise<T[]> {
  const out: T[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await buildQuery().range(offset, offset + 999);
    if (error) throw error;
    const rows = Array.isArray(data) ? data : [];
    out.push(...rows);
    if (rows.length < 1000) break;
    offset += 1000;
  }
  return out;
}

function EmployeeLoginsTab({ onReset, isAdmin }: { onReset: (t: ResetTarget) => void; isAdmin: boolean }) {
  const qc = useQueryClient();
  const { setRole: changeRole, remove: removeUser } = usePortalUserFns();
  const session = useSessionReady();
  const [search, setSearch] = useState("");
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const { data: empAuthRows } = useQuery({
    queryKey: ["admin_employee_auth"],
    queryFn: async () => {
      if (EXPRESS_AUTH) return fetchEmployeeAuth();
      try {
        return await fetchAllRange<{ id: string; email: string; last_sign_in_at: string | null; roles: string[] }>(
          () => (supabase as any).rpc("admin_list_employee_auth"),
        );
      } catch {
        return [];
      }
    },
    enabled: session === "in",
    retry: false,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  const authByEmpCode = useMemo(() => {
    const map = new Map<string, { id: string; email: string; last_sign_in_at: string | null; roles: string[] }>();
    (empAuthRows || []).forEach((u) => {
      const emailLower = (u.email || "").trim().toLowerCase();
      if (emailLower.endsWith("@employee.precast.erp")) {
        const prefix = emailLower.split("@")[0].toUpperCase();
        if (prefix && prefix !== "EMPLOYEE") map.set(prefix, u);
      }
    });
    return map;
  }, [empAuthRows]);

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin_employee_codes"],
    queryFn: async () => {
      // Query only vme_staff, vme_management, and blue_collar_employees in 1000-row chunks (excluding subcontractor_labour)
      const { staffRows, mgmtRows, bcRows } = EXPRESS_AUTH ? await fetchEmployeeRows() : await fetchSupabaseEmployeeRows();

      const byCode = new Map<string, {
        emp_code: string;
        emp_name: string;
        department: string;
        designation: string;
        source_table: "vme_staff" | "vme_management" | "blue_collar_employees";
        created_at: string;
      }>();

      const pushRow = (r: any, source_table: "vme_staff" | "vme_management" | "blue_collar_employees") => {
        const clean = String(r.emp_id ?? "").trim().toUpperCase();
        if (!clean || byCode.has(clean)) return;
        const dept = (r.department && String(r.department).trim()) || (r.department_id && String(r.department_id).trim()) || "—";
        byCode.set(clean, {
          emp_code: clean,
          emp_name: (r.name && String(r.name).trim()) || clean,
          department: dept,
          designation: (r.designation && String(r.designation).trim()) || "—",
          source_table,
          created_at: r.created_at ? String(r.created_at) : "",
        });
      };

      staffRows.forEach((r) => pushRow(r, "vme_staff"));
      mgmtRows.forEach((r) => pushRow(r, "vme_management"));
      bcRows.forEach((r) => pushRow(r, "blue_collar_employees"));

      return Array.from(byCode.values()).sort((a, b) => a.emp_code.localeCompare(b.emp_code));
    },
  });

  const enrichedRows = useMemo<EmployeeLoginRow[]>(() => {
    return (data || []).map((r) => {
      const unpadded = !isNaN(Number(r.emp_code)) ? String(parseInt(r.emp_code, 10)) : r.emp_code;
      const padded = !isNaN(Number(r.emp_code)) ? String(parseInt(r.emp_code, 10)).padStart(5, "0") : r.emp_code;
      const authUser =
        authByEmpCode.get(r.emp_code) ||
        authByEmpCode.get(padded) ||
        authByEmpCode.get(unpadded) ||
        null;

      return {
        emp_code: r.emp_code,
        emp_name: r.emp_name,
        department: r.department,
        designation: r.designation,
        role: authUser?.roles?.[0] || "Employee",
        source_table: r.source_table,
        auth_user_id: authUser?.id || null,
        auth_email: authUser?.email || `${r.emp_code.toLowerCase()}@employee.precast.erp`,
        last_sign_in_at: authUser?.last_sign_in_at || null,
        created_at: r.created_at,
      };
    });
  }, [data, authByEmpCode]);

  const accessor = (r: EmployeeLoginRow, key: string) => {
    if (key === "emp_code") return r.emp_code || "";
    if (key === "emp_name") return r.emp_name || "";
    if (key === "department") return r.department || "—";
    if (key === "designation") return r.designation || "—";
    if (key === "role") return r.role || "Employee";
    if (key === "last") return r.last_sign_in_at ? new Date(r.last_sign_in_at).toLocaleString() : "Never";
    return "";
  };

  const baseList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q
      ? enrichedRows.filter((r) =>
          r.emp_code.toLowerCase().includes(q) ||
          r.emp_name.toLowerCase().includes(q) ||
          r.department.toLowerCase().includes(q) ||
          r.designation.toLowerCase().includes(q) ||
          r.role.toLowerCase().includes(q)
        )
      : enrichedRows;
  }, [enrichedRows, search]);

  const optionsFor = (key: string) =>
    Array.from(new Set(baseList.map((r) => accessor(r, key)))).sort((a, b) => a.localeCompare(b));

  const rows = useMemo(() => applyColumnFilters(baseList, colState, accessor), [baseList, colState]);
  const empPag = useTablePagination(rows, 20);

  const handleRole = async (userId: string, role: string, empCode: string) => {
    try {
      await changeRole({ data: { userId, role, empCode } });
      toast.success(`Role updated to ${role}`);
      qc.invalidateQueries({ queryKey: ["admin_employee_auth"] });
      qc.invalidateQueries({ queryKey: ["admin_portal_users"] });
      qc.invalidateQueries({ queryKey: ["user_module_permissions_all"] });
    } catch (e: any) {
      toast.error(e?.message || "Could not update role");
    }
  };

  const handleDelete = async (r: EmployeeLoginRow) => {
    if (!isAdmin) {
      toast.error("Only Admin can delete logins");
      return;
    }
    if (!confirm(`Delete login for ${r.emp_code} (${r.emp_name})? This will remove their login access (their HR record will be kept).`)) return;
    try {
      if (EXPRESS_AUTH) {
        await deleteEmployeeLogin(r.emp_code);
      } else {
        // Run server-side Admin-checked delete before clearing the HR password column
        if (r.auth_user_id) {
          await removeUser({ data: { userId: r.auth_user_id } });
        }

        const { error: pwdErr } = await (supabase as any)
          .from(r.source_table)
          .update({ password: null })
          .eq("emp_id", r.emp_code);
        if (pwdErr) throw pwdErr;
      }

      toast.success(`Login for ${r.emp_code} deleted`);
      qc.invalidateQueries({ queryKey: ["admin_employee_auth"] });
      qc.invalidateQueries({ queryKey: ["admin_employee_codes"] });
      qc.invalidateQueries({ queryKey: ["admin_portal_users"] });
    } catch (e: any) {
      toast.error(e?.message || "Could not delete employee login");
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Filter Section */}
      <Card className="p-2.5 sm:p-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search code, name, dept or role" className="h-9 pl-8 w-full" />
          </div>
          <span className="text-xs text-muted-foreground">{rows.length} employees</span>
        </div>
      </Card>

      {/* Table Section */}
      <Card className="overflow-hidden">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="py-10 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading employee logins…
            </div>
          ) : error ? (
            <div className="py-10 text-center text-sm text-destructive">{(error as any)?.message || "Could not load employee logins"}</div>
          ) : (
            <>
              <div className="overflow-auto max-h-[calc(100vh-250px)]">
                <table className="w-full caption-bottom text-sm">
                  <TableHeader className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 shadow-[0_1px_0_0_hsl(var(--border))]">
                    <TableRow className="bg-slate-100 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-800 [&_th]:font-bold [&_th]:text-black dark:[&_th]:text-white [&_th]:bg-slate-100 dark:[&_th]:bg-slate-800">
                      <TableHead className="w-12 text-center">S.no</TableHead>
                      <TableHead className="min-w-[110px]">
                        <ColumnFilterHeader label="Emp Code" columnKey="emp_code" options={optionsFor("emp_code")} state={colState} onChange={setColState} alwaysShowSearch />
                      </TableHead>
                      <TableHead className="min-w-[180px]">
                        <ColumnFilterHeader label="Emp Name" columnKey="emp_name" options={optionsFor("emp_name")} state={colState} onChange={setColState} alwaysShowSearch />
                      </TableHead>
                      <TableHead className="min-w-[140px]">
                        <ColumnFilterHeader label="Department" columnKey="department" options={optionsFor("department")} state={colState} onChange={setColState} alwaysShowSearch />
                      </TableHead>
                      <TableHead className="min-w-[140px]">
                        <ColumnFilterHeader label="Designation" columnKey="designation" options={optionsFor("designation")} state={colState} onChange={setColState} alwaysShowSearch />
                      </TableHead>
                      <TableHead className="min-w-[160px]">
                        <ColumnFilterHeader label="Role" columnKey="role" options={optionsFor("role")} state={colState} onChange={setColState} alwaysShowSearch />
                      </TableHead>
                      <TableHead className="min-w-[150px]">
                        <ColumnFilterHeader label="Last sign-in" columnKey="last" options={optionsFor("last")} state={colState} onChange={setColState} alwaysShowSearch />
                      </TableHead>
                      <TableHead className="text-right whitespace-nowrap">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {empPag.pagedItems.map((r, idx) => (
                      <TableRow key={r.emp_code}>
                        <TableCell className="text-center font-medium text-xs text-muted-foreground">
                          {(empPag.pageSize === "all" ? 0 : (empPag.page - 1) * empPag.pageSize) + idx + 1}
                        </TableCell>
                        <TableCell className="font-semibold mono text-xs whitespace-nowrap">{r.emp_code}</TableCell>
                        <TableCell>
                          <div className="font-medium text-sm">{r.emp_name}</div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="font-normal text-xs whitespace-nowrap">{r.department}</Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{r.designation}</TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="font-normal text-xs">{r.role}</Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                          {r.last_sign_in_at ? new Date(r.last_sign_in_at).toLocaleString() : "Never"}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost" size="sm"
                              className="gap-1 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                              onClick={() => onReset({ kind: "employee", id: r.emp_code, label: `Employee ${r.emp_code}` })}
                            >
                              <KeyRound className="w-4 h-4" /> <span className="hidden sm:inline">Reset Password</span>
                            </Button>
                            {isAdmin && (
                              <Button
                                variant="ghost" size="icon"
                                className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                                onClick={() => handleDelete(r)}
                                title={`Delete login for ${r.emp_code}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                    {rows.length === 0 && (
                      <TableRow><TableCell colSpan={8} className="text-center text-sm text-muted-foreground py-8">No employee logins found</TableCell></TableRow>
                    )}
                  </TableBody>
                </table>
              </div>
              <div className="px-3 pb-2.5">
                <TablePaginationBar
                  page={empPag.page}
                  totalPages={empPag.totalPages}
                  pageSize={empPag.pageSize}
                  total={empPag.total}
                  startIdx={empPag.startIdx}
                  endIdx={empPag.endIdx}
                  onPageChange={empPag.setPage}
                  onPageSizeChange={empPag.setPageSize}
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* ---------------- Labour Billing logins ---------------- */

function NmrLoginsTab({ onReset, isAdmin }: { onReset: (t: ResetTarget) => void; isAdmin: boolean }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);

  const handleDelete = async (r: { s_no: number; username: string }) => {
    if (!isAdmin) {
      toast.error("Only Admin can delete logins");
      return;
    }
    if (!confirm(`Delete labour billing login "${r.username}"? This cannot be undone.`)) return;
    try {
      if (EXPRESS_AUTH) {
        await deleteLabourLogin(r.s_no);
      } else {
        const { error } = await (supabase as any)
          .from("labour_billing_login")
          .delete()
          .eq("s_no", r.s_no);
        if (error) throw error;
      }
      toast.success(`Login "${r.username}" deleted`);
      qc.invalidateQueries({ queryKey: ["admin_nmr_logins"] });
    } catch (e: any) {
      toast.error(e?.message || "Could not delete login");
    }
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin_nmr_logins"],
    queryFn: async () => {
      if (EXPRESS_AUTH) return fetchLabourLogins();
      const { data, error } = await (supabase as any)
        .from("labour_billing_login")
        .select("s_no, username, last_sign_in_at, updated_at")
        .order("s_no");
      if (error) throw error;
      return (data || []) as Array<{
        s_no: number;
        username: string;
        last_sign_in_at: string | null;
        updated_at: string | null;
      }>;
    },
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  type NmrRow = {
    s_no: number;
    username: string;
    last_sign_in_at: string | null;
    updated_at: string | null;
  };
  const accessor = (r: NmrRow, key: string) => {
    if (key === "username") return r.username || "";
    if (key === "last_sign_in") return r.last_sign_in_at ? new Date(r.last_sign_in_at).toLocaleString() : "Never";
    if (key === "updated") return r.updated_at ? new Date(r.updated_at).toLocaleString() : "—";
    return "";
  };

  const baseList = useMemo(() => {
    const list = (data || []) as NmrRow[];
    const q = search.trim().toLowerCase();
    return q ? list.filter((r) => r.username?.toLowerCase().includes(q)) : list;
  }, [data, search]);

  const optionsFor = (key: string) =>
    Array.from(new Set(baseList.map((r) => accessor(r, key)))).sort((a, b) => a.localeCompare(b));
  const rows = useMemo(() => applyColumnFilters(baseList, colState, accessor), [baseList, colState]);
  const nmrPag = useTablePagination(rows, 20);

  return (
    <div className="space-y-2.5">
      {/* Filter Section */}
      <Card className="p-2.5 sm:p-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search username" className="h-9 pl-8 w-full" />
          </div>
          <Button size="sm" className="gap-2 w-full sm:w-auto shrink-0" onClick={() => setAddOpen(true)}>
            <Plus className="w-4 h-4" /> New Labour Billing Login
          </Button>
        </div>
      </Card>

      {/* Table Section */}
      <Card className="overflow-hidden">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="py-10 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading labour billing logins…
            </div>
          ) : error ? (
            <div className="py-10 text-center text-sm text-destructive">{(error as any)?.message || "Could not load labour billing logins"}</div>
          ) : (
            <>
              <div className="overflow-auto max-h-[calc(100vh-250px)]">
                <table className="w-full caption-bottom text-sm">
                  <TableHeader className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 shadow-[0_1px_0_0_hsl(var(--border))]">
                    <TableRow className="bg-slate-100 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-800 [&_th]:font-bold [&_th]:text-black dark:[&_th]:text-white [&_th]:bg-slate-100 dark:[&_th]:bg-slate-800">
                      <TableHead className="w-12 text-center">S.no</TableHead>
                      <TableHead className="min-w-[180px]">
                        <ColumnFilterHeader label="Username" columnKey="username" options={optionsFor("username")} state={colState} onChange={setColState} alwaysShowSearch />
                      </TableHead>
                      <TableHead className="min-w-[160px]">
                        <ColumnFilterHeader label="Last sign-in" columnKey="last_sign_in" options={optionsFor("last_sign_in")} state={colState} onChange={setColState} alwaysShowSearch />
                      </TableHead>
                      <TableHead className="min-w-[160px]">
                        <ColumnFilterHeader label="Last password change" columnKey="updated" options={optionsFor("updated")} state={colState} onChange={setColState} alwaysShowSearch />
                      </TableHead>
                      <TableHead className="text-right whitespace-nowrap">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {nmrPag.pagedItems.map((r, idx) => (
                      <TableRow key={r.s_no}>
                        <TableCell className="text-center font-medium text-xs text-muted-foreground">
                          {(nmrPag.pageSize === "all" ? 0 : (nmrPag.page - 1) * nmrPag.pageSize) + idx + 1}
                        </TableCell>
                        <TableCell className="font-medium">{r.username}</TableCell>
                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                          {r.last_sign_in_at ? new Date(r.last_sign_in_at).toLocaleString() : "Never"}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                          {r.updated_at ? new Date(r.updated_at).toLocaleString() : "—"}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost" size="sm"
                              className="gap-1 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                              onClick={() => onReset({ kind: "nmr", id: r.username, label: r.username })}
                            >
                              <KeyRound className="w-4 h-4" /> <span className="hidden sm:inline">Reset Password</span>
                            </Button>
                            {isAdmin && (
                              <Button
                                variant="ghost" size="icon"
                                className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                                onClick={() => handleDelete(r)}
                                title={`Delete ${r.username}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                    {rows.length === 0 && (
                      <TableRow><TableCell colSpan={5} className="text-center text-sm text-muted-foreground py-8">No labour billing logins found</TableCell></TableRow>
                    )}
                  </TableBody>
                </table>
              </div>
              <div className="px-3 pb-2.5">
                <TablePaginationBar
                  page={nmrPag.page}
                  totalPages={nmrPag.totalPages}
                  pageSize={nmrPag.pageSize}
                  total={nmrPag.total}
                  startIdx={nmrPag.startIdx}
                  endIdx={nmrPag.endIdx}
                  onPageChange={nmrPag.setPage}
                  onPageSizeChange={nmrPag.setPageSize}
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <NewDepartmentLoginDialog open={addOpen} onOpenChange={setAddOpen} />
    </div>
  );
}

function NewDepartmentLoginDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);

  const resetForm = () => {
    setUsername("");
    setPassword("");
    setShowPassword(false);
  };

  const submit = async () => {
    const cleanUser = username.trim();
    if (!cleanUser) {
      toast.error("Username is required");
      return;
    }
    if (!password || password.length < 5) {
      toast.error("Password must be at least 5 characters");
      return;
    }

    setSaving(true);
    try {
      if (EXPRESS_AUTH) {
        await createLabourLogin(cleanUser, password);
        toast.success(`Labour billing login ${cleanUser} created`);
        resetForm();
        qc.invalidateQueries({ queryKey: ["admin_nmr_logins"] });
        onOpenChange(false);
        return;
      }

      const salt = generateSalt();
      const hash = await hashPasswordWithSalt(password, salt);

      let { error } = await (supabase as any)
        .from("labour_billing_login")
        .upsert({
          username: cleanUser,
          password_hash: hash,
          salt: salt,
          updated_at: new Date().toISOString(),
        }, { onConflict: "username" });

      if (error && /pkey|duplicate key/i.test(error.message || "")) {
        const { data: maxRows } = await (supabase as any)
          .from("labour_billing_login")
          .select("s_no")
          .order("s_no", { ascending: false })
          .limit(1);
        const nextSno = (Number(maxRows?.[0]?.s_no) || 0) + 1;
        ({ error } = await (supabase as any)
          .from("labour_billing_login")
          .insert({
            s_no: nextSno,
            username: cleanUser,
            password_hash: hash,
            salt: salt,
            updated_at: new Date().toISOString(),
          }));
      }

      if (error) throw error;

      toast.success(`Labour billing login ${cleanUser} created`);
      resetForm();
      qc.invalidateQueries({ queryKey: ["admin_nmr_logins"] });
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e?.message || "Could not create labour billing login");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) resetForm(); onOpenChange(v); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Labour Billing Login</DialogTitle>
          <DialogDescription>Add a new labour billing / NMR login credential.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block font-medium">Username</label>
            <Input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. Wall Panel, QC Lab, Site A"
              className="h-9"
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block font-medium">Password</label>
            <div className="relative">
              <Input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 5 digits"
                className="h-9 pr-10"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-9 w-9 text-muted-foreground hover:text-foreground"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </Button>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={saving}>{saving ? "Saving…" : "Create Login"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Shared reset dialog ---------------- */

const ADMIN_SET_PASSWORD_SQL = EXPRESS_AUTH ? "" : `-- Run in Supabase SQL Editor once to enable native Portal User password resets:
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION public.admin_set_user_password(_user_id uuid, _new_password text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
BEGIN
  UPDATE auth.users
  SET encrypted_password = extensions.crypt(_new_password, extensions.gen_salt('bf')),
      updated_at = now()
  WHERE id = _user_id;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_user_password(_new_password text, _user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
BEGIN
  UPDATE auth.users
  SET encrypted_password = extensions.crypt(_new_password, extensions.gen_salt('bf')),
      updated_at = now()
  WHERE id = _user_id;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_user_password(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_user_password(uuid, text) TO authenticated, anon;

REVOKE ALL ON FUNCTION public.admin_set_user_password(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_user_password(text, uuid) TO authenticated, anon;`;

function ResetPasswordDialog({ target, onClose }: { target: ResetTarget | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { resetPassword: resetPortal } = usePortalUserFns();
  const [pw, setPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showSqlNotice, setShowSqlNotice] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const close = () => {
    setPw("");
    setConfirmPw("");
    setShowPw(false);
    setShowConfirmPw(false);
    setShowSqlNotice(false);
    setCopiedSql(false);
    onClose();
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(ADMIN_SET_PASSWORD_SQL);
    setCopiedSql(true);
    toast.success("SQL script copied to clipboard!");
    setTimeout(() => setCopiedSql(false), 3000);
  };

  const submit = async () => {
    if (!target) return;
    if (pw.length < 5) {
      toast.error("Password must be at least 5 digits");
      return;
    }
    if (pw !== confirmPw) {
      toast.error("Passwords do not match");
      return;
    }
    setSaving(true);
    try {
      if (EXPRESS_AUTH) {
        if (target.kind === "portal") await resetPortal({ data: { userId: target.id, newPassword: pw } });
        else if (target.kind === "employee") await resetEmployeePassword(target.id, pw);
        else await resetLabourPassword(target.id, pw);
      } else if (target.kind === "portal") {
        let resetDone = false;
        let employeeSynced = false;

        const rawUsername = target.label.includes("@")
          ? target.label.split("@")[0].trim().toUpperCase()
          : target.label.trim().toUpperCase();
        const hashed = bcrypt.hashSync(pw, bcrypt.genSaltSync(10));

        // 1. Sync password to matching HR employee table if this portal user has an employee code
        try {
          const { data: rpcRes, error: rpcErr } = await (supabase as any).rpc("change_employee_password", {
            _emp_code: rawUsername,
            _new_password: hashed,
          });
          if (!rpcErr && rpcRes !== false) employeeSynced = true;
        } catch (e) {
          console.warn("change_employee_password rpc fallback:", e);
        }

        // 2. Direct database RPC to update auth.users with 5 digits
        try {
          const { data: rpcRes, error: rpcErr } = await (supabase as any).rpc("admin_set_user_password", {
            _user_id: target.id,
            _new_password: pw,
          });
          if (!rpcErr && rpcRes) {
            resetDone = true;
          } else {
            const { data: rpcRes2, error: rpcErr2 } = await (supabase as any).rpc("admin_set_user_password", {
              _new_password: pw,
              _user_id: target.id,
            });
            if (!rpcErr2 && rpcRes2) {
              resetDone = true;
            }
          }
        } catch (err) {
          console.warn("admin_set_user_password direct RPC error:", err);
        }

        // 3. Try server function
        if (!resetDone) {
          try {
            await resetPortal({ data: { userId: target.id, newPassword: pw } });
            resetDone = true;
          } catch (err: any) {
            console.warn("resetPortal server fn failed:", err);
          }
        }

        // 4. If current user, try client auth updateUser
        if (!resetDone) {
          try {
            const { data: curUserData } = await supabase.auth.getUser();
            const curEmail = (curUserData?.user?.email || "").trim().toLowerCase();
            const curId = curUserData?.user?.id;
            const targetLabel = (target.label || "").trim().toLowerCase();
            const isCurrentUser = Boolean(
              curUserData?.user && (
                (curId && curId === target.id) ||
                (curEmail && targetLabel && (curEmail === targetLabel || targetLabel.includes(curEmail)))
              )
            );
            if (isCurrentUser) {
              const { error: selfErr } = await supabase.auth.updateUser({ password: pw });
              if (!selfErr) resetDone = true;
            }
          } catch (err) {
            console.warn("Client updateUser fallback:", err);
          }
        }

        qc.invalidateQueries({ queryKey: ["admin_employee_auth"] });
      qc.invalidateQueries({ queryKey: ["admin_portal_users"] });
        qc.invalidateQueries({ queryKey: ["admin_employee_codes"] });

        if (resetDone) {
          toast.success(`Password reset successfully for ${target.label}`);
          close();
        } else {
          toast.error("Supabase SQL function required to update portal passwords. Please run the script below.");
          setShowSqlNotice(true);
        }
      } else if (target.kind === "employee") {
        const rawCode = target.id.trim().toUpperCase();
        const unpaddedCode = !isNaN(Number(rawCode)) ? String(parseInt(rawCode, 10)) : rawCode;
        const hashed = bcrypt.hashSync(pw, bcrypt.genSaltSync(10));

        let updated = false;

        const { data: rpcRes, error: rpcErr } = await (supabase as any).rpc("change_employee_password", {
          _emp_code: rawCode,
          _new_password: hashed,
        });
        if (!rpcErr && rpcRes !== false) {
          updated = true;
        } else if (unpaddedCode !== rawCode) {
          const { data: rpcRes2, error: rpcErr2 } = await (supabase as any).rpc("change_employee_password", {
            _emp_code: unpaddedCode,
            _new_password: hashed,
          });
          if (!rpcErr2 && rpcRes2 !== false) updated = true;
          else if (rpcErr2) throw rpcErr2;
        } else if (rpcErr) {
          throw rpcErr;
        }

        if (!updated) {
          throw new Error(`Employee ${rawCode} was not found in any HR employee table.`);
        }

        qc.invalidateQueries({ queryKey: ["admin_employee_codes"] });
      } else {
        // Department / NMR login
        const salt = generateSalt();
        const hash = await hashPasswordWithSalt(pw, salt);
        let updated = false;

        // 1. Try RPC admin_reset_nmr_password
        try {
          const { error: rpcErr } = await (supabase as any).rpc("admin_reset_nmr_password", {
            _username: target.id,
            _password_hash: hash,
            _salt: salt,
          });
          if (!rpcErr) updated = true;
        } catch (err) {
          console.warn("admin_reset_nmr_password RPC error:", err);
        }

        // 2. Fallback: direct update on public.labour_billing_login table
        if (!updated) {
          const { error: directErr } = await (supabase as any)
            .from("labour_billing_login")
            .update({
              password_hash: hash,
              salt: salt,
              updated_at: new Date().toISOString(),
            })
            .ilike("username", target.id.trim());
          if (directErr) throw directErr;
        }

        qc.invalidateQueries({ queryKey: ["admin_nmr_logins"] });
      }

      toast.success(`Password reset successfully for ${target.label}`);
      close();
    } catch (e: any) {
      toast.error(e?.message || "Could not reset password");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!target} onOpenChange={(v) => { if (!v) close(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><KeyRound className="w-4 h-4 text-primary" /> Reset Password</DialogTitle>
          <DialogDescription>{target ? `Set a new password for ${target.label}.` : ""}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block font-medium">New Password</label>
            <div className="relative">
              <Input
                type={showPw ? "text" : "password"}
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                className="h-9 pr-10"
                placeholder="Minimum 5 digits"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-9 w-9 text-muted-foreground hover:text-foreground"
                onClick={() => setShowPw(!showPw)}
                tabIndex={-1}
                title={showPw ? "Hide password" : "Show password"}
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">Minimum 5 digits</p>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block font-medium">Confirm Password</label>
            <div className="relative">
              <Input
                type={showConfirmPw ? "text" : "password"}
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                className="h-9 pr-10"
                placeholder="Re-enter password"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-9 w-9 text-muted-foreground hover:text-foreground"
                onClick={() => setShowConfirmPw(!showConfirmPw)}
                tabIndex={-1}
                title={showConfirmPw ? "Hide password" : "Show password"}
              >
                {showConfirmPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </Button>
            </div>
          </div>

          {showSqlNotice && (
            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-md text-xs space-y-2 mt-2">
              <div className="font-semibold text-amber-800 dark:text-amber-300">
                Supabase Auth SQL Function Required
              </div>
              <p className="text-muted-foreground">
                Credentials have been saved in employee database. To enable 5-digit password updates directly in Supabase Auth, run this one-time script in your Supabase SQL Editor:
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={handleCopySql}>
                  {copiedSql ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedSql ? "Copied!" : "Copy SQL Script"}
                </Button>
                <a
                  href="https://supabase.com/dashboard/project/unilrxlihebalgvvanct/sql/new"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-primary hover:underline px-2 py-1"
                >
                  Open Supabase SQL Editor <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close}>Cancel</Button>
          <Button onClick={submit} disabled={saving}>{saving ? "Saving…" : "Reset Password"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
