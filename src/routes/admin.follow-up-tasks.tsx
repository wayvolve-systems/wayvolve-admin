import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CalendarClock, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";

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
  type StatusTone,
} from "@/components/admin/primitives";
import { Button } from "@/components/ui/button";
import { RequireAuth } from "@/lib/auth";
import {
  listAllLeadTasks,
  TASKS_PAGE_SIZE,
  type FollowUpTaskListResult,
  type FollowUpTaskRow,
} from "@/lib/lead-tasks.functions";
import {
  DEFAULT_TASK_VIEW,
  DEFAULT_TASK_WINDOW,
  isTaskOverdue,
  isTaskView,
  isTaskWindow,
  supportsTaskWindow,
  TASK_VIEW_LABELS,
  TASK_VIEWS,
  TASK_WINDOW_LABELS,
  TASK_WINDOWS,
  type TaskView,
  type TaskWindow,
} from "@/lib/task-overdue";

type TasksSearch = { view?: TaskView; q?: string; page?: number; window?: TaskWindow };

const TASKS_LIST_STATE_KEY = "wayvolve:admin:follow-up-tasks:list-state";

function normalizeTasksSearch(input: TasksSearch): TasksSearch {
  const out: TasksSearch = {};
  const view = isTaskView(input.view) ? input.view : DEFAULT_TASK_VIEW;
  if (view !== DEFAULT_TASK_VIEW) out.view = view;
  if (typeof input.q === "string" && input.q.length > 0) out.q = input.q.slice(0, 100);
  const pageNum = typeof input.page === "number" ? input.page : Number(input.page);
  if (Number.isFinite(pageNum) && pageNum > 1) out.page = Math.floor(pageNum);
  // The due window only exists on the Upcoming view; drop it everywhere else.
  if (
    supportsTaskWindow(view) &&
    isTaskWindow(input.window) &&
    input.window !== DEFAULT_TASK_WINDOW
  )
    out.window = input.window;
  return out;
}

function hasTasksListState(state: TasksSearch): boolean {
  return Boolean(state.view || state.q || state.window || (state.page && state.page > 1));
}

function canUseSessionStorage(): boolean {
  return typeof window !== "undefined" && typeof window.sessionStorage !== "undefined";
}

function clearTasksListState(): void {
  if (!canUseSessionStorage()) return;
  try {
    window.sessionStorage.removeItem(TASKS_LIST_STATE_KEY);
  } catch {
    /* ignore unavailable storage */
  }
}

function readTasksListState(): TasksSearch | null {
  if (!canUseSessionStorage()) return null;
  try {
    const raw = window.sessionStorage.getItem(TASKS_LIST_STATE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      clearTasksListState();
      return null;
    }
    const normalized = normalizeTasksSearch(parsed as TasksSearch);
    if (!hasTasksListState(normalized)) {
      clearTasksListState();
      return null;
    }
    return normalized;
  } catch {
    clearTasksListState();
    return null;
  }
}

function writeTasksListState(state: TasksSearch): void {
  const normalized = normalizeTasksSearch(state);
  if (!hasTasksListState(normalized)) {
    clearTasksListState();
    return;
  }
  if (!canUseSessionStorage()) return;
  try {
    window.sessionStorage.setItem(TASKS_LIST_STATE_KEY, JSON.stringify(normalized));
  } catch {
    /* ignore unavailable storage */
  }
}

export const Route = createFileRoute("/admin/follow-up-tasks")({
  ssr: false,
  validateSearch: (raw: Record<string, unknown>): TasksSearch =>
    normalizeTasksSearch({
      view: isTaskView(raw.view) ? raw.view : undefined,
      q: typeof raw.q === "string" ? raw.q : undefined,
      page: typeof raw.page === "number" ? raw.page : Number(raw.page),
      window: isTaskWindow(raw.window) ? raw.window : undefined,
    }),
  head: () => ({
    meta: [
      { title: "Follow-up Tasks · Wayvolve Admin" },
      { name: "description", content: "Every follow-up task visible to your role." },
      { property: "og:title", content: "Follow-up Tasks · Wayvolve Admin" },
      { property: "og:description", content: "Every follow-up task visible to your role." },
    ],
  }),
  component: () => (
    <RequireAuth permission="leads.view">
      <FollowUpTasksPage />
    </RequireAuth>
  ),
});

