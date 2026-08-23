import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CalendarDays,
  Inbox,
  RefreshCw,
} from "lucide-react";
import { formatMeetingDateTime } from "@/components/admin/MeetingDetailsDialog";

const BAR_FILL = "#f5f5f4";
const BAR_ACTIVE_FILL = "#ffffff";
const AXIS_TICK = "#a8a29e";
const AXIS_LINE = "#404040";
const GRID_LINE = "#292524";

type LeadVolumeBucket = {
  key: string;
  label: string;
  count: number;
  startAt?: string;
  endAt?: string;
};

function LeadVolumeTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: LeadVolumeBucket }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const bucket = payload[0]?.payload;
  if (!bucket) return null;
  return (
    <div
      className="rounded-md border shadow-lg"
      style={{
        background: "#171717",
        borderColor: "#404040",
        padding: "8px 10px",
        minWidth: 96,
      }}
    >
      <div style={{ color: "#fafafa", fontSize: 12, fontWeight: 600 }}>{bucket.label}</div>
      <div style={{ color: "#d6d3d1", fontSize: 11, marginTop: 2 }}>
        {bucket.count} {bucket.count === 1 ? "lead" : "leads"}
      </div>
    </div>
  );
}

import { AppShell } from "@/components/admin/AppShell";
import {
  Breadcrumbs,
  EmptyState,
  ErrorState,
  PageHeader,
  SectionCard,
  SkeletonRows,
  StatusBadge,
  type StatusTone,
} from "@/components/admin/primitives";
import {
  leadPriorityTone as priorityTone,
  leadStatusTone as statusTone,
} from "@/lib/lead-status-tone";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RequireAuth, useAuth } from "@/lib/auth";
import { isTaskOverdue } from "@/lib/task-overdue";
import { istDayKeyFromIso, istInclusiveEndDayKey } from "@/lib/lead-date-filter";
import { LEAD_SCOPE_VOLUME } from "@/lib/lead-status";

import {
  getDashboardSummary,
  getLeadVolume,
  type DashboardSummaryResult,
  type LeadVolumeRange,
  type LeadVolumeResult,
} from "@/lib/dashboard.functions";

export const Route = createFileRoute("/dashboard")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Dashboard · Wayvolve Admin" },
      { name: "description", content: "Wayvolve internal operations overview." },
      { property: "og:title", content: "Wayvolve Admin — Dashboard" },
      { property: "og:description", content: "Wayvolve internal operations overview." },
    ],
  }),
  component: DashboardRoute,
});

function DashboardRoute() {
  return (
    <RequireAuth permission="dashboard.view">
      <DashboardContent />
    </RequireAuth>
  );
}

/* --------------------------------- helpers --------------------------------- */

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
function formatRelative(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const diffSec = Math.round((Date.now() - then) / 1000);
  const abs = Math.abs(diffSec);
  const sign = diffSec >= 0 ? "" : "in ";
  const suffix = diffSec >= 0 ? " ago" : "";
  if (abs < 60) return `${sign}${abs}s${suffix}`;
  if (abs < 3600) return `${sign}${Math.round(abs / 60)}m${suffix}`;
  if (abs < 86_400) return `${sign}${Math.round(abs / 3600)}h${suffix}`;
  if (abs < 604_800) return `${sign}${Math.round(abs / 86_400)}d${suffix}`;
  return new Date(iso).toLocaleDateString();
}

const RANGE_LABELS: Record<LeadVolumeRange, string> = {
  daily_7: "Daily — Last 7 days",
  daily_15: "Daily — Last 15 days",
  daily_30: "Daily — Last 30 days",
  weekly_1m: "Weekly — Last 1 month",
  weekly_2m: "Weekly — Last 2 months",
  weekly_3m: "Weekly — Last 3 months",
  weekly_4m: "Weekly — Last 4 months",
  weekly_5m: "Weekly — Last 5 months",
  weekly_6m: "Weekly — Last 6 months",
  monthly_1m: "Monthly — Last 1 month",
  monthly_2m: "Monthly — Last 2 months",
  monthly_3m: "Monthly — Last 3 months",
  monthly_4m: "Monthly — Last 4 months",
  monthly_5m: "Monthly — Last 5 months",
  monthly_6m: "Monthly — Last 6 months",
};

