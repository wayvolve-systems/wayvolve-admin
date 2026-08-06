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
  duplicate_of: string | null;
  duplicate_reason: string | null;
  duplicate_reviewed_at: string | null;
};

export type LeadDuplicateReviewResult =
  | { status: "ok"; review: LeadDuplicateReview | null }
  /** Neutral response — never reveals whether duplicate data exists. */
  | { status: "not_authorized" };

const DUPLICATE_REVIEW_COLUMNS =
  "is_possible_duplicate, duplicate_of, duplicate_reason, duplicate_reviewed_at";

export const getLeadDuplicateReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string }) => {
    const leadId = input?.leadId;
    if (typeof leadId !== "string" || !UUID_RE.test(leadId)) throw new Error("INVALID_LEAD_ID");
    return { leadId };
  })
  .handler(async ({ data, context }): Promise<LeadDuplicateReviewResult> => {
    const { supabase, userId } = context;

    let role: string;
    try {
      // `audit_logs.view` is held by owner + administrator only, matching the
      // intended audience; the explicit role check below is authoritative.
      const caller = await authorizeCaller(supabase, userId, "audit_logs.view");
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
      .maybeSingle();
    if (error) throw new Error("DUPLICATE_REVIEW_FAILED");
    if (!row) return { status: "ok", review: null };

    return {
      status: "ok",
      review: {
        is_possible_duplicate: row.is_possible_duplicate === true,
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
