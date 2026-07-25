import { createFileRoute, useNavigate } from "@tanstack/react-router";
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
import { TestimonialForm } from "@/components/admin/TestimonialForm";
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
  type TestimonialDetail,
  type TestimonialWriteInput,
} from "@/lib/testimonials.functions";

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

function TestimonialDetailPage() {
  const { testimonialId } = Route.useParams();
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
  const [notice, setNotice] = useState<string | null>(null);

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
    mutationFn: (values: TestimonialWriteInput) =>
      updateTestimonial({ data: { testimonialId, ...values } }),
    onSuccess: (result) => {
      if (!result.ok) {
        if (result.reason === "duplicate_slug") {
          setSlugConflict(true);
          setErrorMessage("A testimonial with this slug already exists.");
        } else if (result.reason === "consent_required") {
          setErrorMessage("Consent is required while this testimonial is Published.");
        } else {
          setErrorMessage("Couldn't save. You may not have permission for this change.");
        }
        return;
      }
      clearBanners();
      setNotice("Changes saved.");
      clearDraft(draftKey);
      invalidate();
    },
    onError: () => setErrorMessage("Couldn't save. Please try again."),
  });

  const publishMutation = useMutation({
    mutationFn: () => publishTestimonial({ data: { testimonialId } }),
    onSuccess: (result) => {
      if (!result.ok) {
        setErrorMessage(
          result.reason === "consent_required"
            ? "Confirm client consent before publishing."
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
    mutationFn: () => deleteTestimonial({ data: { testimonialId } }),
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
              featured: testimonial.featured,
              displayOrder: testimonial.display_order,
              consentConfirmed: testimonial.consent_confirmed,
              internalNotes: testimonial.internal_notes,
              isPublished,
            }}
            onCancel={() => navigate({ to: "/admin/testimonials" })}
            onSubmit={(values) => {
              clearBanners();
              saveMutation.mutate(values);
            }}
          />
        </SectionCard>
      </div>
    </AppShell>
  );
}
