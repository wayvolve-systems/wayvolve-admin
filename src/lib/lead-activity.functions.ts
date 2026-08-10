import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { authorizeCaller } from "./server-authorization";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(value: unknown): string {
  if (typeof value !== "string" || !UUID_RE.test(value)) throw new Error("INVALID_ID");
  return value;
}

export const ACTIVITY_PAGE_SIZE = 25;

export type ActivityMetadataValue = string | number | boolean | null;
export type ActivityMetadata = Record<string, ActivityMetadataValue>;

export type LeadActivityRecord = {
  id: string;
  lead_id: string;
  actor_id: string | null;
  event_type: string;
  summary: string;
  metadata: ActivityMetadata;
  created_at: string;
  actor_full_name: string | null;
  actor_email: string | null;
};

export type LeadActivityPage = {
  items: LeadActivityRecord[];
  nextOffset: number | null;
};

async function decorateActivity(
  supabase: SupabaseClient,
  rows: Array<{
    id: string;
    lead_id: string;
    actor_id: string | null;
    event_type: string;
    summary: string;
    metadata: unknown;
    created_at: string;
  }>,
): Promise<LeadActivityRecord[]> {
  const actorIds = Array.from(
    new Set(rows.map((r) => r.actor_id).filter((v): v is string => typeof v === "string")),
  );
  let profileById = new Map<string, { full_name: string | null; email: string | null }>();
  if (actorIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name, email")
      .in("id", actorIds);
    profileById = new Map(
      (profiles ?? []).map((p) => [p.id, { full_name: p.full_name, email: p.email }]),
    );
  }
  return rows.map((r) => {
    const p = r.actor_id ? profileById.get(r.actor_id) : undefined;
    const metadata: ActivityMetadata = {};
    if (r.metadata && typeof r.metadata === "object" && !Array.isArray(r.metadata)) {
      for (const [k, v] of Object.entries(r.metadata as Record<string, unknown>)) {
        if (
          v === null ||
          typeof v === "string" ||
          typeof v === "number" ||
          typeof v === "boolean"
        ) {
          metadata[k] = v;
        }
      }
    }
    return {
      id: r.id,
      lead_id: r.lead_id,
      actor_id: r.actor_id,
      event_type: r.event_type,
      summary: r.summary,
      metadata,
      created_at: r.created_at,
      actor_full_name: p?.full_name ?? null,
      actor_email: p?.email ?? null,
    };
  });
}

export const listLeadActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string; offset?: number }) => ({
    leadId: assertUuid(input?.leadId),
    offset:
      typeof input?.offset === "number" && Number.isFinite(input.offset) && input.offset >= 0
        ? Math.floor(input.offset)
        : 0,
  }))
  .handler(async ({ data, context }): Promise<LeadActivityPage> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "leads.view", claims);

    const from = data.offset;
    const to = from + ACTIVITY_PAGE_SIZE; // fetch one extra to detect next page

    const { data: rows, error } = await supabase
      .from("lead_activity")
      .select("id, lead_id, actor_id, event_type, summary, metadata, created_at")
      .eq("lead_id", data.leadId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);

    if (error) throw new Error("ACTIVITY_FETCH_FAILED");

    const raw = rows ?? [];
    const hasMore = raw.length > ACTIVITY_PAGE_SIZE;
    const page = hasMore ? raw.slice(0, ACTIVITY_PAGE_SIZE) : raw;
    const decorated = await decorateActivity(supabase, page);
    return {
      items: decorated,
      nextOffset: hasMore ? from + ACTIVITY_PAGE_SIZE : null,
    };
  });
