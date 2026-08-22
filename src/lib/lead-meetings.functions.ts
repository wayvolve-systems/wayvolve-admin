import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { authorizeCaller, type AuthorizedCaller } from "./server-authorization";
import { ASSIGNABLE_ROLES, buildIlikeOrExpression, MAX_SEARCH_LENGTH } from "./leads.functions";
import {
  assertMeetingMode,
  assertMeetingType,
  isMeetingMode,
  isMeetingStatus,
  isMeetingType,
  normalizeCancelReason,
  normalizeClientIssue,
  normalizeInternalNotes,
  normalizeIsoTimestamp,
  normalizeMeetingLink,
  normalizeMeetingTitle,
  normalizeOutcomeSummary,
  normalizePurposeDetail,
  normalizeSchedule,
  type MeetingMode,
  type MeetingStatus,
  type MeetingType,
} from "./meeting-status";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(value: unknown): string {
  if (typeof value !== "string" || !UUID_RE.test(value)) throw new Error("INVALID_ID");
  return value;
}

function optionalUuid(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  return assertUuid(value);
}

/** Generic, non-enumerating failure used for every inaccessible resource. */
const NOT_FOUND = "NOT_FOUND";

export const MEETINGS_DEFAULT_PAGE_SIZE = 20;
export const MEETINGS_MAX_PAGE_SIZE = 100;
/** Cap on lead ids resolved for a cross-table search term. */
const SEARCH_LEAD_ID_CAP = 500;

/* ------------------------------- Shared types ------------------------------ */

export type MeetingPersonSummary = {
  id: string;
  full_name: string | null;
  email: string | null;
};

/** Summary-safe shape. Never contains private meeting text. */
export type MeetingSummary = {
  id: string;
  lead_id: string;
  lead_name: string | null;
  lead_business_name: string | null;
  scheduled_start: string;
  scheduled_end: string;
  meeting_type: string;
  title: string;
  mode: string;
  meeting_link: string | null;
  status: string;
  assigned_to: string;
  assigned_full_name: string | null;
  has_client_issue: boolean;
  created_at: string;
  updated_at: string;
};

export type MeetingDetail = MeetingSummary & {
  purpose_detail: string | null;
  client_issue_detail: string | null;
  internal_notes: string | null;
  outcome_summary: string | null;
  cancel_reason: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  assigned_profile: MeetingPersonSummary | null;
  created_by: string;
  created_profile: MeetingPersonSummary | null;
  updated_by: string | null;
  updated_profile: MeetingPersonSummary | null;
};

export type MeetingListResult = {
  rows: MeetingSummary[];
  total: number | null;
  page: number;
  pageSize: number;
};

export type MeetingMutationResult =
  | { ok: true; meeting: MeetingDetail }
  | { ok: false; reason: "not_updatable" };

/** Summary columns only — private text fields are deliberately excluded. */
const SUMMARY_COLUMNS =
  "id, lead_id, scheduled_start, scheduled_end, meeting_type, title, mode, meeting_link, status, assigned_to, has_client_issue, created_at, updated_at";

const DETAIL_COLUMNS = `${SUMMARY_COLUMNS}, purpose_detail, client_issue_detail, internal_notes, outcome_summary, cancel_reason, completed_at, cancelled_at, created_by, updated_by`;

type SummaryRow = {
  id: string;
  lead_id: string;
  scheduled_start: string;
  scheduled_end: string;
  meeting_type: string;
  title: string;
  mode: string;
  meeting_link: string | null;
  status: string;
  assigned_to: string;
  has_client_issue: boolean;
  created_at: string;
  updated_at: string;
  leads?: { name: string | null; business_name: string | null } | null;
};

async function loadProfiles(
  supabase: SupabaseClient,
  ids: readonly string[],
): Promise<Map<string, MeetingPersonSummary>> {
  const unique = Array.from(new Set(ids.filter((v): v is string => !!v)));
  if (unique.length === 0) return new Map();
  const { data } = await supabase.from("profiles").select("id, full_name, email").in("id", unique);
  return new Map(
    (data ?? []).map((p) => [
      p.id as string,
      { id: p.id as string, full_name: p.full_name ?? null, email: p.email ?? null },
    ]),
  );
}

