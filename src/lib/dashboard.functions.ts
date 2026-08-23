import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  ACTIVE_LEAD_STATUSES,
  applyActiveLeadScope,
  applyDuplicateScope,
  JOINED_LEAD_DELETED_AT,
  applyLeadStatusScope,
  CONFIRMED_DUPLICATE_STATUS,
  LEAD_VOLUME_EXCLUDED_STATUSES,
  type LeadStatusScope,
} from "./lead-status";
import { authorizeCaller, isForbiddenError } from "./server-authorization";
import { isTaskOverdue } from "./task-overdue";

/** Operational Dashboard queues only consider active-pipeline leads. */
const ACTIVE_SCOPE: LeadStatusScope = { kind: "active" };
/** Every Dashboard lead metric counts unique leads only. */
const UNIQUE_DUPLICATE_SCOPE = "unique" as const;
const LEAD_VOLUME_EXCLUDED_IN_LIST = `(${LEAD_VOLUME_EXCLUDED_STATUSES.map((s) => `"${s}"`).join(",")})`;

/* ---------------- Timezone helpers (Asia/Kolkata, fixed +05:30) ---------------- */
const TZ_OFFSET_MIN = 330;
const TZ_OFFSET_MS = TZ_OFFSET_MIN * 60_000;

/** Return {y,m,d} of the local (IST) calendar date for a UTC epoch ms. */
function istParts(utcMs: number) {
  const d = new Date(utcMs + TZ_OFFSET_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
}
/** UTC epoch ms corresponding to local IST midnight of (y,m,d). */
function istMidnightUtcMs(y: number, m: number, d: number): number {
  return Date.UTC(y, m, d, 0, 0, 0, 0) - TZ_OFFSET_MS;
}
function addDays(y: number, m: number, d: number, delta: number) {
  const t = Date.UTC(y, m, d) + delta * 86_400_000;
  const dt = new Date(t);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth(), d: dt.getUTCDate() };
}
/** Monday=0..Sunday=6 for an IST calendar date. */
function istWeekdayMon0(y: number, m: number, d: number): number {
  const jsDow = new Date(Date.UTC(y, m, d)).getUTCDay(); // Sun=0..Sat=6
  return (jsDow + 6) % 7;
}
function addMonths(y: number, m: number, delta: number) {
  const total = y * 12 + m + delta;
  return { y: Math.floor(total / 12), m: ((total % 12) + 12) % 12 };
}

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
function pad2(n: number) {
  return n < 10 ? `0${n}` : `${n}`;
}
function dayLabel(y: number, m: number, d: number, includeYear: boolean) {
  return includeYear ? `${pad2(d)} ${MONTH_SHORT[m]} ${y}` : `${pad2(d)} ${MONTH_SHORT[m]}`;
}
function monthLabel(y: number, m: number) {
  return `${MONTH_SHORT[m]} ${y}`;
}
function weekLabel(
  s: { y: number; m: number; d: number },
  e: { y: number; m: number; d: number },
  includeYear: boolean,
) {
  const sameMonth = s.y === e.y && s.m === e.m;
  const sameYear = s.y === e.y;
  if (sameMonth) return `${s.d}–${e.d} ${MONTH_SHORT[s.m]}${includeYear ? ` ${s.y}` : ""}`;
  if (sameYear)
    return `${s.d} ${MONTH_SHORT[s.m]}–${e.d} ${MONTH_SHORT[e.m]}${includeYear ? ` ${s.y}` : ""}`;
  return `${s.d} ${MONTH_SHORT[s.m]} ${s.y}–${e.d} ${MONTH_SHORT[e.m]} ${e.y}`;
}

/* --------------------------------- Ranges --------------------------------- */
export const LEAD_VOLUME_RANGES = [
  "daily_7",
  "daily_15",
  "daily_30",
  "weekly_1m",
  "weekly_2m",
  "weekly_3m",
  "weekly_4m",
  "weekly_5m",
  "weekly_6m",
  "monthly_1m",
  "monthly_2m",
  "monthly_3m",
  "monthly_4m",
  "monthly_5m",
  "monthly_6m",
] as const;
export type LeadVolumeRange = (typeof LEAD_VOLUME_RANGES)[number];

