/**
 * Shared Meetings domain constants, guards and validation.
 *
 * Mirrors the database CHECK constraints on `public.lead_meetings`.
 * Database constraints + RLS remain the authoritative layer; these helpers
 * give the Admin app a single client/server source of truth.
 */

export const MEETING_TYPES = ["First Call", "Follow-up Call"] as const;
export type MeetingType = (typeof MEETING_TYPES)[number];

export const MEETING_MODES = ["Phone", "Google Meet", "Zoom", "In-person", "Other"] as const;
export type MeetingMode = (typeof MEETING_MODES)[number];

/** Deliberately no `Rescheduled` status — reschedule keeps status `Scheduled`. */
export const MEETING_STATUSES = ["Scheduled", "Completed", "Cancelled"] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];

export const MEETING_TYPE_LABELS: Record<MeetingType, string> = {
  "First Call": "First Call",
  "Follow-up Call": "Follow-up Call",
};

export const MEETING_MODE_LABELS: Record<MeetingMode, string> = {
  Phone: "Phone",
  "Google Meet": "Google Meet",
  Zoom: "Zoom",
  "In-person": "In-person",
  Other: "Other",
};

export const MEETING_STATUS_LABELS: Record<MeetingStatus, string> = {
  Scheduled: "Scheduled",
  Completed: "Completed",
  Cancelled: "Cancelled",
};

export function isMeetingType(value: unknown): value is MeetingType {
  return typeof value === "string" && (MEETING_TYPES as readonly string[]).includes(value);
}

export function isMeetingMode(value: unknown): value is MeetingMode {
  return typeof value === "string" && (MEETING_MODES as readonly string[]).includes(value);
}

export function isMeetingStatus(value: unknown): value is MeetingStatus {
  return typeof value === "string" && (MEETING_STATUSES as readonly string[]).includes(value);
}

/* ------------------------------ Field limits ------------------------------ */

export const MEETING_TITLE_MAX = 150;
export const MEETING_PURPOSE_MAX = 2000;
export const MEETING_CLIENT_ISSUE_MAX = 2000;
export const MEETING_INTERNAL_NOTES_MAX = 5000;
export const MEETING_OUTCOME_MAX = 3000;
export const MEETING_CANCEL_REASON_MAX = 1000;
export const MEETING_LINK_MAX = 2000;

/* ------------------------------- Validation ------------------------------- */

/** Trimmed, 1–150 characters. */
export function normalizeMeetingTitle(raw: unknown): string {
  if (typeof raw !== "string") throw new Error("INVALID_TITLE");
  const trimmed = raw.trim();
  if (trimmed.length < 1) throw new Error("INVALID_TITLE");
  if (trimmed.length > MEETING_TITLE_MAX) throw new Error("TITLE_TOO_LONG");
  return trimmed;
}

/** Trim, blank → null, enforce a maximum length. */
export function normalizeOptionalText(
  raw: unknown,
  max: number,
  errorCode: string,
): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") throw new Error(errorCode);
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > max) throw new Error(`${errorCode}_TOO_LONG`);
  return trimmed;
}

export const normalizePurposeDetail = (raw: unknown) =>
  normalizeOptionalText(raw, MEETING_PURPOSE_MAX, "INVALID_PURPOSE_DETAIL");

export const normalizeInternalNotes = (raw: unknown) =>
  normalizeOptionalText(raw, MEETING_INTERNAL_NOTES_MAX, "INVALID_INTERNAL_NOTES");

export const normalizeOutcomeSummary = (raw: unknown) =>
  normalizeOptionalText(raw, MEETING_OUTCOME_MAX, "INVALID_OUTCOME_SUMMARY");

export const normalizeCancelReason = (raw: unknown) =>
  normalizeOptionalText(raw, MEETING_CANCEL_REASON_MAX, "INVALID_CANCEL_REASON");

/** Client issue detail is only retained when the flag is set. */
export function normalizeClientIssue(
  hasIssue: unknown,
  detail: unknown,
): { hasClientIssue: boolean; clientIssueDetail: string | null } {
  const hasClientIssue = hasIssue === true;
  if (!hasClientIssue) return { hasClientIssue: false, clientIssueDetail: null };
  return {
    hasClientIssue: true,
    clientIssueDetail: normalizeOptionalText(
      detail,
      MEETING_CLIENT_ISSUE_MAX,
      "INVALID_CLIENT_ISSUE_DETAIL",
    ),
  };
}

/** Optional HTTPS-only link, maximum 2000 characters. */
export function normalizeMeetingLink(raw: unknown): string | null {
  const value = normalizeOptionalText(raw, MEETING_LINK_MAX, "INVALID_MEETING_LINK");
  if (value === null) return null;
  if (!/^https:\/\//i.test(value)) throw new Error("INVALID_MEETING_LINK");
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") throw new Error("INVALID_MEETING_LINK");
  } catch {
    throw new Error("INVALID_MEETING_LINK");
  }
  return value;
}

/** Parse an ISO timestamp into a canonical ISO string. */
export function normalizeIsoTimestamp(raw: unknown, errorCode = "INVALID_TIMESTAMP"): string {
  if (typeof raw !== "string" || raw.trim().length === 0) throw new Error(errorCode);
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) throw new Error(errorCode);
  return new Date(ms).toISOString();
}

/** Validate a scheduling window; end must be strictly after start. */
export function normalizeSchedule(
  startRaw: unknown,
  endRaw: unknown,
): { scheduledStart: string; scheduledEnd: string } {
  const scheduledStart = normalizeIsoTimestamp(startRaw, "INVALID_SCHEDULED_START");
  const scheduledEnd = normalizeIsoTimestamp(endRaw, "INVALID_SCHEDULED_END");
  if (Date.parse(scheduledEnd) <= Date.parse(scheduledStart)) {
    throw new Error("INVALID_SCHEDULE_RANGE");
  }
  return { scheduledStart, scheduledEnd };
}

export function assertMeetingType(raw: unknown): MeetingType {
  if (!isMeetingType(raw)) throw new Error("INVALID_MEETING_TYPE");
  return raw;
}

export function assertMeetingMode(raw: unknown): MeetingMode {
  if (!isMeetingMode(raw)) throw new Error("INVALID_MEETING_MODE");
  return raw;
}
