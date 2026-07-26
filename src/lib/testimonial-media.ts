import { supabase } from "@/integrations/supabase/client";

export const TESTIMONIAL_MEDIA_BUCKET = "wayvolve-public-media";

export const LOGO_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/svg+xml",
] as const;

export const PHOTO_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;

export const LOGO_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_MAX_BYTES = 8 * 1024 * 1024;

const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/svg+xml": "svg",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type UploadKind = "company-logo" | "client-photo";

export function validateMedia(file: File, kind: UploadKind): string | null {
  const allowed = kind === "company-logo" ? LOGO_MIME_TYPES : PHOTO_MIME_TYPES;
  const maxBytes = kind === "company-logo" ? LOGO_MAX_BYTES : PHOTO_MAX_BYTES;
  if (!(allowed as readonly string[]).includes(file.type)) {
    return kind === "client-photo"
      ? "Use a JPEG, PNG, WebP or AVIF image."
      : "Use a JPEG, PNG, WebP, AVIF or SVG image.";
  }
  if (file.size > maxBytes) {
    return `File exceeds the ${Math.round(maxBytes / 1024 / 1024)} MB limit.`;
  }
  return null;
}

function buildMediaPath(testimonialId: string, kind: UploadKind, mime: string): string {
  if (!UUID_RE.test(testimonialId)) throw new Error("INVALID_TESTIMONIAL_ID");
  const ext = MIME_EXT[mime];
  if (!ext) throw new Error("UNSUPPORTED_MIME");
  return `testimonials/${testimonialId}/${kind}-${Date.now()}.${ext}`;
}

export async function uploadTestimonialMedia(
  testimonialId: string,
  kind: UploadKind,
  file: File,
): Promise<string> {
  const err = validateMedia(file, kind);
  if (err) throw new Error(err);
  const path = buildMediaPath(testimonialId, kind, file.type);
  const { error } = await supabase.storage
    .from(TESTIMONIAL_MEDIA_BUCKET)
    .upload(path, file, { upsert: false, contentType: file.type, cacheControl: "3600" });
  if (error) throw new Error(error.message);
  return path;
}

export function getPublicMediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  const { data } = supabase.storage.from(TESTIMONIAL_MEDIA_BUCKET).getPublicUrl(path);
  return data.publicUrl ?? null;
}

/**
 * Best-effort cleanup. Content editors don't have DELETE storage permission,
 * so this may quietly fail — the DB pointer has already been updated so the
 * object is orphaned rather than blocking user progress.
 */
export async function tryDeleteTestimonialMedia(path: string | null | undefined): Promise<void> {
  if (!path || !path.startsWith("testimonials/")) return;
  try {
    await supabase.storage.from(TESTIMONIAL_MEDIA_BUCKET).remove([path]);
  } catch {
    /* swallow — cleanup only */
  }
}
