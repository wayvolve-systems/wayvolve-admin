import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/admin/AppShell";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import {
  Breadcrumbs,
  DataTableShell,
  EmptyState,
  ErrorState,
  FilterBar,
  PageHeader,
  SectionCard,
  SkeletonRows,
  StatusBadge,
} from "@/components/admin/primitives";
import { Button } from "@/components/ui/button";
import { RequireAuth } from "@/lib/auth";
import { usePermissions } from "@/lib/permission-gate";
import {
  listDeletedLeads,
  permanentlyDeleteLead,
  restoreLead,
  type DeletedLeadListResult,
  type LeadLifecycleResult,
} from "@/lib/lead-recycle-bin.functions";
import {
  automaticDeletionDate,
  DELETED_LEADS_PAGE_SIZE,
  leadLifecycleMessage,
  RECYCLE_BIN_RETENTION_DAYS,
} from "@/lib/lead-recycle-bin";

type RecycleBinSearch = { q?: string; page?: number };

function normalizeSearch(input: RecycleBinSearch): RecycleBinSearch {
  const out: RecycleBinSearch = {};
  if (typeof input.q === "string" && input.q.trim().length > 0) out.q = input.q.slice(0, 100);
  const pageNum = typeof input.page === "number" ? input.page : Number(input.page);
  if (Number.isFinite(pageNum) && pageNum > 1) out.page = Math.floor(pageNum);
  return out;
}

export const Route = createFileRoute("/admin/recycle-bin/leads")({
  ssr: false,
  validateSearch: (raw: Record<string, unknown>): RecycleBinSearch =>
    normalizeSearch({
      q: typeof raw.q === "string" ? raw.q : undefined,
      page: typeof raw.page === "number" ? raw.page : Number(raw.page),
    }),
  head: () => ({
    meta: [
      { title: "Deleted Leads · Wayvolve Admin" },
      {
        name: "description",
        content: "Restore or permanently remove leads that were moved to the Recycle Bin.",
      },
      { property: "og:title", content: "Deleted Leads · Wayvolve Admin" },
      {
        property: "og:description",
        content: "Restore or permanently remove leads that were moved to the Recycle Bin.",
      },
    ],
  }),
  component: () => (
    <RequireAuth permission="leads.delete">
      <DeletedLeadsPage />
    </RequireAuth>
  ),
});

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function formatDate(date: Date | null): string {
  if (!date) return "—";
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "2-digit" });
}

