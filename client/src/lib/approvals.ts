import { supabase } from "@/integrations/supabase/client";

export type RequestType = "leave" | "od" | "permission";

const TABLE: Record<RequestType, string> = {
  leave: "hr_leave_requests",
  od: "hr_od_requests",
  permission: "hr_permission_requests",
};

export async function logAction(args: {
  request_type: RequestType;
  request_id: string;
  action: "submitted" | "commented" | "forwarded" | "approved" | "rejected";
  comment?: string;
  from_step?: number;
  to_step?: number;
}) {
  const { data: u } = await supabase.auth.getUser();
  await supabase.from("hr_approval_comments" as any).insert({
    request_type: args.request_type,
    request_id: args.request_id,
    user_id: u.user?.id ?? null,
    action: args.action,
    comment: args.comment ?? null,
    from_step: args.from_step ?? null,
    to_step: args.to_step ?? null,
  });
}

export async function notify(args: {
  user_id: string;
  title: string;
  body?: string;
  link?: string;
}) {
  if (!args.user_id) return;
  await supabase.from("hr_notifications" as any).insert({
    user_id: args.user_id,
    title: args.title,
    body: args.body ?? null,
    link: args.link ?? null,
  });
}

/** Approver action: forward to next step OR finalize if at last step. */
export async function approveRequest(req: {
  type: RequestType;
  id: string;
  current_step: number;
  total_steps: number;
  employee_id: string;
  comment?: string;
}) {
  const isLast = req.current_step >= req.total_steps;
  const { data: u } = await supabase.auth.getUser();
  const update: any = isLast
    ? {
        status: "approved",
        approver_id: u.user?.id ?? null,
        approver_comment: req.comment ?? null,
        approved_at: new Date().toISOString(),
        workflow_step: req.total_steps,
      }
    : {
        workflow_step: req.current_step + 1,
      };
  const { error } = await supabase
    .from(TABLE[req.type] as any)
    .update(update)
    .eq("id", req.id);
  if (error) throw error;

  await logAction({
    request_type: req.type,
    request_id: req.id,
    action: isLast ? "approved" : "forwarded",
    comment: req.comment,
    from_step: req.current_step,
    to_step: isLast ? req.current_step : req.current_step + 1,
  });

  // Notify requester
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.employee_id);
  const empUserId = isUuid ? req.employee_id : null;
  if (empUserId) {
    await notify({
      user_id: empUserId,
      title: isLast
        ? `Your ${req.type} request was approved`
        : `Your ${req.type} request moved to step ${req.current_step + 1}`,
      body: req.comment,
      link: "/me/dashboard",
    });
  }
}

export async function rejectRequest(req: {
  type: RequestType;
  id: string;
  current_step: number;
  employee_id: string;
  comment?: string;
}) {
  const { data: u } = await supabase.auth.getUser();
  const { error } = await supabase
    .from(TABLE[req.type] as any)
    .update({
      status: "rejected",
      approver_id: u.user?.id ?? null,
      approver_comment: req.comment ?? null,
      approved_at: new Date().toISOString(),
    })
    .eq("id", req.id);
  if (error) throw error;

  await logAction({
    request_type: req.type,
    request_id: req.id,
    action: "rejected",
    comment: req.comment,
    from_step: req.current_step,
    to_step: req.current_step,
  });

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.employee_id);
  const empUserId = isUuid ? req.employee_id : null;
  if (empUserId) {
    await notify({
      user_id: empUserId,
      title: `Your ${req.type} request was rejected`,
      body: req.comment,
      link: "/me/dashboard",
    });
  }
}

export async function addComment(req: {
  type: RequestType;
  id: string;
  comment: string;
}) {
  await logAction({
    request_type: req.type,
    request_id: req.id,
    action: "commented",
    comment: req.comment,
  });
}

/** Notify all HR Admin / Admin users about a new request awaiting their action. */
export async function notifyApprovers(type: RequestType, requestId: string) {
  const { data: roleRows } = await supabase
    .from("user_roles" as any)
    .select("user_id, role")
    .in("role", ["HR Admin", "Admin"]);
  const ids = Array.from(new Set(((roleRows || []) as any[]).map((r) => r.user_id))).filter(Boolean);
  await Promise.all(
    ids.map((uid: string) =>
      notify({
        user_id: uid,
        title: `New ${type} request awaiting approval`,
        link: "/hr/approvals",
        body: `Request ${requestId.slice(0, 8)} is pending review.`,
      }),
    ),
  );
}