function toSummary(
  row: SummaryRow,
  names: Map<string, MeetingPersonSummary>,
  lead?: { name: string | null; business_name: string | null } | null,
): MeetingSummary {
  const leadRow = lead ?? row.leads ?? null;
  return {
    id: row.id,
    lead_id: row.lead_id,
    lead_name: leadRow?.name ?? null,
    lead_business_name: leadRow?.business_name ?? null,
    scheduled_start: row.scheduled_start,
    scheduled_end: row.scheduled_end,
    meeting_type: row.meeting_type,
    title: row.title,
    mode: row.mode,
    meeting_link: row.meeting_link,
    status: row.status,
    assigned_to: row.assigned_to,
    assigned_full_name: names.get(row.assigned_to)?.full_name ?? null,
    has_client_issue: row.has_client_issue,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/* ------------------------------- Authorization ----------------------------- */

/** Confirm the Lead is RLS-visible; otherwise fail generically. */
async function assertLeadAccessible(supabase: SupabaseClient, leadId: string): Promise<void> {
  const { data, error } = await supabase
    .from("leads")
    .select("id")
    .eq("id", leadId)
    // Soft-deleted leads are not operationally accessible.
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new Error(NOT_FOUND);
  if (!data) throw new Error(NOT_FOUND);
}

/**
 * Resolve the effective assignee.
 * Sales may only assign themselves; Owner/Administrator may assign any active
 * Owner / Administrator / Sales user.
 */
async function resolveAssignee(
  supabase: SupabaseClient,
  caller: AuthorizedCaller,
  requested: string | null,
): Promise<string> {
  const assignee = requested ?? caller.userId;
  if (assignee === caller.userId) return assignee;
  if (caller.role !== "owner" && caller.role !== "administrator") {
    throw new Error("FORBIDDEN");
  }
  const { data: roleRow, error: rErr } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", assignee)
    .maybeSingle();
  if (rErr) throw new Error("INVALID_ASSIGNEE");
  if (!roleRow || !(ASSIGNABLE_ROLES as readonly string[]).includes(roleRow.role)) {
    throw new Error("INVALID_ASSIGNEE");
  }
  const { data: prof, error: pErr } = await supabase
    .from("profiles")
    .select("is_active")
    .eq("id", assignee)
    .maybeSingle();
  if (pErr) throw new Error("INVALID_ASSIGNEE");
  if (!prof?.is_active) throw new Error("INVALID_ASSIGNEE");
  return assignee;
}

async function fetchDetail(
  supabase: SupabaseClient,
  meetingId: string,
): Promise<MeetingDetail | null> {
  const { data, error } = await supabase
    .from("lead_meetings")
    .select(`${DETAIL_COLUMNS}, leads!inner(name, business_name)`)
    .eq("id", meetingId)
    .maybeSingle();
  if (error) throw new Error(NOT_FOUND);
  if (!data) return null;
  const row = data as unknown as SummaryRow & {
    purpose_detail: string | null;
    client_issue_detail: string | null;
    internal_notes: string | null;
    outcome_summary: string | null;
    cancel_reason: string | null;
    completed_at: string | null;
    cancelled_at: string | null;
    created_by: string;
    updated_by: string | null;
  };
  const profiles = await loadProfiles(supabase, [
    row.assigned_to,
    row.created_by,
    ...(row.updated_by ? [row.updated_by] : []),
  ]);
  return {
    ...toSummary(row, profiles),
    purpose_detail: row.purpose_detail,
    client_issue_detail: row.client_issue_detail,
    internal_notes: row.internal_notes,
    outcome_summary: row.outcome_summary,
    cancel_reason: row.cancel_reason,
    completed_at: row.completed_at,
    cancelled_at: row.cancelled_at,
    assigned_profile: profiles.get(row.assigned_to) ?? null,
    created_by: row.created_by,
    created_profile: profiles.get(row.created_by) ?? null,
    updated_by: row.updated_by,
    updated_profile: row.updated_by ? (profiles.get(row.updated_by) ?? null) : null,
  };
}

/* --------------------------------- Reads ---------------------------------- */

type MeetingListInput = {
  page?: number;
  pageSize?: number;
  status?: string | null;
  meetingType?: string | null;
  mode?: string | null;
  assignedTo?: string | null;
  from?: string | null;
  to?: string | null;
  search?: string | null;
};

const LEAD_SEARCH_COLUMNS = ["name", "business_name"] as const;

export const listMeetings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: MeetingListInput | undefined) => {
    const raw = input ?? {};
    const pageNum = Number(raw.page);
    const sizeNum = Number(raw.pageSize);
    const searchRaw = typeof raw.search === "string" ? raw.search.trim() : "";
    return {
      page: Number.isFinite(pageNum) && pageNum > 1 ? Math.floor(pageNum) : 1,
      pageSize:
        Number.isFinite(sizeNum) && sizeNum > 0
          ? Math.min(Math.floor(sizeNum), MEETINGS_MAX_PAGE_SIZE)
          : MEETINGS_DEFAULT_PAGE_SIZE,
      status: (isMeetingStatus(raw.status) ? raw.status : null) as MeetingStatus | null,
      meetingType: (isMeetingType(raw.meetingType) ? raw.meetingType : null) as MeetingType | null,
      mode: (isMeetingMode(raw.mode) ? raw.mode : null) as MeetingMode | null,
      assignedTo: optionalUuid(raw.assignedTo),
      from: raw.from ? normalizeIsoTimestamp(raw.from, "INVALID_FROM") : null,
      to: raw.to ? normalizeIsoTimestamp(raw.to, "INVALID_TO") : null,
      search: searchRaw ? searchRaw.slice(0, MAX_SEARCH_LENGTH) : null,
    };
  })
  .handler(async ({ data, context }): Promise<MeetingListResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "meetings.view", claims);

    let query = supabase
      .from("lead_meetings")
      .select(`${SUMMARY_COLUMNS}, leads!inner(name, business_name, deleted_at)`, {
        count: "exact",
      })
      // Meetings survive a soft delete but are hidden while the lead is
      // in the Recycle Bin.
      .is("leads.deleted_at", null);

    if (data.status) query = query.eq("status", data.status);
    if (data.meetingType) query = query.eq("meeting_type", data.meetingType);
    if (data.mode) query = query.eq("mode", data.mode);
    if (data.assignedTo) query = query.eq("assigned_to", data.assignedTo);
    if (data.from) query = query.gte("scheduled_start", data.from);
    if (data.to) query = query.lt("scheduled_start", data.to);

    if (data.search) {
      const { data: leadMatches, error: leadErr } = await supabase
        .from("leads")
        .select("id")
        .is("deleted_at", null)
        .or(buildIlikeOrExpression(data.search, LEAD_SEARCH_COLUMNS))
        .limit(SEARCH_LEAD_ID_CAP);
      if (leadErr) throw new Error(leadErr.message);
      const leadIds = (leadMatches ?? [])
        .map((r) => r.id as string)
        .filter((id) => UUID_RE.test(id));
      const clauses = [buildIlikeOrExpression(data.search, ["title"])];
      if (leadIds.length > 0) clauses.push(`lead_id.in.(${leadIds.join(",")})`);
      query = query.or(clauses.join(","));
    }

    // Upcoming work sorts nearest-first; history sorts newest-first.
    const historyView = data.status === "Completed" || data.status === "Cancelled";
    query = historyView
      ? query.order("scheduled_start", { ascending: false }).order("id", { ascending: false })
      : query.order("scheduled_start", { ascending: true }).order("id", { ascending: true });

    const from = (data.page - 1) * data.pageSize;
    query = query.range(from, from + data.pageSize - 1);

    const { data: rows, count, error } = await query.returns<SummaryRow[]>();
    if (error) throw new Error(error.message);

    const list = rows ?? [];
    const profiles = await loadProfiles(
      supabase,
      list.map((r) => r.assigned_to),
    );
    return {
      rows: list.map((r) => toSummary(r, profiles)),
      total: count ?? null,
      page: data.page,
      pageSize: data.pageSize,
    };
  });

