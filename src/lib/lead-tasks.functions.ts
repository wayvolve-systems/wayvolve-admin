import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { authorizeCaller } from "./server-authorization";
import { ASSIGNABLE_ROLES, buildIlikeOrExpression, MAX_SEARCH_LENGTH } from "./leads.functions";
import {
  applyLeadStatusScope,
  JOINED_LEAD_DELETED_AT,
  type LeadStatusScope,
} from "./lead-status";
import {
  normalizeTaskView,
  normalizeTaskWindow,
  upcomingWindowUpperBound,
  type TaskView,
  type TaskWindow,
} from "./task-overdue";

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
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.view", claims);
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
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.update", claims);
    if (data.assignedTo && data.assignedTo !== userId) {
      await authorizeCaller(supabase, userId, "leads.assign", claims);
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
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.update", claims);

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
      await authorizeCaller(supabase, userId, "leads.assign", claims);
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
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.update", claims);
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
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.update", claims);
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

/* ------------------------ Global Follow-up Tasks list ------------------------ */

export const TASKS_PAGE_SIZE = 20;
/** Cap on lead ids resolved for a cross-table search term. */
const SEARCH_LEAD_ID_CAP = 500;
/** Pending operational views mirror the Dashboard active-pipeline scope. */
const ACTIVE_SCOPE: LeadStatusScope = { kind: "active" };

export type FollowUpTaskRow = {
  id: string;
  lead_id: string;
  title: string;
  due_at: string | null;
  completed_at: string | null;
  assigned_to: string | null;
  assigned_full_name: string | null;
  lead_name: string | null;
  lead_business_name: string | null;
};

export type FollowUpTaskListResult = {
  rows: FollowUpTaskRow[];
  total: number | null;
  page: number;
  pageSize: number;
  view: TaskView;
  window: TaskWindow;
};

type LeadTaskListInput = {
  view?: string;
  page?: number;
  search?: string | null;
  window?: string;
};

type JoinedLeadTaskRow = {
  id: string;
  lead_id: string;
  title: string;
  due_at: string | null;
  completed_at: string | null;
  assigned_to: string | null;
  leads: { name: string | null; business_name: string | null; status: string } | null;
};

const LEAD_SEARCH_COLUMNS = ["name", "business_name"] as const;

export const listAllLeadTasks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: LeadTaskListInput | undefined) => {
    const raw = input ?? {};
    const pageNum = Number(raw.page);
    const searchRaw = typeof raw.search === "string" ? raw.search.trim() : "";
    return {
      view: normalizeTaskView(raw.view),
      page: Number.isFinite(pageNum) && pageNum > 1 ? Math.floor(pageNum) : 1,
      search: searchRaw ? searchRaw.slice(0, MAX_SEARCH_LENGTH) : null,
      window: normalizeTaskWindow(raw.window),
    };
  })
  .handler(async ({ data, context }): Promise<FollowUpTaskListResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.view", claims);

    const { view, page, search } = data;
    // The due window only applies to the Upcoming view.
    const window: TaskWindow = view === "upcoming" ? data.window : "all";
    // One reference timestamp per request keeps count and rows consistent.
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    let query = supabase
      .from("lead_tasks")
      .select(
        "id, lead_id, title, due_at, completed_at, assigned_to, leads!inner(name, business_name, status, deleted_at)",
        { count: "exact" },
      )
      // Tasks survive a soft delete but disappear from operational views
      // while their lead sits in the Recycle Bin.
      .is(JOINED_LEAD_DELETED_AT, null);

    if (view === "completed") {
      query = query.not("completed_at", "is", null);
    } else {
      query = query.is("completed_at", null);
      // Pending operational queues exclude Disqualified / Spam / Archived leads,
      // exactly like the Dashboard overdue KPI.
      query = applyLeadStatusScope(query, ACTIVE_SCOPE, "leads.status");
      if (view === "overdue") {
        query = query.not("due_at", "is", null).lt("due_at", nowIso);
      } else if (view === "upcoming") {
        query = query.not("due_at", "is", null).gte("due_at", nowIso);
        const upperIso = upcomingWindowUpperBound(nowMs, window);
        // Exclusive upper bound keeps boundary records in exactly one window.
        if (upperIso) query = query.lt("due_at", upperIso);
      } else if (view === "no-due") {
        query = query.is("due_at", null);
      }
    }

    if (search) {
      // Lead name / business live on the joined table, so resolve matching
      // lead ids first and combine them with a task-title match.
      const { data: leadMatches, error: leadErr } = await supabase
        .from("leads")
        .select("id")
        .is("deleted_at", null)
        .or(buildIlikeOrExpression(search, LEAD_SEARCH_COLUMNS))
        .limit(SEARCH_LEAD_ID_CAP);
      if (leadErr) throw new Error(leadErr.message);
      const leadIds = (leadMatches ?? [])
        .map((r) => r.id as string)
        .filter((id) => UUID_RE.test(id));
      const clauses = [buildIlikeOrExpression(search, ["title"])];
      if (leadIds.length > 0) clauses.push(`lead_id.in.(${leadIds.join(",")})`);
      query = query.or(clauses.join(","));
    }

    // Deterministic ordering with an `id` tie-breaker so pagination is stable.
    if (view === "completed") {
      query = query.order("completed_at", { ascending: false }).order("id", { ascending: false });
    } else if (view === "no-due") {
      query = query.order("created_at", { ascending: false }).order("id", { ascending: false });
    } else {
      query = query
        .order("due_at", { ascending: true, nullsFirst: false })
        .order("id", { ascending: true });
    }

    const from = (page - 1) * TASKS_PAGE_SIZE;
    query = query.range(from, from + TASKS_PAGE_SIZE - 1);

    const { data: rows, count, error } = await query.returns<JoinedLeadTaskRow[]>();
    if (error) throw new Error(error.message);

    const list = rows ?? [];
    const assigneeIds = Array.from(
      new Set(list.map((r) => r.assigned_to).filter((v): v is string => !!v)),
    );
    let nameById = new Map<string, string | null>();
    if (assigneeIds.length > 0) {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", assigneeIds);
      nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name]));
    }

    return {
      rows: list.map((r) => ({
        id: r.id,
        lead_id: r.lead_id,
        title: r.title,
        due_at: r.due_at,
        completed_at: r.completed_at,
        assigned_to: r.assigned_to,
        assigned_full_name: r.assigned_to ? (nameById.get(r.assigned_to) ?? null) : null,
        lead_name: r.leads?.name ?? null,
        lead_business_name: r.leads?.business_name ?? null,
      })),
      total: count ?? null,
      page,
      pageSize: TASKS_PAGE_SIZE,
      view,
      window,
    };
  });