function formatExact(iso: string): string {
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

function taskStateBadge(task: FollowUpTaskRow): { label: string; tone: StatusTone } {
  if (task.completed_at) return { label: "Completed", tone: "success" };
  if (!task.due_at) return { label: "No due date", tone: "neutral" };
  return isTaskOverdue({ due_at: task.due_at, completed_at: task.completed_at })
    ? { label: "Overdue", tone: "destructive" }
    : { label: "Upcoming", tone: "info" };
}

function FollowUpTasksPage() {
  const urlSearch = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const urlHasListState = hasTasksListState(urlSearch);
  const [listStateReady, setListStateReady] = useState(
    () => urlHasListState || readTasksListState() === null,
  );
  const initialRestoreCheckedRef = useRef(false);
  const intentionalCleanRef = useRef(false);

  const view: TaskView = urlSearch.view ?? DEFAULT_TASK_VIEW;
  const search = urlSearch.q ?? "";
  const page = urlSearch.page ?? 1;
  const dueWindow: TaskWindow = supportsTaskWindow(view)
    ? (urlSearch.window ?? DEFAULT_TASK_WINDOW)
    : DEFAULT_TASK_WINDOW;

  const [searchInput, setSearchInput] = useState(search);
  const lastUrlSearchRef = useRef(search);

  useEffect(() => {
    if (initialRestoreCheckedRef.current) return;
    initialRestoreCheckedRef.current = true;
    if (urlHasListState) {
      setListStateReady(true);
      return;
    }
    const savedState = readTasksListState();
    if (!savedState) {
      setListStateReady(true);
      return;
    }
    void navigate({ search: savedState, replace: true }).finally(() => setListStateReady(true));
  }, [navigate, urlHasListState]);

  useEffect(() => {
    if (!listStateReady) return;
    const normalized = normalizeTasksSearch({
      view,
      q: search || undefined,
      page,
      window: dueWindow,
    });
    if (hasTasksListState(normalized)) {
      intentionalCleanRef.current = false;
      writeTasksListState(normalized);
      return;
    }
    if (intentionalCleanRef.current) {
      intentionalCleanRef.current = false;
      clearTasksListState();
    }
  }, [dueWindow, listStateReady, page, search, view]);

  const rememberIntentionalClean = (nextState: TasksSearch) => {
    if (hasTasksListState(nextState)) return;
    intentionalCleanRef.current = true;
    clearTasksListState();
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
        normalizeTasksSearch({
          view,
          q: searchInput || undefined,
          page: undefined,
          window: dueWindow,
        }),
      );
      navigate({
        search: (prev: TasksSearch) =>
          normalizeTasksSearch({ ...prev, q: searchInput || undefined, page: undefined }),
        replace: true,
      });
    }, 300);
    return () => clearTimeout(handle);
  }, [dueWindow, navigate, search, searchInput, view]);

  const setView = (next: TaskView) => {
    // Changing the view always resets to page 1.
    rememberIntentionalClean(
      normalizeTasksSearch({
        view: next,
        q: search || undefined,
        page: undefined,
        window: dueWindow,
      }),
    );
    navigate({
      search: (prev: TasksSearch) => normalizeTasksSearch({ ...prev, view: next, page: undefined }),
    });
  };

  const setPage = (updater: (p: number) => number) => {
    const next = Math.max(1, updater(page));
    rememberIntentionalClean(
      normalizeTasksSearch({
        view,
        q: search || undefined,
        page: next > 1 ? next : undefined,
        window: dueWindow,
      }),
    );
    navigate({
      search: (prev: TasksSearch) =>
        normalizeTasksSearch({ ...prev, page: next > 1 ? next : undefined }),
    });
  };

  const setDueWindow = (next: TaskWindow) => {
    // Changing the due window always resets to page 1.
    rememberIntentionalClean(
      normalizeTasksSearch({ view, q: search || undefined, page: undefined, window: next }),
    );
    navigate({
      search: (prev: TasksSearch) =>
        normalizeTasksSearch({ ...prev, window: next, page: undefined }),
    });
  };

  const query = useQuery<FollowUpTaskListResult>({
    queryKey: ["follow-up-tasks", { view, search, page, window: dueWindow }],
    queryFn: () =>
      listAllLeadTasks({ data: { view, page, search: search || null, window: dueWindow } }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    enabled: listStateReady,
  });

  const rows = query.data?.rows ?? [];
  const total = query.data?.total ?? null;
  const from = rows.length === 0 ? 0 : (page - 1) * TASKS_PAGE_SIZE + 1;
  const to = rows.length === 0 ? 0 : from + rows.length - 1;
  const hasNext = total != null ? to < total : rows.length === TASKS_PAGE_SIZE;
  const hasPrev = page > 1;

  const rangeLabel = useMemo(() => {
    if (rows.length === 0) return "0 tasks";
    if (total != null) return `${from}–${to} of ${total}`;
    return `${from}–${to}`;
  }, [rows.length, from, to, total]);

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Operations"
          title="Follow-up Tasks"
          description="Every follow-up task visible to your role."
          breadcrumbs={
            <Breadcrumbs
              items={[
                { label: "Home", href: "/" },
                { label: "Operations" },
                { label: "Follow-up Tasks" },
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
          title={TASK_VIEW_LABELS[view]}
          description="Filtering and pagination run server-side under Supabase RLS."
        >
          <FilterBar className="mb-4">
            <input
              type="search"
              aria-label="Search follow-up tasks"
              placeholder="Search task title, lead or business…"
              value={searchInput}
              maxLength={100}
              onChange={(e) => setSearchInput(e.target.value.slice(0, 100))}
              className="h-10 min-w-0 flex-1 rounded-full border border-border bg-surface px-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-md"
            />
            <select
              aria-label="Filter tasks by state"
              value={view}
              onChange={(e) => setView(e.target.value as TaskView)}
              className="h-10 rounded-full border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {TASK_VIEWS.map((v) => (
                <option key={v} value={v}>
                  {TASK_VIEW_LABELS[v]}
                </option>
              ))}
            </select>
            {supportsTaskWindow(view) ? (
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                Due window
                <select
                  aria-label="Due window"
                  value={dueWindow}
                  onChange={(e) => setDueWindow(e.target.value as TaskWindow)}
                  className="h-10 rounded-full border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {TASK_WINDOWS.map((w) => (
                    <option key={w} value={w}>
                      {TASK_WINDOW_LABELS[w]}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </FilterBar>

          {query.isError ? (
            <ErrorState
              title="Couldn't load follow-up tasks"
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
              icon={CalendarClock}
              title="No follow-up tasks match"
              description="Try a different view or clear your search."
            />
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block">
                <DataTableShell
                  caption="Follow-up tasks"
                  columns={["Task", "Lead", "Business", "Due", "State", "Assigned", ""]}
                >
                  {rows.map((t) => {
                    const state = taskStateBadge(t);
                    return (
                      <tr key={t.id} className="border-b border-border last:border-b-0">
                        <td className="max-w-xs px-4 py-3 text-sm font-medium text-foreground">
                          <span className="block truncate" title={t.title}>
                            {t.title}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-foreground">{t.lead_name || "—"}</td>
                        <td className="px-4 py-3 text-sm text-muted-foreground">
                          {t.lead_business_name || "—"}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-sm text-muted-foreground">
                          {t.due_at ? formatExact(t.due_at) : "No due date"}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge tone={state.tone}>
                            {state.label === "Overdue" ? (
                              <>
                                <AlertTriangle className="h-3 w-3" aria-hidden />
                                {state.label}
                              </>
                            ) : (
                              state.label
                            )}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3 text-sm text-muted-foreground">
                          {t.assigned_full_name || "Unassigned"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            to="/admin/leads/$leadId"
                            params={{ leadId: t.lead_id }}
                            aria-label={`View lead for task ${t.title}`}
                            className="inline-flex h-8 items-center rounded-full border border-border bg-surface-2 px-3 text-xs font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            View Lead
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </DataTableShell>
              </div>

              {/* Mobile cards */}
              <ul className="flex flex-col gap-3 md:hidden">
                {rows.map((t) => {
                  const state = taskStateBadge(t);
                  return (
                    <li
                      key={t.id}
                      className="min-w-0 rounded-2xl border border-border bg-surface p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 break-words text-sm font-medium text-foreground">
                          {t.title}
                        </p>
                        <StatusBadge tone={state.tone}>{state.label}</StatusBadge>
                      </div>
                      <p className="mt-1 break-words text-xs text-muted-foreground">
                        {t.lead_name || "—"}
                        {t.lead_business_name ? ` · ${t.lead_business_name}` : ""}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t.due_at ? formatExact(t.due_at) : "No due date"}
                        {t.assigned_full_name ? ` · ${t.assigned_full_name}` : ""}
                      </p>
                      <Link
                        to="/admin/leads/$leadId"
                        params={{ leadId: t.lead_id }}
                        aria-label={`View lead for task ${t.title}`}
                        className="mt-3 inline-flex h-8 items-center rounded-full border border-border bg-surface-2 px-3 text-xs font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        View Lead
                      </Link>
                    </li>
                  );
                })}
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
