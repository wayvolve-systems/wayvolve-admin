/**
 * Single source of truth for lead statuses and lead-status scoping.
 *
 * The values below mirror the database CHECK constraint `leads_status_check`
 * exactly (spelling and capitalisation). Nothing in the app may re-declare
 * these literals.
 */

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
  "Disqualified",
  "Spam",
  "Archived",
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

/**
 * Statuses that are NOT part of the active sales pipeline.
 * Lost, No Response and Not Ready Yet remain pipeline statuses.
 */
export const NON_PIPELINE_STATUSES = ["Disqualified", "Spam", "Archived"] as const;
export type NonPipelineStatus = (typeof NON_PIPELINE_STATUSES)[number];

/**
 * Active Leads: leads currently being worked in the sales pipeline.
 * Shared by the Dashboard KPI, the Leads list filter and the CSV export.
 */
export const ACTIVE_LEAD_STATUSES = [
  "Contacted",
  "Qualified",
  "Meeting Booked",
  "Proposal Sent",
] as const;
export type ActiveLeadStatus = (typeof ACTIVE_LEAD_STATUSES)[number];

/** Statuses excluded from historical Lead Volume (junk submissions only). */
export const LEAD_VOLUME_EXCLUDED_STATUSES = ["Spam"] as const;

export function isLeadStatus(value: unknown): value is LeadStatus {
  return typeof value === "string" && (LEAD_STATUSES as readonly string[]).includes(value);
}

export function isNonPipelineStatus(value: unknown): value is NonPipelineStatus {
  return typeof value === "string" && (NON_PIPELINE_STATUSES as readonly string[]).includes(value);
}

/* ------------------------------- Scope model ------------------------------- */

export const LEAD_SCOPE_ACTIVE = "active";
export const LEAD_SCOPE_ALL = "all";
/** Sentinel used to request the four Active Lead statuses. */
export const LEAD_SCOPE_PIPELINE_ACTIVE = "pipeline:active";
/**
 * Sentinel matching the Lead Volume chart's status rule exactly
 * (every status except the junk statuses excluded from historical volume).
 * Used by chart drill-down so a bar's count equals the resulting Leads list.
 */
export const LEAD_SCOPE_VOLUME = "volume";

export type LeadStatusScope =
  | { kind: "active" }
  | { kind: "all" }
  | { kind: "pipeline" }
  | { kind: "volume" }
  | { kind: "exact"; status: LeadStatus };

/** Any unknown / empty / invalid input safely falls back to the active pipeline. */
export function normalizeLeadStatusScope(raw: unknown): LeadStatusScope {
  if (raw === LEAD_SCOPE_ALL) return { kind: "all" };
  if (raw === LEAD_SCOPE_PIPELINE_ACTIVE) return { kind: "pipeline" };
  if (raw === LEAD_SCOPE_VOLUME) return { kind: "volume" };
  if (isLeadStatus(raw)) return { kind: "exact", status: raw };
  return { kind: "active" };
}


/** URL/session representation. Active pipeline is the default and is omitted. */
export function serializeLeadStatusScope(scope: LeadStatusScope): string | undefined {
  if (scope.kind === "active") return undefined;
  if (scope.kind === "all") return LEAD_SCOPE_ALL;
  if (scope.kind === "pipeline") return LEAD_SCOPE_PIPELINE_ACTIVE;
  if (scope.kind === "volume") return LEAD_SCOPE_VOLUME;
  return scope.status;
}

/** Value used by the status <select> control. */
export function leadStatusScopeSelectValue(scope: LeadStatusScope): string {
  if (scope.kind === "active") return LEAD_SCOPE_ACTIVE;
  if (scope.kind === "all") return LEAD_SCOPE_ALL;
  if (scope.kind === "pipeline") return LEAD_SCOPE_PIPELINE_ACTIVE;
  if (scope.kind === "volume") return LEAD_SCOPE_VOLUME;
  return scope.status;
}

