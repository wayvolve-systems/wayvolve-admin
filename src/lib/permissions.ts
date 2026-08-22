import type { RecognizedRole } from "./auth";

/**
 * Central application-level permission catalog.
 *
 * NOTE: These permissions gate UI affordances and route access only.
 * Supabase Row-Level Security remains the authoritative database security
 * layer — never rely on these checks for data integrity or confidentiality.
 */
export const PERMISSIONS = [
  "dashboard.view",
  "leads.view",
  "leads.create",
  "leads.update",
  "leads.assign",
  "leads.delete",
  "leads.purge",
  "duplicates.review",
  "meetings.view",
  "meetings.manage",
  "content.view",
  "content.create",
  "content.update",
  "content.publish",
  "content.delete",
  "automation.view",
  "settings.view",
  "users.manage",
  "roles.manage",
  "audit_logs.view",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const OWNER_PERMISSIONS: readonly Permission[] = PERMISSIONS;

const ADMINISTRATOR_PERMISSIONS: readonly Permission[] = [
  "dashboard.view",
  "leads.view",
  "leads.create",
  "leads.update",
  "leads.assign",
  // Administrators may soft-delete and restore leads, but NOT permanently
  // purge them — `leads.purge` is Owner-only.
  "leads.delete",
  "duplicates.review",
  "meetings.view",
  "meetings.manage",
  "content.view",
  "content.create",
  "content.update",
  "content.publish",
  "content.delete",
  "automation.view",
  "settings.view",
  "audit_logs.view",
];

// Sales get full meeting management, but database RLS limits them to their
// assigned Leads and to self-assignment.
const SALES_PERMISSIONS: readonly Permission[] = [
  "dashboard.view",
  "leads.view",
  "leads.update",
  "meetings.view",
  "meetings.manage",
];

const CONTENT_EDITOR_PERMISSIONS: readonly Permission[] = [
  "dashboard.view",
  "content.view",
  "content.create",
  "content.update",
];

const VIEWER_PERMISSIONS: readonly Permission[] = ["dashboard.view", "content.view"];

export const ROLE_PERMISSIONS: Record<RecognizedRole, readonly Permission[]> = {
  owner: OWNER_PERMISSIONS,
  administrator: ADMINISTRATOR_PERMISSIONS,
  sales: SALES_PERMISSIONS,
  content_editor: CONTENT_EDITOR_PERMISSIONS,
  viewer: VIEWER_PERMISSIONS,
};

/** Route → required permission mapping. Extend as new routes ship. */
export const ROUTE_PERMISSIONS = {
  "/dashboard": "dashboard.view",
  "/admin/duplicate-leads": "duplicates.review",
  "/admin/automation": "automation.view",
  "/admin/recycle-bin/leads": "leads.delete",
} as const satisfies Record<string, Permission>;

export type ProtectedRoute = keyof typeof ROUTE_PERMISSIONS;

export function hasPermission(
  role: RecognizedRole | null | undefined,
  permission: Permission,
): boolean {
  if (!role) return false;
  const perms = ROLE_PERMISSIONS[role];
  return !!perms && perms.includes(permission);
}

export function hasAnyPermission(
  role: RecognizedRole | null | undefined,
  permissions: readonly Permission[],
): boolean {
  if (!role || permissions.length === 0) return false;
  return permissions.some((p) => hasPermission(role, p));
}

export function canAccessRoute(role: RecognizedRole | null | undefined, route: string): boolean {
  const required = (ROUTE_PERMISSIONS as Record<string, Permission | undefined>)[route];
  if (!required) return true; // routes without an explicit mapping have no extra gate
  return hasPermission(role, required);
}
