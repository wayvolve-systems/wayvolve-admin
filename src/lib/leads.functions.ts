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
  const likeEscaped = term
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_");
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
