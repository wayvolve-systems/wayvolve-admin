import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ArrowLeft, EyeOff, Loader2, Send, Trash2 } from "lucide-react";

import { AppShell } from "@/components/admin/AppShell";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import {
  Breadcrumbs,
  ErrorState,
  PageHeader,
  SectionCard,
  SkeletonRows,
  StatusBadge,
  type StatusTone,
} from "@/components/admin/primitives";
import {
  TestimonialForm,
  type TestimonialFormMediaChange,
} from "@/components/admin/TestimonialForm";
import { Button } from "@/components/ui/button";
import { RequireAuth, useAuth } from "@/lib/auth";
import { CanView } from "@/lib/permission-gate";
import { buildDraftKey, clearDraft } from "@/lib/session-form-draft";
import {
  deleteTestimonial,
  getTestimonialById,
  publishTestimonial,
  unpublishTestimonial,
  updateTestimonial,
  updateTestimonialMedia,
  type LogoDisplayType,
  type TestimonialDetail,
  type TestimonialMutationResult,
  type TestimonialWriteInput,
} from "@/lib/testimonials.functions";
import { tryDeleteTestimonialMedia, uploadTestimonialMedia } from "@/lib/testimonial-media";

export const Route = createFileRoute("/admin/testimonials/$testimonialId")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Testimonial · Wayvolve Admin" },
      { name: "description", content: "Edit a client testimonial." },
      { property: "og:title", content: "Testimonial · Wayvolve Admin" },
      { property: "og:description", content: "Edit a client testimonial." },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): { notice?: string } => ({
    notice: typeof search?.notice === "string" ? search.notice : undefined,
  }),
  component: () => (
    <RequireAuth permission="content.view">
      <TestimonialDetailPage />
    </RequireAuth>
  ),
});

function statusTone(status: string): StatusTone {
  switch (status) {
    case "Published":
      return "success";
    case "Draft":
      return "warning";
    case "Unpublished":
      return "neutral";
    default:
      return "neutral";
  }
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso ?? "—";
  }
}

function mapWriteError(
  reason: Extract<TestimonialMutationResult, { ok: false }>["reason"],
): string {
  switch (reason) {
    case "duplicate_slug":
      return "A testimonial with this slug already exists.";
    case "consent_required":
      return "Consent is required while this testimonial is Published.";
    case "invalid_metrics":
      return "Metric pairs are incomplete. Enter both value and label, or clear both.";
    case "invalid_logo_type":
      return "Choose a logo type (wordmark or symbol).";
    default:
      return "Couldn't save. You may not have permission for this change.";
  }
}

