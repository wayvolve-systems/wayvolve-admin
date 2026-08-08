/**
 * Shared Duplicate Review domain definitions.
 *
 * Pure constants, guards, labels and input validation used by both the
 * Owner/Administrator-only server functions and (later) the Duplicate Review
 * UI. Contains no database access and no privileged logic — Supabase RLS plus
 * the SECURITY DEFINER review RPCs remain authoritative.
 */

/* -------------------------------------------------------------------------- */
/* Review states                                                              */
/* -------------------------------------------------------------------------- */

export const DUPLICATE_REVIEW_STATES = [
  "unreviewed",
  "original",
  "confirmed_duplicate",
  "not_duplicate",
] as const;

export type DuplicateReviewState = (typeof DUPLICATE_REVIEW_STATES)[number];

const DUPLICATE_REVIEW_STATE_LABELS: Record<DuplicateReviewState, string> = {
  unreviewed: "Unreviewed",
  original: "Original",
  confirmed_duplicate: "Confirmed duplicate",
  not_duplicate: "Not duplicate",
};

export function isDuplicateReviewState(value: unknown): value is DuplicateReviewState {
  return (
    typeof value === "string" && (DUPLICATE_REVIEW_STATES as readonly string[]).includes(value)
  );
}

/** Safe label for a `leads.duplicate_status` value. Unknown values fall back. */
export function duplicateReviewStateLabel(value: unknown): string {
  return isDuplicateReviewState(value) ? DUPLICATE_REVIEW_STATE_LABELS[value] : "Unreviewed";
}

/** Normalize an arbitrary database value into a known review state. */
export function toDuplicateReviewState(value: unknown): DuplicateReviewState {
  return isDuplicateReviewState(value) ? value : "unreviewed";
}

/* -------------------------------------------------------------------------- */
/* Match reasons                                                              */
/* -------------------------------------------------------------------------- */

export const DUPLICATE_MATCH_REASONS = [
  "email_match",
  "phone_match",
  "email_and_phone_match",
] as const;

export type DuplicateMatchReason = (typeof DUPLICATE_MATCH_REASONS)[number];

const DUPLICATE_MATCH_REASON_LABELS: Record<DuplicateMatchReason, string> = {
  email_match: "Email match",
  phone_match: "Phone match",
  email_and_phone_match: "Email and phone match",
};

export function isDuplicateMatchReason(value: unknown): value is DuplicateMatchReason {
  return (
    typeof value === "string" && (DUPLICATE_MATCH_REASONS as readonly string[]).includes(value)
  );
}

/** Safe label for `leads.duplicate_reason`; em dash when unknown/absent. */
export function duplicateMatchReasonLabel(value: unknown): string {
  return isDuplicateMatchReason(value) ? DUPLICATE_MATCH_REASON_LABELS[value] : "—";
}

/* -------------------------------------------------------------------------- */
/* Group list filters (must match the database RPC's accepted values)          */
/* -------------------------------------------------------------------------- */

export const DUPLICATE_GROUP_FILTERS = ["all", "unreviewed", "confirmed"] as const;

export type DuplicateGroupFilter = (typeof DUPLICATE_GROUP_FILTERS)[number];

export const DEFAULT_DUPLICATE_GROUP_FILTER: DuplicateGroupFilter = "all";

const DUPLICATE_GROUP_FILTER_LABELS: Record<DuplicateGroupFilter, string> = {
  unreviewed: "Needs review",
  confirmed: "Reviewed",
  all: "All review statuses",
};

export function isDuplicateGroupFilter(value: unknown): value is DuplicateGroupFilter {
  return (
    typeof value === "string" && (DUPLICATE_GROUP_FILTERS as readonly string[]).includes(value)
  );
}

export function duplicateGroupFilterLabel(value: unknown): string {
  return isDuplicateGroupFilter(value)
    ? DUPLICATE_GROUP_FILTER_LABELS[value]
    : DUPLICATE_GROUP_FILTER_LABELS[DEFAULT_DUPLICATE_GROUP_FILTER];
}

/* -------------------------------------------------------------------------- */
/* Review actions — only what the existing RPCs support                        */
/* -------------------------------------------------------------------------- */

export const DUPLICATE_REVIEW_ACTIONS = [
  /** Confirm the whole group beneath the selected Original. */
  "confirm_duplicates",
  /** Transactionally move the group to a different Original. */
  "change_original",
  /** Mark the selected candidates as Not duplicate. */
  "mark_not_duplicate",
] as const;

export type DuplicateReviewAction = (typeof DUPLICATE_REVIEW_ACTIONS)[number];