export type LeadVolumeBucket = {
  key: string;
  label: string;
  count: number;
  startAt: string;
  endAt: string;
};

export type LeadVolumeResult =
  | { permitted: true; range: LeadVolumeRange; buckets: LeadVolumeBucket[] }
  | { permitted: false };

type Bucket = {
  key: string;
  label: string;
  count: number;
  startUtcMs: number;
  endUtcMs: number;
};

function buildBuckets(range: LeadVolumeRange, nowUtcMs: number): Bucket[] {
  const today = istParts(nowUtcMs);
  const buckets: Bucket[] = [];

  if (range.startsWith("daily_")) {
    const n = range === "daily_7" ? 7 : range === "daily_15" ? 15 : 30;
    for (let i = n - 1; i >= 0; i--) {
      const d = addDays(today.y, today.m, today.d, -i);
      const nxt = addDays(d.y, d.m, d.d, 1);
      buckets.push({
        key: `${d.y}-${pad2(d.m + 1)}-${pad2(d.d)}`,
        label: dayLabel(d.y, d.m, d.d, false),
        count: 0,
        startUtcMs: istMidnightUtcMs(d.y, d.m, d.d),
        endUtcMs: istMidnightUtcMs(nxt.y, nxt.m, nxt.d),
      });
    }
    return buckets;
  }

  if (range.startsWith("weekly_")) {
    const k = Number(range.slice("weekly_".length).replace("m", ""));
    const startDay = (() => {
      const s = addMonths(today.y, today.m, -k);
      return { y: s.y, m: s.m, d: today.d };
    })();
    // Snap start to the Monday of its week.
    const dow = istWeekdayMon0(startDay.y, startDay.m, startDay.d);
    let cursor = addDays(startDay.y, startDay.m, startDay.d, -dow);
    const endUtc = nowUtcMs;
    let includeYear = false;
    // Include year in labels if the range crosses years.
    if (cursor.y !== today.y) includeYear = true;
    while (istMidnightUtcMs(cursor.y, cursor.m, cursor.d) < endUtc) {
      const weekEnd = addDays(cursor.y, cursor.m, cursor.d, 6);
      const nextWeek = addDays(cursor.y, cursor.m, cursor.d, 7);
      buckets.push({
        key: `w-${cursor.y}-${pad2(cursor.m + 1)}-${pad2(cursor.d)}`,
        label: weekLabel(cursor, weekEnd, includeYear),
        count: 0,
        startUtcMs: istMidnightUtcMs(cursor.y, cursor.m, cursor.d),
        endUtcMs: istMidnightUtcMs(nextWeek.y, nextWeek.m, nextWeek.d),
      });
      cursor = nextWeek;
    }
    return buckets;
  }

  // monthly_Xm
  const k = Number(range.slice("monthly_".length).replace("m", ""));
  for (let i = k - 1; i >= 0; i--) {
    const mm = addMonths(today.y, today.m, -i);
    const nxt = addMonths(mm.y, mm.m, 1);
    buckets.push({
      key: `m-${mm.y}-${pad2(mm.m + 1)}`,
      label: monthLabel(mm.y, mm.m),
      count: 0,
      startUtcMs: istMidnightUtcMs(mm.y, mm.m, 1),
      endUtcMs: istMidnightUtcMs(nxt.y, nxt.m, 1),
    });
  }
  return buckets;
}

