import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";

import { ChevronLeft, ChevronRight, Download, Inbox, RefreshCw, Users } from "lucide-react";

import { AppShell } from "@/components/admin/AppShell";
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
import {
  leadPriorityTone as priorityTone,
  leadStatusTone as statusTone,
} from "@/lib/lead-status-tone";
import { Button } from "@/components/ui/button";
import { RequireAuth } from "@/lib/auth";
import { displaySource } from "@/lib/lead-source";
import {
  DEFAULT_DUPLICATE_SCOPE,
  DUPLICATE_SCOPES,
  duplicateScopeLabel,
  LEAD_SCOPE_ACTIVE,
  LEAD_SCOPE_ALL,
  LEAD_SCOPE_PIPELINE_ACTIVE,
  LEAD_STATUSES,
  isLeadStatus,
  normalizeDuplicateScope,
  type DuplicateScope,
} from "@/lib/lead-status";
import { duplicateRowBadge } from "@/lib/duplicate-review";
import {
  exportLeadsCsv,
  LEAD_PRIORITIES,
  listLeads,
  type LeadExportResult,
  type LeadListResult,
  type LeadListRow,
} from "@/lib/leads.functions";

type LeadsSearch = {
  q?: string;
  /** Omitted → Active pipeline. "all" → every status. Otherwise an exact LeadStatus. */
  status?: string;
  /** "active" → the four Active Lead statuses. Mutually exclusive with `status`. */
  pipeline?: "active";
  priority?: string;
  /** Omitted → Unique leads (confirmed duplicates hidden). */
  duplicates?: DuplicateScope;
  page?: number;
};

/** Duplicate scope pre-selected in the UI when the URL carries none. */
const UI_DEFAULT_DUPLICATE_SCOPE: DuplicateScope = "all";

const VALID_LEAD_PRIORITIES = new Set<string>(LEAD_PRIORITIES);

/** Only non-default duplicate scopes are kept in the URL. */
function normalizeDuplicatesParam(raw: unknown): DuplicateScope | undefined {
  const scope = normalizeDuplicateScope(raw);
  return scope === UI_DEFAULT_DUPLICATE_SCOPE ? undefined : scope;
}

/** "all", "active" (Pipeline Leads) or an exact LeadStatus; anything else → undefined. */
function normalizeStatusParam(raw: unknown): string | undefined {
  if (raw === LEAD_SCOPE_ALL) return LEAD_SCOPE_ALL;
  if (raw === LEAD_SCOPE_ACTIVE) return LEAD_SCOPE_ACTIVE;
  return isLeadStatus(raw) ? raw : undefined;
}

export const Route = createFileRoute("/admin/leads/")({
  ssr: false,
  validateSearch: (raw: Record<string, unknown>): LeadsSearch => {
    const out: LeadsSearch = {};
    if (typeof raw.q === "string" && raw.q.length > 0) out.q = raw.q.slice(0, 100);
    if (raw.pipeline === "active") {
      out.pipeline = "active";
    } else {
      const statusParam = normalizeStatusParam(raw.status);
      if (statusParam) out.status = statusParam;
    }

    if (typeof raw.priority === "string" && VALID_LEAD_PRIORITIES.has(raw.priority))
      out.priority = raw.priority;
    const dup = normalizeDuplicatesParam(raw.duplicates);
    if (dup) out.duplicates = dup;
    const pageNum = typeof raw.page === "number" ? raw.page : Number(raw.page);
    if (Number.isFinite(pageNum) && pageNum > 1) out.page = Math.floor(pageNum);
    return out;
  },
  head: () => ({
    meta: [
      { title: "Leads · Wayvolve Admin" },
      { name: "description", content: "Wayvolve inbound leads." },
      { property: "og:title", content: "Leads · Wayvolve Admin" },
      { property: "og:description", content: "Wayvolve inbound leads." },
    ],
  }),
  component: () => (
    <RequireAuth permission="leads.view">
      <LeadsPage />
    </RequireAuth>
  ),
});

/** Display order: the "All records" option is first and pre-selected. */
const DUPLICATE_SCOPE_ORDER: readonly DuplicateScope[] = [
  "all",
  ...DUPLICATE_SCOPES.filter((s) => s !== "all"),
];

