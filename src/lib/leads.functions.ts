import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import {
  applyActiveLeadScope,
  applyDuplicateScope,
  applyLeadStatusScope,
  LEAD_STATUSES,
  normalizeDuplicateScope,
  normalizeLeadStatusScope,
  type DuplicateScope,
  type LeadStatus,
  type LeadStatusScope,
} from "./lead-status";
import { createdDateBounds, normalizeCreatedDateFilter } from "./lead-date-filter";
import { authorizeCaller } from "./server-authorization";

export const LEAD_PRIORITIES = ["Low", "Normal", "High", "Urgent"] as const;
export type LeadPriority = (typeof LEAD_PRIORITIES)[number];

export type LeadListRow = {
  id: string;
  name: string;
  business_name: string;
  email: string;
  phone_normalized: string;
  status: string;
  priority: string;
  assigned_to: string | null;
  assigned_full_name: string | null;
  source: string | null;
  source_page: string | null;
  call_volume: string | null;
  use_case: string | null;
  duplicate_status: string;
  is_possible_duplicate: boolean;
  created_at: string;
};

export type LeadListResult = {
  rows: LeadListRow[];
  total: number | null;
  page: number;
  pageSize: number;
};

export type LeadListInput = {
  page?: number;
  pageSize?: number;
  search?: string;
  /** "active" (default) | "all" | an exact LeadStatus. Invalid → "active". */
  status?: string | null;
  priority?: string | null;
  /** "unique" (default) | "confirmed" | "all". Invalid → "unique". */
  duplicates?: string | null;
  /** Created-date filter mode: "all" (default) | "single" | "range". */
  dateMode?: string | null;
  /** IST calendar day `YYYY-MM-DD` — the single date, or the range start. */
  dateFrom?: string | null;
  /** IST calendar day `YYYY-MM-DD` — the inclusive range end. */
  dateTo?: string | null;
};

const MAX_PAGE_SIZE = 100;

function sanitizeInput(input: LeadListInput | undefined): Required<
  Pick<LeadListInput, "page" | "pageSize">
> & {
  search: string;
  scope: LeadStatusScope;
  priority: string | null;
  duplicates: DuplicateScope;
  createdBounds: { startIso: string; endIso: string } | null;
} {
  const page = Math.max(1, Math.floor(input?.page ?? 1));
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(input?.pageSize ?? 20)));
  const rawSearch = (input?.search ?? "").trim().slice(0, MAX_SEARCH_LENGTH);
  const scope = normalizeLeadStatusScope(input?.status ?? undefined);
  const priority =
    input?.priority && (LEAD_PRIORITIES as readonly string[]).includes(input.priority)
      ? input.priority
      : null;
  const duplicates = normalizeDuplicateScope(input?.duplicates ?? undefined);
  const createdBounds = createdDateBounds(
    normalizeCreatedDateFilter(
      input?.dateMode ?? undefined,
      input?.dateFrom ?? undefined,
      input?.dateTo ?? undefined,
    ),
  );
  return { page, pageSize, search: rawSearch, scope, priority, duplicates, createdBounds };
}

type CreatedDateFilterable<T> = {
  gte(column: string, value: string): T;
  lt(column: string, value: string): T;
};

/** Apply the half-open IST created-date window shared by list and export. */
function applyCreatedDateBounds<T extends CreatedDateFilterable<T>>(
  query: T,
  bounds: { startIso: string; endIso: string } | null,
): T {
  if (!bounds) return query;
  return query.gte("created_at", bounds.startIso).lt("created_at", bounds.endIso);
}

/**
 * Build a safe `column.ilike.<value>` clause list for PostgREST's `.or()`.
 *
 * The user-supplied term crosses two escaping boundaries:
 *   1. Postgres LIKE — `%`, `_`, and `\` are wildcards / escape chars.
 *   2. PostgREST `.or()` — comma, period, colon, parentheses, and other
 *      reserved characters are parsed as filter syntax unless the value is
 *      wrapped in double quotes; inside quotes only `"` and `\` are special.
 *
 * We escape for LIKE first (so wildcards from the user become literals), wrap
 * the resulting pattern in double quotes, and escape backslash + double quote
 * for the PostgREST parser. That makes strings like `x),status.eq.Won` behave
 * as a single literal search value — the comma and parentheses can no longer
 * introduce a new OR condition or broaden the result set.
 */
