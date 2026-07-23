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
  const rawSearch = (input?.search ?? "").trim().slice(0, 200);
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

function escapeLike(value: string): string {
  return value.replace(/[\\%_,]/g, (m) => `\\${m}`);
}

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
      .order("created_at", { ascending: false });

    if (status) query = query.eq("status", status);
    if (priority) query = query.eq("priority", priority);

    if (search) {
      const s = escapeLike(search);
      const pattern = `%${s}%`;
      query = query.or(
        [
          `name.ilike.${pattern}`,
          `email.ilike.${pattern}`,
          `business_name.ilike.${pattern}`,
          `phone_normalized.ilike.${pattern}`,
        ].join(","),
      );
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
