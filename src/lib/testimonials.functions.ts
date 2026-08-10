import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient, PostgrestError } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { authorizeCaller } from "./server-authorization";

// ---------------------------------------------------------------------------
// Constants (mirror DB CHECK constraints exactly)
// ---------------------------------------------------------------------------

export const TESTIMONIAL_CATEGORIES = ["general", "ai-voice-agents", "ai-systems"] as const;
export type TestimonialCategory = (typeof TESTIMONIAL_CATEGORIES)[number];

export const TESTIMONIAL_CATEGORY_LABELS: Record<TestimonialCategory, string> = {
  general: "General",
  "ai-voice-agents": "AI Voice Agents",
  "ai-systems": "AI Systems",
};

export const TESTIMONIAL_STATUSES = ["Draft", "Published", "Unpublished"] as const;
export type TestimonialStatus = (typeof TESTIMONIAL_STATUSES)[number];

export const LOGO_DISPLAY_TYPES = ["wordmark", "symbol"] as const;
export type LogoDisplayType = (typeof LOGO_DISPLAY_TYPES)[number];

export const LOGO_DISPLAY_TYPE_LABELS: Record<LogoDisplayType, string> = {
  wordmark: "Wordmark",
  symbol: "Symbol / icon",
};

export const QUOTE_MIN_LENGTH = 20;
export const QUOTE_MAX_LENGTH = 3000;
export const SLUG_MAX_LENGTH = 120;
export const DISPLAY_ORDER_MIN = 0;
export const DISPLAY_ORDER_MAX = 100_000;
export const CLIENT_NAME_MAX = 200;
export const CLIENT_ROLE_MAX = 200;
export const COMPANY_NAME_MAX = 200;
export const INTERNAL_NOTES_MAX = 2000;
export const METRIC_VALUE_MAX = 40;
export const METRIC_LABEL_MAX = 100;
export const MAX_SEARCH_LENGTH = 100;
export const MAX_PAGE_SIZE = 100;
export const MEDIA_PATH_MAX = 400;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type TestimonialRow = Database["public"]["Tables"]["testimonials"]["Row"];

export type TestimonialListRow = Pick<
  TestimonialRow,
  | "id"
  | "slug"
  | "client_name"
  | "client_role"
  | "company_name"
  | "category"
  | "status"
  | "featured"
  | "show_on_home"
  | "display_order"
  | "published_at"
  | "updated_at"
  | "created_at"
  | "company_logo_path"
  | "client_photo_path"
  | "metric_1_value"
  | "metric_1_label"
  | "metric_2_value"
  | "metric_2_label"
>;

export type TestimonialDetail = TestimonialRow;

export type TestimonialListResult = {
  rows: TestimonialListRow[];
  total: number | null;
  page: number;
  pageSize: number;
};

export type TestimonialListInput = {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string | null;
  category?: string | null;
};

export type TestimonialWriteInput = {
  clientName: string;
  clientRole: string | null;
  companyName: string | null;
  category: string;
  quote: string;
  slug: string;
  showOnHome: boolean;
  displayOrder: number;
  consentConfirmed: boolean;
  internalNotes: string | null;
  metric1Value: string | null;
  metric1Label: string | null;
  metric2Value: string | null;
  metric2Label: string | null;
  companyLogoDisplayType: LogoDisplayType | null;
};

export type TestimonialMutationResult =
  | { ok: true; testimonial: TestimonialDetail }
  | {
      ok: false;
      reason:
        | "duplicate_slug"
        | "not_updatable"
        | "consent_required"
        | "invalid_metrics"
        | "invalid_logo_type";
    };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(value: unknown): string {
  if (typeof value !== "string" || !UUID_RE.test(value)) {
    throw new Error("INVALID_TESTIMONIAL_ID");
  }
  return value;
}

/**
 * Normalize a slug candidate to lowercase kebab-case.
 */
