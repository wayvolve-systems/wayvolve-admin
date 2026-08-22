import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AlertTriangle, CopyCheck, ShieldAlert, Trash2, Users } from "lucide-react";

import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { SectionCard, StatusBadge, type StatusTone } from "@/components/admin/primitives";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { leadStatusTone } from "@/lib/lead-status-tone";
import {
  duplicateMatchReasonLabel,
  duplicateReviewStateLabel,
  type DuplicateCleanupMode,
  type DuplicateReviewAction,
  type DuplicateReviewState,
} from "@/lib/duplicate-review";
import type { DuplicateGroupMember, DuplicateLeadGroup } from "@/lib/lead-duplicates.functions";

/**
 * Presentational duplicate-group card.
 *
 * Renders the connected component returned by
 * `list_duplicate_lead_groups` — never a client-side regrouping of
 * `duplicate_of` pointers. All review decisions are delegated upward and
 * executed by the transactional database RPCs; this component never writes
 * to Supabase.
 */

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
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

const REVIEW_STATE_TONE: Record<DuplicateReviewState, StatusTone> = {
  unreviewed: "warning",
  original: "success",
  confirmed_duplicate: "info",
  not_duplicate: "neutral",
};

function reviewStateLabelFor(state: DuplicateReviewState): string {
  return state === "unreviewed" ? "Needs review" : duplicateReviewStateLabel(state);
}

/** Initial Original: existing Original → RPC suggestion → earliest created. */
function initialOriginalId(group: DuplicateLeadGroup): string | null {
  const existing = group.members.find((m) => m.duplicateStatus === "original");
  if (existing) return existing.id;
  if (group.suggestedOriginalId) return group.suggestedOriginalId;
  const earliest = [...group.members].sort((a, b) =>
    (a.createdAt ?? "").localeCompare(b.createdAt ?? ""),
  )[0];
  return earliest?.id ?? null;
}

