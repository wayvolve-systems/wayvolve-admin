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
      supabase
        .from("profiles")
        .select("full_name, is_active")
        .eq("id", userId)
        .maybeSingle(),
      supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .maybeSingle(),
    ]);

    const email =
      typeof claims.email === "string" ? claims.email : "";

    return {
      userId,
      email,
      fullName: profileRes.data?.full_name ?? null,
      role: roleRes.data?.role ?? null,
      hasProfile: !!profileRes.data,
      isActive: profileRes.data?.is_active ?? false,
    };
  });
