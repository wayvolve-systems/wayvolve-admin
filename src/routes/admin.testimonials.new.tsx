import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { AppShell } from "@/components/admin/AppShell";
import { Breadcrumbs, PageHeader, SectionCard } from "@/components/admin/primitives";
import { TestimonialForm, type TestimonialFormValues } from "@/components/admin/TestimonialForm";
import { RequireAuth, useAuth } from "@/lib/auth";
import { createTestimonial } from "@/lib/testimonials.functions";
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

  const mutation = useMutation({
    mutationFn: (values: TestimonialFormValues) => createTestimonial({ data: values }),
    onSuccess: (result) => {
      if (!result.ok) {
        if (result.reason === "duplicate_slug") {
          setSlugConflict(true);
          setErrorMessage("A testimonial with this slug already exists.");
        } else {
          setErrorMessage("Couldn't create the testimonial. Please try again.");
        }
        return;
      }
      setSlugConflict(false);
      setErrorMessage(null);
      clearDraft(draftKey);
      queryClient.invalidateQueries({ queryKey: ["testimonials"] });
      navigate({
        to: "/admin/testimonials/$testimonialId",
        params: { testimonialId: result.testimonial.id },
      });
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
        />
        <SectionCard title="Details">
          <TestimonialForm
            submitLabel="Create draft"
            submitting={mutation.isPending}
            errorMessage={errorMessage}
            slugConflict={slugConflict}
            draftKey={draftKey}
            onCancel={() => navigate({ to: "/admin/testimonials" })}
            onSubmit={(values) => {
              setSlugConflict(false);
              setErrorMessage(null);
              mutation.mutate(values);
            }}
          />
        </SectionCard>
      </div>
    </AppShell>
  );
}