export const listLeadMeetings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string }) => ({ leadId: assertUuid(input?.leadId) }))
  .handler(async ({ data, context }): Promise<MeetingSummary[]> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "meetings.view", claims);

    const { data: rows, error } = await supabase
      .from("lead_meetings")
      .select(`${SUMMARY_COLUMNS}, leads!inner(name, business_name, deleted_at)`)
      .is("leads.deleted_at", null)
      .eq("lead_id", data.leadId)
      .order("scheduled_start", { ascending: true })
      .order("id", { ascending: true })
      .returns<SummaryRow[]>();
    if (error) throw new Error(error.message);

    const list = rows ?? [];
    const profiles = await loadProfiles(
      supabase,
      list.map((r) => r.assigned_to),
    );
    // Status + scheduled_start let the UI split upcoming / past / history.
    return list.map((r) => toSummary(r, profiles));
  });

export const getMeetingById = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { meetingId: string }) => ({ meetingId: assertUuid(input?.meetingId) }))
  .handler(async ({ data, context }): Promise<MeetingDetail> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "meetings.view", claims);
    const detail = await fetchDetail(supabase, data.meetingId);
    if (!detail) throw new Error(NOT_FOUND);
    return detail;
  });

/* -------------------------------- Mutations -------------------------------- */

