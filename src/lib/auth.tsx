import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";

import { supabase } from "@/integrations/supabase/client";
import { getMe, type MeResult } from "./me.functions";
import { hasPermission, type Permission } from "./permissions";
import { useOwnerMfaGate } from "./use-owner-mfa";

export const RECOGNIZED_ROLES = [
  "owner",
  "administrator",
  "sales",
  "content_editor",
  "viewer",
] as const;
export type RecognizedRole = (typeof RECOGNIZED_ROLES)[number];

export function isRecognizedRole(role: string | null | undefined): role is RecognizedRole {
  return !!role && (RECOGNIZED_ROLES as readonly string[]).includes(role);
}

/**
 * TanStack Query key for the currently-authenticated user's profile+role.
 * MUST be scoped by the authenticated Supabase user id so cache entries for
 * different signed-in users can never be reused for one another.
 */
export const currentUserQueryKey = (userId: string | null) => ["current-user", userId] as const;

type AuthContextValue = {
  session: Session | null;
  sessionLoading: boolean;
  me: MeResult | null;
  meLoading: boolean;
  meError: boolean;
  /** Force a refetch of the current-user query (used by the error-state retry button). */
  refetchMe: () => Promise<void>;
  signOut: (
    redirectTo?: "/auth/login" | "/auth/inactive" | "/auth/session-expired",
  ) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const queryClient = useQueryClient();
  const router = useRouter();
  const navigate = useNavigate();
  const lastUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      lastUserIdRef.current = data.session?.user?.id ?? null;
      setSessionLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      const nextUserId = s?.user?.id ?? null;
      const previousUserId = lastUserIdRef.current;

      // Always keep local session state in sync so downstream consumers
      // never see a stale identity.
      setSession(s);

      if (event === "SIGNED_OUT") {
        // Drop every previous-user cache entry — including the
        // current-user query — before any component reacts.
        queryClient.cancelQueries();
        queryClient.removeQueries({ queryKey: ["current-user"] });
        queryClient.clear();
        lastUserIdRef.current = null;
        router.invalidate();
        return;
      }

      if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        // Only react when the underlying identity actually changed. A
        // SIGNED_IN re-emitted on tab focus / token refresh for the SAME
        // user must not invalidate caches or re-match routes — that causes
        // an unnecessary re-render and resets scroll position.
        if (nextUserId !== previousUserId) {
          queryClient.cancelQueries();
          queryClient.removeQueries({ queryKey: ["current-user"] });
          lastUserIdRef.current = nextUserId;
          if (nextUserId) {
            queryClient.invalidateQueries({ queryKey: currentUserQueryKey(nextUserId) });
          }
          router.invalidate();
        }
        return;
      }

      // TOKEN_REFRESHED / INITIAL_SESSION: keep the account, do not touch
      // caches or navigation — a token refresh must not cause a redirect.
      if (nextUserId && nextUserId !== previousUserId) {
        lastUserIdRef.current = nextUserId;
      }
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [queryClient, router]);

  const userId = session?.user?.id ?? null;

  const meQuery = useQuery<MeResult>({
    queryKey: currentUserQueryKey(userId),
    queryFn: () => getMe(),
    enabled: !!userId,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    retry: 2,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 4000),
    refetchOnWindowFocus: false,
  });

  const signOut = useCallback(
    async (
      redirectTo: "/auth/login" | "/auth/inactive" | "/auth/session-expired" = "/auth/login",
    ) => {
      await queryClient.cancelQueries();
      queryClient.removeQueries({ queryKey: ["current-user"] });
      queryClient.clear();
      try {
        // scope: "local" — sign out only this browser session.
        // Ordinary portal sign-out and "sign in as a different user"
        // must not invalidate the user's sessions on other devices.
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // ignore — SIGNED_OUT event will still fire from the client.
      }
      navigate({ to: redirectTo, replace: true });
    },
    [navigate, queryClient],
  );

  const refetchMe = useCallback(async () => {
    if (!userId) return;
    await queryClient.refetchQueries({ queryKey: currentUserQueryKey(userId), exact: true });
  }, [queryClient, userId]);

  const value = useMemo<AuthContextValue>(() => {
    const hasSession = !!userId;
    const meData = hasSession ? (meQuery.data ?? null) : null;
    // Only "loading" on the FIRST load, i.e. while we have no conclusive
    // result yet. Background revalidation (isFetching with cached data)
    // must NOT unmount the page — that resets scroll on tab focus.
    const hasResolvedMe = meQuery.data !== undefined;
    const meLoading = hasSession && !meQuery.isError && !hasResolvedMe;
    return {
      session,
      sessionLoading,
      me: meData,
      meLoading,
      // A failed background refetch while cached data exists must not swap
      // the page for the auth error UI; only a first-load failure does.
      meError: hasSession && meQuery.isError && !hasResolvedMe,
      refetchMe,
      signOut,
    };
  }, [
    session,
    sessionLoading,
    userId,
    meQuery.data,
    meQuery.isPending,

    meQuery.isError,
    refetchMe,
    signOut,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

function FullPageLoading({ label = "Loading…" }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground"
    >
      {label}
    </div>
  );
}

function AuthErrorState({ onRetry, onSignOut }: { onRetry: () => void; onSignOut: () => void }) {
  const [retrying, setRetrying] = useState(false);
  return (
    <div
      role="alert"
      aria-live="polite"
      className="grid min-h-screen place-items-center bg-background px-4"
    >
      <div className="w-full max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          We couldn&apos;t verify your account access
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          A temporary problem prevented us from loading your permissions. Please try again.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            disabled={retrying}
            aria-busy={retrying}
            onClick={async () => {
              if (retrying) return;
              setRetrying(true);
              try {
                await onRetry();
              } finally {
                setRetrying(false);
              }
            }}
            className="inline-flex h-10 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70"
          >
            {retrying ? "Retrying…" : "Try again"}
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex h-10 items-center justify-center rounded-full border border-border px-4 text-sm font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

export function RequireAuth({
  children,
  permission,
}: {
  children: ReactNode;
  /** Optional permission required to render `children`. */
  permission?: Permission;
}) {
  const { session, sessionLoading, me, meLoading, meError, refetchMe, signOut } = useAuth();
  const navigate = useNavigate();
  const [handlingInactive, setHandlingInactive] = useState(false);

  // Owner MFA gate. Only owners are enforced in this stage; every other role
  // keeps its existing behaviour untouched.
  const ownerActive =
    !sessionLoading &&
    !!session &&
    !meLoading &&
    !meError &&
    !!me &&
    me.hasProfile &&
    me.isActive &&
    me.role === "owner";
  const mfaGate = useOwnerMfaGate(ownerActive, session?.access_token ?? null);

  useEffect(() => {
    // Strict evaluation order. Never redirect while any auth signal is
    // still loading OR errored — a transient failure must not be turned
    // into a permanent "unauthorized" decision.
    if (sessionLoading) return;
    if (!session) {
      navigate({ to: "/auth/login", replace: true });
      return;
    }
    if (meLoading) return;
    if (meError) return; // handled by AuthErrorState below — do not redirect.
    if (!me) return;
    if (!me.hasProfile || !me.role) {
      navigate({ to: "/auth/unauthorized", replace: true });
      return;
    }
    if (!me.isActive) {
      if (!handlingInactive) {
        setHandlingInactive(true);
        void signOut("/auth/inactive");
      }
      return;
    }
    if (!isRecognizedRole(me.role)) {
      navigate({ to: "/auth/unauthorized", replace: true });
      return;
    }
    // Owner sessions that have not satisfied MFA never reach protected
    // content: they are sent to the enrol/challenge route first. The MFA
    // routes themselves do not use RequireAuth, so no loop is possible.
    if (mfaGate.status === "resolved" && mfaGate.destination !== "allow") {
      navigate({ to: mfaGate.destination, replace: true });
      return;
    }
    if (mfaGate.status === "loading") return;
    if (permission && !hasPermission(me.role, permission)) {
      navigate({ to: "/auth/unauthorized", replace: true });
    }
  }, [
    session,
    sessionLoading,
    me,
    meLoading,
    meError,
    navigate,
    signOut,
    handlingInactive,
    permission,
    mfaGate,
  ]);

  // Recoverable network/server failure loading the current-user query.
  // Show an actionable error UI instead of an infinite spinner.
  if (!sessionLoading && session && (meError || mfaGate.status === "error")) {
    return (
      <AuthErrorState onRetry={() => refetchMe()} onSignOut={() => void signOut("/auth/login")} />
    );
  }

  const mfaSatisfied =
    mfaGate.status === "disabled" ||
    (mfaGate.status === "resolved" && mfaGate.destination === "allow");

  const ready =
    !sessionLoading &&
    !!session &&
    !meLoading &&
    !meError &&
    !!me &&
    me.hasProfile &&
    !!me.role &&
    me.isActive &&
    isRecognizedRole(me.role) &&
    mfaSatisfied &&
    (!permission || hasPermission(me.role, permission));

  if (!ready) return <FullPageLoading />;
  return <>{children}</>;
}


/** Safe internal-only next-destination allowlist for callback redirects. */
export function sanitizeNext(next: string | null | undefined): string {
  if (!next) return "/dashboard";
  // Must be a same-origin absolute path and start with a known prefix.
  if (!next.startsWith("/") || next.startsWith("//")) return "/dashboard";
  const allowed = ["/dashboard", "/auth/reset-password", "/admin/automation"];
  const path = next.split("?")[0]?.split("#")[0] ?? "";
  return allowed.includes(path) ? next : "/dashboard";
}
