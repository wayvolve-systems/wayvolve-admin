import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { AppShell } from "@/components/admin/AppShell";
import { Breadcrumbs, ErrorState, PageHeader, SectionCard } from "@/components/admin/primitives";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { RequireAuth } from "@/lib/auth";
import { usePermissions } from "@/lib/permission-gate";
import {
  getFounderVisibility,
  setFounderVisibility,
  type FounderVisibility,
} from "@/lib/site-settings.functions";

const FOUNDER_VISIBILITY_QUERY_KEY = ["site-settings", "founder-visibility"] as const;

export const Route = createFileRoute("/admin/founder")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Founder · Wayvolve Admin" },
      {
        name: "description",
        content: "Control whether the Founder section is visible on the public About page.",
      },
      { property: "og:title", content: "Founder · Wayvolve Admin" },
      { property: "og:description", content: "Founder section visibility control." },
    ],
  }),
  component: () => (
    <RequireAuth permission="content.view">
      <FounderPage />
    </RequireAuth>
  ),
});

function FounderPage() {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canPublish = can("content.publish");

  const query = useQuery<FounderVisibility>({
    queryKey: FOUNDER_VISIBILITY_QUERY_KEY,
    queryFn: () => getFounderVisibility(),
  });

  const mutation = useMutation({
    mutationFn: (visible: boolean) => setFounderVisibility({ data: { visible } }),
    onSuccess: (result) => {
      queryClient.setQueryData(FOUNDER_VISIBILITY_QUERY_KEY, result);
      toast.success(result.visible ? "Founder section is now visible" : "Founder section hidden");
    },
    onError: () => {
      toast.error("Couldn't save the Founder section visibility");
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: FOUNDER_VISIBILITY_QUERY_KEY });
    },
  });

  const visible = query.data?.visible ?? true;

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Content"
          title="Founder"
          description="Founder section visibility on the public website."
          breadcrumbs={
            <Breadcrumbs
              items={[{ label: "Home", href: "/" }, { label: "Content" }, { label: "Founder" }]}
            />
          }
        />

        <SectionCard title="Founder section">
          {query.isLoading ? (
            <Skeleton className="h-10 w-full" />
          ) : query.isError ? (
            <ErrorState
              title="Couldn't load the Founder setting"
              description="Please try refreshing the page."
            />
          ) : (
            <div className="flex items-start justify-between gap-6">
              <div className="min-w-0">
                <Label htmlFor="founder-visible" className="text-sm font-medium">
                  Founder section: {visible ? "ON" : "OFF"}
                </Label>
                <p className="mt-1 text-sm text-muted-foreground">
                  Controls whether the Founder section is visible on the public About page.
                </p>
              </div>
              <Switch
                id="founder-visible"
                checked={visible}
                disabled={mutation.isPending || query.isFetching || !canPublish}
                onCheckedChange={(next) => mutation.mutate(next)}
                aria-label="Founder section visibility"
              />
            </div>
          )}
        </SectionCard>
      </div>
    </AppShell>
  );
}
