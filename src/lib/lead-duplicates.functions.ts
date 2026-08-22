import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { authorizeCaller, isForbiddenError } from "./server-authorization";
import {
  DEFAULT_DUPLICATE_GROUP_FILTER,
  actionRequiresCandidates,
  actionRequiresOriginal,
  isDuplicateGroupFilter,
  isDuplicateReviewAction,
  isUuid,
  normalizeDuplicatePage,
  normalizeDuplicatePageSize,
  toDuplicateReviewState,
  type DuplicateGroupFilter,
  type DuplicateMatchReason,
  type DuplicateReviewAction,
  type DuplicateReviewErrorCode,
  type DuplicateReviewState,
  DUPLICATE_REVIEW_MAX_CANDIDATES,
  isDuplicateMatchReason,
  isDuplicateCleanupMode,
  type DuplicateCleanupMode,
} from "./duplicate-review";

/**
 * Owner / Administrator-only duplicate-review read.
 *
 * `duplicate_of` can reference a lead the caller may not be permitted to see,
 * so this data is deliberately kept out of every generic (Sales-accessible)
 * lead query and served only through this narrowly scoped function.
 *
 * Authorization: `requireSupabaseAuth` (bearer token) + `authorizeCaller`,
 * which re-reads the caller's profile (`is_active`) and role from the
 * database through the RLS-scoped user client. No service-role client is
 * used anywhere in this module.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Roles allowed to read duplicate-review metadata. */
export const DUPLICATE_REVIEW_ROLES = ["owner", "administrator"] as const;

export type LeadDuplicateReview = {
  is_possible_duplicate: boolean;
  duplicate_status: DuplicateReviewState;
  duplicate_of: string | null;
  duplicate_reason: string | null;
  duplicate_reviewed_at: string | null;
};

export type LeadDuplicateReviewResult =
  | { status: "ok"; review: LeadDuplicateReview | null }
  /** Neutral response — never reveals whether duplicate data exists. */
  | { status: "not_authorized" };

const DUPLICATE_REVIEW_COLUMNS =
  "is_possible_duplicate, duplicate_status, duplicate_of, duplicate_reason, duplicate_reviewed_at";

export const getLeadDuplicateReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string }) => {
    const leadId = input?.leadId;
    if (typeof leadId !== "string" || !UUID_RE.test(leadId)) throw new Error("INVALID_LEAD_ID");
    return { leadId };
  })
  .handler(async ({ data, context }): Promise<LeadDuplicateReviewResult> => {
    const { supabase, userId, claims } = context;

    let role: string;
    try {
      // `audit_logs.view` is held by owner + administrator only, matching the
      // intended audience; the explicit role check below is authoritative.
      const caller = await authorizeCaller(supabase, userId, "audit_logs.view", claims);
      role = caller.role;
    } catch (err) {
      if (isForbiddenError(err)) return { status: "not_authorized" };
      throw err;
    }

    if (!(DUPLICATE_REVIEW_ROLES as readonly string[]).includes(role)) {
      return { status: "not_authorized" };
    }

    const { data: row, error } = await supabase
      .from("leads")
      .select(DUPLICATE_REVIEW_COLUMNS)
      .eq("id", data.leadId)
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw new Error("DUPLICATE_REVIEW_FAILED");
    if (!row) return { status: "ok", review: null };

    return {
      status: "ok",
      review: {
        is_possible_duplicate: row.is_possible_duplicate === true,
        duplicate_status: toDuplicateReviewState(row.duplicate_status),
        duplicate_of: row.duplicate_of ?? null,
        duplicate_reason: row.duplicate_reason ?? null,
        duplicate_reviewed_at: row.duplicate_reviewed_at ?? null,
      },
    };
  });

/** Human-readable label for `duplicate_reason`. */
export function duplicateReasonLabel(reason: string | null | undefined): string {
  switch (reason) {
    case "email_match":
      return "Email match";
    case "phone_match":
      return "Phone match";
    case "email_and_phone_match":
      return "Email and phone match";
    default:
      return "—";
  }
}

/* -------------------------------------------------------------------------- */
/* Duplicate Review — Owner / Administrator only                               */
/* -------------------------------------------------------------------------- */

