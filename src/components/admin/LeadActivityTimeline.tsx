import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowRightLeft,
  CalendarCheck,
  CalendarClock,
  CalendarPlus,
  CalendarX,
  CheckCircle2,
  ClipboardList,
  Flag,
  Copy,
  Globe2,
  MessageSquare,
  MessageSquarePlus,
  MessageSquareX,
  PencilLine,
  RefreshCw,
  RotateCcw,
  Trash2,
  UserMinus,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";

import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, SectionCard } from "@/components/admin/primitives";
import {
  listLeadActivity,
  type ActivityMetadata,
  type LeadActivityPage,
  type LeadActivityRecord,
} from "@/lib/lead-activity.functions";

const GENERIC_ERROR_MESSAGE = "Something went wrong. Please try again.";

function metaString(metadata: ActivityMetadata, key: string): string | null {
  const v = metadata[key];
  return typeof v === "string" && v.trim().length > 0 ? v : null;
}

function actorLabel(record: LeadActivityRecord): string {
  if (record.actor_id === null) return "System";
  return record.actor_full_name ?? record.actor_email ?? "Team member";
}

function iconFor(eventType: string): LucideIcon {
  switch (eventType) {
    case "lead_submitted":
      return Globe2;
    case "duplicate_confirmed":
    case "duplicate_original_changed":
    case "duplicate_rejected":
      return Copy;
    case "lead_assigned":
      return UserPlus;
    case "lead_unassigned":
      return UserMinus;
    case "status_changed":
      return ArrowRightLeft;
    case "priority_changed":
      return Flag;
    case "note_added":
      return MessageSquarePlus;
    case "note_updated":
      return MessageSquare;
    case "note_deleted":
      return MessageSquareX;
    case "task_created":
      return ClipboardList;
    case "task_updated":
      return PencilLine;
    case "task_completed":
      return CheckCircle2;
    case "task_reopened":
      return RotateCcw;
    case "task_deleted":
      return Trash2;
    case "meeting_scheduled":
      return CalendarPlus;
    case "meeting_rescheduled":
      return CalendarClock;
    case "meeting_cancelled":
      return CalendarX;
    case "meeting_completed":
      return CalendarCheck;
    default:
      return Activity;
  }
}

function describe(record: LeadActivityRecord): string {
  const m = record.metadata;
  switch (record.event_type) {
    case "status_changed": {
      const from = metaString(m, "previous_status");
      const to = metaString(m, "new_status");
      if (from && to) return `Status changed from ${from} to ${to}`;
      if (to) return `Status changed to ${to}`;
      return record.summary;
    }
    case "priority_changed": {
      const from = metaString(m, "previous_priority");
      const to = metaString(m, "new_priority");
      if (from && to) return `Priority changed from ${from} to ${to}`;
      if (to) return `Priority changed to ${to}`;
      return record.summary;
    }
    case "lead_assigned": {
      const name = metaString(m, "new_assignee_name") ?? metaString(m, "assignee_name");
      return name ? `Lead assigned to ${name}` : "Lead assigned";
    }
    case "lead_unassigned":
      return "Lead unassigned";
    case "note_added":
      return "Note added";
    case "note_updated":
      return "Note updated";
    case "note_deleted":
      return "Note deleted";
    case "task_created": {
      const title = metaString(m, "title");
      return title ? `Task created: ${title}` : "Task created";
    }
    case "task_updated": {
      const title = metaString(m, "title");
      return title ? `Task updated: ${title}` : "Task updated";
    }
    case "task_completed": {
      const title = metaString(m, "title");
      return title ? `Task completed: ${title}` : "Task completed";
    }
    case "task_reopened": {
      const title = metaString(m, "title");
      return title ? `Task reopened: ${title}` : "Task reopened";
    }
    case "task_deleted": {
      const title = metaString(m, "title");
      return title ? `Task deleted: ${title}` : "Task deleted";
    }
    // Meeting entries use only safe trigger metadata — never purpose text,
    // client issue detail, internal notes, outcomes, reasons or links.
    case "meeting_scheduled": {
      const type = metaString(m, "meeting_type");
      const when = metaString(m, "scheduled_start");
      const label = type ? `${type} scheduled` : "Meeting scheduled";
      return when ? `${label} for ${formatExact(when)}` : label;
    }
    case "meeting_rescheduled": {
      const to = metaString(m, "new_scheduled_start") ?? metaString(m, "scheduled_start");
      const from = metaString(m, "previous_scheduled_start");
      if (from && to) return `Meeting moved from ${formatExact(from)} to ${formatExact(to)}`;
      if (to) return `Meeting moved to ${formatExact(to)}`;
      return "Meeting rescheduled";
    }
    case "meeting_cancelled": {
      const when = metaString(m, "scheduled_start");
      return when ? `Meeting on ${formatExact(when)} cancelled` : "Meeting cancelled";
    }
    case "meeting_completed": {
      const type = metaString(m, "meeting_type");
      return type ? `${type} completed` : "Meeting completed";
    }
    case "lead_submitted":
      return "Lead submitted through the website";
    case "duplicate_confirmed":
      return "Marked as a confirmed duplicate during duplicate review";
    case "duplicate_original_changed":
      return "Selected as the Original lead during duplicate review";
    case "duplicate_rejected":
      return "Marked as Not duplicate during duplicate review";

    default:
      return record.summary;
  }
}

