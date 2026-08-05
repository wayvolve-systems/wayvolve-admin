/**
 * Acquisition-source constants for leads.
 *
 * These mirror the trusted, server-controlled `public.leads.source` values.
 * No database enum exists — this is a display/reference helper only.
 */
export const LEAD_SOURCES = ["Website form", "Admin", "Referral", "Import", "Other"] as const;

export type LeadSource = (typeof LEAD_SOURCES)[number];

/** Safe display for a nullable acquisition source. */
export function displaySource(value: string | null | undefined): string {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed.length > 0 ? trimmed : "—";
}