/**
 * All grouping and review work is delegated to the existing SECURITY DEFINER
 * RPCs (`list_duplicate_lead_groups`, `count_duplicate_lead_groups`,
 * `confirm_duplicate_lead_group`, `mark_duplicate_leads_not_duplicate`).
 * These wrappers add application-level authorization (`duplicates.review`),
 * input validation and safe error mapping only — no service-role client, no
 * connected-component logic in TypeScript, no direct Lead updates and no
 * `lead_activity` inserts.
 */

export type DuplicateGroupMember = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  businessName: string | null;
  status: string | null;
  source: string | null;
  assignedTo: string | null;
  createdAt: string | null;
  isPossibleDuplicate: boolean;
  duplicateReason: DuplicateMatchReason | null;
  duplicateStatus: DuplicateReviewState;
  duplicateOf: string | null;
  duplicateReviewedAt: string | null;
  duplicateReviewedBy: string | null;
  isSuggestedOriginal: boolean;
};

export type DuplicateLeadGroup = {
  groupKey: string;
  suggestedOriginalId: string | null;
  memberCount: number;
  unreviewedCount: number;
  originalCount: number;
  confirmedDuplicateCount: number;
  newestCreatedAt: string | null;
  hasMultipleOriginals: boolean;
  reviewState: "unreviewed" | "partially_reviewed" | "reviewed";
  members: DuplicateGroupMember[];
};

export type DuplicateReviewFailure = { status: "error"; code: DuplicateReviewErrorCode };

export type ListDuplicateLeadGroupsResult =
  | { status: "ok"; groups: DuplicateLeadGroup[]; page: number; pageSize: number }
  | DuplicateReviewFailure;

export type CountDuplicateLeadGroupsResult =
  | { status: "ok"; count: number }
  | DuplicateReviewFailure;

export type ReviewDuplicateGroupResult =
  | {
      status: "ok";
      action: DuplicateReviewAction;
      groupKey: string | null;
      originalLeadId: string | null;
      reviewedCount: number;
    }
  | DuplicateReviewFailure;

function toInt(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
}

function toNullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** Map a database error message onto a safe, non-revealing error code. */
function mapRpcError(error: unknown): DuplicateReviewErrorCode {
  const message =
    error instanceof Error ? error.message : String((error as { message?: string })?.message ?? "");
  if (message.includes("FORBIDDEN")) return "NOT_AUTHORIZED";
  if (message.includes("DUPLICATE_GROUP_NOT_FOUND") || message.includes("LEAD_NOT_FOUND")) {
    return "GROUP_NOT_FOUND";
  }
  if (message.includes("DUPLICATE_GROUP_CHANGED_RETRY")) return "GROUP_CHANGED_RETRY";
  if (message.includes("ORIGINAL_HAS_UNSELECTED_CONFIRMED_DUPLICATES")) {
    return "ORIGINAL_HAS_UNSELECTED_CONFIRMED_DUPLICATES";
  }
  if (
    message.includes("INVALID_ORIGINAL_LEAD") ||
    message.includes("INVALID_DUPLICATE_REVIEW_FILTER") ||
    message.includes("NO_LEADS_SELECTED")
  ) {
    return "INVALID_REQUEST";
  }
  return "REVIEW_FAILED";
}

function normalizeMember(raw: unknown): DuplicateGroupMember | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  if (!isUuid(m["id"])) return null;
  const reason = m["duplicate_reason"];
  return {
    id: m["id"],
    name: toNullableString(m["name"]),
    email: toNullableString(m["email"]),
    phone: toNullableString(m["phone_normalized"]),
    businessName: toNullableString(m["business_name"]),
    status: toNullableString(m["status"]),
    source: toNullableString(m["source"]),
    assignedTo: toNullableString(m["assigned_to"]),
    createdAt: toNullableString(m["created_at"]),
    isPossibleDuplicate: m["is_possible_duplicate"] === true,
    duplicateReason: isDuplicateMatchReason(reason) ? reason : null,
    duplicateStatus: toDuplicateReviewState(m["duplicate_status"]),
    duplicateOf: isUuid(m["duplicate_of"]) ? m["duplicate_of"] : null,
    duplicateReviewedAt: toNullableString(m["duplicate_reviewed_at"]),
    duplicateReviewedBy: isUuid(m["duplicate_reviewed_by"]) ? m["duplicate_reviewed_by"] : null,
    isSuggestedOriginal: m["is_suggested_original"] === true,
  };
}

function groupReviewState(
  unreviewedCount: number,
  memberCount: number,
): DuplicateLeadGroup["reviewState"] {
  if (unreviewedCount === 0) return "reviewed";
  if (unreviewedCount >= memberCount) return "unreviewed";
  return "partially_reviewed";
}