const PAGE_SIZE = 20;
const LEADS_LIST_STATE_KEY = "wayvolve:admin:leads:list-state";

function normalizeLeadsSearch(input: LeadsSearch): LeadsSearch {
  const out: LeadsSearch = {};
  if (typeof input.q === "string" && input.q.length > 0) out.q = input.q.slice(0, 100);
  if (input.pipeline === "active") {
    out.pipeline = "active";
  } else {
    const statusParam = normalizeStatusParam(input.status);
    if (statusParam) {
      out.status = statusParam;
    }
  }

  if (typeof input.priority === "string" && VALID_LEAD_PRIORITIES.has(input.priority)) {
    out.priority = input.priority;
  }
  const dup = normalizeDuplicatesParam(input.duplicates);
  if (dup) out.duplicates = dup;
  const pageNum = typeof input.page === "number" ? input.page : Number(input.page);
  if (Number.isFinite(pageNum) && pageNum > 1) out.page = Math.floor(pageNum);
  return out;
}

function hasLeadsListState(state: LeadsSearch): boolean {
  return Boolean(
    state.q ||
    state.status ||
    state.pipeline ||
    state.priority ||
    state.duplicates ||
    (state.page && state.page > 1),
  );
}

function canUseSessionStorage(): boolean {
  return typeof window !== "undefined" && typeof window.sessionStorage !== "undefined";
}

function clearLeadsListState(): void {
  if (!canUseSessionStorage()) return;
  try {
    window.sessionStorage.removeItem(LEADS_LIST_STATE_KEY);
  } catch {
    /* ignore unavailable storage */
  }
}

function readLeadsListState(): LeadsSearch | null {
  if (!canUseSessionStorage()) return null;
  try {
    const raw = window.sessionStorage.getItem(LEADS_LIST_STATE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      clearLeadsListState();
      return null;
    }
    const normalized = normalizeLeadsSearch(parsed as LeadsSearch);
    if (!hasLeadsListState(normalized)) {
      clearLeadsListState();
      return null;
    }
    return normalized;
  } catch {
    clearLeadsListState();
    return null;
  }
}

function writeLeadsListState(state: LeadsSearch): void {
  const normalized = normalizeLeadsSearch(state);
  if (!hasLeadsListState(normalized)) {
    clearLeadsListState();
    return;
  }
  if (!canUseSessionStorage()) return;
  try {
    window.sessionStorage.setItem(LEADS_LIST_STATE_KEY, JSON.stringify(normalized));
  } catch {
    /* ignore unavailable storage */
  }
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
    });
  } catch {
    return iso;
  }
}

