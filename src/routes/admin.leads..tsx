
// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

function formatAuthor(note: LeadNote): string {
  return note.author_full_name ?? note.author_email ?? "Unavailable";
}

function canEditNote(
  role: string | null | undefined,
  currentUserId: string | null | undefined,
  note: LeadNote,
): boolean {
  if (role === "owner" || role === "administrator") return true;
  if (role === "sales" && currentUserId && note.created_by === currentUserId) return true;
  return false;
}

function canDeleteNote(role: string | null | undefined): boolean {
  return role === "owner" || role === "administrator";
}

function LeadNotesSection({ leadId }: { leadId: string }) {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canCreate = can("leads.update");
  const notesQuery = useQuery<LeadNote[]>({
    queryKey: ["lead-notes", leadId],
    queryFn: () => listLeadNotes({ data: { leadId } }),
    staleTime: 15_000,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["lead-notes", leadId] });
  };

  return (
    <SectionCard
      title="Notes"
      description="Private context shared with teammates who can access this lead."
    >
      <div className="grid gap-4">
        {canCreate ? <NoteComposer leadId={leadId} onCreated={invalidate} /> : null}

        {notesQuery.isPending ? (
          <div className="grid gap-2">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-2xl border border-border bg-surface"
              />
            ))}
          </div>
        ) : notesQuery.isError ? (
          <ErrorState
            title="Couldn't load notes"
            description={GENERIC_ERROR_MESSAGE}
            action={
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => notesQuery.refetch()}
              >
                <RefreshCw className="mr-2 h-4 w-4" aria-hidden />
                Retry
              </Button>
            }
          />
        ) : (notesQuery.data ?? []).length === 0 ? (
          <EmptyState
            title="No notes yet"
            description={
              canCreate
                ? "Add the first note to capture context for this lead."
                : "There are no notes for this lead."
            }
          />
        ) : (
          <ul className="grid gap-3">
            {(notesQuery.data ?? []).map((note) => (
              <li key={note.id}>
                <NoteItem note={note} onChanged={invalidate} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </SectionCard>
  );
}

function NoteComposer({ leadId, onCreated }: { leadId: string; onCreated: () => void }) {
  const [body, setBody] = useState("");
  const { feedback, setFeedback } = useMutationFeedback();

  const mutation = useMutation<NoteMutationResult, Error, string>({
    mutationFn: (b) => createLeadNote({ data: { leadId, body: b } }),
    onSuccess: (result) => {
      if (result.ok) {
        setBody("");
        onCreated();
        setFeedback({ tone: "success", message: "Note added." });
      } else {
        setFeedback({ tone: "error", message: UPDATE_UNAVAILABLE_MESSAGE });
      }
    },
    onError: () => setFeedback({ tone: "error", message: GENERIC_ERROR_MESSAGE }),
  });

  const trimmed = body.trim();
  const disabled = trimmed.length < 1 || trimmed.length > LEAD_NOTE_MAX_LENGTH || mutation.isPending;

  return (
    <div className="grid gap-2">
      <label className="text-xs uppercase tracking-wide text-muted-foreground" htmlFor="note-body">
        Add a note
      </label>
      <textarea
        id="note-body"
        value={body}
        onChange={(e) => setBody(e.target.value.slice(0, LEAD_NOTE_MAX_LENGTH))}
        rows={3}
        maxLength={LEAD_NOTE_MAX_LENGTH}
        placeholder="Share context, next steps, or reminders…"
        disabled={mutation.isPending}
        className="min-h-[80px] w-full rounded-2xl border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
      />
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">
          {trimmed.length}/{LEAD_NOTE_MAX_LENGTH}
        </span>
        <Button
          size="sm"
          className="rounded-full"
          disabled={disabled}
          aria-busy={mutation.isPending}
          onClick={() => mutation.mutate(trimmed)}
        >
          {mutation.isPending ? "Saving…" : "Add note"}
        </Button>
      </div>
      <FeedbackText feedback={feedback} />
    </div>
  );
}

function NoteItem({ note, onChanged }: { note: LeadNote; onChanged: () => void }) {
  const { me } = useAuth();
  const currentUserId = me?.user.id ?? null;
  const role = me?.role ?? null;
  const editable = canEditNote(role, currentUserId, note);
  const deletable = canDeleteNote(role);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(note.body);
  useEffect(() => setDraft(note.body), [note.body]);
  const { feedback, setFeedback } = useMutationFeedback();

  const updateMutation = useMutation<NoteMutationResult, Error, string>({
    mutationFn: (body) => updateLeadNote({ data: { noteId: note.id, body } }),
    onSuccess: (result) => {
      if (result.ok) {
        setEditing(false);
        onChanged();
        setFeedback({ tone: "success", message: "Note updated." });
      } else {
        setFeedback({ tone: "error", message: UPDATE_UNAVAILABLE_MESSAGE });
      }
    },
    onError: () => setFeedback({ tone: "error", message: GENERIC_ERROR_MESSAGE }),
  });

  const deleteMutation = useMutation<NoteDeleteResult, Error, void>({
    mutationFn: () => deleteLeadNote({ data: { noteId: note.id } }),
    onSuccess: (result) => {
      if (result.ok) {
        onChanged();
      } else {
        setFeedback({ tone: "error", message: UPDATE_UNAVAILABLE_MESSAGE });
      }
    },
    onError: () => setFeedback({ tone: "error", message: GENERIC_ERROR_MESSAGE }),
  });

  const trimmed = draft.trim();
  const dirty = trimmed !== note.body;
  const invalid = trimmed.length < 1 || trimmed.length > LEAD_NOTE_MAX_LENGTH;

  return (
    <article className="rounded-2xl border border-border bg-surface p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm text-foreground">{formatAuthor(note)}</div>
        <div className="text-xs text-muted-foreground">
          {formatDateTime(note.created_at)}
          {note.is_edited ? " · edited" : ""}
        </div>
      </header>

      {editing ? (
        <div className="mt-3 grid gap-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value.slice(0, LEAD_NOTE_MAX_LENGTH))}
            rows={3}
            maxLength={LEAD_NOTE_MAX_LENGTH}
            disabled={updateMutation.isPending}
            className="min-h-[80px] w-full rounded-2xl border border-border bg-surface-2 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {trimmed.length}/{LEAD_NOTE_MAX_LENGTH}
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="rounded-full"
                onClick={() => {
                  setDraft(note.body);
                  setEditing(false);
                }}
                disabled={updateMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                className="rounded-full"
                disabled={!dirty || invalid || updateMutation.isPending}
                aria-busy={updateMutation.isPending}
                onClick={() => updateMutation.mutate(trimmed)}
              >
                {updateMutation.isPending ? "Saving…" : "Save note"}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <p className="mt-3 whitespace-pre-wrap break-words text-sm text-foreground">{note.body}</p>
      )}

      {!editing && (editable || deletable) ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {editable ? (
            <Button
              size="sm"
              variant="outline"
              className="rounded-full"
              onClick={() => setEditing(true)}
            >
              Edit
            </Button>
          ) : null}
          {deletable ? (
            <Button
              size="sm"
              variant="outline"
              className="rounded-full text-destructive-foreground"
              disabled={deleteMutation.isPending}
              aria-busy={deleteMutation.isPending}
              onClick={() => {
                if (window.confirm("Delete this note? This cannot be undone.")) {
                  deleteMutation.mutate();
                }
              }}
            >
              {deleteMutation.isPending ? "Deleting…" : "Delete"}
            </Button>
          ) : null}
        </div>
      ) : null}

      <FeedbackText feedback={feedback} />
    </article>
  );
}