export function DuplicateGroupCard({
  group,
  pending,
  spamPending = false,
  recyclePending = false,
  onReview,
  onMarkSpam,
  onMoveToRecycleBin,
}: {
  group: DuplicateLeadGroup;
  pending: boolean;
  spamPending?: boolean;
  recyclePending?: boolean;
  onReview: (input: {
    action: DuplicateReviewAction;
    originalLeadId: string | null;
    candidateLeadIds: string[];
    memberIds: string[];
  }) => void;
  onMarkSpam?: (input: {
    scope: "selected" | "all";
    originalLeadId: string;
    leadIds: string[];
    memberIds: string[];
  }) => void;
  onMoveToRecycleBin?: (input: {
    mode: DuplicateCleanupMode;
    leadIds: string[];
    memberIds: string[];
  }) => void;
}) {
  const currentOriginalId = useMemo(
    () => group.members.find((m) => m.duplicateStatus === "original")?.id ?? null,
    [group.members],
  );
  const [selectedOriginalId, setSelectedOriginalId] = useState<string | null>(() =>
    initialOriginalId(group),
  );
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  // Spam selection is deliberately independent from the Not-duplicate state.
  const [spamCheckedIds, setSpamCheckedIds] = useState<string[]>([]);


  const memberIds = group.members.map((m) => m.id);
  const radioName = `duplicate-original-${group.groupKey}`;
  const headingId = `duplicate-group-${group.groupKey}`;

  const isChangeOriginal =
    currentOriginalId !== null &&
    selectedOriginalId !== null &&
    selectedOriginalId !== currentOriginalId;
  // Nothing left to decide: an Original already exists and no member is unreviewed.
  const confirmIsNoop =
    !isChangeOriginal && currentOriginalId !== null && group.unreviewedCount === 0;
  const confirmDisabled = pending || selectedOriginalId === null || confirmIsNoop;

  const notDuplicateIds = checkedIds.filter((id) => id !== selectedOriginalId);
  const notDuplicateDisabled = pending || notDuplicateIds.length === 0;

  const unreviewedCandidateIds = group.members
    .filter((m) => m.duplicateStatus === "unreviewed" && m.id !== selectedOriginalId)
    .map((m) => m.id);

  /**
   * Spam eligibility: confirmed duplicates that point directly at the current
   * Original and are not already Spam. The Original is never eligible.
   */
  const confirmedMembers = useMemo(
    () =>
      currentOriginalId === null
        ? []
        : group.members.filter(
            (m) =>
              m.id !== currentOriginalId &&
              m.duplicateStatus === "confirmed_duplicate" &&
              m.duplicateOf === currentOriginalId,
          ),
    [group.members, currentOriginalId],
  );
  const spamEligibleIds = confirmedMembers.filter((m) => m.status !== "Spam").map((m) => m.id);
  const showSpamControls =
    Boolean(onMarkSpam) && currentOriginalId !== null && confirmedMembers.length > 0;
  const selectedSpamIds = spamCheckedIds.filter((id) => spamEligibleIds.includes(id));
  const spamBusy = pending || spamPending || recyclePending;

  /**
   * Recycle-bin eligibility. Every member marked as an Original is excluded —
   * not only `currentOriginalId` — so malformed multi-Original groups stay safe
   * at the UI layer too. Members are always active: the grouping query already
   * excludes soft-deleted leads.
   */
  const nonOriginalMembers = useMemo(
    () => group.members.filter((m) => m.duplicateStatus !== "original"),
    [group.members],
  );
  const recycleConfirmedIds = useMemo(
    () =>
      nonOriginalMembers
        .filter((m) => m.duplicateStatus === "confirmed_duplicate" && m.duplicateOf !== null)
        .map((m) => m.id),
    [nonOriginalMembers],
  );
  const recycleSpamIds = useMemo(
    () =>
      group.members
        .filter((m) => m.status === "Spam" && m.duplicateStatus !== "original")
        .map((m) => m.id),
    [group.members],
  );
  const recycleBusy = pending || spamPending || recyclePending;


  const toggleChecked = (id: string, next: boolean) => {
    setCheckedIds((prev) => (next ? [...new Set([...prev, id])] : prev.filter((v) => v !== id)));
  };

  const toggleSpamChecked = (id: string, next: boolean) => {
    setSpamCheckedIds((prev) =>
      next ? [...new Set([...prev, id])] : prev.filter((v) => v !== id),
    );
  };

  return (
    <SectionCard
      className="min-w-0"
      title={
        <span id={headingId} className="flex items-center gap-2">
          <Users className="h-4 w-4 text-muted-foreground" aria-hidden />
          {group.memberCount} leads in this group
        </span>
      }
      description={`${group.unreviewedCount} need review · ${group.confirmedDuplicateCount} confirmed duplicate${
        group.confirmedDuplicateCount === 1 ? "" : "s"
      } · Newest submission ${formatDateTime(group.newestCreatedAt)}`}
      actions={
        <StatusBadge
          tone={
            group.reviewState === "reviewed"
              ? "success"
              : group.reviewState === "partially_reviewed"
                ? "info"
                : "warning"
          }
        >
          {group.reviewState === "reviewed"
            ? "Reviewed"
            : group.reviewState === "partially_reviewed"
              ? "Partially reviewed"
              : "Needs review"}
        </StatusBadge>
      }
    >
      {group.hasMultipleOriginals ? (
        <p
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs text-warning"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            This group has more than one lead marked as Original. Choose a single Original and
            confirm the group to resolve it.
          </span>
        </p>
      ) : null}

      <fieldset disabled={spamBusy} className="min-w-0">
        <legend className="sr-only">Choose the Original lead for this duplicate group</legend>
        <div role="radiogroup" aria-labelledby={headingId} className="flex flex-col gap-3">
          {group.members.map((member) => (
            <DuplicateMemberRow
              key={member.id}
              member={member}
              radioName={radioName}
              isCurrentOriginal={member.id === currentOriginalId}
              isSuggestedOriginal={
                member.isSuggestedOriginal || member.id === group.suggestedOriginalId
              }
              isSelectedOriginal={member.id === selectedOriginalId}
              checked={checkedIds.includes(member.id)}
              onSelectOriginal={() => setSelectedOriginalId(member.id)}
              onToggleChecked={(next) => toggleChecked(member.id, next)}
              showSpamSelection={showSpamControls}
              spamEligible={spamEligibleIds.includes(member.id)}
              spamChecked={spamCheckedIds.includes(member.id)}
              onToggleSpamChecked={(next) => toggleSpamChecked(member.id, next)}
            />
          ))}
        </div>
      </fieldset>

      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <ConfirmDialog
          trigger={
            <Button size="sm" className="rounded-full" disabled={confirmDisabled}>
              <CopyCheck className="mr-2 h-4 w-4" aria-hidden />
              {isChangeOriginal ? "Change Original" : "Confirm group"}
            </Button>
          }
          title={isChangeOriginal ? "Change the Original lead?" : "Confirm this duplicate group?"}
          description={
            isChangeOriginal
              ? "All confirmed duplicates in this group will be re-linked directly to the new Original in a single transaction. No duplicate-to-duplicate chains are created, and no records are deleted or merged."
              : "The selected lead stays as the Original. Every other member of this group is recorded as a confirmed duplicate of it. All records remain stored — nothing is merged or deleted. Confirmed duplicates will only be excluded from real lead counts in a later stage."
          }
          confirmLabel={isChangeOriginal ? "Change Original" : "Confirm group"}
          onConfirm={() =>
            onReview({
              action: isChangeOriginal ? "change_original" : "confirm_duplicates",
              originalLeadId: selectedOriginalId,
              candidateLeadIds: [],
              memberIds,
            })
          }
        />

        <ConfirmDialog
          trigger={
            <Button
              size="sm"
              variant="outline"
              className="rounded-full"
              disabled={notDuplicateDisabled}
            >
              Mark selected as Not duplicate
            </Button>
          }
          title="Mark the selected leads as Not duplicate?"
          description="The selected records are removed from this duplicate relationship and remain normal lead records. Nothing is deleted, merged or changed on the lead itself."
          confirmLabel="Mark as Not duplicate"
          onConfirm={() =>
            onReview({
              action: "mark_not_duplicate",
              originalLeadId: null,
              candidateLeadIds: notDuplicateIds,
              memberIds,
            })
          }
        />

        <Button
          size="sm"
          variant="ghost"
          className="rounded-full"
          disabled={pending || unreviewedCandidateIds.length === 0}
          onClick={() => setCheckedIds(unreviewedCandidateIds)}
        >
          Select unreviewed candidates
        </Button>

        {checkedIds.length > 0 ? (
          <Button
            size="sm"
            variant="ghost"
            className="rounded-full"
            disabled={pending}
            onClick={() => setCheckedIds([])}
          >
            Clear selection
          </Button>
        ) : null}

        <span className="text-xs text-muted-foreground" aria-live="polite">
          {notDuplicateIds.length} selected
        </span>
      </div>

      {showSpamControls && onMarkSpam && currentOriginalId ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
          <ConfirmDialog
            trigger={
              <Button
                size="sm"
                variant="outline"
                className="rounded-full"
                disabled={spamBusy || selectedSpamIds.length === 0}
              >
                <ShieldAlert className="mr-2 h-4 w-4" aria-hidden />
                Mark selected as Spam
              </Button>
            }
            title={`Mark ${selectedSpamIds.length} confirmed duplicate lead${
              selectedSpamIds.length === 1 ? "" : "s"
            } as Spam?`}
            description="The selected records stay stored and their duplicate relationship stays intact. Only their lead status becomes Spam. The Original lead is not changed, and nothing is deleted or merged."
            confirmLabel="Mark as Spam"
            onConfirm={() =>
              onMarkSpam({
                scope: "selected",
                originalLeadId: currentOriginalId,
                leadIds: selectedSpamIds,
                memberIds,
              })
            }
          />

          <ConfirmDialog
            trigger={
              <Button
                size="sm"
                variant="outline"
                className="rounded-full"
                disabled={spamBusy || spamEligibleIds.length === 0}
              >
                Mark all confirmed duplicates as Spam
              </Button>
            }
            title={`Mark all ${spamEligibleIds.length} confirmed duplicate lead${
              spamEligibleIds.length === 1 ? "" : "s"
            } as Spam?`}
            description="Every confirmed duplicate under this Original will have its lead status set to Spam. The Original, Not-duplicate leads, unreviewed candidates and records already marked Spam are excluded. All records stay stored and their duplicate relationships stay intact — nothing is deleted or merged."
            confirmLabel="Mark all as Spam"
            onConfirm={() =>
              onMarkSpam({
                scope: "all",
                originalLeadId: currentOriginalId,
                leadIds: spamEligibleIds,
                memberIds,
              })
            }
          />

          {spamCheckedIds.length > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              className="rounded-full"
              disabled={spamBusy}
              onClick={() => setSpamCheckedIds([])}
            >
              Clear Spam selection
            </Button>
          ) : null}

          <span className="text-xs text-muted-foreground" aria-live="polite">
            {selectedSpamIds.length} selected for Spam · {spamEligibleIds.length} eligible
          </span>
        </div>
      ) : null}

      {onMoveToRecycleBin ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
          <ConfirmDialog
            trigger={
              <Button
                size="sm"
                variant="outline"
                className="rounded-full"
                disabled={recycleBusy || recycleConfirmedIds.length === 0}
              >
                <Trash2 className="mr-2 h-4 w-4" aria-hidden />
                Move confirmed duplicates to Recycle Bin ({recycleConfirmedIds.length})
              </Button>
            }
            title={`Move ${recycleConfirmedIds.length} confirmed duplicate${
              recycleConfirmedIds.length === 1 ? "" : "s"
            } to the Recycle Bin?`}
            description="The Original Lead will not be moved. These leads will be permanently deleted after 30 days unless restored."
            confirmLabel="Move to Recycle Bin"
            destructive
            onConfirm={() =>
              onMoveToRecycleBin({
                mode: "confirmed_duplicates",
                leadIds: recycleConfirmedIds,
                memberIds,
              })
            }
          />

          <ConfirmDialog
            trigger={
              <Button
                size="sm"
                variant="outline"
                className="rounded-full"
                disabled={recycleBusy || recycleSpamIds.length === 0}
              >
                <Trash2 className="mr-2 h-4 w-4" aria-hidden />
                Move spam to Recycle Bin ({recycleSpamIds.length})
              </Button>
            }
            title={`Move ${recycleSpamIds.length} Spam lead${
              recycleSpamIds.length === 1 ? "" : "s"
            } to the Recycle Bin?`}
            description="The Original Lead will not be moved. These leads will be permanently deleted after 30 days unless restored."
            confirmLabel="Move to Recycle Bin"
            destructive
            onConfirm={() =>
              onMoveToRecycleBin({ mode: "spam", leadIds: recycleSpamIds, memberIds })
            }
          />
        </div>
      ) : null}

    </SectionCard>
  );
}

