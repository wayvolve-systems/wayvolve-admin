import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, CopyCheck, RefreshCw } from "lucide-react";

import { AppShell } from "@/components/admin/AppShell";
import { DuplicateGroupCard } from "@/components/admin/DuplicateGroupCard";
import {
  Breadcrumbs,
  EmptyState,
  ErrorState,
  FilterBar,
  PageHeader,
  SkeletonRows,
} from "@/components/admin/primitives";
import { Button } from "@/components/ui/button";
import { RequireAuth } from "@/lib/auth";
import {
  DEFAULT_DUPLICATE_GROUP_FILTER,
  DUPLICATE_GROUP_FILTERS,
  DUPLICATE_GROUP_PAGE_SIZE_DEFAULT,
  duplicateGroupFilterLabel,
  duplicateReviewErrorMessage,
  isDuplicateGroupFilter,
  type DuplicateCleanupMode,
  type DuplicateGroupFilter,
  type DuplicateReviewAction,
} from "@/lib/duplicate-review";
import {
  countDuplicateLeadGroups,
  listDuplicateLeadGroups,
  markDuplicateLeadsAsSpam,
  moveDuplicateReviewLeadsToRecycleBin,
  reviewDuplicateGroup,
  type CountDuplicateLeadGroupsResult,
  type ListDuplicateLeadGroupsResult,
  type MarkDuplicateLeadsAsSpamResult,
  type MoveDuplicateReviewLeadsToRecycleBinResult,
  type ReviewDuplicateGroupResult,
} from "@/lib/lead-duplicates.functions";

type DuplicateSearch = { review?: DuplicateGroupFilter; page?: number };

function normalizeSearch(input: DuplicateSearch): DuplicateSearch {
  const out: DuplicateSearch = {};
  const review = isDuplicateGroupFilter(input.review)
    ? input.review
    : DEFAULT_DUPLICATE_GROUP_FILTER;
  if (review !== DEFAULT_DUPLICATE_GROUP_FILTER) out.review = review;
  const pageNum = typeof input.page === "number" ? input.page : Number(input.page);
  if (Number.isFinite(pageNum) && pageNum > 1) out.page = Math.floor(pageNum);
  return out;
}

export const Route = createFileRoute("/admin/duplicate-leads/")({
  ssr: false,
  validateSearch: (raw: Record<string, unknown>): DuplicateSearch =>
    normalizeSearch({
      review: isDuplicateGroupFilter(raw.review) ? raw.review : undefined,
      page: typeof raw.page === "number" ? raw.page : Number(raw.page),
    }),
  head: () => ({
    meta: [
      { title: "Duplicate Review · Wayvolve Admin" },
      {
        name: "description",
        content: "Review repeated submissions and choose the Original Lead.",
      },
      { property: "og:title", content: "Duplicate Review · Wayvolve Admin" },
      {
        property: "og:description",
        content: "Review repeated submissions and choose the Original Lead.",
      },
    ],
  }),
  component: () => (
    <RequireAuth permission="duplicates.review">
      <DuplicateReviewPage />
    </RequireAuth>
  ),
});

const ACTION_SUCCESS: Record<DuplicateReviewAction, string> = {
  confirm_duplicates: "Duplicate group confirmed",
  change_original: "Original Lead changed",
  mark_not_duplicate: "Selected Leads marked as Not duplicate",
};

type Feedback = { tone: "success" | "error"; message: string } | null;

function DuplicateReviewPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const queryClient = useQueryClient();

  const review: DuplicateGroupFilter = search.review ?? DEFAULT_DUPLICATE_GROUP_FILTER;
  const page = search.page ?? 1;

  const [feedback, setFeedback] = useState<Feedback>(null);
  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setFeedback(null), 4000);
    return () => window.clearTimeout(t);
  }, [feedback]);

  const setReview = (next: DuplicateGroupFilter) => {
    // Changing the review filter always resets to page 1.
    navigate({ search: () => normalizeSearch({ review: next }) });
  };

  const setPage = (updater: (p: number) => number) => {
    const next = Math.max(1, updater(page));
    navigate({ search: (prev: DuplicateSearch) => normalizeSearch({ ...prev, page: next }) });
  };

  const groupsQuery = useQuery<ListDuplicateLeadGroupsResult>({
    queryKey: ["duplicate-lead-groups", { review, page }],
    queryFn: () =>
      listDuplicateLeadGroups({
        data: { page, pageSize: DUPLICATE_GROUP_PAGE_SIZE_DEFAULT, filter: review },
      }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });

  const countQuery = useQuery<CountDuplicateLeadGroupsResult>({
    queryKey: ["duplicate-lead-group-count", { review }],
    queryFn: () => countDuplicateLeadGroups({ data: { filter: review } }),
    staleTime: 15_000,
  });

  const [pendingGroupKey, setPendingGroupKey] = useState<string | null>(null);

  const reviewMutation = useMutation<
    ReviewDuplicateGroupResult,
    Error,
    {
      groupKey: string;
      action: DuplicateReviewAction;
      originalLeadId: string | null;
      candidateLeadIds: string[];
      memberIds: string[];
    }
  >({
    mutationFn: (input) =>
      reviewDuplicateGroup({
        data: {
          action: input.action,
          originalLeadId: input.originalLeadId,
          candidateLeadIds: input.candidateLeadIds,
        },
      }),
    onMutate: (input) => setPendingGroupKey(input.groupKey),
    onSettled: () => setPendingGroupKey(null),
    onError: () => setFeedback({ tone: "error", message: duplicateReviewErrorMessage(null) }),
    onSuccess: (result, input) => {
      if (result.status === "error") {
        setFeedback({ tone: "error", message: duplicateReviewErrorMessage(result.code) });
        return;
      }
      setFeedback({ tone: "success", message: ACTION_SUCCESS[input.action] });
      queryClient.invalidateQueries({ queryKey: ["duplicate-lead-groups"] });
      queryClient.invalidateQueries({ queryKey: ["duplicate-lead-group-count"] });
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      // Dashboard counts and Lead Volume now depend on duplicate status.
      queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-lead-volume"] });

      for (const leadId of input.memberIds) {
        queryClient.invalidateQueries({ queryKey: ["lead-duplicate-review", leadId] });
        queryClient.invalidateQueries({ queryKey: ["lead-activity", leadId] });
        queryClient.invalidateQueries({ queryKey: ["lead", leadId] });
      }
    },
  });

  const [pendingSpamGroupKey, setPendingSpamGroupKey] = useState<string | null>(null);

  const spamMutation = useMutation<
    MarkDuplicateLeadsAsSpamResult,
    Error,
    {
      groupKey: string;
      scope: "selected" | "all";
      originalLeadId: string;
      leadIds: string[];
      memberIds: string[];
    }
  >({
    mutationFn: (input) =>
      markDuplicateLeadsAsSpam({
        data: { originalLeadId: input.originalLeadId, leadIds: input.leadIds },
      }),
    onMutate: (input) => setPendingSpamGroupKey(input.groupKey),
    onSettled: () => setPendingSpamGroupKey(null),
    onError: () => setFeedback({ tone: "error", message: duplicateReviewErrorMessage(null) }),
    onSuccess: (result, input) => {
      if (result.status === "error") {
        setFeedback({ tone: "error", message: duplicateReviewErrorMessage(result.code) });
        return;
      }
      setFeedback({
        tone: "success",
        message:
          input.scope === "all"
            ? "All confirmed duplicate Leads marked as Spam"
            : "Selected duplicate Leads marked as Spam",
      });
      queryClient.invalidateQueries({ queryKey: ["duplicate-lead-groups"] });
      queryClient.invalidateQueries({ queryKey: ["duplicate-lead-group-count"] });
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-lead-volume"] });

      for (const leadId of input.memberIds) {
        queryClient.invalidateQueries({ queryKey: ["lead-duplicate-review", leadId] });
        queryClient.invalidateQueries({ queryKey: ["lead-activity", leadId] });
        queryClient.invalidateQueries({ queryKey: ["lead", leadId] });
      }
    },
  });

  const [pendingRecycleGroupKey, setPendingRecycleGroupKey] = useState<string | null>(null);

  const recycleMutation = useMutation<
    MoveDuplicateReviewLeadsToRecycleBinResult,
    Error,
    {
      groupKey: string;
      mode: DuplicateCleanupMode;
      leadIds: string[];
      memberIds: string[];
    }
  >({
    mutationFn: (input) =>
      moveDuplicateReviewLeadsToRecycleBin({
        data: { leadIds: input.leadIds, mode: input.mode },
      }),
    onMutate: (input) => setPendingRecycleGroupKey(input.groupKey),
    onSettled: () => setPendingRecycleGroupKey(null),
    onError: () => setFeedback({ tone: "error", message: duplicateReviewErrorMessage(null) }),
    onSuccess: async (result, input) => {
      if (result.status === "error") {
        setFeedback({ tone: "error", message: duplicateReviewErrorMessage(result.code) });
        // The group may have changed underneath us — always resync.
        await queryClient.invalidateQueries({ queryKey: ["duplicate-lead-groups"] });
        return;
      }
      setFeedback({
        tone: "success",
        message:
          input.mode === "spam"
            ? `${result.movedCount} Spam Lead${result.movedCount === 1 ? "" : "s"} moved to the Recycle Bin`
            : `${result.movedCount} confirmed duplicate${
                result.movedCount === 1 ? "" : "s"
              } moved to the Recycle Bin`,
      });

      // Await every invalidation so eligibility is recomputed from fresh data
      // before another cleanup action can run against stale ids.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["duplicate-lead-groups"] }),
        queryClient.invalidateQueries({ queryKey: ["duplicate-lead-group-count"] }),
        queryClient.invalidateQueries({ queryKey: ["leads"] }),
        queryClient.invalidateQueries({ queryKey: ["deleted-leads"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard-lead-volume"] }),
        queryClient.invalidateQueries({ queryKey: ["follow-up-tasks"] }),
        queryClient.invalidateQueries({ queryKey: ["meetings"] }),
        ...input.memberIds.flatMap((leadId) => [
          queryClient.invalidateQueries({ queryKey: ["lead-duplicate-review", leadId] }),
          queryClient.invalidateQueries({ queryKey: ["lead-activity", leadId] }),
          queryClient.invalidateQueries({ queryKey: ["lead", leadId] }),
          queryClient.invalidateQueries({ queryKey: ["lead-tasks", leadId] }),
          queryClient.invalidateQueries({ queryKey: ["lead-meetings", leadId] }),
        ]),
      ]);
    },
  });



  const listResult = groupsQuery.data;
  const forbidden =
    (listResult?.status === "error" && listResult.code === "NOT_AUTHORIZED") ||
    (countQuery.data?.status === "error" && countQuery.data.code === "NOT_AUTHORIZED");
  const groups = listResult?.status === "ok" ? listResult.groups : [];
  const totalGroups = countQuery.data?.status === "ok" ? countQuery.data.count : null;

  const hasPrev = page > 1;
  const hasNext =
    totalGroups != null
      ? page * DUPLICATE_GROUP_PAGE_SIZE_DEFAULT < totalGroups
      : groups.length === DUPLICATE_GROUP_PAGE_SIZE_DEFAULT;

  const summary =
    totalGroups == null
      ? "Counting duplicate groups…"
      : review === "unreviewed"
        ? `${totalGroups} duplicate group${totalGroups === 1 ? "" : "s"} need${
            totalGroups === 1 ? "s" : ""
          } review`
        : `${totalGroups} duplicate group${totalGroups === 1 ? "" : "s"}`;

  const emptyTitle =
    review === "unreviewed"
      ? "No duplicate groups need review."
      : review === "confirmed"
        ? "No confirmed duplicate groups yet."
        : "No duplicate groups match this filter.";

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Operations"
          title="Duplicate Review"
          description="Review repeated submissions and choose the Original Lead."
          breadcrumbs={
            <Breadcrumbs
              items={[
                { label: "Home", href: "/" },
                { label: "Operations" },
                { label: "Duplicate Review" },
              ]}
            />
          }
          actions={
            <span className="text-xs text-muted-foreground" aria-live="polite">
              {forbidden ? "" : summary}
            </span>
          }
        />

        <FilterBar className="mb-4">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            Review state
            <select
              aria-label="Filter duplicate groups by review state"
              value={review}
              onChange={(e) => setReview(e.target.value as DuplicateGroupFilter)}
              className="h-10 rounded-full border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {DUPLICATE_GROUP_FILTERS.map((f) => (
                <option key={f} value={f}>
                  {duplicateGroupFilterLabel(f)}
                </option>
              ))}
            </select>
          </label>
          <Button
            variant="ghost"
            size="sm"
            className="rounded-full"
            onClick={() => {
              void groupsQuery.refetch();
              void countQuery.refetch();
            }}
          >
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden />
            Refresh
          </Button>
        </FilterBar>

        {feedback ? (
          <p
            role="status"
            aria-live="polite"
            className={
              "mb-4 text-xs " +
              (feedback.tone === "success" ? "text-emerald-400" : "text-destructive")
            }
          >
            {feedback.message}
          </p>
        ) : null}

        {forbidden ? (
          <ErrorState
            title="You don't have access to duplicate review"
            description="Only Owners and Administrators can review duplicate leads."
          />
        ) : groupsQuery.isError || listResult?.status === "error" ? (
          <ErrorState
            title="Couldn't load duplicate groups"
            description={
              listResult?.status === "error"
                ? duplicateReviewErrorMessage(listResult.code)
                : undefined
            }
            action={
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => void groupsQuery.refetch()}
              >
                <RefreshCw className="mr-2 h-4 w-4" aria-hidden />
                Retry
              </Button>
            }
          />
        ) : groupsQuery.isPending ? (
          <SkeletonRows rows={5} />
        ) : groups.length === 0 ? (
          <EmptyState
            icon={CopyCheck}
            title={emptyTitle}
            description="Repeated submissions are matched automatically by email and phone."
          />
        ) : (
          <>
            <div className="flex flex-col gap-4">
              {groups.map((group) => (
                <DuplicateGroupCard
                  key={group.groupKey}
                  group={group}
                  pending={reviewMutation.isPending && pendingGroupKey === group.groupKey}
                  onReview={({ action, originalLeadId, candidateLeadIds, memberIds }) =>
                    reviewMutation.mutate({
                      groupKey: group.groupKey,
                      action,
                      originalLeadId,
                      candidateLeadIds,
                      memberIds,
                    })
                  }
                  spamPending={spamMutation.isPending && pendingSpamGroupKey === group.groupKey}
                  onMarkSpam={({ scope, originalLeadId, leadIds, memberIds }) =>
                    spamMutation.mutate({
                      groupKey: group.groupKey,
                      scope,
                      originalLeadId,
                      leadIds,
                      memberIds,
                    })
                  }
                  recyclePending={
                    recycleMutation.isPending && pendingRecycleGroupKey === group.groupKey
                  }
                  onMoveToRecycleBin={({ mode, leadIds, memberIds }) =>
                    recycleMutation.mutate({
                      groupKey: group.groupKey,
                      mode,
                      leadIds,
                      memberIds,
                    })
                  }
                />

              ))}
            </div>

            <div className="mt-6 flex items-center justify-between gap-3">
              <span className="text-xs text-muted-foreground">Page {page}</span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  disabled={!hasPrev}
                  onClick={() => setPage((p) => p - 1)}
                >
                  <ChevronLeft className="mr-1 h-4 w-4" aria-hidden />
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  disabled={!hasNext}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                  <ChevronRight className="ml-1 h-4 w-4" aria-hidden />
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
