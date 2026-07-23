import { type ReactNode } from "react";

import { useAuth, isRecognizedRole } from "./auth";
import { hasAnyPermission, hasPermission, type Permission } from "./permissions";

/**
 * Hook returning permission helpers scoped to the current user.
 *
 * Reminder: UI gating is a convenience — Supabase RLS is the enforced
 * database security layer.
 */
export function usePermissions() {
  const { me } = useAuth();
  const role = isRecognizedRole(me?.role) ? me!.role : null;
  return {
    role,
    can: (permission: Permission) => hasPermission(role, permission),
    canAny: (permissions: readonly Permission[]) => hasAnyPermission(role, permissions),
  };
}

type GateProps = {
  children: ReactNode;
  /** Optional fallback rendered when the user lacks the permission. */
  fallback?: ReactNode;
};

/**
 * Conditionally renders `children` when the current user has `permission`.
 * Hides the affordance entirely by default. Server-side authorization
 * (RLS) is still required — this only affects visibility.
 */
export function PermissionGate({
  permission,
  anyOf,
  children,
  fallback = null,
}: GateProps &
  (
    | { permission: Permission; anyOf?: never }
    | { permission?: never; anyOf: readonly Permission[] }
  )) {
  const { can, canAny } = usePermissions();
  const allowed = permission ? can(permission) : canAny(anyOf!);
  return <>{allowed ? children : fallback}</>;
}

/** Renders children only when the user can view the given permission. */
export function CanView({
  permission,
  children,
  fallback = null,
}: {
  permission: Permission;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  return (
    <PermissionGate permission={permission} fallback={fallback}>
      {children}
    </PermissionGate>
  );
}

/**
 * Wraps an action element (button, link). When the user lacks the
 * permission, the element is hidden. Pass `mode="disable"` to instead
 * render a disabled clone (keeps layout, communicates unavailability).
 */
export function CanEdit({
  permission,
  children,
  fallback = null,
}: {
  permission: Permission;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  return (
    <PermissionGate permission={permission} fallback={fallback}>
      {children}
    </PermissionGate>
  );
}