export function normalizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/g, "");
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function sanitizeSlug(raw: unknown): string {
  if (typeof raw !== "string") throw new Error("INVALID_SLUG");
  const normalized = normalizeSlug(raw);
  if (!normalized || !SLUG_RE.test(normalized) || normalized.length > SLUG_MAX_LENGTH) {
    throw new Error("INVALID_SLUG");
  }
  return normalized;
}

function sanitizeQuote(raw: unknown): string {
  if (typeof raw !== "string") throw new Error("INVALID_QUOTE");
  const trimmed = raw.trim();
  if (trimmed.length < QUOTE_MIN_LENGTH) throw new Error("QUOTE_TOO_SHORT");
  if (trimmed.length > QUOTE_MAX_LENGTH) throw new Error("QUOTE_TOO_LONG");
  return trimmed;
}

function sanitizeString(
  raw: unknown,
  { max, required, field }: { max: number; required: boolean; field: string },
): string | null {
  if (raw === null || raw === undefined || raw === "") {
    if (required) throw new Error(`INVALID_${field}`);
    return null;
  }
  if (typeof raw !== "string") throw new Error(`INVALID_${field}`);
  const trimmed = raw.trim();
  if (!trimmed) {
    if (required) throw new Error(`INVALID_${field}`);
    return null;
  }
  if (trimmed.length > max) throw new Error(`INVALID_${field}`);
  return trimmed;
}

function sanitizeCategory(raw: unknown): TestimonialCategory {
  if (typeof raw !== "string" || !(TESTIMONIAL_CATEGORIES as readonly string[]).includes(raw)) {
    throw new Error("INVALID_CATEGORY");
  }
  return raw as TestimonialCategory;
}

function sanitizeDisplayOrder(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (
    !Number.isFinite(n) ||
    !Number.isInteger(n) ||
    n < DISPLAY_ORDER_MIN ||
    n > DISPLAY_ORDER_MAX
  ) {
    throw new Error("INVALID_DISPLAY_ORDER");
  }
  return n;
}

function sanitizeMediaPath(raw: unknown, kind: "company-logo" | "client-photo"): string | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw !== "string") throw new Error("INVALID_MEDIA_PATH");
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > MEDIA_PATH_MAX) throw new Error("INVALID_MEDIA_PATH");
  // Only allow paths our uploader produces — no traversal, no absolute URLs.
  const expected = new RegExp(`^testimonials/[0-9a-f-]{36}/${kind}-\\d+\\.[a-z0-9]{2,5}$`);
  if (!expected.test(trimmed)) throw new Error("INVALID_MEDIA_PATH");
  return trimmed;
}

function sanitizeLogoDisplayType(raw: unknown): LogoDisplayType | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw !== "string") throw new Error("INVALID_LOGO_DISPLAY_TYPE");
  if (!(LOGO_DISPLAY_TYPES as readonly string[]).includes(raw)) {
    throw new Error("INVALID_LOGO_DISPLAY_TYPE");
  }
  return raw as LogoDisplayType;
}

type MetricPair = { value: string | null; label: string | null };

function sanitizeMetric(rawValue: unknown, rawLabel: unknown, slot: 1 | 2): MetricPair {
  const value = sanitizeString(rawValue, {
    max: METRIC_VALUE_MAX,
    required: false,
    field: `METRIC_${slot}_VALUE`,
  });
  const label = sanitizeString(rawLabel, {
    max: METRIC_LABEL_MAX,
    required: false,
    field: `METRIC_${slot}_LABEL`,
  });
  const bothPresent = value !== null && label !== null;
  const bothAbsent = value === null && label === null;
  if (!bothPresent && !bothAbsent) throw new Error(`INCOMPLETE_METRIC_${slot}`);
  return { value, label };
}

type SanitizedWrite = {
  client_name: string;
  client_role: string | null;
  company_name: string | null;
  category: TestimonialCategory;
  quote: string;
  slug: string;
  show_on_home: boolean;
  display_order: number;
  consent_confirmed: boolean;
  internal_notes: string | null;
  metric_1_value: string | null;
  metric_1_label: string | null;
  metric_2_value: string | null;
  metric_2_label: string | null;
  company_logo_display_type: LogoDisplayType | null;
};

