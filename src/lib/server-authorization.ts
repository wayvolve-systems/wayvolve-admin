import type { SupabaseClient } from "@supabase/supabase-js";

import { RECOGNIZED_ROLES, type RecognizedRole } from "./auth";
import { hasPermission, type Permission } from "./permissions";

/**
 * Server-side authorization helper.
 *
 * Loads the authenticated caller's profile + role directly from the database
 * through the RLS-scoped `context.supabase` client (never the service role
 * key, never browser-supplied claims) and verifies the caller holds the
 * required application permission.
 *
 * On failure it throws a generic `FORBIDDEN` error — no internal policy
 * names, role names or database details are exposed. Server function
 * handlers catch this to return neutral responses.
 */
export const FORBIDDEN_MESSAGE = "FORBIDDEN";

export class ForbiddenError extends Error {
  constructor() {
    super(FORBIDDEN_MESSAGE);
    this.name = "ForbiddenError";
  }
}

export function isForbiddenError(err: unknown): boolean {
  return (
    err instanceof ForbiddenError || (err instanceof Error && err.message === FORBIDDEN_MESSAGE)
  );
}

export type AuthorizedCaller = {
  userId: string;
  role: RecognizedRole;
};

/**
 * Minimal shape of the VERIFIED Supabase JWT claims supplied by
 * `requireSupabaseAuth`. Only claims the auth middleware has already
 * cryptographically verified may be passed here — never request bodies,
 * query strings, application-set headers or browser state.
 */
export type VerifiedJwtClaims = {
  readonly aal?: string | null | undefined;
};

/** Assurance level required for owner-role access to sensitive operations. */
const REQUIRED_OWNER_AAL = "aal2";

/**
 * Verify the authenticated caller is active, has a recognized role, and
 * holds the required permission. Owners must additionally present an
 * `aal2` (MFA-elevated) session. Throws {@link ForbiddenError} otherwise.
 */
export async function authorizeCaller(
  supabase: SupabaseClient,
  userId: string,
  permission: Permission,
  claims: VerifiedJwtClaims,
): Promise<AuthorizedCaller> {
  // Profile check — must exist and be active. RLS on `profiles` allows the
  // signed-in user to read their own row.
  const { data: profile, error: profileErr } = await supabase
    .from("profiles")
    .select("id, is_active")
    .eq("id", userId)
    .maybeSingle();
  if (profileErr) throw new ForbiddenError();
  if (!profile || profile.is_active !== true) throw new ForbiddenError();

  // Role check — read the caller's own row from user_roles under RLS.
  const { data: roleRow, error: roleErr } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();
  if (roleErr) throw new ForbiddenError();

  const raw = roleRow?.role;
  if (!raw || !(RECOGNIZED_ROLES as readonly string[]).includes(raw)) {
    throw new ForbiddenError();
  }
  const role = raw as RecognizedRole;

  // Owner sessions must be MFA-elevated. The value comes only from the JWT
  // claims already verified by `requireSupabaseAuth` — never from client
  // input. Rejection reuses the same generic error as every other failure so
  // the caller cannot distinguish MFA from role/profile/permission denial.
  if (role === "owner" && claims.aal !== REQUIRED_OWNER_AAL) {
    throw new ForbiddenError();
  }

  if (!hasPermission(role, permission)) throw new ForbiddenError();

  return { userId, role };
}
