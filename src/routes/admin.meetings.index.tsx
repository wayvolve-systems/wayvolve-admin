import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";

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
  MeetingDetailsDialog,
  formatMeetingDateTime,
  isPastScheduled,
  meetingStatusTone,
} from "@/components/admin/MeetingDetailsDialog";
import { Button } from "@/components/ui/button";
import { RequireAuth } from "@/lib/auth";
import { usePermissions } from "@/lib/permission-gate";
import {
  listMeetings,
  MEETINGS_DEFAULT_PAGE_SIZE,
  type MeetingListResult,
  type MeetingSummary,
} from "@/lib/lead-meetings.functions";
import {
  DEFAULT_MEETING_WINDOW,
  isMeetingMode,
  isMeetingStatus,
  isMeetingType,
  isMeetingWindow,
  meetingWindowBounds,
  MEETING_MODES,
  MEETING_STATUS_LABELS,
  MEETING_STATUSES,
  MEETING_TYPES,
  MEETING_WINDOW_LABELS,
  MEETING_WINDOWS,
  supportsMeetingWindow,
  type MeetingMode,
  type MeetingStatus,
  type MeetingType,
  type MeetingWindow,
} from "@/lib/meeting-status";
import { listAssignableUsers, type AssignableUser } from "@/lib/leads.functions";

const DEFAULT_STATUS: MeetingStatus = "Scheduled";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * URL search contract for /admin/meetings.
 *
 * - `status`   Scheduled | Completed | Cancelled | all   (default Scheduled)
 * - `window`   upcoming | today | 7d | 14d | month | all (Scheduled only, default upcoming)
 * - `type`     First Call | Follow-up Call
 * - `mode`     Phone | Google Meet | Zoom | In-person | Other
 * - `assignee` profile uuid
 * - `q`        free-text search (title, lead name, business name)
 * - `page`     1-based page number
 *
 * Every default is omitted from the URL so the canonical view stays clean.
 * Invalid values normalize back to their defaults.
 */
type MeetingsSearch = {
  status?: MeetingStatus | "all";
  window?: MeetingWindow;
  type?: MeetingType;
  mode?: MeetingMode;
  assignee?: string;
  q?: string;
  page?: number;
  /** Optional meeting UUID; opens the shared Meeting Details dialog. */
  meeting?: string;
};

function normalizeMeetingsSearch(input: MeetingsSearch): MeetingsSearch {
  const out: MeetingsSearch = {};
  const status: MeetingStatus | "all" =
    input.status === "all" ? "all" : isMeetingStatus(input.status) ? input.status : DEFAULT_STATUS;
  if (status !== DEFAULT_STATUS) out.status = status;

  // The date window only exists while filtering Scheduled meetings.
  if (
    supportsMeetingWindow(status === "all" ? null : status) &&
    isMeetingWindow(input.window) &&
    input.window !== DEFAULT_MEETING_WINDOW
  ) {
    out.window = input.window;
  }
  if (isMeetingType(input.type)) out.type = input.type;
  if (isMeetingMode(input.mode)) out.mode = input.mode;
  if (typeof input.assignee === "string" && UUID_RE.test(input.assignee))
    out.assignee = input.assignee;
  if (typeof input.q === "string" && input.q.length > 0) out.q = input.q.slice(0, 100);
  const pageNum = typeof input.page === "number" ? input.page : Number(input.page);
  if (Number.isFinite(pageNum) && pageNum > 1) out.page = Math.floor(pageNum);
  // Invalid meeting identifiers are dropped rather than surfaced.
  if (typeof input.meeting === "string" && UUID_RE.test(input.meeting)) out.meeting = input.meeting;
  return out;
}

function hasMeetingsFilters(state: MeetingsSearch): boolean {
  return Boolean(
    state.status || state.window || state.type || state.mode || state.assignee || state.q,
  );
}

