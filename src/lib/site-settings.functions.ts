import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { authorizeCaller } from "./server-authorization";

/** Setting key that stores public Founder section visibility. */
export const FOUNDER_VISIBILITY_KEY = "founder_section_visible";

/** Safe default when the row is missing or malformed. */
export const FOUNDER_VISIBILITY_DEFAULT = true;

export type FounderVisibility = { visible: boolean };

function readVisible(value: unknown): boolean {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const raw = (value as Record<string, unknown>)["visible"];
    if (typeof raw === "boolean") return raw;
  }
  return FOUNDER_VISIBILITY_DEFAULT;
}

/**
 * Read the Founder section visibility flag.
 * Returns only the boolean — no other row data is exposed to the client.
 */
export const getFounderVisibility = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<FounderVisibility> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "content.view", claims);

    const { data, error } = await supabase
      .from("site_settings")
      .select("setting_value")
      .eq("setting_key", FOUNDER_VISIBILITY_KEY)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) return { visible: FOUNDER_VISIBILITY_DEFAULT };
    return { visible: readVisible(data.setting_value) };
  });

/**
 * Persist the Founder section visibility flag. Upserts a single row keyed by
 * `setting_key`, always Published.
 */
export const setFounderVisibility = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { visible: boolean }) => {
    if (typeof input?.visible !== "boolean") {
      throw new Error("Invalid input: visible must be a boolean");
    }
    return { visible: input.visible };
  })
  .handler(async ({ data, context }): Promise<FounderVisibility> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "content.publish", claims);

    const { data: row, error } = await supabase
      .from("site_settings")
      .upsert(
        {
          setting_key: FOUNDER_VISIBILITY_KEY,
          setting_value: { visible: data.visible },
          status: "Published",
          updated_by: userId,
        },
        { onConflict: "setting_key" },
      )
      .select("setting_value")
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!row) throw new Error("Failed to save Founder visibility");
    return { visible: readVisible(row.setting_value) };
  });