export function buildIlikeOrExpression(term: string, columns: readonly string[]): string {
  const likeEscaped = term.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
  const pattern = `%${likeEscaped}%`;
  const quoted = `"${pattern.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  return columns.map((c) => `${c}.ilike.${quoted}`).join(",");
}

const SEARCH_COLUMNS = ["name", "business_name", "email", "phone_normalized"] as const;

export const MAX_SEARCH_LENGTH = 100;

export const listLeads = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: LeadListInput | undefined) => input ?? {})
  .handler(async ({ data, context }): Promise<LeadListResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.view", claims);
    const { page, pageSize, search, scope, priority, duplicates, createdBounds } =
      sanitizeInput(data);

    let query = supabase
      .from("leads")
      .select(
        "id, name, business_name, email, phone_normalized, status, priority, assigned_to, source, source_page, call_volume, use_case, duplicate_status, is_possible_duplicate, created_at",
        { count: "exact" },
      )
      // Deterministic ordering: newest first, with `id` as a stable tie-breaker
      // so pagination is repeatable across identical `created_at` values.
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });

    // Shared scope helpers — count and pagination inherit the same exclusions.
    // Soft-deleted leads live in the Recycle Bin only.
    query = applyActiveLeadScope(query);
    query = applyLeadStatusScope(query, scope);
    query = applyDuplicateScope(query, duplicates);
    query = applyCreatedDateBounds(query, createdBounds);

    if (priority) query = query.eq("priority", priority);

    if (search) {
      query = query.or(buildIlikeOrExpression(search, SEARCH_COLUMNS));
    }

    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    query = query.range(from, to);

    const { data: rows, count, error } = await query;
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
        ...r,
        assigned_full_name: r.assigned_to ? (nameById.get(r.assigned_to) ?? null) : null,
      })),
      total: typeof count === "number" ? count : null,
      page,
      pageSize,
    };
  });

// ---------------------------------------------------------------------------
// Lead details + controlled updates
// ---------------------------------------------------------------------------

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(value: unknown): string {
  if (typeof value !== "string" || !UUID_RE.test(value)) {
    throw new Error("INVALID_LEAD_ID");
  }
  return value;
}

/** Roles allowed to be assigned a lead. Matches leads.assign RLS. */
export const ASSIGNABLE_ROLES = ["owner", "administrator", "sales"] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export type LeadDetail = {
  id: string;
  name: string;
  business_name: string;
  email: string;
  phone_country_code: string;
  phone_number: string;
  phone_normalized: string;
  website: string | null;
  industry: string;
  services: string[];
  biggest_challenge: string | null;
  source: string | null;
  source_page: string | null;
  call_volume: string | null;
  use_case: string | null;
  status: string;
  priority: string;
  assigned_to: string | null;
  assigned_full_name: string | null;
  created_at: string;
  updated_at: string;
};

const LEAD_DETAIL_COLUMNS =
  "id, name, business_name, email, phone_country_code, phone_number, phone_normalized, website, industry, services, biggest_challenge, source, source_page, call_volume, use_case, status, priority, assigned_to, created_at, updated_at";

export const getLeadById = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string }) => ({ leadId: assertUuid(input?.leadId) }))
  .handler(async ({ data, context }): Promise<LeadDetail | null> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.view", claims);
    const { data: row, error } = await supabase
      .from("leads")
      .select(LEAD_DETAIL_COLUMNS)
      .eq("id", data.leadId)
      // A soft-deleted lead is not openable from normal Lead Details; it
      // resolves to the existing not-found state.
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) return null;

    let assigned_full_name: string | null = null;
    if (row.assigned_to) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", row.assigned_to)
        .maybeSingle();
      assigned_full_name = profile?.full_name ?? null;
    }

    return { ...row, assigned_full_name } as LeadDetail;
  });

export type AssignableUser = {
  user_id: string;
  full_name: string | null;
  email: string;
  role: AssignableRole;
};

export const listAssignableUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AssignableUser[]> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.assign", claims);

    const { data: roles, error: rolesErr } = await supabase
      .from("user_roles")
      .select("user_id, role")
      .in("role", ASSIGNABLE_ROLES as unknown as string[]);
    if (rolesErr) throw new Error(rolesErr.message);
    const list = roles ?? [];
    if (list.length === 0) return [];
    const ids = Array.from(new Set(list.map((r) => r.user_id)));
    const { data: profiles, error: profErr } = await supabase
      .from("profiles")
      .select("id, full_name, email, is_active")
      .in("id", ids)
      .eq("is_active", true);
    if (profErr) throw new Error(profErr.message);
    const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
    return list
      .filter((r) => byId.has(r.user_id))
      .map((r) => {
        const p = byId.get(r.user_id)!;
        return {
          user_id: r.user_id,
          full_name: p.full_name,
          email: p.email,
          role: r.role as AssignableRole,
        };
      })
      .sort((a, b) => (a.full_name ?? a.email).localeCompare(b.full_name ?? b.email));
  });

export type LeadMutationResult =
  | { ok: true; lead: LeadDetail }
  | { ok: false; reason: "not_updatable" };

async function refetchDetail(
  ctx: { supabase: import("@supabase/supabase-js").SupabaseClient },
  leadId: string,
): Promise<LeadDetail | null> {
  const { data: row } = await ctx.supabase
    .from("leads")
    .select(LEAD_DETAIL_COLUMNS)
    .eq("id", leadId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!row) return null;
  let assigned_full_name: string | null = null;
  if (row.assigned_to) {
    const { data: profile } = await ctx.supabase
      .from("profiles")
      .select("full_name")
      .eq("id", row.assigned_to)
      .maybeSingle();
    assigned_full_name = profile?.full_name ?? null;
  }
  return { ...row, assigned_full_name } as LeadDetail;
}

export const updateLeadStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string; status: string }) => {
    const leadId = assertUuid(input?.leadId);
    if (!(LEAD_STATUSES as readonly string[]).includes(input?.status)) {
      throw new Error("INVALID_STATUS");
    }
    return { leadId, status: input.status as LeadStatus };
  })
  .handler(async ({ data, context }): Promise<LeadMutationResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.update", claims);

    const { data: updated, error } = await supabase
      .from("leads")
      .update({ status: data.status })
      .eq("id", data.leadId)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) return { ok: false, reason: "not_updatable" };
    const lead = await refetchDetail(context, data.leadId);
    if (!lead) return { ok: false, reason: "not_updatable" };
    return { ok: true, lead };
  });

export const updateLeadPriority = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string; priority: string }) => {
    const leadId = assertUuid(input?.leadId);
    if (!(LEAD_PRIORITIES as readonly string[]).includes(input?.priority)) {
      throw new Error("INVALID_PRIORITY");
    }
    return { leadId, priority: input.priority as LeadPriority };
  })
  .handler(async ({ data, context }): Promise<LeadMutationResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.update", claims);

    const { data: updated, error } = await supabase
      .from("leads")
      .update({ priority: data.priority })
      .eq("id", data.leadId)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) return { ok: false, reason: "not_updatable" };
    const lead = await refetchDetail(context, data.leadId);
    if (!lead) return { ok: false, reason: "not_updatable" };
    return { ok: true, lead };
  });

export const updateLeadAssignment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string; assignedTo: string | null }) => {
    const leadId = assertUuid(input?.leadId);
    const assignedTo =
      input?.assignedTo === null || input?.assignedTo === undefined
        ? null
        : assertUuid(input.assignedTo);
    return { leadId, assignedTo };
  })
  .handler(async ({ data, context }): Promise<LeadMutationResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.assign", claims);

    if (data.assignedTo) {
      // Re-validate the assignee server-side: must be active + operational role.
      const { data: roleRow, error: rErr } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", data.assignedTo)
        .maybeSingle();
      if (rErr) throw new Error(rErr.message);
      if (!roleRow || !(ASSIGNABLE_ROLES as readonly string[]).includes(roleRow.role)) {
        throw new Error("INVALID_ASSIGNEE");
      }
      const { data: prof, error: pErr } = await supabase
        .from("profiles")
        .select("is_active")
        .eq("id", data.assignedTo)
        .maybeSingle();
      if (pErr) throw new Error(pErr.message);
      if (!prof?.is_active) throw new Error("INVALID_ASSIGNEE");
    }

    const { data: updated, error } = await supabase
      .from("leads")
      .update({ assigned_to: data.assignedTo })
      .eq("id", data.leadId)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) return { ok: false, reason: "not_updatable" };
    const lead = await refetchDetail(context, data.leadId);
    if (!lead) return { ok: false, reason: "not_updatable" };
    return { ok: true, lead };
  });

// ---------------------------------------------------------------------------
// Lead notes
// ---------------------------------------------------------------------------

export const LEAD_NOTE_MAX_LENGTH = 5000;

export type LeadNote = {
  id: string;
  lead_id: string;
  body: string;
  created_at: string;
  updated_at: string;
  created_by: string;
  author_full_name: string | null;
  author_email: string | null;
  is_edited: boolean;
};

function sanitizeNoteBody(raw: unknown): string {
  if (typeof raw !== "string") throw new Error("INVALID_NOTE_BODY");
  const trimmed = raw.trim();
  if (trimmed.length < 1) throw new Error("INVALID_NOTE_BODY");
  if (trimmed.length > LEAD_NOTE_MAX_LENGTH) throw new Error("NOTE_TOO_LONG");
  return trimmed;
}

async function decorateNotes(
  supabase: import("@supabase/supabase-js").SupabaseClient,
  rows: Array<{
    id: string;
    lead_id: string;
    body: string;
    created_at: string;
    updated_at: string;
    created_by: string;
  }>,
): Promise<LeadNote[]> {
  if (rows.length === 0) return [];
  const authorIds = Array.from(new Set(rows.map((r) => r.created_by)));
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .in("id", authorIds);
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
  return rows.map((r) => {
    const p = byId.get(r.created_by);
    return {
      ...r,
      author_full_name: p?.full_name ?? null,
      author_email: p?.email ?? null,
      is_edited: r.updated_at !== r.created_at,
    } satisfies LeadNote;
  });
}

const NOTE_COLUMNS = "id, lead_id, body, created_at, updated_at, created_by";

export const listLeadNotes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string }) => ({ leadId: assertUuid(input?.leadId) }))
  .handler(async ({ data, context }): Promise<LeadNote[]> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.view", claims);
    const { data: rows, error } = await supabase
      .from("lead_notes")
      .select(NOTE_COLUMNS)
      .eq("lead_id", data.leadId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });
    if (error) throw new Error(error.message);
    return decorateNotes(supabase, rows ?? []);
  });

export type NoteMutationResult =
  | { ok: true; note: LeadNote }
  | { ok: false; reason: "not_updatable" };

export const createLeadNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string; body: string }) => ({
    leadId: assertUuid(input?.leadId),
    body: sanitizeNoteBody(input?.body),
  }))
  .handler(async ({ data, context }): Promise<NoteMutationResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.update", claims);
    const { data: inserted, error } = await supabase
      .from("lead_notes")
      .insert({ lead_id: data.leadId, body: data.body, created_by: userId })
      .select(NOTE_COLUMNS)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!inserted) return { ok: false, reason: "not_updatable" };
    const [note] = await decorateNotes(supabase, [inserted]);
    return { ok: true, note };
  });

export const updateLeadNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { noteId: string; body: string }) => ({
    noteId: assertUuid(input?.noteId),
    body: sanitizeNoteBody(input?.body),
  }))
  .handler(async ({ data, context }): Promise<NoteMutationResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.update", claims);
    const { data: updated, error } = await supabase
      .from("lead_notes")
      .update({ body: data.body })
      .eq("id", data.noteId)
      .select(NOTE_COLUMNS)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) return { ok: false, reason: "not_updatable" };
    const [note] = await decorateNotes(supabase, [updated]);
    return { ok: true, note };
  });

export type NoteDeleteResult =
  | { ok: true; leadId: string }
  | { ok: false; reason: "not_updatable" };

export const deleteLeadNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { noteId: string }) => ({ noteId: assertUuid(input?.noteId) }))
  .handler(async ({ data, context }): Promise<NoteDeleteResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.update", claims);
    const { data: deleted, error } = await supabase
      .from("lead_notes")
      .delete()
      .eq("id", data.noteId)
      .select("lead_id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!deleted) return { ok: false, reason: "not_updatable" };
    return { ok: true, leadId: deleted.lead_id };
  });

// ---------------------------------------------------------------------------
// Filtered CSV export
// ---------------------------------------------------------------------------

export const LEAD_EXPORT_MAX_ROWS = 10_000;
const LEAD_EXPORT_BATCH_SIZE = 1_000;

const EXPORT_COLUMN_LIST = [
  "name",
  "email",
  "phone_country_code",
  "phone_number",
  "business_name",
  "website",
  "industry",
  "services",
  "call_volume",
  "use_case",
  "biggest_challenge",
  "status",
  "priority",
  "assigned_to",
  "source",
  "source_page",
  // Audit-friendly duplicate columns. Normalized email/phone are deliberately
  // NOT exported.
  "duplicate_status",
  "duplicate_of",
  "created_at",
] as const;

const EXPORT_COLUMNS = EXPORT_COLUMN_LIST.join(", ");

type LeadRow = Database["public"]["Tables"]["leads"]["Row"];
type ExportRow = Pick<LeadRow, (typeof EXPORT_COLUMN_LIST)[number]>;

export const LEAD_EXPORT_TOO_MANY_MESSAGE =
  "More than 10,000 leads match. Narrow your search or filters and try again.";

export type LeadExportResult =
  | {
      status: "ok";
      filename: string;
      csv: string;
      rowCount: number;
    }
  | {
      status: "too_many";
      limit: number;
      message: string;
    };

function csvEscapeCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = typeof value === "string" ? value : String(value);
  // Formula-injection defense — inspect the first non-whitespace character
  // via a temporary trimmed copy, but keep the ORIGINAL leading whitespace
  // in the exported cell. Prepending the apostrophe here (before quote /
  // comma / newline escaping below) neutralizes formula interpretation in
  // spreadsheet apps without silently mutating user data.
  const probe = s.trimStart();
  if (probe.length > 0 && /^[=+\-@]/.test(probe)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    s = `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function formatCreatedDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  // YYYY-MM-DD in UTC — stable, spreadsheet-friendly, no locale surprises.
  return d.toISOString().slice(0, 10);
}