function TestimonialDetailPage() {
  const { testimonialId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { me } = useAuth();
  const userId = me?.userId ?? null;
  const draftKey = useMemo(
    () => (userId ? buildDraftKey(["testimonial", "edit", userId, testimonialId]) : null),
    [userId, testimonialId],
  );

  const [slugConflict, setSlugConflict] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(
    search.notice === "media_failed"
      ? "The testimonial draft was created, but attaching uploaded media failed. Try uploading again below."
      : null,
  );

  const query = useQuery<TestimonialDetail | null>({
    queryKey: ["testimonial", testimonialId],
    queryFn: () => getTestimonialById({ data: { testimonialId } }),
    staleTime: 15_000,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["testimonial", testimonialId] });
    queryClient.invalidateQueries({ queryKey: ["testimonials"] });
  };

  const clearBanners = () => {
    setSlugConflict(false);
    setErrorMessage(null);
    setNotice(null);
  };

  const saveMutation = useMutation({
    mutationFn: async ({
      values,
      media,
    }: {
      values: TestimonialWriteInput;
      media: TestimonialFormMediaChange;
    }) => {
      const previousLogo = query.data?.company_logo_path ?? null;
      const previousPhoto = query.data?.client_photo_path ?? null;

      // 1) Upload any new media first — if these fail we haven't touched the row yet.
      let newLogoPath: string | null = null;
      let newPhotoPath: string | null = null;
      if (media.companyLogoFile) {
        newLogoPath = await uploadTestimonialMedia(
          testimonialId,
          "company-logo",
          media.companyLogoFile,
        );
      }
      if (media.clientPhotoFile) {
        newPhotoPath = await uploadTestimonialMedia(
          testimonialId,
          "client-photo",
          media.clientPhotoFile,
        );
      }

      // 2) Persist text fields.
      const updated = await updateTestimonial({ data: { testimonialId, ...values } });
      if (!updated.ok) {
        // Roll back any freshly-uploaded orphans since the row didn't accept the change.
        await Promise.all([
          newLogoPath ? tryDeleteTestimonialMedia(newLogoPath) : Promise.resolve(),
          newPhotoPath ? tryDeleteTestimonialMedia(newPhotoPath) : Promise.resolve(),
        ]);
        return { phase: "text" as const, result: updated };
      }

      // 3) Persist media pointers + display type when anything changed.
      const mediaChanged =
        !!newLogoPath ||
        !!newPhotoPath ||
        media.removeCompanyLogo ||
        media.removeClientPhoto ||
        (values.companyLogoDisplayType ?? null) !==
          (query.data?.company_logo_display_type as LogoDisplayType | null);

      if (mediaChanged) {
        const persisted = await updateTestimonialMedia({
          data: {
            testimonialId,
            companyLogoPath: newLogoPath,
            clientPhotoPath: newPhotoPath,
            clearCompanyLogo: media.removeCompanyLogo && !newLogoPath,
            clearClientPhoto: media.removeClientPhoto && !newPhotoPath,
            companyLogoDisplayType: values.companyLogoDisplayType,
          },
        });
        if (!persisted.ok) {
          await Promise.all([
            newLogoPath ? tryDeleteTestimonialMedia(newLogoPath) : Promise.resolve(),
            newPhotoPath ? tryDeleteTestimonialMedia(newPhotoPath) : Promise.resolve(),
          ]);
          return { phase: "media" as const, result: persisted };
        }

        // 4) Best-effort deletion of replaced/removed objects (only after row success).
        if (newLogoPath && previousLogo && previousLogo !== newLogoPath) {
          await tryDeleteTestimonialMedia(previousLogo);
        }
        if (
          (media.removeCompanyLogo || newLogoPath) &&
          previousLogo &&
          !newLogoPath &&
          media.removeCompanyLogo
        ) {
          await tryDeleteTestimonialMedia(previousLogo);
        }
        if (newPhotoPath && previousPhoto && previousPhoto !== newPhotoPath) {
          await tryDeleteTestimonialMedia(previousPhoto);
        }
        if (media.removeClientPhoto && !newPhotoPath && previousPhoto) {
          await tryDeleteTestimonialMedia(previousPhoto);
        }
      }

      return { phase: "done" as const, result: updated };
    },
    onSuccess: (outcome) => {
      if (outcome.phase === "text" || outcome.phase === "media") {
        const result = outcome.result;
        if (!result.ok) {
          if (result.reason === "duplicate_slug") setSlugConflict(true);
          setErrorMessage(mapWriteError(result.reason));
        }
        return;
      }
      clearBanners();
      setNotice("Changes saved.");
      clearDraft(draftKey);
      invalidate();
    },
    onError: (err) =>
      setErrorMessage(err instanceof Error ? err.message : "Couldn't save. Please try again."),
  });

  const publishMutation = useMutation({
    mutationFn: () => publishTestimonial({ data: { testimonialId } }),
    onSuccess: (result) => {
      if (!result.ok) {
        setErrorMessage(
          result.reason === "consent_required"
            ? "Confirm client consent before publishing."
            : result.reason === "invalid_logo_type"
              ? "Choose a logo type (wordmark or symbol) before publishing."
              : "Couldn't publish. Please try again.",
        );
        return;
      }
      clearBanners();
      setNotice("Testimonial published.");
      invalidate();
    },
    onError: () => setErrorMessage("Couldn't publish. Please try again."),
  });

  const unpublishMutation = useMutation({
    mutationFn: () => unpublishTestimonial({ data: { testimonialId } }),
    onSuccess: (result) => {
      if (!result.ok) {
        setErrorMessage("Couldn't unpublish. Please try again.");
        return;
      }
      clearBanners();
      setNotice("Testimonial unpublished.");
      invalidate();
    },
    onError: () => setErrorMessage("Couldn't unpublish. Please try again."),
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const logo = query.data?.company_logo_path ?? null;
      const photo = query.data?.client_photo_path ?? null;
      const result = await deleteTestimonial({ data: { testimonialId } });
      if (result.ok) {
        await Promise.all([tryDeleteTestimonialMedia(logo), tryDeleteTestimonialMedia(photo)]);
      }
      return result;
    },
    onSuccess: (result) => {
      if (!result.ok) {
        setErrorMessage("Couldn't delete this testimonial.");
        return;
      }
      clearDraft(draftKey);
      queryClient.invalidateQueries({ queryKey: ["testimonials"] });
      navigate({ to: "/admin/testimonials" });
    },
    onError: () => setErrorMessage("Couldn't delete this testimonial."),
  });

  if (query.isPending) {
    return (
      <AppShell>
        <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
          <SectionCard title="Loading…">
            <SkeletonRows rows={8} />
          </SectionCard>
        </div>
      </AppShell>
    );
  }

  if (query.isError) {
    return (
      <AppShell>
        <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
          <ErrorState
            title="Couldn't load testimonial"
            description="Please try again in a moment."
            action={
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => query.refetch()}
              >
                Retry
              </Button>
            }
          />
        </div>
      </AppShell>
    );
  }

  const testimonial = query.data ?? null;
  if (!testimonial) {
    return (
      <AppShell>
        <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
          <ErrorState
            title="Testimonial unavailable"
            description="It may have been removed, or you may not have permission to view it."
            action={
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => navigate({ to: "/admin/testimonials" })}
              >
                <ArrowLeft className="mr-2 h-4 w-4" aria-hidden />
                Back to testimonials
              </Button>
            }
          />
        </div>
      </AppShell>
    );
  }

  const isPublished = testimonial.status === "Published";
  const anyMutating =
    saveMutation.isPending ||
    publishMutation.isPending ||
    unpublishMutation.isPending ||
    deleteMutation.isPending;

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Content"
          title={testimonial.client_name}
          description={testimonial.company_name ?? "Testimonial detail"}
          breadcrumbs={
            <Breadcrumbs
              items={[
                { label: "Home", href: "/" },
                { label: "Content" },
                { label: "Testimonials", href: "/admin/testimonials" },
                { label: testimonial.client_name },
              ]}
            />
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/admin/testimonials"
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 text-xs font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                Back to Testimonials
              </Link>
              <StatusBadge tone={statusTone(testimonial.status)}>{testimonial.status}</StatusBadge>
              <CanView permission="content.publish">
                {isPublished ? (
                  <ConfirmDialog
                    trigger={
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-full"
                        disabled={anyMutating}
                      >
                        {unpublishMutation.isPending ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                        ) : (
                          <EyeOff className="mr-2 h-4 w-4" aria-hidden />
                        )}
                        Unpublish
                      </Button>
                    }
                    title="Unpublish testimonial?"
                    description="This will hide the testimonial from public surfaces."
                    confirmLabel="Unpublish"
                    onConfirm={() => unpublishMutation.mutate()}
                  />
                ) : (
                  <ConfirmDialog
                    trigger={
                      <Button size="sm" className="rounded-full" disabled={anyMutating}>
                        {publishMutation.isPending ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                        ) : (
                          <Send className="mr-2 h-4 w-4" aria-hidden />
                        )}
                        Publish
                      </Button>
                    }
                    title="Publish testimonial?"
                    description="This will make the testimonial visible on public surfaces. Confirm client consent has been captured."
                    confirmLabel="Publish"
                    onConfirm={() => publishMutation.mutate()}
                  />
                )}
              </CanView>
              <CanView permission="content.delete">
                <ConfirmDialog
                  trigger={
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-full text-destructive hover:text-destructive"
                      disabled={anyMutating}
                    >
                      {deleteMutation.isPending ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                      ) : (
                        <Trash2 className="mr-2 h-4 w-4" aria-hidden />
                      )}
                      Delete
                    </Button>
                  }
                  title="Delete this testimonial?"
                  description="This cannot be undone."
                  confirmLabel="Delete"
                  destructive
                  onConfirm={() => deleteMutation.mutate()}
                />
              </CanView>
            </div>
          }
        />

        {notice ? (
          <div
            role="status"
            className="mb-4 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground"
          >
            {notice}
          </div>
        ) : null}

        <SectionCard
          title="Details"
          description={`Last updated ${formatDateTime(testimonial.updated_at)}. Published ${formatDateTime(testimonial.published_at)}.`}
        >
          <TestimonialForm
            submitLabel="Save changes"
            submitting={saveMutation.isPending}
            errorMessage={errorMessage}
            slugConflict={slugConflict}
            draftKey={draftKey}
            initial={{
              clientName: testimonial.client_name,
              clientRole: testimonial.client_role,
              companyName: testimonial.company_name,
              category: testimonial.category,
              quote: testimonial.quote,
              slug: testimonial.slug,
              showOnHome: testimonial.show_on_home,
              displayOrder: testimonial.display_order,
              consentConfirmed: testimonial.consent_confirmed,
              internalNotes: testimonial.internal_notes,
              metric1Value: testimonial.metric_1_value,
              metric1Label: testimonial.metric_1_label,
              metric2Value: testimonial.metric_2_value,
              metric2Label: testimonial.metric_2_label,
              companyLogoDisplayType: testimonial.company_logo_path
                ? (testimonial.company_logo_display_type as LogoDisplayType)
                : null,
              companyLogoPath: testimonial.company_logo_path,
              clientPhotoPath: testimonial.client_photo_path,
              isPublished,
            }}
            onCancel={() => navigate({ to: "/admin/testimonials" })}
            onSubmit={(values, media) => {
              clearBanners();
              saveMutation.mutate({ values, media });
            }}
          />
        </SectionCard>
      </div>
    </AppShell>
  );
}