export const Route = createFileRoute("/admin/meetings/")({
  ssr: false,
  validateSearch: (raw: Record<string, unknown>): MeetingsSearch =>
    normalizeMeetingsSearch({
      status: raw.status === "all" ? "all" : isMeetingStatus(raw.status) ? raw.status : undefined,
      window: isMeetingWindow(raw.window) ? raw.window : undefined,
      type: isMeetingType(raw.type) ? raw.type : undefined,
      mode: isMeetingMode(raw.mode) ? raw.mode : undefined,
      assignee: typeof raw.assignee === "string" ? raw.assignee : undefined,
      q: typeof raw.q === "string" ? raw.q : undefined,
      page: typeof raw.page === "number" ? raw.page : Number(raw.page),
      meeting: typeof raw.meeting === "string" ? raw.meeting : undefined,
    }),
  head: () => ({
    meta: [
      { title: "Meetings · Wayvolve Admin" },
      {
        name: "description",
        content: "View and manage meetings across your accessible leads.",
      },
      { property: "og:title", content: "Meetings · Wayvolve Admin" },
      {
        property: "og:description",
        content: "View and manage meetings across your accessible leads.",
      },
    ],
  }),
  component: () => (
    <RequireAuth permission="meetings.view">
      <MeetingsPage />
    </RequireAuth>
  ),
});

