import type { StatusTone } from "@/components/admin/primitives";

/**
 * Shared lead status / priority tone mapping.
 * Single source so Leads list, Lead Details and Dashboard cannot drift.
 * Disqualified and Archived use the existing subdued neutral treatment;
 * Spam keeps its destructive treatment.
 */
export function leadStatusTone(status: string): StatusTone {
  switch (status) {
    case "Won":
      return "success";
    case "Lost":
    case "Spam":
      return "destructive";
    case "New":
    case "Contacted":
    case "Qualified":
    case "Meeting Booked":
    case "Proposal Sent":
      return "info";
    case "No Response":
    case "Not Ready Yet":
      return "warning";
    case "Disqualified":
    case "Archived":
      return "neutral";
    default:
      return "neutral";
  }
}

export function leadPriorityTone(priority: string): StatusTone {
  switch (priority) {
    case "Urgent":
      return "destructive";
    case "High":
      return "warning";
    case "Normal":
      return "info";
    default:
      return "neutral";
  }
}