export function resolveShowOnHome(category: string, input: unknown): boolean {
  if (category === "general" || category === "ai-systems") return true;
  if (category === "ai-voice-agents") return Boolean(input);
  return Boolean(input);
}

function sanitizeWriteInput(input: TestimonialWriteInput): SanitizedWrite {
  const m1 = sanitizeMetric(input?.metric1Value, input?.metric1Label, 1);
  const m2 = sanitizeMetric(input?.metric2Value, input?.metric2Label, 2);
  // Mirror DB constraint: metric_2 requires metric_1.
  if (m2.value !== null && m1.value === null) throw new Error("METRIC_2_REQUIRES_METRIC_1");
  return {
    client_name: sanitizeString(input?.clientName, {
      max: CLIENT_NAME_MAX,
      required: true,
      field: "CLIENT_NAME",
    })!,
    client_role: sanitizeString(input?.clientRole, {
      max: CLIENT_ROLE_MAX,
      required: false,
      field: "CLIENT_ROLE",
    }),
    company_name: sanitizeString(input?.companyName, {
      max: COMPANY_NAME_MAX,
      required: false,
      field: "COMPANY_NAME",
    }),
    category: sanitizeCategory(input?.category),
    quote: sanitizeQuote(input?.quote),
    slug: sanitizeSlug(input?.slug),
    show_on_home: resolveShowOnHome(sanitizeCategory(input?.category), input?.showOnHome),
    display_order: sanitizeDisplayOrder(input?.displayOrder),
    consent_confirmed: !!input?.consentConfirmed,
    internal_notes: sanitizeString(input?.internalNotes, {
      max: INTERNAL_NOTES_MAX,
      required: false,
      field: "INTERNAL_NOTES",
    }),
    metric_1_value: m1.value,
    metric_1_label: m1.label,
    metric_2_value: m2.value,
    metric_2_label: m2.label,
    company_logo_display_type: sanitizeLogoDisplayType(input?.companyLogoDisplayType),
  };
}

function sanitizeListInput(input: TestimonialListInput | undefined) {
  const page = Math.max(1, Math.floor(input?.page ?? 1));
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(input?.pageSize ?? 20)));
  const search = (input?.search ?? "").trim().slice(0, MAX_SEARCH_LENGTH);
  const status =
    input?.status && (TESTIMONIAL_STATUSES as readonly string[]).includes(input.status)
      ? (input.status as TestimonialStatus)
      : null;
  const category =
    input?.category && (TESTIMONIAL_CATEGORIES as readonly string[]).includes(input.category)
      ? (input.category as TestimonialCategory)
      : null;
  return { page, pageSize, search, status, category };
}