export const listDuplicateLeadGroups = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: { page?: number; pageSize?: number; filter?: DuplicateGroupFilter } | undefined) => ({
      page: normalizeDuplicatePage(input?.page ?? 1),
      pageSize: normalizeDuplicatePageSize(input?.pageSize),
      filter: isDuplicateGroupFilter(input?.filter) ? input.filter : DEFAULT_DUPLICATE_GROUP_FILTER,
    }),
  )
  .handler(async ({ data, context }): Promise<ListDuplicateLeadGroupsResult> => {
    const { supabase, userId, claims } = context;

    try {
      await authorizeCaller(supabase, userId, "duplicates.review", claims);
    } catch (err) {
      if (isForbiddenError(err)) return { status: "error", code: "NOT_AUTHORIZED" };
      throw err;
    }

    const { data: rows, error } = await supabase.rpc("list_duplicate_lead_groups", {
      p_page: data.page,
      p_page_size: data.pageSize,
      p_review_filter: data.filter,
    });
    if (error) return { status: "error", code: mapRpcError(error) };

    const groups: DuplicateLeadGroup[] = (rows ?? []).map((row) => {
      const memberCount = toInt(row.member_count);
      const unreviewedCount = toInt(row.unreviewed_count);
      const members = Array.isArray(row.members)
        ? row.members.map(normalizeMember).filter((m): m is DuplicateGroupMember => m !== null)
        : [];
      return {
        groupKey: row.group_key,
        suggestedOriginalId: isUuid(row.suggested_original_id) ? row.suggested_original_id : null,
        memberCount,
        unreviewedCount,
        originalCount: toInt(row.original_count),
        confirmedDuplicateCount: toInt(row.confirmed_duplicate_count),
        newestCreatedAt: toNullableString(row.newest_created_at),
        hasMultipleOriginals: row.has_multiple_originals === true,
        reviewState: groupReviewState(unreviewedCount, memberCount),
        members,
      };
    });

    return { status: "ok", groups, page: data.page, pageSize: data.pageSize };
  });

export const countDuplicateLeadGroups = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { filter?: DuplicateGroupFilter } | undefined) => ({
    filter: isDuplicateGroupFilter(input?.filter) ? input.filter : DEFAULT_DUPLICATE_GROUP_FILTER,
  }))
  .handler(async ({ data, context }): Promise<CountDuplicateLeadGroupsResult> => {
    const { supabase, userId, claims } = context;

    try {
      await authorizeCaller(supabase, userId, "duplicates.review", claims);
    } catch (err) {
      if (isForbiddenError(err)) return { status: "error", code: "NOT_AUTHORIZED" };
      throw err;
    }

    const { data: count, error } = await supabase.rpc("count_duplicate_lead_groups", {
      p_review_filter: data.filter,
    });
    if (error) return { status: "error", code: mapRpcError(error) };

    return { status: "ok", count: toInt(count) };
  });

