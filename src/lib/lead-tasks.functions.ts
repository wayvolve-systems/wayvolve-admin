import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { authorizeCaller } from "./server-authorization";
import { ASSIGNABLE_ROLES, buildIlikeOrExpression, MAX_SEARCH_LENGTH } from "./leads.functions";
import { applyLeadStatusScope, type LeadStatusScope } from "./lead-status";
import { isPendingTaskView, normalizeTaskView, type TaskView } from "./task-overdue";

export const TASK_TITLE_MAX_LENGTH = 200;
export const TASK_DESCRIPTION_MAX_LENGTH = 2000;


const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(value: unknown): string {
  if (typeof value !== "string" || !UUID_RE.test(value)) throw new Error("INVALID_ID");
  return value;
}

function sanitizeTitle(raw: unknown): string {
  if (typeof raw !== "string") throw new Error("INVALID_TITLE");
  const trimmed = raw.trim();
  if (trimmed.length < 1) throw new Error("INVALID_TITLE");
  if (trimmed.length > TASK_TITLE_MAX_LENGTH) throw new Error("TITLE_TOO_LONG");
  return trimmed;
}

function sanitizeDescription(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") throw new Error("INVALID_DESCRIPTION");
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > TASK_DESCRIPTION_MAX_LENGTH) throw new Error("DESCRIPTION_TOO_LONG");
  return trimmed;
}

function sanitizeDueAt(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw !== "string") throw new Error("INVALID_DUE_AT");
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) throw new Error("INVALID_DUE_AT");
  return new Date(ms).toISOString();
}

function sanitizeAssignedTo(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;
  return assertUuid(raw);
}

export type LeadTask = {
  id: string;
  lead_id: string;
  title: string;
  description: string | null;
  due_at: string | null;
  assigned_to: string | null;
  assigned_full_name: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  created_by: string;
  created_by_full_name: string | null;
};

const TASK_COLUMNS =
  "id, lead_id, title, description, due_at, assigned_to, completed_at, created_at, updated_at, created_by";

async function decorateTasks(
  supabase: SupabaseClient,
  rows: Array<{
    id: string;
    lead_id: string;
    title: string;
    description: string | null;
    due_at: string | null;
    assigned_to: string | null;
    completed_at: string | null;
    created_at: string;
    updated_at: string;
    created_by: string;
  }>,
): Promise<LeadTask[]> {
  if (rows.length === 0) return [];
  const ids = new Set<string>();
  for (const r of rows) {
    if (r.assigned_to) ids.add(r.assigned_to);
    if (r.created_by) ids.add(r.created_by);
  }
  let nameById = new Map<string, string | null>();
  if (ids.size > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", Array.from(ids));
    nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name]));
  }
  return rows.map((r) => ({
    ...r,
    assigned_full_name: r.assigned_to ? (nameById.get(r.assigned_to) ?? null) : null,
    created_by_full_name: r.created_by ? (nameById.get(r.created_by) ?? null) : null,
  }));
}

async function validateAssignee(supabase: SupabaseClient, assignedTo: string): Promise<void> {
  const { data: roleRow, error: rErr } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", assignedTo)
    .maybeSingle();
  if (rErr) throw new Error(rErr.message);
  if (!roleRow || !(ASSIGNABLE_ROLES as readonly string[]).includes(roleRow.role)) {
    throw new Error("INVALID_ASSIGNEE");
  }
  const { data: prof, error: pErr } = await supabase
    .from("profiles")
    .select("is_active")
    .eq("id", assignedTo)
    .maybeSingle();
  if (pErr) throw new Error(pErr.message);
  if (!prof?.is_active) throw new Error("INVALID_ASSIGNEE");
}

async function refetchTask(supabase: SupabaseClient, taskId: string): Promise<LeadTask | null> {
  const { data } = await supabase
    .from("lead_tasks")
    .select(TASK_COLUMNS)
    .eq("id", taskId)
    .maybeSingle();
  if (!data) return null;
  const [decorated] = await decorateTasks(supabase, [data]);
  return decorated;
}

export type TaskMutationResult =
  | { ok: true; task: LeadTask }
  | { ok: false; reason: "not_updatable" };

export type TaskDeleteResult =
  | { ok: true; leadId: string }
  | { ok: false; reason: "not_updatable" };

export const listLeadTasks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string }) => ({ leadId: assertUuid(input?.leadId) }))
  .handler(async ({ data, context }): Promise<LeadTask[]> => {
    const { supabase, userId } = context;
    await authorizeCaller(supabase, userId, "leads.view");
    const { data: rows, error } = await supabase
      .from("lead_tasks")
      .select(TASK_COLUMNS)
      .eq("lead_id", data.leadId);
    if (error) throw new Error(error.message);
    return decorateTasks(supabase, rows ?? []);
  });

