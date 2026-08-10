import { useEffect, useState } from "react";

import { getOwnerMfaDestination, type OwnerMfaDestination } from "./mfa";

export type OwnerMfaGate =
  | { status: "disabled" }
  | { status: "loading" }
  | { status: "error" }
  | { status: "resolved"; destination: OwnerMfaDestination };

/**
 * Resolve the current owner's MFA requirement for the active session.
 * `enabled` should only be true for an authenticated, active owner.
 * `sessionToken` is used solely as a change signal so the gate re-resolves
 * when the session changes — it is never stored or logged.
 */
export function useOwnerMfaGate(enabled: boolean, sessionToken: string | null): OwnerMfaGate {
  const [gate, setGate] = useState<OwnerMfaGate>(
    enabled ? { status: "loading" } : { status: "disabled" },
  );

  useEffect(() => {
    if (!enabled || !sessionToken) {
      setGate({ status: "disabled" });
      return;
    }
    let cancelled = false;
    setGate({ status: "loading" });
    (async () => {
      try {
        const destination = await getOwnerMfaDestination();
        if (!cancelled) setGate({ status: "resolved", destination });
      } catch {
        if (!cancelled) setGate({ status: "error" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, sessionToken]);

  return gate;
}
