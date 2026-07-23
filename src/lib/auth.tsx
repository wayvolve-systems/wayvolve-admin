import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";

import { supabase } from "@/integrations/supabase/client";
import { getMe, type MeResult } from "./me.functions";
import { hasPermission, type Permission } from "./permissions";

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

type AuthContextValue = {
  session: Session | null;
  sessionLoading: boolean;
  me: MeResult | null;
  meLoading: boolean;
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

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setSessionLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      // Ignore noisy events that don't change identity.
      if (event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION") {
        setSession(s);
        return;
      }
      setSession(s);
      if (event === "SIGNED_OUT") {
        queryClient.cancelQueries();
        queryClient.clear();
        router.invalidate();
      } else if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        queryClient.invalidateQueries({ queryKey: ["me"] });
        router.invalidate();
      }
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [queryClient, router]);

  const meQuery = useQuery<MeResult>({
    queryKey: ["me", session?.user?.id ?? null],
    queryFn: () => getMe(),
    enabled: !!session,
    staleTime: 60_000,
    retry: false,
  });

  const signOut = useCallback(
    async (
      redirectTo: "/auth/login" | "/auth/inactive" | "/auth/session-expired" = "/auth/login",
    ) => {
      await queryClient.cancelQueries();
      queryClient.clear();
      try {
        await supabase.auth.signOut();
      } catch {
        // ignore
      }
      navigate({ to: redirectTo, replace: true });
    },
    [navigate, queryClient],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      sessionLoading,
      me: session ? (meQuery.data ?? null) : null,
      meLoading: !!session && (meQuery.isLoading || meQuery.isFetching),
      signOut,
    }),
    [session, sessionLoading, meQuery.data, meQuery.isLoading, meQuery.isFetching, signOut],
  );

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

export function RequireAuth({
  children,
  permission,
}: {
  children: ReactNode;
  /** Optional permission required to render `children`. */
  permission?: Permission;
}) {
  const { session, sessionLoading, me, meLoading, signOut } = useAuth();
  const navigate = useNavigate();
  const [handlingInactive, setHandlingInactive] = useState(false);

  useEffect(() => {
    if (sessionLoading) return;
    if (!session) {
      navigate({ to: "/auth/login", replace: true });
      return;
    }
    if (meLoading || !me) return;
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
    if (permission && !hasPermission(me.role, permission)) {
      navigate({ to: "/auth/unauthorized", replace: true });
    }
  }, [session, sessionLoading, me, meLoading, navigate, signOut, handlingInactive, permission]);

  const ready =
    !sessionLoading &&
    !!session &&
    !meLoading &&
    !!me &&
    me.hasProfile &&
    !!me.role &&
    me.isActive &&
    isRecognizedRole(me.role) &&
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