export const reviewDuplicateGroup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      action: DuplicateReviewAction;
      originalLeadId?: string | null;
      candidateLeadIds?: string[];
    }) => {
      const action = input?.action;
      if (!isDuplicateReviewAction(action)) throw new Error("INVALID_REQUEST");

      const originalLeadId = input?.originalLeadId ?? null;
      if (actionRequiresOriginal(action) && !isUuid(originalLeadId)) {
        throw new Error("INVALID_REQUEST");
      }
      if (originalLeadId !== null && !isUuid(originalLeadId)) throw new Error("INVALID_REQUEST");

      const rawCandidates = input?.candidateLeadIds ?? [];
      if (!Array.isArray(rawCandidates)) throw new Error("INVALID_REQUEST");
      if (rawCandidates.length > DUPLICATE_REVIEW_MAX_CANDIDATES) {
        throw new Error("INVALID_REQUEST");
      }
      if (!rawCandidates.every((id) => isUuid(id))) throw new Error("INVALID_REQUEST");
      if (new Set(rawCandidates).size !== rawCandidates.length) throw new Error("INVALID_REQUEST");
      if (originalLeadId && rawCandidates.includes(originalLeadId)) {
        throw new Error("INVALID_REQUEST");
      }
      if (actionRequiresCandidates(action) && rawCandidates.length === 0) {
        throw new Error("INVALID_REQUEST");
      }

      return {
        action,
        originalLeadId: isUuid(originalLeadId) ? originalLeadId : null,
        candidateLeadIds: rawCandidates as string[],
      };
    },
  )
  .handler(async ({ data, context }): Promise<ReviewDuplicateGroupResult> => {
    const { supabase, userId, claims } = context;

    try {
      await authorizeCaller(supabase, userId, "duplicates.review", claims);
    } catch (err) {
      if (isForbiddenError(err)) return { status: "error", code: "NOT_AUTHORIZED" };
      throw err;
    }

    if (data.action === "mark_not_duplicate") {
      const { data: result, error } = await supabase.rpc("mark_duplicate_leads_not_duplicate", {
        p_lead_ids: data.candidateLeadIds,
      });
      if (error) return { status: "error", code: mapRpcError(error) };
      const payload = (result ?? {}) as Record<string, unknown>;
      return {
        status: "ok",
        action: data.action,
        groupKey: null,
        originalLeadId: null,
        reviewedCount: toInt(payload["reviewed_count"]),
      };
    }

    // confirm_duplicates and change_original are the same transactional RPC:
    // the database assigns the Original, re-points and flattens the group.
    const { data: result, error } = await supabase.rpc("confirm_duplicate_lead_group", {
      p_original_id: data.originalLeadId!,
    });
    if (error) return { status: "error", code: mapRpcError(error) };
    const payload = (result ?? {}) as Record<string, unknown>;
    return {
      status: "ok",
      action: data.action,
      groupKey: isUuid(payload["group_key"]) ? (payload["group_key"] as string) : null,
      originalLeadId: data.originalLeadId,
      reviewedCount: toInt(payload["confirmed_duplicate_count"]),
    };
  });

/* -------------------------------------------------------------------------- */
/* Confirmed-duplicate Spam handling — Owner / Administrator only              */
/* -------------------------------------------------------------------------- */

/** Defensive upper bound on a single Spam bulk request. */
export const DUPLICATE_SPAM_MAX_IDS = 50;

export type MarkDuplicateLeadsAsSpamResult =
  | {
      status: "ok";
      updatedLeadIds: string[];
      updatedCount: number;
      alreadySpamCount: number;
    }
  | DuplicateReviewFailure;

/**
 * Bulk-marks confirmed duplicate Leads as Spam.
 *
 * Only Lead `status` changes. Duplicate relationships (`duplicate_status`,
 * `duplicate_of`) are untouched, nothing is deleted or merged, the Original is
 * never included, and Activity is produced by the existing Lead-status
 * triggers — this function never writes to `lead_activity`.
 */
export const markDuplicateLeadsAsSpam = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { originalLeadId: string; leadIds: string[] }) => {
    const originalLeadId = input?.originalLeadId;
    if (!isUuid(originalLeadId)) throw new Error("INVALID_REQUEST");

    const leadIds = input?.leadIds;
    if (!Array.isArray(leadIds) || leadIds.length === 0) throw new Error("INVALID_REQUEST");
    if (leadIds.length > DUPLICATE_SPAM_MAX_IDS) throw new Error("INVALID_REQUEST");
    if (!leadIds.every((id) => isUuid(id))) throw new Error("INVALID_REQUEST");
    if (new Set(leadIds).size !== leadIds.length) throw new Error("INVALID_REQUEST");
    if (leadIds.includes(originalLeadId)) throw new Error("INVALID_REQUEST");

    return { originalLeadId, leadIds: leadIds as string[] };
  })
  .handler(async ({ data, context }): Promise<MarkDuplicateLeadsAsSpamResult> => {
    const { supabase, userId, claims } = context;

    try {
      await authorizeCaller(supabase, userId, "duplicates.review", claims);
    } catch (err) {
      if (isForbiddenError(err)) return { status: "error", code: "NOT_AUTHORIZED" };
      throw err;
    }

    const { data: rows, error: readError } = await supabase
      .from("leads")
      .select("id, status, duplicate_status, duplicate_of")
      .is("deleted_at", null)
      .in("id", data.leadIds);
    if (readError) return { status: "error", code: "REVIEW_FAILED" };

    const found = rows ?? [];
    // Every selected Lead must be visible, confirmed, and point at the Original.
    if (found.length !== data.leadIds.length) {
      return { status: "error", code: "GROUP_CHANGED_RETRY" };
    }
    const valid = found.every(
      (row) =>
        row.id !== data.originalLeadId &&
        toDuplicateReviewState(row.duplicate_status) === "confirmed_duplicate" &&
        row.duplicate_of === data.originalLeadId,
    );
    if (!valid) return { status: "error", code: "GROUP_CHANGED_RETRY" };

    const alreadySpamCount = found.filter((row) => row.status === "Spam").length;
    const pendingIds = found.filter((row) => row.status !== "Spam").map((row) => row.id);

    if (pendingIds.length === 0) {
      return { status: "ok", updatedLeadIds: [], updatedCount: 0, alreadySpamCount };
    }

    // Single atomic update for all validated IDs; triggers handle updated_at
    // and the Lead-status Activity entries.
    const { data: updated, error: updateError } = await supabase
      .from("leads")
      .update({ status: "Spam" })
      .is("deleted_at", null)
      .in("id", pendingIds)
      .select("id");
    if (updateError) return { status: "error", code: "REVIEW_FAILED" };

    const updatedLeadIds = (updated ?? []).map((row) => row.id);
    return {
      status: "ok",
      updatedLeadIds,
      updatedCount: updatedLeadIds.length,
      alreadySpamCount,
    };
  });