async function fetchLeadCreatedAtBatched(
  supabase: SupabaseClient,
  startIso: string,
  endIso: string,
): Promise<string[]> {
  const PAGE = 1000;
  const out: string[] = [];
  let cursor = startIso;
  // Use created_at cursor; ties broken by id ascending. Loop until short page.
  // Safety cap to avoid runaway loops.
  for (let iter = 0; iter < 200; iter++) {
    // Historical volume keeps Disqualified and Archived (genuine enquiries)
    // and excludes only junk submissions.
    const { data, error } = await supabase
      .from("leads")
      .select("id, created_at")
      // Soft-deleted leads never contribute to historical volume.
      .is("deleted_at", null)
      .not("status", "in", LEAD_VOLUME_EXCLUDED_IN_LIST)
      // Confirmed duplicates never contribute to historical volume.
      .neq("duplicate_status", CONFIRMED_DUPLICATE_STATUS)
      .gte("created_at", cursor)
      .lt("created_at", endIso)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(PAGE);

    if (error) throw new Error("LEAD_VOLUME_FETCH_FAILED");
    const rows = data ?? [];
    if (rows.length === 0) return out;
    for (const r of rows) out.push(r.created_at as string);
    if (rows.length < PAGE) return out;
    // Advance cursor to the next microsecond after the last row.
    const last = rows[rows.length - 1].created_at as string;
    const nextMs = new Date(last).getTime() + 1;
    cursor = new Date(nextMs).toISOString();
  }
  return out;
}

/* ---------------------------- Dashboard summary ---------------------------- */
export type DashboardRecentLead = {
  id: string;
  name: string;
  email: string;
  company: string | null;
  status: string;
  priority: string;
  created_at: string;
};

export type DashboardPendingTask = {
  id: string;
  lead_id: string;
  title: string;
  due_at: string | null;
  assigned_to: string | null;
  lead_name: string | null;
};

/** Summary-safe upcoming meeting row. No purpose/notes/link/outcome fields. */
export type DashboardUpcomingMeeting = {
  id: string;
  lead_id: string;
  lead_name: string | null;
  business_name: string | null;
  scheduled_start: string;
  scheduled_end: string;
  meeting_type: string;
  mode: string;
};

export type DashboardSummary = {
  permitted: true;
  metrics: {
    uniqueLeads: number;
    pipelineLeads: number;
    activeLeads: number;
    newLeads: number;
    upcomingMeetings: number;
    overdueTasks: number;
  };
  recentLeads: DashboardRecentLead[];
  pendingTasks: DashboardPendingTask[];
  upcomingMeetings: DashboardUpcomingMeeting[];
};
export type DashboardSummaryResult = DashboardSummary | { permitted: false };