/* -------------------------------- main view -------------------------------- */
function DashboardContent() {
  const { me } = useAuth();
  const userId = me?.userId ?? "anonymous";

  const summaryQuery = useQuery<DashboardSummaryResult>({
    queryKey: ["admin-dashboard", userId],
    queryFn: () => getDashboardSummary(),
    staleTime: 30_000,
  });

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Overview"
          title="Dashboard"
          description={
            me?.fullName
              ? `Welcome back, ${me.fullName}.`
              : "Operational snapshot of your visible leads and tasks."
          }
          breadcrumbs={
            <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Dashboard" }]} />
          }
        />

        {summaryQuery.isLoading ? (
          <DashboardSkeleton />
        ) : summaryQuery.isError ? (
          <ErrorState
            title="Couldn't load dashboard data"
            description="Please retry. If the problem persists, contact an administrator."
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => summaryQuery.refetch()}
                className="gap-1.5"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                Retry
              </Button>
            }
          />
        ) : summaryQuery.data && summaryQuery.data.permitted === false ? (
          <EmptyState
            title="No dashboard data"
            description="No operational dashboard data is available for your role."
          />
        ) : summaryQuery.data ? (
          <DashboardBody userId={userId} data={summaryQuery.data} />
        ) : null}
      </div>
    </AppShell>
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-24 w-full rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-72 w-full rounded-2xl" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SkeletonRows rows={5} />
        <SkeletonRows rows={5} />
      </div>
    </div>
  );
}

/* --------------------------------- body --------------------------------- */
function DashboardBody({
  userId,
  data,
}: {
  userId: string;
  data: Extract<DashboardSummaryResult, { permitted: true }>;
}) {
  return (
    <div className="flex flex-col gap-6">
      <MetricGrid metrics={data.metrics} />
      <LeadVolumeCard userId={userId} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <RecentLeadsCard leads={data.recentLeads} />
        <PendingTasksCard tasks={data.pendingTasks} />
      </div>
      <UpcomingMeetingsCard meetings={data.upcomingMeetings} />
    </div>
  );
}