export const createMeeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      leadId: string;
      meetingType: string;
      title: string;
      scheduledStart: string;
      scheduledEnd: string;
      mode: string;
      meetingLink?: string | null;
      purposeDetail?: string | null;
      hasClientIssue?: boolean;
      clientIssueDetail?: string | null;
      internalNotes?: string | null;
      assignedTo?: string | null;
    }) => {
      const issue = normalizeClientIssue(input?.hasClientIssue, input?.clientIssueDetail);
      const schedule = normalizeSchedule(input?.scheduledStart, input?.scheduledEnd);
      return {
        leadId: assertUuid(input?.leadId),
        meetingType: assertMeetingType(input?.meetingType),
        title: normalizeMeetingTitle(input?.title),
        ...schedule,
        mode: assertMeetingMode(input?.mode),
        meetingLink: normalizeMeetingLink(input?.meetingLink),
        purposeDetail: normalizePurposeDetail(input?.purposeDetail),
        ...issue,
        internalNotes: normalizeInternalNotes(input?.internalNotes),
        assignedTo: optionalUuid(input?.assignedTo),
      };
    },
  )
  .handler(async ({ data, context }): Promise<MeetingMutationResult> => {
    const { supabase, userId, claims } = context;
    const caller = await authorizeCaller(supabase, userId, "meetings.manage", claims);
    await assertLeadAccessible(supabase, data.leadId);
    const assignedTo = await resolveAssignee(supabase, caller, data.assignedTo);

    const { data: inserted, error } = await supabase
      .from("lead_meetings")
      .insert({
        lead_id: data.leadId,
        meeting_type: data.meetingType,
        title: data.title,
        scheduled_start: data.scheduledStart,
        scheduled_end: data.scheduledEnd,
        mode: data.mode,
        meeting_link: data.meetingLink,
        purpose_detail: data.purposeDetail,
        has_client_issue: data.hasClientIssue,
        client_issue_detail: data.clientIssueDetail,
        internal_notes: data.internalNotes,
        assigned_to: assignedTo,
        status: "Scheduled",
        completed_at: null,
        cancelled_at: null,
        created_by: userId,
        updated_by: userId,
      })
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!inserted) return { ok: false, reason: "not_updatable" };
    const meeting = await fetchDetail(supabase, inserted.id);
    if (!meeting) return { ok: false, reason: "not_updatable" };
    return { ok: true, meeting };
  });

export const updateMeeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      meetingId: string;
      meetingType: string;
      title: string;
      mode: string;
      meetingLink?: string | null;
      purposeDetail?: string | null;
      hasClientIssue?: boolean;
      clientIssueDetail?: string | null;
      internalNotes?: string | null;
      assignedTo?: string | null;
    }) => {
      const issue = normalizeClientIssue(input?.hasClientIssue, input?.clientIssueDetail);
      return {
        meetingId: assertUuid(input?.meetingId),
        meetingType: assertMeetingType(input?.meetingType),
        title: normalizeMeetingTitle(input?.title),
        mode: assertMeetingMode(input?.mode),
        meetingLink: normalizeMeetingLink(input?.meetingLink),
        purposeDetail: normalizePurposeDetail(input?.purposeDetail),
        ...issue,
        internalNotes: normalizeInternalNotes(input?.internalNotes),
        assignedTo: optionalUuid(input?.assignedTo),
      };
    },
  )
  .handler(async ({ data, context }): Promise<MeetingMutationResult> => {
    const { supabase, userId, claims } = context;
    const caller = await authorizeCaller(supabase, userId, "meetings.manage", claims);

    const { data: existing } = await supabase
      .from("lead_meetings")
      .select("id, status, assigned_to")
      .eq("id", data.meetingId)
      .maybeSingle();
    if (!existing) throw new Error(NOT_FOUND);
    if (existing.status !== "Scheduled") return { ok: false, reason: "not_updatable" };

    const assignedTo = await resolveAssignee(
      supabase,
      caller,
      data.assignedTo ?? existing.assigned_to,
    );

    // `lead_id`, status, schedule, created and completion fields are omitted
    // by construction — this update only touches editable detail columns.
    const { data: updated, error } = await supabase
      .from("lead_meetings")
      .update({
        meeting_type: data.meetingType,
        title: data.title,
        mode: data.mode,
        meeting_link: data.meetingLink,
        purpose_detail: data.purposeDetail,
        has_client_issue: data.hasClientIssue,
        client_issue_detail: data.clientIssueDetail,
        internal_notes: data.internalNotes,
        assigned_to: assignedTo,
        updated_by: userId,
      })
      .eq("id", data.meetingId)
      .eq("status", "Scheduled")
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) return { ok: false, reason: "not_updatable" };
    const meeting = await fetchDetail(supabase, data.meetingId);
    if (!meeting) return { ok: false, reason: "not_updatable" };
    return { ok: true, meeting };
  });