const DUPLICATE_REVIEW_ACTION_LABELS: Record<DuplicateReviewAction, string> = {
  confirm_duplicates: "Confirm duplicates",
  change_original: "Change Original",
  mark_not_duplicate: "Mark as Not duplicate",
};

export function isDuplicateReviewAction(value: unknown): value is DuplicateReviewAction {
  return (
    typeof value === "string" && (DUPLICATE_REVIEW_ACTIONS as readonly string[]).includes(value)
  );
}

export function duplicateReviewActionLabel(value: DuplicateReviewAction): string {
  return DUPLICATE_REVIEW_ACTION_LABELS[value];
}

/** Actions that operate on an explicitly selected Original Lead. */
export function actionRequiresOriginal(action: DuplicateReviewAction): boolean {
  return action === "confirm_duplicates" || action === "change_original";
}

/** Actions that require at least one candidate Lead. */
export function actionRequiresCandidates(action: DuplicateReviewAction): boolean {
  return action === "mark_not_duplicate";
}

/* -------------------------------------------------------------------------- */
/* Validation                                                                  */
/* -------------------------------------------------------------------------- */

export const DUPLICATE_GROUP_PAGE_SIZE_DEFAULT = 10;
export const DUPLICATE_GROUP_PAGE_SIZE_MAX = 50;
/** Defensive upper bound on a single review selection. */
export const DUPLICATE_REVIEW_MAX_CANDIDATES = 100;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/** Clamp an arbitrary page input to a 1-based integer page number. */
export function normalizeDuplicatePage(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.trunc(n));
}

/** Clamp an arbitrary page-size input to 1…{@link DUPLICATE_GROUP_PAGE_SIZE_MAX}. */
export function normalizeDuplicatePageSize(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return DUPLICATE_GROUP_PAGE_SIZE_DEFAULT;
  return Math.min(DUPLICATE_GROUP_PAGE_SIZE_MAX, Math.max(1, Math.trunc(n)));
}

/* -------------------------------------------------------------------------- */
/* Error codes surfaced by the review server functions                         */
/* -------------------------------------------------------------------------- */

export const DUPLICATE_REVIEW_ERROR_CODES = [
  "INVALID_REQUEST",
  "NOT_AUTHORIZED",
  "GROUP_NOT_FOUND",
  "GROUP_CHANGED_RETRY",
  "ORIGINAL_HAS_UNSELECTED_CONFIRMED_DUPLICATES",
  "REVIEW_FAILED",
] as const;

export type DuplicateReviewErrorCode = (typeof DUPLICATE_REVIEW_ERROR_CODES)[number];

const DUPLICATE_REVIEW_ERROR_MESSAGES: Record<DuplicateReviewErrorCode, string> = {
  INVALID_REQUEST: "That selection isn't valid. Refresh the group and try again.",
  NOT_AUTHORIZED: "You don't have access to duplicate review.",
  GROUP_NOT_FOUND: "This duplicate group is no longer available.",
  GROUP_CHANGED_RETRY: "This group changed while you were reviewing it. Refresh and try again.",
  ORIGINAL_HAS_UNSELECTED_CONFIRMED_DUPLICATES:
    "Select every confirmed duplicate of this lead before marking it as Not duplicate.",
  REVIEW_FAILED: "The review couldn't be saved. Please try again.",
};

export function duplicateReviewErrorMessage(code: unknown): string {
  return typeof code === "string" && code in DUPLICATE_REVIEW_ERROR_MESSAGES
    ? DUPLICATE_REVIEW_ERROR_MESSAGES[code as DuplicateReviewErrorCode]
    : DUPLICATE_REVIEW_ERROR_MESSAGES.REVIEW_FAILED;
}

/* -------------------------------------------------------------------------- */
/* List badge presentation                                                     */
/* -------------------------------------------------------------------------- */

export type DuplicateBadge = {
  label: string;
  tone: "neutral" | "warning" | "destructive" | "success";
};

/**
 * Badge for a Leads-list row. `unreviewed` only earns a badge when detection
 * actually flagged the Lead — ordinary Leads stay unlabelled.
 */
export function duplicateRowBadge(
  duplicateStatus: unknown,
  isPossibleDuplicate: boolean,
): DuplicateBadge | null {
  switch (toDuplicateReviewState(duplicateStatus)) {
    case "confirmed_duplicate":
      return { label: "Confirmed duplicate", tone: "destructive" };
    case "original":
      return { label: "Original", tone: "success" };
    case "not_duplicate":
      return { label: "Not duplicate", tone: "neutral" };
    default:
      return isPossibleDuplicate ? { label: "Needs duplicate review", tone: "warning" } : null;
  }
}