/* ---------------------------- upcoming meetings ---------------------------- */
function UpcomingMeetingsCard({
  meetings,
}: {
  meetings: Extract<DashboardSummaryResult, { permitted: true }>["upcomingMeetings"];
}) {
  return (
    <div className="min-w-0">
      <SectionCard
        title="Upcoming meetings"
        description="Your next scheduled meetings."
        actions={
          <Link
            to="/admin/meetings"
            search={{ status: "Scheduled", window: "upcoming" }}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 text-xs font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            View all meetings
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        }
      >
        {meetings.length === 0 ? (
          <EmptyState icon={CalendarDays} title="No upcoming meetings." />
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {meetings.map((m) => (
              <li
                key={m.id}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-foreground">
                    {formatMeetingDateTime(m.scheduled_start)}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-muted-foreground">
                    {m.lead_name || "Unnamed lead"}
                    {m.business_name ? (
                      <>
                        <span className="mx-1.5" aria-hidden>
                          ·
                        </span>
                        {m.business_name}
                      </>
                    ) : null}
                    <span className="mx-1.5" aria-hidden>
                      ·
                    </span>
                    {m.meeting_type}
                    <span className="mx-1.5" aria-hidden>
                      ·
                    </span>
                    {m.mode}
                  </div>
                </div>
                <Link
                  to="/admin/meetings"
                  search={{ status: "Scheduled", window: "upcoming", meeting: m.id }}
                  aria-label={`View meeting with ${m.lead_name || "lead"} on ${formatMeetingDateTime(m.scheduled_start)}`}
                  className="inline-flex h-8 shrink-0 items-center self-start rounded-full border border-border bg-surface-2 px-3 text-xs font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:self-auto"
                >
                  View meeting
                </Link>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}

/* -------------------------------- metrics -------------------------------- */
const METRIC_CARD_CLASS =
  "rounded-2xl border border-border bg-surface p-5 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function MetricCardBody({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <>
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
      <div className="mt-2 text-3xl font-semibold text-foreground">{value.toLocaleString()}</div>
      {hint ? <div className="mt-1 text-xs text-muted-foreground">{hint}</div> : null}
    </>
  );
}

function MetricGrid({
  metrics,
}: {
  metrics: Extract<DashboardSummaryResult, { permitted: true }>["metrics"];
}) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Link
        to="/admin/leads"
        search={{ status: "all", duplicates: "unique" }}
        className={`${METRIC_CARD_CLASS} block transition-colors hover:bg-surface-2/40`}
      >
        <MetricCardBody
          label="Unique leads"
          value={metrics.uniqueLeads}
          hint="Visible leads excluding confirmed duplicates."
        />
      </Link>
      <Link
        to="/admin/leads"
        search={{ status: "active", duplicates: "unique" }}
        className={`${METRIC_CARD_CLASS} block transition-colors hover:bg-surface-2/40`}
      >
        <MetricCardBody
          label="Pipeline leads"
          value={metrics.pipelineLeads}
          hint="Unique leads excluding Disqualified, Spam & Archived."
        />
      </Link>
      <Link
        to="/admin/leads"
        search={{ pipeline: "active", duplicates: "unique" }}
        className={`${METRIC_CARD_CLASS} block transition-colors hover:bg-surface-2/40`}
      >
        <MetricCardBody
          label="Active leads"
          value={metrics.activeLeads}
          hint="Contacted · Qualified · Meeting Booked · Proposal Sent"
        />
      </Link>
      <Link
        to="/admin/leads"
        search={{ status: "New", duplicates: "unique" }}
        className={`${METRIC_CARD_CLASS} block transition-colors hover:bg-surface-2/40`}
      >
        <MetricCardBody label="New leads" value={metrics.newLeads} hint="Status: New" />
      </Link>

      <Link
        to="/admin/meetings"
        search={{ status: "Scheduled", window: "upcoming" }}
        className={`${METRIC_CARD_CLASS} block transition-colors hover:bg-surface-2/40`}
      >
        <MetricCardBody
          label="Upcoming meetings"
          value={metrics.upcomingMeetings}
          hint="Future scheduled meetings visible to you."
        />
      </Link>

      <Link
        to="/admin/follow-up-tasks"
        search={{ view: "overdue" }}
        className={`${METRIC_CARD_CLASS} block transition-colors hover:bg-surface-2/40`}
      >
        <MetricCardBody
          label="Overdue follow-up tasks"
          value={metrics.overdueTasks}
          hint="Past due date"
        />
      </Link>
    </div>
  );
}

/* -------------------------------- chart -------------------------------- */
const DAILY_RANGES: LeadVolumeRange[] = ["daily_7", "daily_15", "daily_30"];
const WEEKLY_RANGES: LeadVolumeRange[] = [
  "weekly_1m",
  "weekly_2m",
  "weekly_3m",
  "weekly_4m",
  "weekly_5m",
  "weekly_6m",
];
const MONTHLY_RANGES: LeadVolumeRange[] = [
  "monthly_1m",
  "monthly_2m",
  "monthly_3m",
  "monthly_4m",
  "monthly_5m",
  "monthly_6m",
];

function LeadVolumeCard({ userId }: { userId: string }) {
  const [range, setRange] = useState<LeadVolumeRange>("daily_7");
  const query = useQuery<LeadVolumeResult>({
    queryKey: ["dashboard-lead-volume", userId, range],
    queryFn: () => getLeadVolume({ data: { range } }),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

  const buckets = useMemo(
    () => (query.data && query.data.permitted ? query.data.buckets : []),
    [query.data],
  );
  const total = useMemo(() => buckets.reduce((s, b) => s + b.count, 0), [buckets]);
  const isPermissionDenied = query.data && query.data.permitted === false;

  const navigate = useNavigate();
  /** Open the Leads list filtered to exactly the leads this bar counted. */
  const drillDown = (bucket: LeadVolumeBucket | undefined) => {
    if (!bucket?.startAt) return;
    const fromDay = istDayKeyFromIso(bucket.startAt);
    const toDay = istInclusiveEndDayKey(bucket.endAt ?? bucket.startAt);
    const single = fromDay === toDay;
    void navigate({
      to: "/admin/leads",
      search: {
        status: LEAD_SCOPE_VOLUME,
        duplicates: "unique",
        dmode: single ? "single" : "range",
        dfrom: fromDay,
        ...(single ? {} : { dto: toDay }),
      },
    });
  };

  // Reduce X-axis tick density for wide daily ranges.
  const tickInterval = range === "daily_30" ? 3 : range === "daily_15" ? 1 : 0;
  const isWeekly = range.startsWith("weekly_");
  const isMonthly = range.startsWith("monthly_");

  // Per-bucket horizontal space by range family.
  const pxPerBucket = isWeekly
    ? range === "weekly_4m" || range === "weekly_5m" || range === "weekly_6m"
      ? 110
      : 96
    : isMonthly
      ? 80
      : range === "daily_30"
        ? 40
        : range === "daily_15"
          ? 44
          : 48;

  // Horizontal-scroll min width when there are many bars.
  const minWidthPx = Math.max(320, buckets.length * pxPerBucket);

  // For weekly ranges show every label horizontally; other ranges keep prior behaviour.
  const xAxisInterval: number = isWeekly ? 0 : tickInterval;
  const xAxisHeight = isWeekly ? 48 : 30;
  const xAxisTickMargin = isWeekly ? 10 : 6;

  // Scroll the internal container to the far right when the latest weekly buckets should be visible.
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const shouldPinRight =
    isWeekly && (range === "weekly_4m" || range === "weekly_5m" || range === "weekly_6m");
  useEffect(() => {
    if (!shouldPinRight) return;
    const el = scrollRef.current;
    if (!el) return;
    // Non-animated jump to the far right after render.
    el.scrollLeft = el.scrollWidth;
  }, [shouldPinRight, range, buckets.length]);

  return (
    <SectionCard
      title="Lead Volume"
      description="New leads received over the selected period."
      actions={
        <div className="w-full sm:w-64">
          <label htmlFor="lead-volume-range" className="sr-only">
            Chart date range
          </label>
          <Select value={range} onValueChange={(v) => setRange(v as LeadVolumeRange)}>
            <SelectTrigger id="lead-volume-range" className="h-9 rounded-full text-xs">
              <SelectValue placeholder="Select range" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>Daily</SelectLabel>
                {DAILY_RANGES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {RANGE_LABELS[r]}
                  </SelectItem>
                ))}
              </SelectGroup>
              <SelectGroup>
                <SelectLabel>Weekly</SelectLabel>
                {WEEKLY_RANGES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {RANGE_LABELS[r]}
                  </SelectItem>
                ))}
              </SelectGroup>
              <SelectGroup>
                <SelectLabel>Monthly</SelectLabel>
                {MONTHLY_RANGES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {RANGE_LABELS[r]}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      }
    >
      {isPermissionDenied ? (
        <EmptyState
          title="No dashboard data"
          description="No operational dashboard data is available for your role."
        />
      ) : query.isLoading && !query.data ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : query.isError ? (
        <ErrorState
          title="Couldn't load chart"
          description="Please retry."
          action={
            <Button variant="outline" size="sm" onClick={() => query.refetch()} className="gap-1.5">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden />
              Retry
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-3">
          <style>{`.lead-volume-scroll{scrollbar-width:thin;scrollbar-color:#525252 transparent}.lead-volume-scroll::-webkit-scrollbar{height:6px}.lead-volume-scroll::-webkit-scrollbar-track{background:transparent}.lead-volume-scroll::-webkit-scrollbar-thumb{background:#525252;border-radius:9999px}.lead-volume-scroll::-webkit-scrollbar-thumb:hover{background:#737373}`}</style>
          <div
            ref={scrollRef}
            className="lead-volume-scroll overflow-x-auto pb-2"
            role="group"
            aria-label={`Lead volume: ${RANGE_LABELS[range]}`}
          >
            <div style={{ minWidth: minWidthPx }} className={isWeekly ? "h-72" : "h-64"}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={buckets} margin={{ top: 24, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID_LINE} vertical={false} />
                  <XAxis
                    dataKey="label"
                    interval={xAxisInterval}
                    height={xAxisHeight}
                    tickMargin={xAxisTickMargin}
                    tick={{ fill: AXIS_TICK, fontSize: 11 }}
                    tickLine={{ stroke: AXIS_LINE }}
                    axisLine={{ stroke: AXIS_LINE }}
                  />

                  <YAxis
                    allowDecimals={false}
                    domain={[0, "auto"]}
                    tick={{ fill: AXIS_TICK, fontSize: 11 }}
                    tickLine={{ stroke: AXIS_LINE }}
                    axisLine={{ stroke: AXIS_LINE }}
                    width={32}
                  />
                  <Tooltip
                    cursor={false}
                    content={<LeadVolumeTooltip />}
                    isAnimationActive={false}
                    wrapperStyle={{ outline: "none" }}
                  />
                  <Bar
                    dataKey="count"
                    fill={BAR_FILL}
                    activeBar={{ fill: BAR_ACTIVE_FILL }}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                    cursor="pointer"
                    onClick={(entry: unknown) => drillDown(entry as LeadVolumeBucket)}
                  >
                    <LabelList
                      dataKey="count"
                      position="top"
                      fill="#fafafa"
                      fontSize={11}
                      formatter={(value: number) => (value > 0 ? String(value) : "")}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <ul className="sr-only">
            {buckets.map((b) => (
              <li key={b.key}>
                {b.label}: {b.count} lead{b.count === 1 ? "" : "s"}
              </li>
            ))}
          </ul>
          {total === 0 ? (
            <p className="text-center text-xs text-muted-foreground">
              No leads were received during this period.
            </p>
          ) : null}
        </div>
      )}
    </SectionCard>
  );
}

/* -------------------------- recent leads / tasks -------------------------- */
function RecentLeadsCard({
  leads,
}: {
  leads: Extract<DashboardSummaryResult, { permitted: true }>["recentLeads"];
}) {
  return (
    <SectionCard
      title="Recent leads"
      description="Five newest visible leads."
      actions={
        <Link
          to="/admin/leads"
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 text-xs font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          View all
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      }
    >
      {leads.length === 0 ? (
        <EmptyState icon={Inbox} title="No leads available." />
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {leads.map((lead) => (
            <li key={lead.id}>
              <Link
                to="/admin/leads/$leadId"
                params={{ leadId: lead.id }}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 hover:bg-surface-2/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-foreground">
                    {lead.name || lead.email || "Unnamed lead"}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-muted-foreground">
                    {lead.company ?? "—"}
                    <span className="mx-1.5" aria-hidden>
                      ·
                    </span>
                    <span title={formatExact(lead.created_at)}>
                      {formatRelative(lead.created_at)}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <StatusBadge tone={statusTone(lead.status)}>{lead.status}</StatusBadge>
                  <StatusBadge tone={priorityTone(lead.priority)}>{lead.priority}</StatusBadge>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

function taskState(due: string | null): {
  label: "Overdue" | "Upcoming" | "No due date";
  tone: StatusTone;
} {
  if (!due) return { label: "No due date", tone: "neutral" };
  return isTaskOverdue({ due_at: due })
    ? { label: "Overdue", tone: "destructive" }
    : { label: "Upcoming", tone: "info" };
}

function PendingTasksCard({
  tasks,
}: {
  tasks: Extract<DashboardSummaryResult, { permitted: true }>["pendingTasks"];
}) {
  const visible = tasks;
  return (
    <div className="min-w-0">
      <SectionCard
        title="Follow-up tasks"
        description="Most urgent pending follow-ups."
        actions={
          <Link
            to="/admin/follow-up-tasks"
            search={{ view: "pending" }}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 text-xs font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            View all tasks
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        }
      >
        {visible.length === 0 ? (
          <EmptyState icon={CalendarClock} title="No pending follow-up tasks." />
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {visible.map((task) => {
              const state = taskState(task.due_at);
              return (
                <li key={task.id}>
                  <Link
                    to="/admin/leads/$leadId"
                    params={{ leadId: task.lead_id }}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 hover:bg-surface-2/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-foreground">
                        {task.title}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-muted-foreground">
                        {task.lead_name ?? "Unavailable lead"}
                        <span className="mx-1.5" aria-hidden>
                          ·
                        </span>
                        {task.due_at ? (
                          <span title={formatExact(task.due_at)}>{formatExact(task.due_at)}</span>
                        ) : (
                          <span>No due date</span>
                        )}
                      </div>
                    </div>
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
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