export const createLeadTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      leadId: string;
      title: string;
      description?: string | null;
      dueAt?: string | null;
      assignedTo?: string | null;
    }) => ({
      leadId: assertUuid(input?.leadId),
      title: sanitizeTitle(input?.title),
      description: sanitizeDescription(input?.description),
      dueAt: sanitizeDueAt(input?.dueAt),
      assignedTo: sanitizeAssignedTo(input?.assignedTo),
    }),
  )
  .handler(async ({ data, context }): Promise<TaskMutationResult> => {
    const { supabase, userId } = context;
    await authorizeCaller(supabase, userId, "leads.update");
    if (data.assignedTo && data.assignedTo !== userId) {
      await authorizeCaller(supabase, userId, "leads.assign");
    }
    if (data.assignedTo) await validateAssignee(supabase, data.assignedTo);

    const { data: inserted, error } = await supabase
      .from("lead_tasks")
      .insert({
        lead_id: data.leadId,
        title: data.title,
        description: data.description,
        due_at: data.dueAt,
        assigned_to: data.assignedTo,
        created_by: userId,
      })
      .select(TASK_COLUMNS)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!inserted) return { ok: false, reason: "not_updatable" };
    const [task] = await decorateTasks(supabase, [inserted]);
    return { ok: true, task };
  });

export const updateLeadTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      taskId: string;
      title: string;
      description?: string | null;
      dueAt?: string | null;
      assignedTo?: string | null;
    }) => ({
      taskId: assertUuid(input?.taskId),
      title: sanitizeTitle(input?.title),
      description: sanitizeDescription(input?.description),
      dueAt: sanitizeDueAt(input?.dueAt),
      assignedTo: sanitizeAssignedTo(input?.assignedTo),
    }),
  )
  .handler(async ({ data, context }): Promise<TaskMutationResult> => {
    const { supabase, userId } = context;
    await authorizeCaller(supabase, userId, "leads.update");

    // Read current row to detect an assignment change.
    const { data: existing } = await supabase
      .from("lead_tasks")
      .select("assigned_to")
      .eq("id", data.taskId)
      .maybeSingle();
    if (!existing) return { ok: false, reason: "not_updatable" };

    const nextAssigned = data.assignedTo;
    const assignmentChanged = (existing.assigned_to ?? null) !== (nextAssigned ?? null);
    if (assignmentChanged && nextAssigned && nextAssigned !== userId) {
      await authorizeCaller(supabase, userId, "leads.assign");
    }
    if (assignmentChanged && !nextAssigned) {
      // Unassignment: allow anyone with leads.update. RLS still applies.
    }
    if (nextAssigned) await validateAssignee(supabase, nextAssigned);

    const { data: updated, error } = await supabase
      .from("lead_tasks")
      .update({
        title: data.title,
        description: data.description,
        due_at: data.dueAt,
        assigned_to: nextAssigned,
      })
      .eq("id", data.taskId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) return { ok: false, reason: "not_updatable" };
    const task = await refetchTask(supabase, data.taskId);
    if (!task) return { ok: false, reason: "not_updatable" };
    return { ok: true, task };
  });

export const setLeadTaskCompletion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { taskId: string; completed: boolean }) => ({
    taskId: assertUuid(input?.taskId),
    completed: input?.completed === true,
  }))
  .handler(async ({ data, context }): Promise<TaskMutationResult> => {
    const { supabase, userId } = context;
    await authorizeCaller(supabase, userId, "leads.update");
    const { data: updated, error } = await supabase
      .from("lead_tasks")
      .update({ completed_at: data.completed ? new Date().toISOString() : null })
      .eq("id", data.taskId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) return { ok: false, reason: "not_updatable" };
    const task = await refetchTask(supabase, data.taskId);
    if (!task) return { ok: false, reason: "not_updatable" };
    return { ok: true, task };
  });

export const deleteLeadTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { taskId: string }) => ({ taskId: assertUuid(input?.taskId) }))
  .handler(async ({ data, context }): Promise<TaskDeleteResult> => {
    const { supabase, userId } = context;
    await authorizeCaller(supabase, userId, "leads.update");
    const { data: deleted, error } = await supabase
      .from("lead_tasks")
      .delete()
      .eq("id", data.taskId)
      .select("lead_id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!deleted) return { ok: false, reason: "not_updatable" };
    return { ok: true, leadId: deleted.lead_id };
  });