function LeadsPage() {
  const urlSearch = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const urlHasListState = hasLeadsListState(urlSearch);
  const [listStateReady, setListStateReady] = useState(
    () => urlHasListState || readLeadsListState() === null,
  );
  const initialRestoreCheckedRef = useRef(false);
  const intentionalCleanRef = useRef(false);

  const search = urlSearch.q ?? "";
  const status = urlSearch.status ?? "";
  const pipeline = urlSearch.pipeline;
  /** Value sent to the server and shown in the status control. */
  const statusFilter = pipeline === "active" ? LEAD_SCOPE_PIPELINE_ACTIVE : status || LEAD_SCOPE_ALL;
  const priority = urlSearch.priority ?? "";
  const duplicates = urlSearch.duplicates
    ? normalizeDuplicateScope(urlSearch.duplicates)
    : UI_DEFAULT_DUPLICATE_SCOPE;
  const page = urlSearch.page ?? 1;

  const [searchInput, setSearchInput] = useState(search);
  const lastUrlSearchRef = useRef(search);

  useEffect(() => {
    if (initialRestoreCheckedRef.current) return;
    initialRestoreCheckedRef.current = true;
    if (urlHasListState) {
      setListStateReady(true);
      return;
    }
    const savedState = readLeadsListState();
    if (!savedState) {
      setListStateReady(true);
      return;
    }
    void navigate({ search: savedState, replace: true }).finally(() => setListStateReady(true));
  }, [navigate, urlHasListState]);

  useEffect(() => {
    if (!listStateReady) return;
    const normalized = normalizeLeadsSearch({
      q: search || undefined,
      status: status || undefined,
      pipeline,
      priority: priority || undefined,
      duplicates: urlSearch.duplicates,
      page,
    });
    if (hasLeadsListState(normalized)) {
      intentionalCleanRef.current = false;
      writeLeadsListState(normalized);
      return;
    }
    if (intentionalCleanRef.current) {
      intentionalCleanRef.current = false;
      clearLeadsListState();
    }
  }, [listStateReady, page, pipeline, priority, search, status, urlSearch.duplicates]);

  const rememberIntentionalClean = (nextState: LeadsSearch) => {
    if (hasLeadsListState(nextState)) return;
    intentionalCleanRef.current = true;
    clearLeadsListState();
  };

  useEffect(() => {
    if (search !== lastUrlSearchRef.current) {
      lastUrlSearchRef.current = search;
      setSearchInput(search);
    }
  }, [search]);

  useEffect(() => {
    if (searchInput === search) return;
    const handle = setTimeout(() => {
      lastUrlSearchRef.current = searchInput;
      rememberIntentionalClean(
        normalizeLeadsSearch({
          q: searchInput ? searchInput : undefined,
          status: status || undefined,
          pipeline,
          priority: priority || undefined,
          duplicates: urlSearch.duplicates,
          page: undefined,
        }),
      );
      navigate({
        search: (prev: LeadsSearch) =>
          normalizeLeadsSearch({
            ...prev,
            q: searchInput ? searchInput : undefined,
            page: undefined,
          }),
        replace: true,
      });
    }, 300);
    return () => clearTimeout(handle);
  }, [navigate, pipeline, priority, search, searchInput, status, urlSearch.duplicates]);

  const setStatus = (value: string) => {
    const isPipeline = value === LEAD_SCOPE_PIPELINE_ACTIVE;
    const nextStatus = isPipeline ? undefined : value || undefined;
    const nextPipeline: "active" | undefined = isPipeline ? "active" : undefined;
    rememberIntentionalClean(
      normalizeLeadsSearch({
        q: search || undefined,
        status: nextStatus,
        pipeline: nextPipeline,
        priority: priority || undefined,
        duplicates: urlSearch.duplicates,
        page: undefined,
      }),
    );
    navigate({
      search: (prev: LeadsSearch) =>
        normalizeLeadsSearch({
          ...prev,
          status: nextStatus,
          pipeline: nextPipeline,
          page: undefined,
        }),
    });
  };
  const setPriority = (value: string) => {
    rememberIntentionalClean(
      normalizeLeadsSearch({
        q: search || undefined,
        status: status || undefined,
        pipeline,
        priority: value || undefined,
        duplicates: urlSearch.duplicates,
        page: undefined,
      }),
    );
    navigate({
      search: (prev: LeadsSearch) =>
        normalizeLeadsSearch({ ...prev, priority: value || undefined, page: undefined }),
    });
  };
  const setDuplicates = (value: string) => {
    const next = normalizeDuplicatesParam(value);
    rememberIntentionalClean(
      normalizeLeadsSearch({
        q: search || undefined,
        status: status || undefined,
        pipeline,
        priority: priority || undefined,
        duplicates: next,
        page: undefined,
      }),
    );
    navigate({
      search: (prev: LeadsSearch) =>
        normalizeLeadsSearch({ ...prev, duplicates: next, page: undefined }),
    });
  };
  const setPage = (updater: (p: number) => number) => {
    const next = Math.max(1, updater(page));
    rememberIntentionalClean(
      normalizeLeadsSearch({
        q: search || undefined,
        status: status || undefined,
        pipeline,
        priority: priority || undefined,
        duplicates: urlSearch.duplicates,
        page: next > 1 ? next : undefined,
      }),
    );
    navigate({
      search: (prev: LeadsSearch) =>
        normalizeLeadsSearch({ ...prev, page: next > 1 ? next : undefined }),
    });
  };

  const query = useQuery<LeadListResult>({
    queryKey: ["leads", { search, status: statusFilter, priority, duplicates, page }],
    queryFn: () =>
      listLeads({
        data: {
          page,
          pageSize: PAGE_SIZE,
          search: search || undefined,
          status: statusFilter || null,
          priority: priority || null,
          duplicates,
        },
      }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    enabled: listStateReady,
  });

  useEffect(() => {
    if (!query.data) return;
    if (page > 1 && query.data.rows.length === 0) {
      rememberIntentionalClean(
        normalizeLeadsSearch({
          q: search || undefined,
          status: status || undefined,
          pipeline,
          priority: priority || undefined,
          duplicates: urlSearch.duplicates,
          page: undefined,
        }),
      );
      navigate({
        search: (prev: LeadsSearch) => normalizeLeadsSearch({ ...prev, page: undefined }),
        replace: true,
      });
    }
  }, [navigate, page, pipeline, priority, query.data, search, status, urlSearch.duplicates]);

  const rows = query.data?.rows ?? [];
  const total = query.data?.total ?? null;
  const from = rows.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = rows.length === 0 ? 0 : from + rows.length - 1;
  const hasNext = total != null ? to < total : rows.length === PAGE_SIZE;
  const hasPrev = page > 1;

  const rangeLabel = useMemo(() => {
    if (rows.length === 0) return "0 leads";
    if (total != null) return `${from}–${to} of ${total}`;
    return `${from}–${to}`;
  }, [rows.length, from, to, total]);

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Operations"
          title="Leads"
          description="Inbound leads visible to your role."
          breadcrumbs={
            <Breadcrumbs
              items={[{ label: "Home", href: "/" }, { label: "Operations" }, { label: "Leads" }]}
            />
          }
          actions={
            <div className="flex items-center gap-3">
              <span className="text-xs text-muted-foreground" aria-live="polite">
                {rangeLabel}
              </span>
              <ExportCsvButton
                search={search}
                status={statusFilter}
                priority={priority}
                duplicates={duplicates}
              />
            </div>
          }
        />

        <SectionCard
          title="Leads"
          description="Read-only. Filtering and pagination run server-side under Supabase RLS."
        >
          <FilterBar className="mb-4">
            <input
              type="search"
              aria-label="Search leads"
              placeholder="Search name, business, email, phone…"
              value={searchInput}
              maxLength={100}
              onChange={(e) => setSearchInput(e.target.value.slice(0, 100))}
              className="h-10 min-w-0 flex-1 rounded-full border border-border bg-surface px-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-md"
            />
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatus(e.target.value)}
              className="h-10 rounded-full border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value={LEAD_SCOPE_ALL}>All statuses</option>
              <option value={LEAD_SCOPE_ACTIVE}>Pipeline Leads</option>
              <option value={LEAD_SCOPE_PIPELINE_ACTIVE}>Active Leads</option>

              {LEAD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="h-10 rounded-full border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">All priorities</option>
              {LEAD_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by duplicate visibility"
              value={duplicates}
              onChange={(e) => setDuplicates(e.target.value)}
              className="h-10 rounded-full border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {DUPLICATE_SCOPE_ORDER.map((scope) => (
                <option key={scope} value={scope}>
                  {duplicateScopeLabel(scope)}
                </option>
              ))}
            </select>
          </FilterBar>

          {query.isError ? (
            <ErrorState
              title="Couldn't load leads"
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
          ) : query.isPending ? (
            <SkeletonRows rows={6} />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={Inbox}
              title="No leads match"
              description={
                duplicates === "unique"
                  ? "Confirmed duplicates are hidden. Try clearing filters, adjusting your search, or switching duplicate visibility."
                  : "Try clearing filters or adjusting your search."
              }
            />
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block">
                <DataTableShell
                  caption="Leads"
                  columns={[
                    "Name",
                    "Business",
                    "Contact",
                    "Status",
                    "Priority",
                    "Assigned",
                    "Source",
                    "Created",
                    "",
                  ]}
                >
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-border last:border-b-0">
                      <td className="px-4 py-3 text-sm font-medium text-foreground">
                        <Link
                          to="/admin/leads/$leadId"
                          params={{ leadId: r.id }}
                          className="hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                        >
                          {r.name}
                        </Link>
                        <DuplicateRowBadge row={r} />
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">{r.business_name}</td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">
                        <div className="truncate">{r.email}</div>
                        <div className="text-xs">{r.phone_normalized}</div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={statusTone(r.status)}>{r.status}</StatusBadge>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={priorityTone(r.priority)}>{r.priority}</StatusBadge>
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">
                        {r.assigned_full_name ?? (r.assigned_to ? "Unavailable" : "Unassigned")}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {displaySource(r.source)}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {formatDate(r.created_at)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to="/admin/leads/$leadId"
                          params={{ leadId: r.id }}
                          className="inline-flex h-8 items-center rounded-full border border-border bg-surface-2 px-3 text-xs font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </DataTableShell>
              </div>

              {/* Mobile cards */}
              <ul className="flex flex-col gap-3 md:hidden">
                {rows.map((r) => (
                  <li key={r.id}>
                    <Link
                      to="/admin/leads/$leadId"
                      params={{ leadId: r.id }}
                      className="block rounded-2xl border border-border bg-surface p-4 text-sm hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate font-medium text-foreground">{r.name}</div>
                          <div className="truncate text-xs text-muted-foreground">
                            {r.business_name}
                          </div>
                          <DuplicateRowBadge row={r} />
                        </div>
                        <StatusBadge tone={statusTone(r.status)}>{r.status}</StatusBadge>
                      </div>
                      <div className="mt-2 text-xs text-muted-foreground">
                        <div className="truncate">{r.email}</div>
                        <div>{r.phone_normalized}</div>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <StatusBadge tone={priorityTone(r.priority)}>{r.priority}</StatusBadge>
                        <span>·</span>
                        <span>
                          {r.assigned_full_name ?? (r.assigned_to ? "Unavailable" : "Unassigned")}
                        </span>
                        <span>·</span>
                        <span>{formatDate(r.created_at)}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}

          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">{rangeLabel}</span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={!hasPrev || query.isFetching}
              >
                <ChevronLeft className="mr-1 h-4 w-4" aria-hidden />
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => setPage((p) => p + 1)}
                disabled={!hasNext || query.isFetching}
              >
                Next
                <ChevronRight className="ml-1 h-4 w-4" aria-hidden />
              </Button>
            </div>
          </div>
        </SectionCard>

        <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
          <Users className="h-3.5 w-3.5" aria-hidden />
          Row visibility is enforced by Supabase Row-Level Security.
        </p>
      </div>
    </AppShell>
  );
}

function DuplicateRowBadge({ row }: { row: LeadListRow }) {
  const badge = duplicateRowBadge(row.duplicate_status, row.is_possible_duplicate);
  if (!badge) return null;
  return (
    <div className="mt-1">
      <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
    </div>
  );
}

function ExportCsvButton({
  search,
  status,
  priority,
  duplicates,
}: {
  search: string;
  status: string;
  priority: string;
  duplicates: DuplicateScope;
}) {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const mutation = useMutation<LeadExportResult>({
    mutationFn: () =>
      exportLeadsCsv({
        data: {
          search: search || undefined,
          status: status || null,
          priority: priority || null,
          duplicates,
        },
      }),
    onSuccess: (result) => {
      if (result.status === "too_many") {
        setErrorMsg(result.message);
        return;
      }
      setErrorMsg(null);
      try {
        const blob = new Blob(["\uFEFF" + result.csv], {
          type: "text/csv;charset=utf-8;",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = result.filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } catch {
        setErrorMsg("Couldn't save the CSV file. Please try again.");
      }
    },
    onError: () => {
      setErrorMsg("Export failed. Please try again in a moment.");
    },
  });

  const isLoading = mutation.isPending;

  return (
    <div className="flex items-center gap-2">
      {errorMsg ? (
        <span role="alert" className="text-xs text-destructive">
          {errorMsg}
        </span>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="rounded-full"
        onClick={() => {
          if (isLoading) return;
          setErrorMsg(null);
          mutation.mutate();
        }}
        disabled={isLoading}
        aria-busy={isLoading}
      >
        {isLoading ? (
          <RefreshCw className="mr-2 h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <Download className="mr-2 h-4 w-4" aria-hidden />
        )}
        {isLoading ? "Preparing…" : "Export CSV"}
      </Button>
    </div>
  );
}
