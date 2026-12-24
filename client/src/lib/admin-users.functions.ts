import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertAdmin(
  context: any,
  allowedModules: string[] = ["admin-user-management", "admin-roles-permissions"]
) {
  try {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "Admin",
    });
    if (isAdmin) return;

    const { data: isHrAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "HR Admin",
    });
    if (isHrAdmin) return;

    const { data: isMgmt } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "Management",
    });
    if (isMgmt) return;
  } catch (err) {
    console.warn("has_role RPC error:", err);
  }

  // Fallback: check user_roles directly in database
  try {
    const { data: roles } = await (context.supabase as any)
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    if (roles && roles.some((r: any) => r.role === "Admin" || r.role === "HR Admin" || r.role === "Management")) {
      return;
    }
  } catch (err) {
    console.warn("Direct user_roles check error:", err);
  }

  // Fallback: check user's email if demo admin
  let authEmail = "";
  let metaEmpCode = "";
  try {
    const { data: authUser } = await context.supabase.auth.getUser();
    authEmail = (authUser?.user?.email || "").toLowerCase();
    metaEmpCode = String(authUser?.user?.user_metadata?.emp_code || "").trim();
    if (
      authEmail &&
      (authEmail === "admin@precast.erp" ||
        authEmail === "hr-admin@precast.erp" ||
        authEmail === "hr.admin@precast.erp" ||
        authEmail === "management@precast.erp")
    ) {
      return;
    }
  } catch {}

  // Fallback: allow users explicitly granted the corresponding module in user_module_permissions
  try {
    const rawCodes = new Set<string>();
    if (authEmail.endsWith("@employee.precast.erp")) {
      const prefix = authEmail.split("@")[0].trim().toUpperCase();
      if (prefix && prefix !== "EMPLOYEE") rawCodes.add(prefix);
    }
    if (metaEmpCode) rawCodes.add(metaEmpCode.toUpperCase());

    const variants = new Set<string>();
    for (const c of rawCodes) {
      variants.add(c);
      if (/^\d+$/.test(c)) {
        variants.add(String(parseInt(c, 10)));
        variants.add(String(parseInt(c, 10)).padStart(5, "0"));
      }
    }

    const orClauses = [`user_id.eq.${context.userId}`];
    for (const v of variants) {
      orClauses.push(`emp_code.eq.${v}`);
    }

    const { data: perms } = await (context.supabase as any)
      .from("user_module_permissions")
      .select("module_key")
      .in("module_key", allowedModules)
      .eq("is_granted", true)
      .or(orClauses.join(","))
      .limit(1);

    if (Array.isArray(perms) && perms.length > 0) {
      return;
    }
  } catch (err) {
    console.warn("user_module_permissions check error:", err);
  }

  throw new Error("Forbidden: administrator access required");
}

export type PortalUser = {
  id: string;
  email: string;
  created_at: string;
  last_sign_in_at: string | null;
  roles: string[];
  username?: string | null;
  user_metadata?: Record<string, any>;
};