const SELECT_CLASS =
  "h-10 rounded-full border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function MeetingsPage() {
  const urlSearch = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const queryClient = useQueryClient();
  const { role } = usePermissions();
  const canAssignOthers = role === "owner" || role === "administrator";

  const status: MeetingStatus | "all" = urlSearch.status ?? DEFAULT_STATUS;
  const showWindow = supportsMeetingWindow(status === "all" ? null : status);
  const dateWindow: MeetingWindow = showWindow
    ? (urlSearch.window ?? DEFAULT_MEETING_WINDOW)
    : DEFAULT_MEETING_WINDOW;
  const meetingType = urlSearch.type ?? null;
  const mode = urlSearch.mode ?? null;
  const assignee = urlSearch.assignee ?? null;
  const search = urlSearch.q ?? "";
  const page = urlSearch.page ?? 1;

  // The details dialog is driven by the URL so Back / Forward open and close it.
  const openMeetingId = urlSearch.meeting ?? null;
  const setOpenMeetingId = (id: string | null) => {
    void navigate({
      search: (prev: MeetingsSearch) =>
        normalizeMeetingsSearch({ ...prev, meeting: id ?? undefined }),
    });
  };
  const [searchInput, setSearchInput] = useState(search);
  const lastUrlSearchRef = useRef(search);

  // Keep the debounced input in sync with Back / Forward navigation.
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
      void navigate({
        search: (prev: MeetingsSearch) =>
          normalizeMeetingsSearch({ ...prev, q: searchInput || undefined, page: undefined }),
        replace: true,
      });
    }, 300);
    return () => clearTimeout(handle);
  }, [navigate, search, searchInput]);

  /** Every filter change resets pagination to page 1. */
  const patch = (next: Partial<MeetingsSearch>) => {
    void navigate({
      search: (prev: MeetingsSearch) =>
        normalizeMeetingsSearch({ ...prev, ...next, page: undefined }),
    });
  };

  const setPage = (updater: (p: number) => number) => {
    const next = Math.max(1, updater(page));
    void navigate({
      search: (prev: MeetingsSearch) =>
        normalizeMeetingsSearch({ ...prev, page: next > 1 ? next : undefined }),
    });
  };

  const clearFilters = () => {
    setSearchInput("");
    lastUrlSearchRef.current = "";
    void navigate({ search: {} });
  };

  const assigneesQuery = useQuery<AssignableUser[]>({
    queryKey: ["assignable-users"],
    queryFn: () => listAssignableUsers(),
    staleTime: 60_000,
    enabled: canAssignOthers,
  });

  // Date-window bounds are recomputed per page/filter change, not per render.
  const bounds = useMemo(
    () => (showWindow ? meetingWindowBounds(Date.now(), dateWindow) : { from: null, to: null }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showWindow, dateWindow, status, meetingType, mode, assignee, search, page],
  );

  const queryKey = [
    "meetings",
    {
      status,
      dateWindow: showWindow ? dateWindow : null,
      meetingType,
      mode,
      assignee,
      search,
      page,
    },
  ] as const;

  const query = useQuery<MeetingListResult>({
    queryKey,
    queryFn: () =>
      listMeetings({
        data: {
          page,
          pageSize: MEETINGS_DEFAULT_PAGE_SIZE,
          status: status === "all" ? null : status,
          meetingType,
          mode,
          assignedTo: assignee,
          from: bounds.from,
          to: bounds.to,
          search: search || null,
        },
      }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });

  const rows = query.data?.rows ?? [];
  const total = query.data?.total ?? null;
  const from = rows.length === 0 ? 0 : (page - 1) * MEETINGS_DEFAULT_PAGE_SIZE + 1;
  const to = rows.length === 0 ? 0 : from + rows.length - 1;
  const hasNext = total != null ? to < total : rows.length === MEETINGS_DEFAULT_PAGE_SIZE;
  const hasPrev = page > 1;

  const rangeLabel =
    rows.length === 0
      ? "0 meetings"
      : total != null
        ? `${from}–${to} of ${total}`
        : `${from}–${to}`;

  const filtersActive = hasMeetingsFilters(urlSearch);

  const emptyState = (() => {
    if (filtersActive && (search || meetingType || mode || assignee)) {
      return {
        title: "No meetings match your filters",
        description: "Try a different search term, or clear the filters to see everything.",
      };
    }
    if (status === "Completed")
      return { title: "No completed meetings", description: "Completed meetings appear here." };
    if (status === "Cancelled")
      return { title: "No cancelled meetings", description: "Cancelled meetings appear here." };
    if (status === "all")
      return { title: "No meetings yet", description: "Meetings are scheduled from a lead." };
    if (dateWindow === "all")
      return {
        title: "No scheduled meetings",
        description: "Schedule a meeting from a lead to see it here.",
      };
    return {
      title: "No upcoming meetings",
      description: "Nothing is scheduled in this date window. Try All scheduled.",
    };
  })();

  const invalidateAfterAction = (meetingId: string, leadId?: string) => {
    void queryClient.invalidateQueries({ queryKey: ["meetings"] });
    void queryClient.invalidateQueries({ queryKey: ["meeting", meetingId] });
    void queryClient.invalidateQueries({
      queryKey: leadId ? ["lead-meetings", leadId] : ["lead-meetings"],
    });
    void queryClient.invalidateQueries({
      queryKey: leadId ? ["lead-activity", leadId] : ["lead-activity"],
    });
    // Dashboard KPI + upcoming-meetings panel must reflect the change.
    void queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
  };

  const openMeeting = rows.find((r) => r.id === openMeetingId) ?? null;

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Operations"
          title="Meetings"
          description="View and manage meetings across your accessible leads."
          breadcrumbs={
            <Breadcrumbs
              items={[{ label: "Home", href: "/" }, { label: "Operations" }, { label: "Meetings" }]}
            />
          }
          actions={
            <span className="text-xs text-muted-foreground" aria-live="polite">
              {rangeLabel}
            </span>
          }
        />

        <SectionCard
          title={status === "all" ? "All meetings" : MEETING_STATUS_LABELS[status]}
          description="Filtering, search and pagination run server-side under Supabase RLS."
        >
          <FilterBar className="mb-4">
            <input
              type="search"
              aria-label="Search meetings"
              placeholder="Search purpose, lead or business…"
              value={searchInput}
              maxLength={100}
              onChange={(e) => setSearchInput(e.target.value.slice(0, 100))}
              className="h-10 min-w-0 flex-1 rounded-full border border-border bg-surface px-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-md"
            />
            <select
              aria-label="Filter by status"
              value={status}
              onChange={(e) =>
                patch({
                  status: e.target.value === "all" ? "all" : (e.target.value as MeetingStatus),
                })
              }
              className={SELECT_CLASS}
            >
              {MEETING_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {MEETING_STATUS_LABELS[s]}
                </option>
              ))}
              <option value="all">All statuses</option>
            </select>
            {showWindow ? (
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                Date window
                <select
                  aria-label="Date window"
                  value={dateWindow}
                  onChange={(e) => patch({ window: e.target.value as MeetingWindow })}
                  className={SELECT_CLASS}
                >
                  {MEETING_WINDOWS.map((w) => (
                    <option key={w} value={w}>
                      {MEETING_WINDOW_LABELS[w]}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <select
              aria-label="Filter by meeting type"
              value={meetingType ?? ""}
              onChange={(e) =>
                patch({ type: (e.target.value || undefined) as MeetingType | undefined })
              }
              className={SELECT_CLASS}
            >
              <option value="">All types</option>
              {MEETING_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by mode"
              value={mode ?? ""}
              onChange={(e) =>
                patch({ mode: (e.target.value || undefined) as MeetingMode | undefined })
              }
              className={SELECT_CLASS}
            >
              <option value="">All modes</option>
              {MEETING_MODES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            {canAssignOthers ? (
              <select
                aria-label="Filter by assigned person"
                value={assignee ?? ""}
                onChange={(e) => patch({ assignee: e.target.value || undefined })}
                className={SELECT_CLASS}
              >
                <option value="">Anyone assigned</option>
                {(assigneesQuery.data ?? []).map((u) => (
                  <option key={u.user_id} value={u.user_id}>
                    {u.full_name ?? u.email}
                  </option>
                ))}
              </select>
            ) : null}
            {filtersActive ? (
              <Button variant="ghost" size="sm" className="rounded-full" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : null}
          </FilterBar>

          {query.isError ? (
            <ErrorState
              title="Couldn't load meetings"
              description="We couldn't load meetings right now. Please try again."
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
              icon={CalendarDays}
              title={emptyState.title}
              description={emptyState.description}
              action={
                filtersActive ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-full"
                    onClick={clearFilters}
                  >
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block">
                <DataTableShell
                  caption="Meetings"
                  columns={["When", "Lead", "Type", "Mode", "Assigned", "Status", ""]}
                >
                  {rows.map((m) => (
                    <tr key={m.id} className="border-b border-border last:border-b-0">
                      <td className="whitespace-nowrap px-3 py-3 text-sm text-foreground">
                        {formatMeetingDateTime(m.scheduled_start)}
                      </td>
                      <td className="px-3 py-3 text-sm">
                        <div className="min-w-0">
                          <span
                            className="block truncate text-foreground"
                            title={m.lead_name ?? undefined}
                          >
                            {m.lead_name || "—"}
                          </span>
                          {m.lead_business_name ? (
                            <span
                              className="block truncate text-xs text-muted-foreground"
                              title={m.lead_business_name}
                            >
                              {m.lead_business_name}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-sm text-muted-foreground">
                        {m.meeting_type}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-sm text-muted-foreground">
                        {m.mode}
                      </td>
                      <td className="px-3 py-3 text-sm text-muted-foreground">
                        {m.assigned_full_name || "Unassigned"}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge tone={meetingStatusTone(m.status)}>{m.status}</StatusBadge>
                          {isPastScheduled(m) ? (
                            <StatusBadge tone="warning">Past</StatusBadge>
                          ) : null}
                          {m.has_client_issue ? (
                            <StatusBadge tone="warning">Issue</StatusBadge>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <MeetingActions meeting={m} onView={() => setOpenMeetingId(m.id)} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </DataTableShell>
              </div>

              {/* Mobile cards */}
              <ul className="flex flex-col gap-3 md:hidden">
                {rows.map((m) => (
                  <li
                    key={m.id}
                    className="min-w-0 rounded-2xl border border-border bg-surface p-4"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-medium text-foreground">
                        {formatMeetingDateTime(m.scheduled_start)}
                      </span>
                      <StatusBadge tone={meetingStatusTone(m.status)}>{m.status}</StatusBadge>
                      {isPastScheduled(m) ? (
                        <StatusBadge tone="warning">Past scheduled</StatusBadge>
                      ) : null}
                      {m.has_client_issue ? (
                        <StatusBadge tone="warning">Client issue</StatusBadge>
                      ) : null}
                    </div>
                    <p className="mt-1 break-words text-sm text-foreground">{m.title}</p>
                    <p className="mt-1 break-words text-xs text-muted-foreground">
                      {m.lead_name || "—"}
                      {m.lead_business_name ? ` · ${m.lead_business_name}` : ""}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {m.meeting_type} · {m.mode} · {m.assigned_full_name || "Unassigned"}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <MeetingActions meeting={m} onView={() => setOpenMeetingId(m.id)} />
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

      {openMeetingId ? (
        <MeetingDetailsDialog
          meetingId={openMeetingId}
          onClose={() => setOpenMeetingId(null)}
          onChanged={() => invalidateAfterAction(openMeetingId, openMeeting?.lead_id)}
        />
      ) : null}
    </AppShell>
  );
}

/** Row actions. Kept as sibling controls so no interactive element is nested. */
function MeetingActions({ meeting, onView }: { meeting: MeetingSummary; onView: () => void }) {
  return (
    <>
      <button
        type="button"
        onClick={onView}
        aria-label={`View meeting ${meeting.title}`}
        className="inline-flex h-8 items-center rounded-full border border-border bg-surface-2 px-2.5 text-xs font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        View
      </button>
      <Link
        to="/admin/leads/$leadId"
        params={{ leadId: meeting.lead_id }}
        aria-label={`View lead for meeting ${meeting.title}`}
        className="inline-flex h-8 items-center rounded-full border border-border bg-surface-2 px-2.5 text-xs font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Lead
      </Link>
    </>
  );
}
