import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const LEAD_STATUSES = [
  "New",
  "Contacted",
  "Qualified",
  "Meeting Booked",
  "Proposal Sent",
  "Won",
  "Lost",
  "No Response",
  "Not Ready Yet",
  "Spam",
  "Archived",
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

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
  source_page: string | null;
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
  status?: string | null;
  priority?: string | null;
};

const MAX_PAGE_SIZE = 100;

function sanitizeInput(input: LeadListInput | undefined): Required<
  Pick<LeadListInput, "page" | "pageSize">
> & {
  search: string;
  status: string | null;
  priority: string | null;
} {
  const page = Math.max(1, Math.floor(input?.page ?? 1));
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(input?.pageSize ?? 20)));
  const rawSearch = (input?.search ?? "").trim().slice(0, MAX_SEARCH_LENGTH);
  const status =
    input?.status && (LEAD_STATUSES as readonly string[]).includes(input.status)
      ? input.status
      : null;
  const priority =
    input?.priority && (LEAD_PRIORITIES as readonly string[]).includes(input.priority)
      ? input.priority
      : null;
  return { page, pageSize, search: rawSearch, status, priority };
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
    const { supabase } = context;
    const { page, pageSize, search, status, priority } = sanitizeInput(data);

    let query = supabase
      .from("leads")
      .select(
        "id, name, business_name, email, phone_normalized, status, priority, assigned_to, source_page, created_at",
        { count: "exact" },
      )
      // Deterministic ordering: newest first, with `id` as a stable tie-breaker
      // so pagination is repeatable across identical `created_at` values.
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });

    if (status) query = query.eq("status", status);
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
  source_page: string | null;
  status: string;
  priority: string;
  assigned_to: string | null;
  assigned_full_name: string | null;
  created_at: string;
  updated_at: string;
};

const LEAD_DETAIL_COLUMNS =
  "id, name, business_name, email, phone_country_code, phone_number, phone_normalized, website, industry, services, biggest_challenge, source_page, status, priority, assigned_to, created_at, updated_at";

export const getLeadById = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string }) => ({ leadId: assertUuid(input?.leadId) }))
  .handler(async ({ data, context }): Promise<LeadDetail | null> => {
    const { supabase } = context;
    const { data: row, error } = await supabase
      .from("leads")
      .select(LEAD_DETAIL_COLUMNS)
      .eq("id", data.leadId)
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
    const { supabase } = context;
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

async function loadDetailAfterUpdate(
  supabase: Parameters<Parameters<typeof requireSupabaseAuth.server>[0]>[0] extends never
    ? never
    : ReturnType<typeof createClientPlaceholder>,
  leadId: string,
): Promise<LeadDetail | null> {
  // Placeholder type — see `refetchDetail` below which uses `context.supabase`.
  void supabase;
  void leadId;
  return null;
}
// Prevent unused imports — helper above is only for typing scaffolding.
function createClientPlaceholder() {
  return null as never;
}
void loadDetailAfterUpdate;
void createClientPlaceholder;

async function refetchDetail(
  ctx: { supabase: import("@supabase/supabase-js").SupabaseClient },
  leadId: string,
): Promise<LeadDetail | null> {
  const { data: row } = await ctx.supabase
    .from("leads")
    .select(LEAD_DETAIL_COLUMNS)
    .eq("id", leadId)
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
    const { supabase } = context;
    const { data: updated, error } = await supabase
      .from("leads")
      .update({ status: data.status })
      .eq("id", data.leadId)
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
    const { supabase } = context;
    const { data: updated, error } = await supabase
      .from("leads")
      .update({ priority: data.priority })
      .eq("id", data.leadId)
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
    const { supabase } = context;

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
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) return { ok: false, reason: "not_updatable" };
    const lead = await refetchDetail(context, data.leadId);
    if (!lead) return { ok: false, reason: "not_updatable" };
    return { ok: true, lead };
  });