/* -------------------------------------------------------------------------- */
/* Duplicate Review → Recycle Bin cleanup — Owner / Administrator only         */
/* -------------------------------------------------------------------------- */

export type MoveDuplicateReviewLeadsToRecycleBinResult =
  | { status: "ok"; mode: DuplicateCleanupMode; movedCount: number; leadIds: string[] }
  | DuplicateReviewFailure;

/** Map cleanup-specific database messages onto safe UI error codes. */
function mapCleanupRpcError(error: unknown): DuplicateReviewErrorCode {
  const message =
    error instanceof Error ? error.message : String((error as { message?: string })?.message ?? "");
  const codes: DuplicateReviewErrorCode[] = [
    "INVALID_CLEANUP_MODE",
    "LEAD_ALREADY_IN_RECYCLE_BIN",
    "ORIGINAL_CANNOT_BE_RECYCLED_FROM_DUPLICATE_REVIEW",
    "ORIGINAL_HAS_CONFIRMED_DUPLICATES",
    "SELECTION_CONTAINS_NON_SPAM_LEAD",
    "SELECTION_CONTAINS_NON_CONFIRMED_DUPLICATE",
    "DUPLICATE_CLEANUP_SELECTION_CHANGED_RETRY",
  ];
  for (const code of codes) {
    if (message.includes(code)) return code;
  }
  return mapRpcError(error);
}

/**
 * Moves eligible Duplicate Review leads to the Recycle Bin (soft delete only)
 * through one transactional SECURITY DEFINER RPC. The Original is never
 * included — the database re-validates that guarantee authoritatively.
 */
export const moveDuplicateReviewLeadsToRecycleBin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadIds: string[]; mode: DuplicateCleanupMode }) => {
    const mode = input?.mode;
    if (!isDuplicateCleanupMode(mode)) throw new Error("INVALID_REQUEST");

    const rawIds = input?.leadIds;
    if (!Array.isArray(rawIds) || rawIds.length === 0) throw new Error("INVALID_REQUEST");
    if (!rawIds.every((id) => isUuid(id))) throw new Error("INVALID_REQUEST");

    const leadIds = [...new Set(rawIds as string[])];
    return { leadIds, mode };
  })
  .handler(async ({ data, context }): Promise<MoveDuplicateReviewLeadsToRecycleBinResult> => {
    const { supabase, userId, claims } = context;

    try {
      await authorizeCaller(supabase, userId, "duplicates.review", claims);
    } catch (err) {
      if (isForbiddenError(err)) return { status: "error", code: "NOT_AUTHORIZED" };
      throw err;
    }

    const { data: result, error } = await supabase.rpc(
      "move_duplicate_review_leads_to_recycle_bin",
      { p_lead_ids: data.leadIds, p_mode: data.mode },
    );
    if (error) return { status: "error", code: mapCleanupRpcError(error) };

    const payload = (result ?? {}) as Record<string, unknown>;
    const movedRaw = payload["moved_lead_ids"];
    const leadIds = Array.isArray(movedRaw)
      ? movedRaw.filter((id): id is string => isUuid(id))
      : [];
    return {
      status: "ok",
      mode: data.mode,
      movedCount: leadIds.length > 0 ? leadIds.length : toInt(payload["moved_count"]),
      leadIds: leadIds.length > 0 ? leadIds : data.leadIds,
    };
  });
