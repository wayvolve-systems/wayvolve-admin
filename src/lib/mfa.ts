import { supabase } from "@/integrations/supabase/client";

/**
 * Browser-side Supabase TOTP MFA helpers.
 *
 * SECURITY: nothing in this module logs, stores or otherwise persists TOTP
 * secrets, QR payloads, verification codes or tokens. Enrollment material is
 * returned to the caller for in-memory React state only.
 */

export type AalState = {
  currentLevel: string | null;
  nextLevel: string | null;
};

/** Where an owner must go before protected admin content may render. */
export type OwnerMfaDestination = "allow" | "/auth/mfa/enroll" | "/auth/mfa/challenge";

export async function getAal(): Promise<AalState> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !data) throw new Error("MFA_STATE_UNAVAILABLE");
  return { currentLevel: data.currentLevel, nextLevel: data.nextLevel };
}

/**
 * Resolve the required MFA destination from an AAL snapshot.
 * - aal2                → allow
 * - aal1 → aal2         → challenge (verified factor exists, session not elevated)
 * - aal1 → aal1         → enroll (no verified factor)
 */
export function destinationFromAal(aal: AalState): OwnerMfaDestination {
  if (aal.currentLevel === "aal2") return "allow";
  if (aal.nextLevel === "aal2") return "/auth/mfa/challenge";
  return "/auth/mfa/enroll";
}

export async function getOwnerMfaDestination(): Promise<OwnerMfaDestination> {
  return destinationFromAal(await getAal());
}

type TotpFactor = { id: string; status: string; friendly_name?: string | undefined };

async function listTotpFactors(): Promise<TotpFactor[]> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error || !data) throw new Error("MFA_FACTORS_UNAVAILABLE");
  return (data.totp ?? []).map((f) => ({
    id: f.id,
    status: f.status,
    friendly_name: f.friendly_name ?? undefined,
  }));
}

export async function getVerifiedTotpFactor(): Promise<TotpFactor | null> {
  const factors = await listTotpFactors();
  return factors.find((f) => f.status === "verified") ?? null;
}

/** Remove leftover UNVERIFIED totp factors. Verified factors are never touched. */
export async function cleanupUnverifiedTotpFactors(): Promise<void> {
  const factors = await listTotpFactors();
  for (const factor of factors) {
    if (factor.status !== "verified") {
      await supabase.auth.mfa.unenroll({ factorId: factor.id });
    }
  }
}

export type TotpEnrollment = {
  factorId: string;
  /** SVG data-URI QR code. Sensitive — render only, never persist. */
  qrCode: string;
  /** Manual-entry secret. Sensitive — render only, never persist. */
  secret: string;
};

/**
 * Start a fresh TOTP enrollment. Any stale unverified factor from a previous
 * abandoned attempt is unenrolled first so repeated attempts cannot pile up
 * duplicate factors.
 */
export async function startTotpEnrollment(friendlyName: string): Promise<TotpEnrollment> {
  await cleanupUnverifiedTotpFactors();
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName,
  });
  if (error || !data) throw new Error("MFA_ENROLL_FAILED");
  return {
    factorId: data.id,
    qrCode: data.totp.qr_code,
    secret: data.totp.secret,
  };
}

/** Challenge + verify a factor with a user-supplied code. Returns true on success. */
export async function challengeAndVerify(factorId: string, code: string): Promise<boolean> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  return !error;
}

export const MFA_FRIENDLY_NAME = "Wayvolve Admin Authenticator";