function formatRelative(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true });
  } catch {
    return iso;
  }
}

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

export function LeadActivityTimeline({ leadId }: { leadId: string }) {
  const [offsets, setOffsets] = useState<number[]>([0]);
  const [pages, setPages] = useState<Record<number, LeadActivityPage>>({});
  const currentOffset = offsets[offsets.length - 1];

  const query = useQuery<LeadActivityPage>({
    queryKey: ["lead-activity", leadId, currentOffset],
    queryFn: () => listLeadActivity({ data: { leadId, offset: currentOffset } }),
    staleTime: 15_000,
  });

  useEffect(() => {
    if (query.data && pages[currentOffset] !== query.data) {
      setPages((prev) => ({ ...prev, [currentOffset]: query.data as LeadActivityPage }));
    }
  }, [query.data, currentOffset, pages]);

  const items = useMemo(() => {
    const seen = new Set<string>();
    const combined: LeadActivityRecord[] = [];
    for (const off of offsets) {
      const p = pages[off];
      if (!p) continue;
      for (const it of p.items) {
        if (seen.has(it.id)) continue;
        seen.add(it.id);
        combined.push(it);
      }
    }
    return combined;
  }, [offsets, pages]);

  const lastPage = pages[currentOffset];
  const nextOffset = lastPage?.nextOffset ?? null;
  const isInitialLoading = query.isPending && items.length === 0;
  const isPagingError = query.isError && items.length > 0;
  const isFullError = query.isError && items.length === 0;

  return (
    <SectionCard title="Activity" description="A history of changes on this lead.">
      {isInitialLoading ? (
        <div className="grid gap-2">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-14 animate-pulse rounded-2xl border border-border bg-surface"
            />
          ))}
        </div>
      ) : isFullError ? (
        <ErrorState
          title="Couldn't load activity"
          description={GENERIC_ERROR_MESSAGE}
          action={
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => query.refetch()}
            >
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden />
              Retry
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState title="No activity recorded yet." />
      ) : (
        <div className="grid gap-4">
          <ol className="relative grid gap-4 border-l border-border pl-6">
            {items.map((record) => {
              const Icon = iconFor(record.event_type);
              const description = describe(record);
              const actor = actorLabel(record);
              const exact = formatExact(record.created_at);
              return (
                <li key={record.id} className="relative">
                  <span
                    aria-hidden
                    className="absolute -left-[33px] top-0 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface-2 text-muted-foreground"
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <div className="grid gap-1">
                    <p className="text-sm text-foreground">{description}</p>
                    <p className="text-xs text-muted-foreground">
                      <span>{actor}</span>
                      <span aria-hidden> · </span>
                      <time dateTime={record.created_at} title={exact}>
                        {formatRelative(record.created_at)}
                      </time>
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>

          {isPagingError ? (
            <p className="text-xs text-destructive-foreground" role="status">
              Couldn&apos;t load more activity. Try again.
            </p>
          ) : null}

          {nextOffset !== null ? (
            <div>
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                disabled={query.isFetching}
                aria-busy={query.isFetching}
                onClick={() => setOffsets((prev) => [...prev, nextOffset])}
              >
                {query.isFetching ? "Loading…" : "Load more"}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </SectionCard>
  );
}
