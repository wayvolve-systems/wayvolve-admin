import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient, PostgrestError } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { authorizeCaller } from "./server-authorization";

// ---------------------------------------------------------------------------
// Constants (mirror DB CHECK constraints exactly)
// ---------------------------------------------------------------------------

export const TESTIMONIAL_CATEGORIES = [
  "AI Voice Agents",
  "AI Automations",
  "Websites",
  "AI Consultation",
] as const;
export type TestimonialCategory = (typeof TESTIMONIAL_CATEGORIES)[number];

export const TESTIMONIAL_STATUSES = ["Draft", "Published", "Unpublished"] as const;
export type TestimonialStatus = (typeof TESTIMONIAL_STATUSES)[number];

export const QUOTE_MIN_LENGTH = 20;
export const QUOTE_MAX_LENGTH = 3000;
export const SLUG_MAX_LENGTH = 120;
export const DISPLAY_ORDER_MIN = 0;
export const DISPLAY_ORDER_MAX = 100_000;
export const CLIENT_NAME_MAX = 200;
export const CLIENT_ROLE_MAX = 200;
export const COMPANY_NAME_MAX = 200;
export const INTERNAL_NOTES_MAX = 2000;
export const MAX_SEARCH_LENGTH = 100;
export const MAX_PAGE_SIZE = 100;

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
  | "display_order"
  | "published_at"
  | "updated_at"
  | "created_at"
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
  featured: boolean;
  displayOrder: number;
  consentConfirmed: boolean;
  internalNotes: string | null;
};

export type TestimonialMutationResult =
  | { ok: true; testimonial: TestimonialDetail }
  | { ok: false; reason: "duplicate_slug" | "not_updatable" | "consent_required" };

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
 * Accepts arbitrary text and returns only [a-z0-9-] with no leading/trailing
 * or repeated hyphens. Never accepts raw URLs or query strings meaningfully.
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
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < DISPLAY_ORDER_MIN || n > DISPLAY_ORDER_MAX) {
    throw new Error("INVALID_DISPLAY_ORDER");
  }
  return n;
}

function sanitizeWriteInput(input: TestimonialWriteInput): {
  client_name: string;
  client_role: string | null;
  company_name: string | null;
  category: TestimonialCategory;
  quote: string;
  slug: string;
  featured: boolean;
  display_order: number;
  consent_confirmed: boolean;
  internal_notes: string | null;
} {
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
    featured: !!input?.featured,
    display_order: sanitizeDisplayOrder(input?.displayOrder),
    consent_confirmed: !!input?.consentConfirmed,
    internal_notes: sanitizeString(input?.internalNotes, {
      max: INTERNAL_NOTES_MAX,
      required: false,
      field: "INTERNAL_NOTES",
    }),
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

/**
 * Build safe PostgREST `.or()` search across text columns. Mirrors the pattern
 * used for leads to prevent injection via reserved characters.
 */
function buildIlikeOr(term: string, columns: readonly string[]): string {
  const likeEscaped = term.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
  const pattern = `%${likeEscaped}%`;
  const quoted = `"${pattern.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  return columns.map((c) => `${c}.ilike.${quoted}`).join(",");
}

const SEARCH_COLUMNS = ["client_name", "company_name", "quote", "slug"] as const;

const LIST_COLUMNS =
  "id, slug, client_name, client_role, company_name, category, status, featured, display_order, published_at, updated_at, created_at";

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
    const { supabase, userId } = context;
    await authorizeCaller(supabase, userId, "content.view");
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
    const { supabase, userId } = context;
    await authorizeCaller(supabase, userId, "content.view");
    return fetchDetail(supabase, data.testimonialId);
  });

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export const createTestimonial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: TestimonialWriteInput) => sanitizeWriteInput(input))
  .handler(async ({ data, context }): Promise<TestimonialMutationResult> => {
    const { supabase, userId } = context;
    await authorizeCaller(supabase, userId, "content.create");

    const now = new Date().toISOString();
    const insert: Database["public"]["Tables"]["testimonials"]["Insert"] = {
      slug: data.slug,
      category: data.category,
      quote: data.quote,
      client_name: data.client_name,
      client_role: data.client_role,
      company_name: data.company_name,
      metrics: [],
      client_photo_path: null,
      company_logo_path: null,
      featured: data.featured,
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
// Update (preserves metrics, photo/logo paths, published_by/published_at)
// ---------------------------------------------------------------------------

export const updateTestimonial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { testimonialId: string } & TestimonialWriteInput) => ({
    testimonialId: assertUuid(input?.testimonialId),
    ...sanitizeWriteInput(input),
  }))
  .handler(async ({ data, context }): Promise<TestimonialMutationResult> => {
    const { supabase, userId } = context;
    await authorizeCaller(supabase, userId, "content.update");

    const existing = await fetchDetail(supabase, data.testimonialId);
    if (!existing) return { ok: false, reason: "not_updatable" };

    // Consent cannot be removed while Published — the row must be unpublished
    // first. This mirrors the publish/consent invariant.
    if (existing.status === "Published" && !data.consent_confirmed) {
      return { ok: false, reason: "consent_required" };
    }

    // Consent bookkeeping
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
      featured: data.featured,
      display_order: data.display_order,
      consent_confirmed: data.consent_confirmed,
      consent_confirmed_at,
      internal_notes: data.internal_notes,
      updated_by: userId,
      // Deliberately NOT touched: metrics, client_photo_path,
      // company_logo_path, status, published_at, published_by, created_by.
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
// Display order (numeric-only fast path)
// ---------------------------------------------------------------------------

export const updateTestimonialDisplayOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { testimonialId: string; displayOrder: number }) => ({
    testimonialId: assertUuid(input?.testimonialId),
    displayOrder: sanitizeDisplayOrder(input?.displayOrder),
  }))
  .handler(async ({ data, context }): Promise<TestimonialMutationResult> => {
    const { supabase, userId } = context;
    await authorizeCaller(supabase, userId, "content.update");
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
    const { supabase, userId } = context;
    await authorizeCaller(supabase, userId, "content.publish");

    const existing = await fetchDetail(supabase, data.testimonialId);
    if (!existing) return { ok: false, reason: "not_updatable" };
    if (!existing.consent_confirmed) return { ok: false, reason: "consent_required" };

    const now = new Date().toISOString();
    const patch: Database["public"]["Tables"]["testimonials"]["Update"] = {
      status: "Published",
      published_by: userId,
      published_at: now,
      updated_by: userId,
      // Ensure consent timestamp is recorded if not already.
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
    const { supabase, userId } = context;
    await authorizeCaller(supabase, userId, "content.publish");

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

export type TestimonialDeleteResult =
  | { ok: true }
  | { ok: false; reason: "not_updatable" };

export const deleteTestimonial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { testimonialId: string }) => ({
    testimonialId: assertUuid(input?.testimonialId),
  }))
  .handler(async ({ data, context }): Promise<TestimonialDeleteResult> => {
    const { supabase, userId } = context;
    await authorizeCaller(supabase, userId, "content.delete");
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