function buildIlikeOr(term: string, columns: readonly string[]): string {
  const likeEscaped = term.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
  const pattern = `%${likeEscaped}%`;
  const quoted = `"${pattern.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  return columns.map((c) => `${c}.ilike.${quoted}`).join(",");
}

const SEARCH_COLUMNS = ["client_name", "company_name", "quote", "slug"] as const;

const LIST_COLUMNS =
  "id, slug, client_name, client_role, company_name, category, status, featured, show_on_home, display_order, published_at, updated_at, created_at, company_logo_path, client_photo_path, metric_1_value, metric_1_label, metric_2_value, metric_2_label";

function isUniqueViolation(err: PostgrestError | null): boolean {
  return !!err && err.code === "23505";
}

async function fetchDetail(
  supabase: SupabaseClient,
  id: string,
): Promise<TestimonialDetail | null> {
  const { data, error } = await supabase
    .from("testimonials")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as TestimonialDetail | null) ?? null;
}

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------

export const listTestimonials = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: TestimonialListInput | undefined) => input ?? {})
  .handler(async ({ data, context }): Promise<TestimonialListResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "content.view", claims);
    const { page, pageSize, search, status, category } = sanitizeListInput(data);

    let q = supabase
      .from("testimonials")
      .select(LIST_COLUMNS, { count: "exact" })
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });

    if (status) q = q.eq("status", status);
    if (category) q = q.eq("category", category);
    if (search) q = q.or(buildIlikeOr(search, SEARCH_COLUMNS));

    const from = (page - 1) * pageSize;
    q = q.range(from, from + pageSize - 1);

    const { data: rows, count, error } = await q;
    if (error) throw new Error(error.message);
    return {
      rows: (rows ?? []) as TestimonialListRow[],
      total: typeof count === "number" ? count : null,
      page,
      pageSize,
    };
  });

// ---------------------------------------------------------------------------
// Get one
// ---------------------------------------------------------------------------

export const getTestimonialById = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { testimonialId: string }) => ({
    testimonialId: assertUuid(input?.testimonialId),
  }))
  .handler(async ({ data, context }): Promise<TestimonialDetail | null> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "content.view", claims);
    return fetchDetail(supabase, data.testimonialId);
  });

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export const createTestimonial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: TestimonialWriteInput) => sanitizeWriteInput(input))
  .handler(async ({ data, context }): Promise<TestimonialMutationResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "content.create", claims);

    const now = new Date().toISOString();
    const insert: Database["public"]["Tables"]["testimonials"]["Insert"] = {
      slug: data.slug,
      category: data.category,
      quote: data.quote,
      client_name: data.client_name,
      client_role: data.client_role,
      company_name: data.company_name,
      metrics: [], // legacy JSONB column preserved
      metric_1_value: data.metric_1_value,
      metric_1_label: data.metric_1_label,
      metric_2_value: data.metric_2_value,
      metric_2_label: data.metric_2_label,
      client_photo_path: null,
      company_logo_path: null,
      // DB column is NOT NULL default 'wordmark'; media isn't attached yet.
      company_logo_display_type: data.company_logo_display_type ?? "wordmark",
      show_on_home: data.show_on_home,
      display_order: data.display_order,
      consent_confirmed: data.consent_confirmed,
      consent_confirmed_at: data.consent_confirmed ? now : null,
      internal_notes: data.internal_notes,
      status: "Draft",
      created_by: userId,
      updated_by: userId,
    };

    const { data: inserted, error } = await supabase
      .from("testimonials")
      .insert(insert)
      .select("*")
      .maybeSingle();
    if (isUniqueViolation(error)) return { ok: false, reason: "duplicate_slug" };
    if (error) throw new Error(error.message);
    if (!inserted) return { ok: false, reason: "not_updatable" };
    return { ok: true, testimonial: inserted as TestimonialDetail };
  });

// ---------------------------------------------------------------------------
// Update (text fields; media handled by updateTestimonialMedia)
// ---------------------------------------------------------------------------

export const updateTestimonial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { testimonialId: string } & TestimonialWriteInput) => ({
    testimonialId: assertUuid(input?.testimonialId),
    ...sanitizeWriteInput(input),
  }))
  .handler(async ({ data, context }): Promise<TestimonialMutationResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "content.update", claims);

    const existing = await fetchDetail(supabase, data.testimonialId);
    if (!existing) return { ok: false, reason: "not_updatable" };

    if (existing.status === "Published" && !data.consent_confirmed) {
      return { ok: false, reason: "consent_required" };
    }

    // NOTE: We deliberately do NOT enforce "logo present ⇒ display type required"
    // here. This server fn runs BEFORE the media pointer update in the edit flow,
    // so a legitimate logo-removal save would otherwise fail (the row still has
    // the old logo path while the caller has already cleared the display type).
    // The rule is enforced client-side (form validation) and server-side at
    // publish time (see publishTestimonial). updateTestimonialMedia preserves
    // the existing display type when no new value is supplied.

    let consent_confirmed_at: string | null = existing.consent_confirmed_at;
    if (data.consent_confirmed) {
      if (!consent_confirmed_at) consent_confirmed_at = new Date().toISOString();
    } else {
      consent_confirmed_at = null;
    }

    const patch: Database["public"]["Tables"]["testimonials"]["Update"] = {
      slug: data.slug,
      category: data.category,
      quote: data.quote,
      client_name: data.client_name,
      client_role: data.client_role,
      company_name: data.company_name,
      show_on_home: data.show_on_home,
      display_order: data.display_order,
      consent_confirmed: data.consent_confirmed,
      consent_confirmed_at,
      internal_notes: data.internal_notes,
      metric_1_value: data.metric_1_value,
      metric_1_label: data.metric_1_label,
      metric_2_value: data.metric_2_value,
      metric_2_label: data.metric_2_label,
      // Fall back to existing type if logo present; otherwise keep 'wordmark'
      // to satisfy the NOT NULL constraint. UI only shows selector when logo is set.
      company_logo_display_type: existing.company_logo_path
        ? (data.company_logo_display_type ?? existing.company_logo_display_type)
        : (data.company_logo_display_type ?? "wordmark"),
      updated_by: userId,
      // Deliberately NOT touched: featured (legacy), client_photo_path,
      // company_logo_path, metrics jsonb, status, published_at, published_by, created_by.
    };

    const { data: updated, error } = await supabase
      .from("testimonials")
      .update(patch)
      .eq("id", data.testimonialId)
      .select("id")
      .maybeSingle();
    if (isUniqueViolation(error)) return { ok: false, reason: "duplicate_slug" };
    if (error) throw new Error(error.message);
    if (!updated) return { ok: false, reason: "not_updatable" };

    const detail = await fetchDetail(supabase, data.testimonialId);
    if (!detail) return { ok: false, reason: "not_updatable" };
    return { ok: true, testimonial: detail };
  });

// ---------------------------------------------------------------------------
// Media path persistence (called after client-side storage upload)
// ---------------------------------------------------------------------------

export type TestimonialMediaInput = {
  testimonialId: string;
  companyLogoPath?: string | null;
  clientPhotoPath?: string | null;
  companyLogoDisplayType?: LogoDisplayType | null;
  /** Explicit null clears the current media pointer. */
  clearCompanyLogo?: boolean;
  clearClientPhoto?: boolean;
};

export const updateTestimonialMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: TestimonialMediaInput) => ({
    testimonialId: assertUuid(input?.testimonialId),
    companyLogoPath: sanitizeMediaPath(input?.companyLogoPath, "company-logo"),
    clientPhotoPath: sanitizeMediaPath(input?.clientPhotoPath, "client-photo"),
    companyLogoDisplayType: sanitizeLogoDisplayType(input?.companyLogoDisplayType),
    clearCompanyLogo: !!input?.clearCompanyLogo,
    clearClientPhoto: !!input?.clearClientPhoto,
  }))
  .handler(async ({ data, context }): Promise<TestimonialMutationResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "content.update", claims);

    const existing = await fetchDetail(supabase, data.testimonialId);
    if (!existing) return { ok: false, reason: "not_updatable" };

    const patch: Database["public"]["Tables"]["testimonials"]["Update"] = {
      updated_by: userId,
    };

    let nextLogoPath = existing.company_logo_path;
    if (data.clearCompanyLogo) {
      patch.company_logo_path = null;
      patch.company_logo_display_type = "wordmark"; // NOT NULL — reset to default
      nextLogoPath = null;
    } else if (data.companyLogoPath) {
      patch.company_logo_path = data.companyLogoPath;
      nextLogoPath = data.companyLogoPath;
    }
    if (nextLogoPath && data.companyLogoDisplayType) {
      patch.company_logo_display_type = data.companyLogoDisplayType;
    }
    // If a logo is (or becomes) present but the caller didn't send a display
    // type and none exists yet beyond the default, we leave the existing value.

    if (data.clearClientPhoto) {
      patch.client_photo_path = null;
    } else if (data.clientPhotoPath) {
      patch.client_photo_path = data.clientPhotoPath;
    }

    const { data: updated, error } = await supabase
      .from("testimonials")
      .update(patch)
      .eq("id", data.testimonialId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) return { ok: false, reason: "not_updatable" };

    const detail = await fetchDetail(supabase, data.testimonialId);
    if (!detail) return { ok: false, reason: "not_updatable" };
    return { ok: true, testimonial: detail };
  });

// ---------------------------------------------------------------------------
// Display order (numeric-only fast path)
// ---------------------------------------------------------------------------

export const updateTestimonialDisplayOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { testimonialId: string; displayOrder: number }) => ({
    testimonialId: assertUuid(input?.testimonialId),
    displayOrder: sanitizeDisplayOrder(input?.displayOrder),
  }))
  .handler(async ({ data, context }): Promise<TestimonialMutationResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "content.update", claims);
    const { data: updated, error } = await supabase
      .from("testimonials")
      .update({ display_order: data.displayOrder, updated_by: userId })
      .eq("id", data.testimonialId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) return { ok: false, reason: "not_updatable" };
    const detail = await fetchDetail(supabase, data.testimonialId);
    if (!detail) return { ok: false, reason: "not_updatable" };
    return { ok: true, testimonial: detail };
  });

// ---------------------------------------------------------------------------
// Publish / Unpublish
// ---------------------------------------------------------------------------

export const publishTestimonial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { testimonialId: string }) => ({
    testimonialId: assertUuid(input?.testimonialId),
  }))
  .handler(async ({ data, context }): Promise<TestimonialMutationResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "content.publish", claims);

    const existing = await fetchDetail(supabase, data.testimonialId);
    if (!existing) return { ok: false, reason: "not_updatable" };
    if (!existing.consent_confirmed) return { ok: false, reason: "consent_required" };
    // If a logo is present, it must have a valid display type. The DB
    // constraint already restricts to {wordmark,symbol}; this catches any
    // future path where an explicit user selection is required.
    if (
      existing.company_logo_path &&
      !(LOGO_DISPLAY_TYPES as readonly string[]).includes(existing.company_logo_display_type)
    ) {
      return { ok: false, reason: "invalid_logo_type" };
    }

    const now = new Date().toISOString();
    const patch: Database["public"]["Tables"]["testimonials"]["Update"] = {
      status: "Published",
      published_by: userId,
      published_at: now,
      updated_by: userId,
      consent_confirmed_at: existing.consent_confirmed_at ?? now,
    };
    const { data: updated, error } = await supabase
      .from("testimonials")
      .update(patch)
      .eq("id", data.testimonialId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) return { ok: false, reason: "not_updatable" };
    const detail = await fetchDetail(supabase, data.testimonialId);
    if (!detail) return { ok: false, reason: "not_updatable" };
    return { ok: true, testimonial: detail };
  });

export const unpublishTestimonial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { testimonialId: string }) => ({
    testimonialId: assertUuid(input?.testimonialId),
  }))
  .handler(async ({ data, context }): Promise<TestimonialMutationResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "content.publish", claims);

    const { data: updated, error } = await supabase
      .from("testimonials")
      .update({ status: "Unpublished", updated_by: userId })
      .eq("id", data.testimonialId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) return { ok: false, reason: "not_updatable" };
    const detail = await fetchDetail(supabase, data.testimonialId);
    if (!detail) return { ok: false, reason: "not_updatable" };
    return { ok: true, testimonial: detail };
  });

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------

export type TestimonialDeleteResult = { ok: true } | { ok: false; reason: "not_updatable" };

export const deleteTestimonial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { testimonialId: string }) => ({
    testimonialId: assertUuid(input?.testimonialId),
  }))
  .handler(async ({ data, context }): Promise<TestimonialDeleteResult> => {
    const { supabase, userId, claims } = context;
    await authorizeCaller(supabase, userId, "content.delete", claims);
    const { data: deleted, error } = await supabase
      .from("testimonials")
      .delete()
      .eq("id", data.testimonialId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!deleted) return { ok: false, reason: "not_updatable" };
    return { ok: true };
  });
