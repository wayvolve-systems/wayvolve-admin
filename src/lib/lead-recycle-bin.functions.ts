import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buildIlikeOrExpression, MAX_SEARCH_LENGTH } from "./leads.functions";
import { CONFIRMED_DUPLICATE_STATUS } from "./lead-status";
import { DELETED_LEADS_PAGE_SIZE, type LeadLifecycleCode } from "./lead-recycle-bin";
import { authorizeCaller, isForbiddenError } from "./server-authorization";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(value: unknown): string {
  if (typeof value !== "string" || !UUID_RE.test(value)) throw new Error("INVALID_LEAD_ID");
  return value;
}

const SEARCH_COLUMNS = ["name", "business_name", "email", "phone_normalized"] as const;

export type DeletedLeadRow = {
  id: string;
  name: string;
  email: string;
  business_name: string;
  status: string;
  deleted_at: string;
};

export type DeletedLeadListResult =
  | {
      status: "ok";
      rows: DeletedLeadRow[];
      total: number | null;
      page: number;
      pageSize: number;
    }
  | { status: "error"; code: LeadLifecycleCode };

export type LeadLifecycleResult =
  | { status: "ok"; leadId: string }
  | { status: "error"; code: LeadLifecycleCode };

/**
 * Guard: a lead that other CONFIRMED duplicates point at as their selected
 * original may never be deleted (soft or permanent). Resolving that
 * relationship is an explicit Duplicate Review decision.
 */
async function hasConfirmedDuplicateChildren(
  supabase: import("@supabase/supabase-js").SupabaseClient,
  leadId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("leads")
    .select("id")
    .eq("duplicate_of", leadId)
    .eq("duplicate_status", CONFIRMED_DUPLICATE_STATUS)
    .limit(1);
  if (error) throw new Error("LIFECYCLE_FAILED");
  return (data ?? []).length > 0;
}

/* ------------------------------ Deleted Leads ------------------------------ */

export const listDeletedLeads = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { page?: number; search?: string } | undefined) => ({
    page: Math.max(1, Math.floor(Number(input?.page ?? 1)) || 1),
    search: (input?.search ?? "").trim().slice(0, MAX_SEARCH_LENGTH),
  }))
  .handler(async ({ data, context }): Promise<DeletedLeadListResult> => {
    const { supabase, userId, claims } = context;
    try {
      await authorizeCaller(supabase, userId, "leads.delete", claims);
    } catch (err) {
      if (isForbiddenError(err)) return { status: "error", code: "not_authorized" };
      throw err;
    }

    let query = supabase
      .from("leads")
      .select("id, name, email, business_name, status, deleted_at", { count: "exact" })
      // Recycle Bin shows soft-deleted records only — never active leads.
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false })
      .order("id", { ascending: false });

    if (data.search) query = query.or(buildIlikeOrExpression(data.search, SEARCH_COLUMNS));

    const from = (data.page - 1) * DELETED_LEADS_PAGE_SIZE;
    const {
      data: rows,
      count,
      error,
    } = await query.range(from, from + DELETED_LEADS_PAGE_SIZE - 1);
    if (error) return { status: "error", code: "failed" };

    return {
      status: "ok",
      rows: (rows ?? []).map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        business_name: r.business_name,
        status: r.status,
        deleted_at: r.deleted_at as string,
      })),
      total: typeof count === "number" ? count : null,
      page: data.page,
      pageSize: DELETED_LEADS_PAGE_SIZE,
    };
  });

/* ------------------------------- Soft delete ------------------------------- */

export const softDeleteLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string }) => ({ leadId: assertUuid(input?.leadId) }))
  .handler(async ({ data, context }): Promise<LeadLifecycleResult> => {
    const { supabase, userId, claims } = context;
    try {
      await authorizeCaller(supabase, userId, "leads.delete", claims);
    } catch (err) {
      if (isForbiddenError(err)) return { status: "error", code: "not_authorized" };
      throw err;
    }

    const { data: row, error: readErr } = await supabase
      .from("leads")
      .select("id, deleted_at")
      .eq("id", data.leadId)
      .maybeSingle();
    if (readErr) return { status: "error", code: "failed" };
    if (!row) return { status: "error", code: "not_found" };
    if (row.deleted_at) return { status: "error", code: "already_deleted" };

    if (await hasConfirmedDuplicateChildren(supabase, data.leadId)) {
      return { status: "error", code: "duplicate_original" };
    }

    const { data: updated, error } = await supabase
      .from("leads")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", data.leadId)
      // Guarded: active rows only.
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();
    if (error) return { status: "error", code: "failed" };
    if (!updated) return { status: "error", code: "not_found" };
    return { status: "ok", leadId: updated.id };
  });

/* --------------------------------- Restore --------------------------------- */

export const restoreLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string }) => ({ leadId: assertUuid(input?.leadId) }))
  .handler(async ({ data, context }): Promise<LeadLifecycleResult> => {
    const { supabase, userId, claims } = context;
    try {
      await authorizeCaller(supabase, userId, "leads.delete", claims);
    } catch (err) {
      if (isForbiddenError(err)) return { status: "error", code: "not_authorized" };
      throw err;
    }

    const { data: row, error: readErr } = await supabase
      .from("leads")
      .select("id, deleted_at")
      .eq("id", data.leadId)
      .maybeSingle();
    if (readErr) return { status: "error", code: "failed" };
    if (!row) return { status: "error", code: "not_found" };
    if (!row.deleted_at) return { status: "error", code: "already_restored" };

    const { data: updated, error } = await supabase
      .from("leads")
      .update({ deleted_at: null })
      .eq("id", data.leadId)
      // Guarded: deleted rows only. Restore never touches an active lead and
      // never re-queues previously cancelled automation events.
      .not("deleted_at", "is", null)
      .select("id")
      .maybeSingle();
    if (error) return { status: "error", code: "failed" };
    if (!updated) return { status: "error", code: "not_found" };
    return { status: "ok", leadId: updated.id };
  });

/* ---------------------------- Permanent deletion ---------------------------- */

export const permanentlyDeleteLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string }) => ({ leadId: assertUuid(input?.leadId) }))
  .handler(async ({ data, context }): Promise<LeadLifecycleResult> => {
    const { supabase, userId, claims } = context;
    try {
      // Owner-only. Enforced server-side even when called directly.
      await authorizeCaller(supabase, userId, "leads.purge", claims);
    } catch (err) {
      if (isForbiddenError(err)) return { status: "error", code: "not_authorized" };
      throw err;
    }

    const { data: row, error: readErr } = await supabase
      .from("leads")
      .select("id, deleted_at")
      .eq("id", data.leadId)
      .maybeSingle();
    if (readErr) return { status: "error", code: "failed" };
    if (!row) return { status: "error", code: "not_found" };
    // Active leads can never be purged by this function.
    if (!row.deleted_at) return { status: "error", code: "not_found" };

    if (await hasConfirmedDuplicateChildren(supabase, data.leadId)) {
      return { status: "error", code: "duplicate_original" };
    }

    const { data: deleted, error } = await supabase
      .from("leads")
      .delete()
      .eq("id", data.leadId)
      .not("deleted_at", "is", null)
      .select("id")
      .maybeSingle();
    if (error) return { status: "error", code: "failed" };
    if (!deleted) return { status: "error", code: "not_found" };
    return { status: "ok", leadId: deleted.id };
  });