function DuplicateMemberRow({
  member,
  radioName,
  isCurrentOriginal,
  isSuggestedOriginal,
  isSelectedOriginal,
  checked,
  onSelectOriginal,
  onToggleChecked,
  showSpamSelection,
  spamEligible,
  spamChecked,
  onToggleSpamChecked,
}: {
  member: DuplicateGroupMember;
  radioName: string;
  isCurrentOriginal: boolean;
  isSuggestedOriginal: boolean;
  isSelectedOriginal: boolean;
  checked: boolean;
  onSelectOriginal: () => void;
  onToggleChecked: (next: boolean) => void;
  showSpamSelection: boolean;
  spamEligible: boolean;
  spamChecked: boolean;
  onToggleSpamChecked: (next: boolean) => void;
}) {
  const radioId = `${radioName}-radio-${member.id}`;
  const checkboxId = `${radioName}-check-${member.id}`;
  const spamCheckboxId = `${radioName}-spam-${member.id}`;
  const isAlreadySpam = member.status === "Spam";

  const displayName = member.name || "Unnamed lead";

  return (
    <div className="min-w-0 rounded-2xl border border-border bg-surface-2/40 p-4">
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <input
            type="radio"
            id={radioId}
            name={radioName}
            checked={isSelectedOriginal}
            onChange={onSelectOriginal}
            className="mt-1 h-4 w-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="min-w-0">
            <label
              htmlFor={radioId}
              className="block break-words text-sm font-medium text-foreground"
            >
              {displayName}
              <span className="sr-only"> — set as the Original lead</span>
            </label>
            <p className="mt-1 break-words text-xs text-muted-foreground">
              {member.businessName || "No business name"}
            </p>
            <p className="mt-1 break-words text-xs text-muted-foreground">
              {member.email || "No email"}
              {member.phone ? ` · ${member.phone}` : ""}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Submitted {formatDateTime(member.createdAt)}
              {member.source ? ` · ${member.source}` : ""}
              {member.assignedTo ? " · Assigned" : ""}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Match: {duplicateMatchReasonLabel(member.duplicateReason)}
              {member.isPossibleDuplicate ? " · Flagged as possible duplicate" : ""}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
          {member.status ? (
            <StatusBadge tone={leadStatusTone(member.status)}>{member.status}</StatusBadge>
          ) : null}
          <StatusBadge tone={REVIEW_STATE_TONE[member.duplicateStatus]}>
            {reviewStateLabelFor(member.duplicateStatus)}
          </StatusBadge>
          {isCurrentOriginal ? <StatusBadge tone="success">Current Original</StatusBadge> : null}
          {!isCurrentOriginal && isSuggestedOriginal ? (
            <StatusBadge tone="info">Suggested Original</StatusBadge>
          ) : null}
          {isSelectedOriginal ? <StatusBadge tone="info">Selected Original</StatusBadge> : null}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Checkbox
              id={checkboxId}
              checked={checked}
              disabled={isSelectedOriginal}
              onCheckedChange={(value) => onToggleChecked(value === true)}
            />
            <label htmlFor={checkboxId} className="text-xs text-muted-foreground">
              {isSelectedOriginal
                ? "Selected as Original — cannot be marked Not duplicate"
                : `Select ${displayName} for Not duplicate`}
            </label>
          </div>
          {showSpamSelection ? (
            <div className="flex items-center gap-2">
              <Checkbox
                id={spamCheckboxId}
                checked={spamEligible && spamChecked}
                disabled={!spamEligible}
                onCheckedChange={(value) => onToggleSpamChecked(value === true)}
              />
              <label htmlFor={spamCheckboxId} className="text-xs text-muted-foreground">
                {isAlreadySpam
                  ? "Already marked Spam"
                  : spamEligible
                    ? `Select ${displayName} for Spam`
                    : "Not eligible for Spam"}
              </label>
            </div>
          ) : null}
        </div>

        <Link
          to="/admin/leads/$leadId"
          params={{ leadId: member.id }}
          aria-label={`View lead ${displayName}`}
          className="inline-flex h-8 items-center rounded-full border border-border bg-surface px-3 text-xs font-medium text-foreground hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          View Lead
        </Link>
      </div>
    </div>
  );
}