export const rescheduleMeeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { meetingId: string; scheduledStart: string; scheduledEnd: string }) => ({
    meetingId: assertUuid(input?.meetingId),
    ...normalizeSchedule(input?.scheduledStart, input?.scheduledEnd),
  }))
  .handler(async ({ data, context }): Promise<MeetingMutationResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "meetings.manage", claims);

    // Status condition keeps concurrent transitions safe; the database
    // trigger records the `meeting_rescheduled` activity entry.
    const { data: updated, error } = await supabase
      .from("lead_meetings")
      .update({
        scheduled_start: data.scheduledStart,
        scheduled_end: data.scheduledEnd,
        updated_by: userId,
      })
      .eq("id", data.meetingId)
      .eq("status", "Scheduled")
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) return { ok: false, reason: "not_updatable" };
    const meeting = await fetchDetail(supabase, data.meetingId);
    if (!meeting) return { ok: false, reason: "not_updatable" };
    return { ok: true, meeting };
  });

export const cancelMeeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { meetingId: string; cancelReason?: string | null }) => ({
    meetingId: assertUuid(input?.meetingId),
    cancelReason: normalizeCancelReason(input?.cancelReason),
  }))
  .handler(async ({ data, context }): Promise<MeetingMutationResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "meetings.manage", claims);

    const cancelledAt = new Date().toISOString();
    const { data: updated, error } = await supabase
      .from("lead_meetings")
      .update({
        status: "Cancelled",
        cancelled_at: cancelledAt,
        completed_at: null,
        cancel_reason: data.cancelReason,
        updated_by: userId,
      })
      .eq("id", data.meetingId)
      .eq("status", "Scheduled")
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) return { ok: false, reason: "not_updatable" };
    const meeting = await fetchDetail(supabase, data.meetingId);
    if (!meeting) return { ok: false, reason: "not_updatable" };
    return { ok: true, meeting };
  });

export type CompleteMeetingResult =
  | { ok: true; meeting: MeetingDetail }
  | { ok: false; reason: "not_updatable" | "future_meeting" };

export const completeMeeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      meetingId: string;
      outcomeSummary?: string | null;
      confirmFutureCompletion?: boolean;
    }) => ({
      meetingId: assertUuid(input?.meetingId),
      outcomeSummary: normalizeOutcomeSummary(input?.outcomeSummary),
      confirmFutureCompletion: input?.confirmFutureCompletion === true,
    }),
  )
  .handler(async ({ data, context }): Promise<CompleteMeetingResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "meetings.manage", claims);

    const completedAt = new Date();
    const { data: existing } = await supabase
      .from("lead_meetings")
      .select("id, status, scheduled_start")
      .eq("id", data.meetingId)
      .maybeSingle();
    if (!existing) throw new Error(NOT_FOUND);
    if (existing.status !== "Scheduled") return { ok: false, reason: "not_updatable" };
    if (
      Date.parse(existing.scheduled_start) > completedAt.getTime() &&
      !data.confirmFutureCompletion
    ) {
      return { ok: false, reason: "future_meeting" };
    }

    const { data: updated, error } = await supabase
      .from("lead_meetings")
      .update({
        status: "Completed",
        completed_at: completedAt.toISOString(),
        cancelled_at: null,
        outcome_summary: data.outcomeSummary,
        updated_by: userId,
      })
      .eq("id", data.meetingId)
      .eq("status", "Scheduled")
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) return { ok: false, reason: "not_updatable" };
    const meeting = await fetchDetail(supabase, data.meetingId);
    if (!meeting) return { ok: false, reason: "not_updatable" };
    return { ok: true, meeting };
  });
