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

export type LeadStatusScope =
  | { kind: "active" }
  | { kind: "all" }
  | { kind: "pipeline" }
  | { kind: "exact"; status: LeadStatus };

/** Any unknown / empty / invalid input safely falls back to the active pipeline. */
export function normalizeLeadStatusScope(raw: unknown): LeadStatusScope {
  if (raw === LEAD_SCOPE_ALL) return { kind: "all" };
  if (raw === LEAD_SCOPE_PIPELINE_ACTIVE) return { kind: "pipeline" };
  if (isLeadStatus(raw)) return { kind: "exact", status: raw };
  return { kind: "active" };
}

/** URL/session representation. Active pipeline is the default and is omitted. */
export function serializeLeadStatusScope(scope: LeadStatusScope): string | undefined {
  if (scope.kind === "active") return undefined;
  if (scope.kind === "all") return LEAD_SCOPE_ALL;
  if (scope.kind === "pipeline") return LEAD_SCOPE_PIPELINE_ACTIVE;
  return scope.status;
}

/** Value used by the status <select> control. */
export function leadStatusScopeSelectValue(scope: LeadStatusScope): string {
  if (scope.kind === "active") return LEAD_SCOPE_ACTIVE;
  if (scope.kind === "all") return LEAD_SCOPE_ALL;
  if (scope.kind === "pipeline") return LEAD_SCOPE_PIPELINE_ACTIVE;
  return scope.status;
}

/** PostgREST `in` list literal for the non-pipeline statuses. */
const NON_PIPELINE_IN_LIST = `(${NON_PIPELINE_STATUSES.map((s) => `"${s}"`).join(",")})`;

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
  if (scope.kind === "exact") return query.eq(column, scope.status);
  return query.not(column, "in", NON_PIPELINE_IN_LIST);
}