export const getDashboardSummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<DashboardSummaryResult> => {
    const { supabase, userId, claims } = context;
    try {
      await authorizeCaller(supabase, userId, "leads.view", claims);
    } catch (err) {
      if (isForbiddenError(err)) return { permitted: false };
      throw err;
    }

    const nowIso = new Date().toISOString();

    const [
      uniqueRes,
      pipelineRes,
      activeRes,
      newRes,
      meetingCountRes,
      meetingRowsRes,
      overdueRes,
      recentRes,
      pendingRes,
    ] = await Promise.all([
      // Unique leads span every status but exclude confirmed duplicates.
      applyDuplicateScope(
        applyActiveLeadScope(supabase.from("leads").select("id", { count: "exact", head: true })),
        UNIQUE_DUPLICATE_SCOPE,
      ),
      // Pipeline leads: unique leads excluding the non-pipeline statuses
      // (Disqualified, Spam, Archived). Mirrors the Leads page "Pipeline Leads"
      // filter (active status scope) + unique duplicate scope.
      applyDuplicateScope(
        applyLeadStatusScope(
          applyActiveLeadScope(
            supabase.from("leads").select("id", { count: "exact", head: true }),
          ),
          ACTIVE_SCOPE,
        ),
        UNIQUE_DUPLICATE_SCOPE,
      ),
      applyDuplicateScope(
        applyActiveLeadScope(
          supabase
            .from("leads")
            .select("id", { count: "exact", head: true })
            .in("status", ACTIVE_LEAD_STATUSES as unknown as string[]),
        ),
        UNIQUE_DUPLICATE_SCOPE,
      ),
      applyDuplicateScope(
        applyActiveLeadScope(
          supabase.from("leads").select("id", { count: "exact", head: true }).eq("status", "New"),
        ),
        UNIQUE_DUPLICATE_SCOPE,
      ),
      // Upcoming meetings: real future Scheduled meetings visible under RLS.
      supabase
        .from("lead_meetings")
        .select("id, leads!inner(deleted_at)", { count: "exact", head: true })
        .is(JOINED_LEAD_DELETED_AT, null)
        .eq("status", "Scheduled")
        .gte("scheduled_start", nowIso),
      // Nearest five upcoming meetings; summary-safe columns only.
      supabase
        .from("lead_meetings")
        .select(
          "id, lead_id, scheduled_start, scheduled_end, meeting_type, mode, leads!inner(name, business_name)",
        )
        .is(JOINED_LEAD_DELETED_AT, null)
        .eq("status", "Scheduled")
        .gte("scheduled_start", nowIso)
        .order("scheduled_start", { ascending: true })
        .order("id", { ascending: true })
        .limit(5),
      // Overdue queue excludes tasks whose lead is Disqualified / Spam / Archived.
      applyLeadStatusScope(
        supabase
          .from("lead_tasks")
          .select("id, leads!inner(status, deleted_at)", { count: "exact", head: true })
          .is(JOINED_LEAD_DELETED_AT, null)
          .is("completed_at", null)
          .not("due_at", "is", null)
          .lt("due_at", nowIso),
        ACTIVE_SCOPE,
        "leads.status",
      ),
      applyLeadStatusScope(
        applyDuplicateScope(
          supabase
            .from("leads")
            .select("id, name, email, business_name, status, priority, created_at")
            .is("deleted_at", null)
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(5),
          UNIQUE_DUPLICATE_SCOPE,
        ),
        ACTIVE_SCOPE,
      ),
      applyLeadStatusScope(
        supabase
          .from("lead_tasks")
          .select(
            "id, lead_id, title, due_at, assigned_to, completed_at, leads!inner(status, deleted_at)",
          )
          .is(JOINED_LEAD_DELETED_AT, null)
          .is("completed_at", null)
          .limit(200),
        ACTIVE_SCOPE,
        "leads.status",
      ),
    ]);

    for (const r of [
      uniqueRes,
      pipelineRes,
      activeRes,
      newRes,
      meetingCountRes,
      meetingRowsRes,
      overdueRes,
      recentRes,
      pendingRes,
    ]) {
      if (r.error) throw new Error("DASHBOARD_FETCH_FAILED");
    }

    const recentLeads: DashboardRecentLead[] = (recentRes.data ?? []).map((r) => ({
      id: r.id as string,
      name: (r.name as string) ?? "",
      email: (r.email as string) ?? "",
      company: (r.business_name as string) ?? null,
      status: (r.status as string) ?? "",
      priority: (r.priority as string) ?? "",
      created_at: r.created_at as string,
    }));

    // Sort pending tasks: overdue (oldest due first) → upcoming (nearest due first) → no due.
    const allPending = (pendingRes.data ?? []) as Array<{
      id: string;
      lead_id: string;
      title: string;
      due_at: string | null;
      assigned_to: string | null;
    }>;
    const nowMs = Date.now();
    const overdue: typeof allPending = [];
    const upcoming: typeof allPending = [];
    const noDue: typeof allPending = [];
    for (const t of allPending) {
      if (!t.due_at) noDue.push(t);
      else if (isTaskOverdue(t, nowMs)) overdue.push(t);
      else upcoming.push(t);
    }
    overdue.sort((a, b) => (a.due_at! < b.due_at! ? -1 : a.due_at! > b.due_at! ? 1 : 0));
    upcoming.sort((a, b) => (a.due_at! < b.due_at! ? -1 : a.due_at! > b.due_at! ? 1 : 0));

    const pickedTasks = [...overdue, ...upcoming, ...noDue].slice(0, 5);

    let leadNameById = new Map<string, string>();
    if (pickedTasks.length > 0) {
      const leadIds = Array.from(new Set(pickedTasks.map((t) => t.lead_id)));
      const { data: leadRows } = await supabase
        .from("leads")
        .select("id, name")
        .is("deleted_at", null)
        .in("id", leadIds);
      leadNameById = new Map(
        (leadRows ?? []).map((r) => [r.id as string, (r.name as string) ?? ""]),
      );
    }

    const pendingTasks: DashboardPendingTask[] = pickedTasks.map((t) => ({
      id: t.id,
      lead_id: t.lead_id,
      title: t.title,
      due_at: t.due_at,
      assigned_to: t.assigned_to,
      lead_name: leadNameById.get(t.lead_id) ?? null,
    }));

    const upcomingMeetings: DashboardUpcomingMeeting[] = (
      (meetingRowsRes.data ?? []) as unknown as Array<{
        id: string;
        lead_id: string;
        scheduled_start: string;
        scheduled_end: string;
        meeting_type: string;
        mode: string;
        leads: { name: string | null; business_name: string | null } | null;
      }>
    ).map((m) => ({
      id: m.id,
      lead_id: m.lead_id,
      lead_name: m.leads?.name ?? null,
      business_name: m.leads?.business_name ?? null,
      scheduled_start: m.scheduled_start,
      scheduled_end: m.scheduled_end,
      meeting_type: m.meeting_type,
      mode: m.mode,
    }));

    return {
      permitted: true,
      metrics: {
        uniqueLeads: uniqueRes.count ?? 0,
        pipelineLeads: pipelineRes.count ?? 0,
        activeLeads: activeRes.count ?? 0,
        newLeads: newRes.count ?? 0,
        upcomingMeetings: meetingCountRes.count ?? 0,
        overdueTasks: overdueRes.count ?? 0,
      },
      recentLeads,
      pendingTasks,
      upcomingMeetings,
    };
  });