export const exportLeadsCsv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: LeadListInput | undefined) => input ?? {})
  .handler(async ({ data, context }): Promise<LeadExportResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.view", claims);
    const { search, scope, priority, duplicates, createdBounds } = sanitizeInput(data);

    const all: ExportRow[] = [];
    let offset = 0;

    // Batched retrieval respects Supabase's default 1k row cap per request
    // and puts an upper bound on memory. RLS applies to every batch.
    // We fetch up to LEAD_EXPORT_MAX_ROWS (indices 0..MAX-1) and, only if
    // the cap is fully hit, probe for a single additional row to
    // distinguish "exactly MAX matching rows" from "more than MAX".
    while (offset < LEAD_EXPORT_MAX_ROWS) {
      const remaining = LEAD_EXPORT_MAX_ROWS - offset;
      const size = Math.min(LEAD_EXPORT_BATCH_SIZE, remaining);
      let q = supabase
        .from("leads")
        .select(EXPORT_COLUMNS)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + size - 1);
      q = applyActiveLeadScope(q);
      q = applyLeadStatusScope(q, scope);
      q = applyDuplicateScope(q, duplicates);
      q = applyCreatedDateBounds(q, createdBounds);

      if (priority) q = q.eq("priority", priority);
      if (search) q = q.or(buildIlikeOrExpression(search, SEARCH_COLUMNS));

      const { data: rows, error } = await q.returns<ExportRow[]>();
      if (error) throw new Error("EXPORT_FAILED");
      const batch = rows ?? [];
      all.push(...batch);
      if (batch.length < size) break;
      offset += size;
    }

    if (all.length >= LEAD_EXPORT_MAX_ROWS) {
      // Probe for row 10,001 using identical filters, ordering and the
      // same authenticated (RLS-scoped) client.
      let probeQ = supabase
        .from("leads")
        .select("id")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(LEAD_EXPORT_MAX_ROWS, LEAD_EXPORT_MAX_ROWS);
      probeQ = applyActiveLeadScope(probeQ);
      probeQ = applyLeadStatusScope(probeQ, scope);
      probeQ = applyDuplicateScope(probeQ, duplicates);
      probeQ = applyCreatedDateBounds(probeQ, createdBounds);

      if (priority) probeQ = probeQ.eq("priority", priority);
      if (search) probeQ = probeQ.or(buildIlikeOrExpression(search, SEARCH_COLUMNS));

      const { data: probe, error: probeErr } = await probeQ;
      if (probeErr) throw new Error("EXPORT_FAILED");
      if ((probe ?? []).length > 0) {
        return {
          status: "too_many",
          limit: LEAD_EXPORT_MAX_ROWS,
          message: LEAD_EXPORT_TOO_MANY_MESSAGE,
        };
      }
    }

    // Resolve assignee names via a single batched profile fetch (same pattern
    // as the Leads list). Hidden profiles fall back to "Unavailable".
    const assigneeIds = Array.from(
      new Set(all.map((r) => r.assigned_to).filter((v): v is string => !!v)),
    );
    let nameById = new Map<string, string | null>();
    if (assigneeIds.length > 0) {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", assigneeIds);
      nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name ?? p.email ?? null]));
    }

    const header = [
      "Name",
      "Email",
      "Phone",
      "Business",
      "Website",
      "Industry",
      "Selected Services",
      "Monthly Call Volume",
      "Primary Use Case",
      "Biggest Challenge",
      "Status",
      "Priority",
      "Assigned Employee",
      "Source",
      "Source Page",
      "Duplicate Status",
      "Duplicate Of",
      "Created Date",
    ];

    const lines: string[] = [header.map(csvEscapeCell).join(",")];
    for (const r of all) {
      const phone =
        r.phone_country_code && r.phone_number
          ? `${r.phone_country_code} ${r.phone_number}`
          : (r.phone_number ?? "");
      const assignee = r.assigned_to ? (nameById.get(r.assigned_to) ?? "Unavailable") : "";
      const services = Array.isArray(r.services) ? r.services.join("; ") : "";
      lines.push(
        [
          r.name,
          r.email,
          phone,
          r.business_name,
          r.website ?? "",
          r.industry ?? "",
          services,
          r.call_volume ?? "",
          r.use_case ?? "",
          r.biggest_challenge ?? "",
          r.status,
          r.priority,
          assignee,
          r.source ?? "",
          r.source_page ?? "",
          r.duplicate_status ?? "",
          r.duplicate_of ?? "",
          formatCreatedDate(r.created_at),
        ]
          .map(csvEscapeCell)
          .join(","),
      );
    }

    const csv = lines.join("\r\n") + "\r\n";
    const today = new Date().toISOString().slice(0, 10);
    return {
      status: "ok",
      filename: `wayvolve-leads-${today}.csv`,
      csv,
      rowCount: all.length,
    };
  });