export const listPortalUsers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<PortalUser[]> => {
    await assertAdmin(context, ["admin-user-management", "admin-roles-permissions"]);

    // 1. Try DB RPC first (fast, reliable, does not require SUPABASE_SERVICE_ROLE_KEY)
    try {
      const allRpcRows: any[] = [];
      let offset = 0;
      let rpcOk = true;
      while (true) {
        const { data: rpcRows, error: rpcErr } = await (context.supabase as any)
          .rpc("admin_list_portal_users")
          .range(offset, offset + 999);
        if (rpcErr || !Array.isArray(rpcRows)) {
          rpcOk = false;
          break;
        }
        allRpcRows.push(...rpcRows);
        if (rpcRows.length < 1000) break;
        offset += 1000;
      }

      if (rpcOk && allRpcRows.length > 0) {
        return allRpcRows
          .filter((u: any) => !(u.email || "").toLowerCase().endsWith("@employee.precast.erp"))
          .map((u: any) => ({
            id: u.id,
            email: u.email ?? "",
            created_at: u.created_at,
            last_sign_in_at: u.last_sign_in_at ?? null,
            roles: Array.isArray(u.roles) ? u.roles : [],
            username: u.username ?? u.raw_user_meta_data?.username ?? u.user_metadata?.username ?? null,
            user_metadata: u.raw_user_meta_data || u.user_metadata || {},
          }));
      }
    } catch { }

    // 2. Fallback to Supabase Admin API (paginated across all pages)
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const allUsers: any[] = [];
      let page = 1;
      while (true) {
        const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
        if (error || !data?.users) break;
        allUsers.push(...data.users);
        if (data.users.length < 1000) break;
        page++;
      }

      if (allUsers.length > 0) {
        let roleRows: any[] = [];
        const withUser = await (context.supabase as any).from("user_roles").select("user_id, role, username");
        if (!withUser.error && Array.isArray(withUser.data)) {
          roleRows = withUser.data;
        } else {
          const basic = await (context.supabase as any).from("user_roles").select("user_id, role");
          roleRows = basic.data || [];
        }
        const roleMap = new Map<string, string[]>();
        const usernameMap = new Map<string, string>();
        roleRows.forEach((r: any) => {
          const list = roleMap.get(r.user_id) || [];
          list.push(r.role);
          roleMap.set(r.user_id, list);
          if (r.username && !usernameMap.has(r.user_id)) {
            usernameMap.set(r.user_id, String(r.username));
          }
        });

        return allUsers
          .filter((u) => !(u.email ?? "").toLowerCase().endsWith("@employee.precast.erp"))
          .map((u) => ({
            id: u.id,
            email: u.email ?? "",
            created_at: u.created_at,
            last_sign_in_at: u.last_sign_in_at ?? null,
            roles: roleMap.get(u.id) || [],
            username: usernameMap.get(u.id) ?? (u as any).user_metadata?.username ?? null,
            user_metadata: (u as any).user_metadata || {},
          }))
          .sort((a, b) => a.email.localeCompare(b.email));
      }
    } catch { }

    return [];
  });

export const resetPortalUserPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { userId: string; newPassword: string }) => {
    if (!input?.userId) throw new Error("User is required");
    if (!input?.newPassword || input.newPassword.length < 5) {
      throw new Error("Password must be at least 5 digits");
    }
    return input;
  })
  .handler(async ({ data, context }) => {
    // 1. If caller is changing their own password, try updateUser via auth context directly
    if (context.userId === data.userId) {
      try {
        const { error: selfErr } = await context.supabase.auth.updateUser({ password: data.newPassword });
        if (!selfErr) return { ok: true };
      } catch (err: any) {
        console.warn("Self updateUser via context error:", err);
      }
    }

    await assertAdmin(context, ["admin-user-management"]);

    // 2. Try direct database RPC (works for ANY password >= 5 digits, no complexity barriers)
    try {
      const { data: ok, error: rpcErr } = await (context.supabase as any).rpc("admin_set_user_password", {
        _user_id: data.userId,
        _new_password: data.newPassword,
      });
      if (!rpcErr && ok) {
        return { ok: true };
      }
    } catch (err) {
      console.warn("admin_set_user_password RPC attempt:", err);
    }

    // 3. Try Supabase Admin Auth API
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
        password: data.newPassword,
      });
      if (!error) return { ok: true };
      console.warn("supabaseAdmin.updateUserById error:", error.message);
    } catch (err) {
      console.warn("supabaseAdmin import error:", err);
    }

    // 4. Fallback: if all fail, throw an informative message
    throw new Error(
      "Could not update user password. Please execute the 'admin_set_user_password' SQL migration in Supabase SQL Editor or configure SUPABASE_SERVICE_ROLE_KEY."
    );
  });

