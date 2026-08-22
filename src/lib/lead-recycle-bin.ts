/**
 * Shared (client-safe) constants for the Lead Recycle Bin.
 *
 * The Recycle Bin is a SOFT-delete surface: `leads.deleted_at` carries the
 * deletion timestamp, the row and all related notes / tasks / activity /
 * meetings stay in the database, and the record simply disappears from
 * active operational Admin views until it is restored or purged.
 */

/** Retention window used to display the intended automatic deletion date. */
export const RECYCLE_BIN_RETENTION_DAYS = 30;

export const DELETED_LEADS_PAGE_SIZE = 20;

/** Result codes returned by every Recycle Bin server action. */
export const LEAD_LIFECYCLE_CODES = [
  "not_authorized",
  "not_found",
  "already_deleted",
  "already_restored",
  "duplicate_original",
  "failed",
] as const;
export type LeadLifecycleCode = (typeof LEAD_LIFECYCLE_CODES)[number];

export const LEAD_LIFECYCLE_MESSAGES: Record<LeadLifecycleCode, string> = {
  not_authorized: "You do not have permission to perform this action.",
  not_found: "This lead is no longer available.",
  already_deleted: "This lead is already in the Recycle Bin.",
  already_restored: "This lead has already been restored.",
  duplicate_original:
    "This lead is the selected original for confirmed duplicates. Choose another original in Duplicate Review before deleting this lead.",
  failed: "Something went wrong. Please try again.",
};

export function leadLifecycleMessage(code: LeadLifecycleCode): string {
  return LEAD_LIFECYCLE_MESSAGES[code];
}

/** Intended automatic deletion date = deleted_at + retention window. */
export function automaticDeletionDate(deletedAtIso: string): Date | null {
  const d = new Date(deletedAtIso);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + RECYCLE_BIN_RETENTION_DAYS * 24 * 60 * 60 * 1000);
}
