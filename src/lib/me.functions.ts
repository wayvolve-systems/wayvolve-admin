import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type MeResult = {
  userId: string;
  email: string;
  fullName: string | null;
  role: string | null;
  hasProfile: boolean;
  isActive: boolean;
};

export const getMe = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MeResult> => {
    const { supabase, userId, claims } = context;
    const [profileRes, roleRes] = await Promise.all([
      supabase.from("profiles").select("full_name, is_active").eq("id", userId).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", userId).maybeSingle(),
    ]);

    // Throw on transient / RLS errors instead of silently returning
    // `hasProfile:false` — a null-because-of-error result must never be
    // treated as a conclusive "unauthorized" state upstream.
    if (profileRes.error) {
      throw new Error(`getMe: failed to load profile (${profileRes.error.code ?? "unknown"})`);
    }
    if (roleRes.error) {
      throw new Error(`getMe: failed to load role (${roleRes.error.code ?? "unknown"})`);
    }

    const email = typeof claims.email === "string" ? claims.email : "";

    return {
      userId,
      email,
      fullName: profileRes.data?.full_name ?? null,
      role: roleRes.data?.role ?? null,
      hasProfile: !!profileRes.data,
      isActive: profileRes.data?.is_active ?? false,
    };
  });