/** PostgREST `in` list literal for the non-pipeline statuses. */
const NON_PIPELINE_IN_LIST = `(${NON_PIPELINE_STATUSES.map((s) => `"${s}"`).join(",")})`;
/** PostgREST `in` list literal for statuses excluded from Lead Volume. */
const LEAD_VOLUME_EXCLUDED_IN_LIST = `(${LEAD_VOLUME_EXCLUDED_STATUSES.map((s) => `"${s}"`).join(",")})`;

type StatusFilterable<T> = {
  eq(column: string, value: string): T;
  in(column: string, values: readonly string[]): T;
  not(column: string, operator: string, value: string): T;
};

/**
 * Apply a lead-status scope to a PostgREST query builder.
 * Shared by the Leads list, its count/pagination and the CSV export so the
 * three can never drift apart.
 */
export function applyLeadStatusScope<T extends StatusFilterable<T>>(
  query: T,
  scope: LeadStatusScope,
  column = "status",
): T {
  if (scope.kind === "all") return query;
  if (scope.kind === "pipeline") return query.in(column, ACTIVE_LEAD_STATUSES);
  if (scope.kind === "volume") return query.not(column, "in", LEAD_VOLUME_EXCLUDED_IN_LIST);
  if (scope.kind === "exact") return query.eq(column, scope.status);
  return query.not(column, "in", NON_PIPELINE_IN_LIST);
}


/* --------------------------- Duplicate visibility -------------------------- */

/**
 * Duplicate-visibility scope, applied alongside {@link applyLeadStatusScope}.
 *
 * `leads.duplicate_status` is NOT NULL, so a plain `neq` / `eq` predicate is
 * sufficient and safe — no `or(...is.null)` fallback is required.
 */
export const DUPLICATE_SCOPES = ["unique", "confirmed", "all"] as const;
export type DuplicateScope = (typeof DUPLICATE_SCOPES)[number];

export const DEFAULT_DUPLICATE_SCOPE: DuplicateScope = "unique";

/** The single duplicate_status value hidden by the Unique scope. */
export const CONFIRMED_DUPLICATE_STATUS = "confirmed_duplicate";

const DUPLICATE_SCOPE_LABELS: Record<DuplicateScope, string> = {
  unique: "Unique Leads",
  confirmed: "Confirmed duplicates",
  all: "All records",
};

/** Any unknown / empty / invalid input safely falls back to `unique`. */
export function normalizeDuplicateScope(raw: unknown): DuplicateScope {
  return typeof raw === "string" && (DUPLICATE_SCOPES as readonly string[]).includes(raw)
    ? (raw as DuplicateScope)
    : DEFAULT_DUPLICATE_SCOPE;
}

export function duplicateScopeLabel(scope: DuplicateScope): string {
  return DUPLICATE_SCOPE_LABELS[scope];
}

type DuplicateFilterable<T> = {
  eq(column: string, value: string): T;
  neq(column: string, value: string): T;
};

/**
 * Apply a duplicate-visibility scope to a PostgREST query builder.
 * Shared by the Leads list, its count/pagination, the CSV export and every
 * Dashboard lead metric so they can never drift apart.
 */
export function applyDuplicateScope<T extends DuplicateFilterable<T>>(
  query: T,
  scope: DuplicateScope,
  column = "duplicate_status",
): T {
  if (scope === "all") return query;
  if (scope === "confirmed") return query.eq(column, CONFIRMED_DUPLICATE_STATUS);
  return query.neq(column, CONFIRMED_DUPLICATE_STATUS);
}

/* ---------------------------- Active-record scope --------------------------- */

/**
 * Soft-delete scope. `leads.deleted_at` is NULL for every active lead and
 * carries the deletion timestamp once a lead is moved to the Recycle Bin.
 *
 * Every normal Admin read/mutation path must apply this scope so deleted
 * leads disappear from operational surfaces without being destroyed.
 */
type ActiveRecordFilterable<T> = {
  is(column: string, value: null): T;
};

/** Restrict a query to active (not soft-deleted) leads. */
export function applyActiveLeadScope<T extends ActiveRecordFilterable<T>>(
  query: T,
  column = "deleted_at",
): T {
  return query.is(column, null);
}

/** Column reference for the soft-delete flag on an embedded `leads` join. */
export const JOINED_LEAD_DELETED_AT = "leads.deleted_at";
