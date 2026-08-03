import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";

import { AppShell } from "@/components/admin/AppShell";
import { Breadcrumbs, PageHeader, SectionCard } from "@/components/admin/primitives";
import {
  TestimonialForm,
  type TestimonialFormMediaChange,
  type TestimonialFormValues,
} from "@/components/admin/TestimonialForm";
import { RequireAuth, useAuth } from "@/lib/auth";
import {
  createTestimonial,
  updateTestimonialMedia,
  type TestimonialMutationResult,
} from "@/lib/testimonials.functions";
import { tryDeleteTestimonialMedia, uploadTestimonialMedia } from "@/lib/testimonial-media";
import { buildDraftKey, clearDraft } from "@/lib/session-form-draft";

export const Route = createFileRoute("/admin/testimonials/new")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "New testimonial · Wayvolve Admin" },
      { name: "description", content: "Create a new client testimonial." },
      { property: "og:title", content: "New testimonial · Wayvolve Admin" },
      { property: "og:description", content: "Create a new client testimonial." },
    ],
  }),
  component: () => (
    <RequireAuth permission="content.create">
      <NewTestimonialPage />
    </RequireAuth>
  ),
});

function NewTestimonialPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { me } = useAuth();
  const userId = me?.userId ?? null;
  const draftKey = useMemo(
    () => (userId ? buildDraftKey(["testimonial", "create", userId]) : null),
    [userId],
  );
  const [slugConflict, setSlugConflict] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function mapMutationError(result: Extract<TestimonialMutationResult, { ok: false }>): string {
    switch (result.reason) {
      case "duplicate_slug":
        return "A testimonial with this slug already exists.";
      case "invalid_metrics":
        return "Metric pairs are incomplete. Enter both value and label, or clear both.";
      case "invalid_logo_type":
        return "Choose a logo type (wordmark or symbol).";
      default:
        return "Couldn't create the testimonial. Please try again.";
    }
  }

  const mutation = useMutation({
    mutationFn: async ({
      values,
      media,
    }: {
      values: TestimonialFormValues;
      media: TestimonialFormMediaChange;
    }) => {
      const created = await createTestimonial({ data: values });
      if (!created.ok) return { phase: "create" as const, created, mediaError: null };

      let mediaError: string | null = null;
      let logoPath: string | null = null;
      let photoPath: string | null = null;
      try {
        if (media.companyLogoFile) {
          logoPath = await uploadTestimonialMedia(
            created.testimonial.id,
            "company-logo",
            media.companyLogoFile,
          );
        }
      } catch (err) {
        mediaError = err instanceof Error ? err.message : "Company logo upload failed.";
      }
      try {
        if (media.clientPhotoFile) {
          photoPath = await uploadTestimonialMedia(
            created.testimonial.id,
            "client-photo",
            media.clientPhotoFile,
          );
        }
      } catch (err) {
        mediaError = err instanceof Error ? err.message : "Client photo upload failed.";
      }

      if (logoPath || photoPath) {
        const persisted = await updateTestimonialMedia({
          data: {
            testimonialId: created.testimonial.id,
            companyLogoPath: logoPath,
            clientPhotoPath: photoPath,
            companyLogoDisplayType: logoPath ? values.companyLogoDisplayType : null,
          },
        });
        if (!persisted.ok) {
          // Roll back orphaned objects
          await Promise.all([
            logoPath ? tryDeleteTestimonialMedia(logoPath) : Promise.resolve(),
            photoPath ? tryDeleteTestimonialMedia(photoPath) : Promise.resolve(),
          ]);
          mediaError = "Couldn't attach uploaded media. You can retry from the edit page.";
        }
      }

      return { phase: "created" as const, created, mediaError };
    },
    onSuccess: (result) => {
      if (result.phase === "create" && !result.created.ok) {
        if (result.created.reason === "duplicate_slug") setSlugConflict(true);
        setErrorMessage(mapMutationError(result.created));
        return;
      }
      setSlugConflict(false);
      setErrorMessage(null);
      clearDraft(draftKey);
      queryClient.invalidateQueries({ queryKey: ["testimonials"] });
      if (result.phase === "created") {
        navigate({
          to: "/admin/testimonials/$testimonialId",
          params: { testimonialId: result.created.testimonial.id },
          search: result.mediaError ? { notice: "media_failed" } : undefined,
        });
      }
    },
    onError: () => setErrorMessage("Couldn't create the testimonial. Please try again."),
  });

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Content"
          title="New testimonial"
          description="Testimonials are created as drafts. Publishing requires client consent and Owner/Admin approval."
          breadcrumbs={
            <Breadcrumbs
              items={[
                { label: "Home", href: "/" },
                { label: "Content" },
                { label: "Testimonials", href: "/admin/testimonials" },
                { label: "New" },
              ]}
            />
          }
          actions={
            <Link
              to="/admin/testimonials"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 text-xs font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              Back to Testimonials
            </Link>
          }
        />
        <SectionCard title="Details">
          <TestimonialForm
            submitLabel="Create draft"
            submitting={mutation.isPending}
            errorMessage={errorMessage}
            slugConflict={slugConflict}
            draftKey={draftKey}
            onCancel={() => navigate({ to: "/admin/testimonials" })}
            onSubmit={(values, media) => {
              setSlugConflict(false);
              setErrorMessage(null);
              mutation.mutate({ values, media });
            }}
          />
        </SectionCard>
      </div>
    </AppShell>
  );
}