export const setPortalUserRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { userId: string; role: string; empCode?: string }) => {
    if (!input?.userId || !input?.role) throw new Error("User and role are required");
    return input;
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context, ["admin-user-management"]);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let existingUsername: string | null = null;
    try {
      const { data: prevRows } = await (supabaseAdmin as any)
        .from("user_roles")
        .select("username")
        .eq("user_id", data.userId);
      const found = (prevRows || []).find((r: any) => r?.username && String(r.username).trim() !== "");
      if (found) existingUsername = String(found.username).trim();
    } catch {}

    await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId);
    const resolvedUsername =
      existingUsername ||
      (data.empCode && data.empCode !== "—" ? data.empCode.trim() : null);
    const insertPayload: Record<string, any> = { user_id: data.userId, role: data.role as any };
    if (resolvedUsername) insertPayload.username = resolvedUsername;

    let { error } = await (supabaseAdmin as any).from("user_roles").insert(insertPayload);
    if (error && resolvedUsername && /username/i.test(error.message || "")) {
      ({ error } = await supabaseAdmin
        .from("user_roles")
        .insert({ user_id: data.userId, role: data.role as any }));
    }
    if (error) throw new Error(error.message);

    // Keep user_metadata role in sync
    try {
      await supabaseAdmin.auth.admin.updateUserById(data.userId, {
        user_metadata: { role: data.role },
      });
    } catch {}

    // Clear old custom module overrides so the new role's complete module suite becomes active default
    try {
      // 1. Delete by user_id
      await (supabaseAdmin as any).from("user_module_permissions").delete().eq("user_id", data.userId);

      // 2. Also resolve employee codes and delete by emp_code to clean up any legacy or unpadded overrides
      const codesToDelete = new Set<string>();
      if (data.empCode && data.empCode !== "—") {
        codesToDelete.add(data.empCode.trim().toUpperCase());
      }

      // Extract codes from auth user
      try {
        const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(data.userId);
        if (authUser?.user) {
          const email = (authUser.user.email || "").toLowerCase();
          if (email.endsWith("@employee.precast.erp")) {
            const prefix = email.split("@")[0].toUpperCase();
            if (prefix && prefix !== "EMPLOYEE") codesToDelete.add(prefix);
          }
          if (authUser.user.user_metadata?.emp_code) {
            codesToDelete.add(String(authUser.user.user_metadata.emp_code).toUpperCase());
          }
        }
      } catch {}

      // Expand to variants (padded, unpadded)
      const allVariants = new Set<string>();
      for (const c of codesToDelete) {
        if (!c) continue;
        allVariants.add(c);
        if (!isNaN(Number(c))) {
          allVariants.add(String(parseInt(c, 10)));
          allVariants.add(String(parseInt(c, 10)).padStart(5, "0"));
        }
      }

      if (allVariants.size > 0) {
        await (supabaseAdmin as any)
          .from("user_module_permissions")
          .delete()
          .in("emp_code", Array.from(allVariants));
      }
    } catch (e) {
      console.warn("Could not clear custom module permissions on role change:", e);
    }

    return { ok: true };
  });

export const createPortalUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { email: string; password: string; role: string; empCode?: string; username?: string }) => {
    const raw = (input?.email || "").trim();
    if (!raw) throw new Error("A valid username or email is required");
    if (!input?.password || input.password.length < 5) {
      throw new Error("Password must be at least 5 characters");
    }
    if (!input?.role) throw new Error("Role is required");
    return input;
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context, ["admin-user-management"]);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const rawInput = data.email.trim();
    let authEmail = rawInput.toLowerCase();
    let derivedUsername = "";
    if (rawInput.includes("@")) {
      authEmail = rawInput.toLowerCase();
      derivedUsername = rawInput.split("@")[0];
    } else {
      derivedUsername = rawInput;
      authEmail = `${rawInput.toLowerCase()}@portal.precast.erp`;
    }
    const username = (data.username || "").trim() || derivedUsername;

    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: authEmail,
      password: data.password,
      email_confirm: true,
      user_metadata: {
        username: username,
        emp_code: data.empCode || username,
        role: data.role,
      },
    });
    if (error) throw new Error(error.message);
    const userId = created.user?.id;
    if (userId) {
      await supabaseAdmin.from("user_roles").delete().eq("user_id", userId);
      const { error: insErr } = await (supabaseAdmin as any)
        .from("user_roles")
        .insert({ user_id: userId, role: data.role as any, username });
      if (insErr && /username/i.test(insErr.message || "")) {
        await supabaseAdmin.from("user_roles").insert({ user_id: userId, role: data.role as any });
      }
    }
    return { ok: true };
  });

export const deletePortalUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { userId: string }) => {
    if (!input?.userId) throw new Error("User is required");
    return input;
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context, ["admin-user-management"]);
    if (data.userId === context.userId) throw new Error("You cannot delete your own account");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId);
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