/* ------------------------------ Lead volume ------------------------------ */
export const getLeadVolume = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { range: LeadVolumeRange }) => {
    const range = input?.range;
    if (!range || !(LEAD_VOLUME_RANGES as readonly string[]).includes(range)) {
      throw new Error("INVALID_RANGE");
    }
    return { range: range as LeadVolumeRange };
  })
  .handler(async ({ data, context }): Promise<LeadVolumeResult> => {
    const { supabase, userId, claims } = context;
    try {
      await authorizeCaller(supabase, userId, "leads.view", claims);
    } catch (err) {
      if (isForbiddenError(err)) return { permitted: false };
      throw err;
    }

    const nowUtcMs = Date.now();
    const buckets = buildBuckets(data.range, nowUtcMs);
    if (buckets.length === 0) {
      return { permitted: true, range: data.range, buckets: [] };
    }
    const startIso = new Date(buckets[0].startUtcMs).toISOString();
    const endIso = new Date(Math.max(buckets[buckets.length - 1].endUtcMs, nowUtcMs)).toISOString();

    const createdAts = await fetchLeadCreatedAtBatched(supabase, startIso, endIso);
    for (const iso of createdAts) {
      const ms = new Date(iso).getTime();
      // Buckets are contiguous ordered; linear scan is fine for small N,
      // binary search for larger. Use binary search.
      let lo = 0;
      let hi = buckets.length - 1;
      let idx = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const b = buckets[mid];
        if (ms < b.startUtcMs) hi = mid - 1;
        else if (ms >= b.endUtcMs) lo = mid + 1;
        else {
          idx = mid;
          break;
        }
      }
      if (idx >= 0) buckets[idx].count++;
    }

    return {
      permitted: true,
      range: data.range,
      buckets: buckets.map((b) => ({
        key: b.key,
        label: b.label,
        count: b.count,
        startAt: new Date(b.startUtcMs).toISOString(),
        endAt: new Date(b.endUtcMs).toISOString(),
      })),
    };
  });