function DeletedLeadsPage() {
  const urlSearch = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canPurge = can("leads.purge");

  const search = urlSearch.q ?? "";
  const page = urlSearch.page ?? 1;
  const [searchInput, setSearchInput] = useState(search);

  useEffect(() => {
    if (searchInput === search) return;
    const handle = setTimeout(() => {
      navigate({
        search: (prev: RecycleBinSearch) =>
          normalizeSearch({ ...prev, q: searchInput || undefined, page: undefined }),
        replace: true,
      });
    }, 300);
    return () => clearTimeout(handle);
  }, [navigate, search, searchInput]);

  const setPage = (updater: (p: number) => number) => {
    const next = Math.max(1, updater(page));
    navigate({
      search: (prev: RecycleBinSearch) =>
        normalizeSearch({ ...prev, page: next > 1 ? next : undefined }),
    });
  };

  const query = useQuery<DeletedLeadListResult>({
    queryKey: ["deleted-leads", { search, page }],
    queryFn: () => listDeletedLeads({ data: { page, search } }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["deleted-leads"] }),
      queryClient.invalidateQueries({ queryKey: ["leads"] }),
      queryClient.invalidateQueries({ queryKey: ["lead"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard-lead-volume"] }),
      queryClient.invalidateQueries({ queryKey: ["follow-up-tasks"] }),
      queryClient.invalidateQueries({ queryKey: ["meetings"] }),
      queryClient.invalidateQueries({ queryKey: ["duplicate-leads"] }),
    ]);
  };

  const handleResult = async (result: LeadLifecycleResult, successMessage: string) => {
    if (result.status === "ok") {
      toast.success(successMessage);
      await invalidateAll();
      return;
    }
    toast.error(leadLifecycleMessage(result.code));
    await invalidateAll();
  };


  const restore = useMutation({
    mutationFn: (leadId: string) => restoreLead({ data: { leadId } }),
    onSuccess: (result) => handleResult(result, "Lead restored."),
    onError: () => toast.error("Couldn't restore this lead. Please try again."),
  });

  const purge = useMutation({
    mutationFn: (leadId: string) => permanentlyDeleteLead({ data: { leadId } }),
    onSuccess: (result) => handleResult(result, "Lead permanently deleted."),
    onError: () => toast.error("Couldn't permanently delete this lead. Please try again."),
  });

  const listResult = query.data;
  const rows = listResult && listResult.status === "ok" ? listResult.rows : [];
  const total = listResult && listResult.status === "ok" ? listResult.total : null;
  const notAuthorized = listResult?.status === "error" && listResult.code === "not_authorized";
  const loadFailed = listResult?.status === "error" && listResult.code !== "not_authorized";

  const from = rows.length === 0 ? 0 : (page - 1) * DELETED_LEADS_PAGE_SIZE + 1;
  const to = rows.length === 0 ? 0 : from + rows.length - 1;
  const hasNext = total != null ? to < total : rows.length === DELETED_LEADS_PAGE_SIZE;
  const hasPrev = page > 1;
  const busy = restore.isPending || purge.isPending;

  const rangeLabel = useMemo(() => {
    if (rows.length === 0) return "0 leads";
    if (total != null) return `${from}–${to} of ${total}`;
    return `${from}–${to}`;
  }, [from, rows.length, to, total]);

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Recycle Bin"
          title="Deleted Leads"
          description={`Deleted leads are kept for ${RECYCLE_BIN_RETENTION_DAYS} days. Restoring returns a lead to the Leads list with all its notes, tasks, meetings and history intact.`}
          breadcrumbs={
            <Breadcrumbs
              items={[
                { label: "Home", href: "/" },
                { label: "Recycle Bin" },
                { label: "Deleted Leads" },
              ]}
            />
          }
          actions={
            <span className="text-xs text-muted-foreground" aria-live="polite">
              {rangeLabel}
            </span>
          }
        />

        <SectionCard
          title="Deleted leads"
          description="Nothing here appears in Leads, Dashboard metrics, exports, tasks or meetings."
        >
          <FilterBar className="mb-4">
            <input
              type="search"
              aria-label="Search deleted leads"
              placeholder="Search name, business, email or phone…"
              value={searchInput}
              maxLength={100}
              onChange={(e) => setSearchInput(e.target.value.slice(0, 100))}
              className="h-10 min-w-0 flex-1 rounded-full border border-border bg-surface px-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-md"
            />
          </FilterBar>

          {query.isError || loadFailed ? (
            <ErrorState
              title="Couldn't load deleted leads"
              description={query.error instanceof Error ? query.error.message : undefined}
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => query.refetch()}
                  className="rounded-full"
                >
                  <RefreshCw className="mr-2 h-4 w-4" aria-hidden />
                  Retry
                </Button>
              }
            />
          ) : notAuthorized ? (
            <ErrorState
              title="Not available"
              description="You do not have permission to view deleted leads."
            />
          ) : query.isPending ? (
            <SkeletonRows rows={6} />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={Trash2}
              title="Recycle Bin is empty"
              description={
                search ? "No deleted leads match your search." : "No leads have been deleted."
              }
            />
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block">
                <DataTableShell
                  caption="Deleted leads"
                  columns={["Lead", "Business", "Status", "Deleted", "Auto-delete", ""]}
                >
                  {rows.map((lead) => (
                    <tr key={lead.id} className="border-b border-border last:border-b-0">
                      <td className="min-w-0 px-4 py-3 text-sm">
                        <span className="block font-medium text-foreground">{lead.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {lead.email}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">
                        {lead.business_name || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge tone="neutral">{lead.status}</StatusBadge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-sm text-muted-foreground">
                        {formatDateTime(lead.deleted_at)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-sm text-muted-foreground">
                        {formatDate(automaticDeletionDate(lead.deleted_at))}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <ConfirmDialog
                            title="Restore this lead?"
                            description={`${lead.name} will return to the Leads list with all notes, tasks, meetings and history intact.`}
                            confirmLabel="Restore"
                            onConfirm={() => restore.mutate(lead.id)}
                            trigger={
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                className="rounded-full"
                              >
                                <RotateCcw className="mr-2 h-4 w-4" aria-hidden />
                                Restore
                              </Button>
                            }
                          />
                          {canPurge ? (
                            <ConfirmDialog
                              title="Permanently delete this lead?"
                              description={`${lead.name} and all related notes, tasks, meetings and activity will be permanently removed. This cannot be undone.`}
                              confirmLabel="Delete permanently"
                              destructive
                              onConfirm={() => purge.mutate(lead.id)}
                              trigger={
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={busy}
                                  className="rounded-full text-destructive hover:text-destructive"
                                >
                                  <Trash2 className="mr-2 h-4 w-4" aria-hidden />
                                  Delete
                                </Button>
                              }
                            />
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </DataTableShell>
              </div>

              {/* Mobile cards */}
              <ul className="flex flex-col gap-3 md:hidden">
                {rows.map((lead) => (
                  <li
                    key={lead.id}
                    className="min-w-0 rounded-2xl border border-border bg-surface p-4"
                  >
                    <p className="text-sm font-medium text-foreground">{lead.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{lead.email}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {lead.business_name || "—"}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <StatusBadge tone="neutral">{lead.status}</StatusBadge>
                      <span>Deleted {formatDateTime(lead.deleted_at)}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Auto-delete {formatDate(automaticDeletionDate(lead.deleted_at))}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <ConfirmDialog
                        title="Restore this lead?"
                        description={`${lead.name} will return to the Leads list with all notes, tasks, meetings and history intact.`}
                        confirmLabel="Restore"
                        onConfirm={() => restore.mutate(lead.id)}
                        trigger={
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            className="rounded-full"
                          >
                            <RotateCcw className="mr-2 h-4 w-4" aria-hidden />
                            Restore
                          </Button>
                        }
                      />
                      {canPurge ? (
                        <ConfirmDialog
                          title="Permanently delete this lead?"
                          description={`${lead.name} and all related notes, tasks, meetings and activity will be permanently removed. This cannot be undone.`}
                          confirmLabel="Delete permanently"
                          destructive
                          onConfirm={() => purge.mutate(lead.id)}
                          trigger={
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={busy}
                              className="rounded-full text-destructive hover:text-destructive"
                            >
                              <Trash2 className="mr-2 h-4 w-4" aria-hidden />
                              Delete
                            </Button>
                          }
                        />
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground">{rangeLabel}</span>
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
        </SectionCard>
      </div>
    </AppShell>
  );
}
