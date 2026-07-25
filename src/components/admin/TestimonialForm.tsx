import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import {
  QUOTE_MAX_LENGTH,
  QUOTE_MIN_LENGTH,
  TESTIMONIAL_CATEGORIES,
  normalizeSlug,
  type TestimonialWriteInput,
} from "@/lib/testimonials.functions";
import {
  clearDraft,
  readDraft,
  useAutosaveDraft,
} from "@/lib/session-form-draft";

export type TestimonialFormValues = TestimonialWriteInput;

export type TestimonialFormInitial = Partial<TestimonialFormValues> & {
  isPublished?: boolean;
};

const TESTIMONIAL_DRAFT_VERSION = 1;

type TestimonialDraft = TestimonialFormValues & { slugTouched: boolean };

export function TestimonialForm({
  initial,
  submitLabel,
  submitting,
  onSubmit,
  onCancel,
  errorMessage,
  slugConflict,
  canEditConsent = true,
  draftKey = null,
}: {
  initial?: TestimonialFormInitial;
  submitLabel: string;
  submitting?: boolean;
  onSubmit: (values: TestimonialFormValues) => void;
  onCancel?: () => void;
  errorMessage?: string | null;
  slugConflict?: boolean;
  canEditConsent?: boolean;
  /** When provided, the form persists unfinished values to sessionStorage. */
  draftKey?: string | null;
}) {
  // Read once on mount so the initial values reflect any previous draft.
  const initialDraft = useMemo<TestimonialDraft | null>(
    () => (draftKey ? readDraft<TestimonialDraft>(draftKey, TESTIMONIAL_DRAFT_VERSION) : null),
    // draftKey is stable for the lifetime of one mount; reading once is intentional.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [restored, setRestored] = useState<boolean>(!!initialDraft);
  const [savedFlash, setSavedFlash] = useState<boolean>(false);

  const pick = <K extends keyof TestimonialFormValues>(
    key: K,
    fallback: TestimonialFormValues[K],
  ): TestimonialFormValues[K] =>
    initialDraft && key in initialDraft ? (initialDraft[key] as TestimonialFormValues[K]) : fallback;

  const [clientName, setClientName] = useState<string>(pick("clientName", initial?.clientName ?? ""));
  const [clientRole, setClientRole] = useState<string>(
    pick("clientRole", initial?.clientRole ?? "") ?? "",
  );
  const [companyName, setCompanyName] = useState<string>(
    pick("companyName", initial?.companyName ?? "") ?? "",
  );
  const [category, setCategory] = useState<string>(
    pick("category", initial?.category ?? TESTIMONIAL_CATEGORIES[0]),
  );
  const [quote, setQuote] = useState<string>(pick("quote", initial?.quote ?? ""));
  const [slug, setSlug] = useState<string>(pick("slug", initial?.slug ?? ""));
  const [slugTouched, setSlugTouched] = useState<boolean>(
    initialDraft?.slugTouched ?? !!initial?.slug,
  );
  const [featured, setFeatured] = useState<boolean>(pick("featured", !!initial?.featured));
  const [displayOrder, setDisplayOrder] = useState<number>(
    pick("displayOrder", initial?.displayOrder ?? 0),
  );
  const [consentConfirmed, setConsentConfirmed] = useState<boolean>(
    pick("consentConfirmed", !!initial?.consentConfirmed),
  );
  const [internalNotes, setInternalNotes] = useState<string>(
    pick("internalNotes", initial?.internalNotes ?? "") ?? "",
  );
  const [clientErr, setClientErr] = useState<Record<string, string>>({});

  // Auto-suggest slug from client + company while user hasn't touched slug.
  useEffect(() => {
    if (slugTouched) return;
    const base = [clientName, companyName].filter(Boolean).join(" ");
    setSlug(normalizeSlug(base));
  }, [clientName, companyName, slugTouched]);

  const quoteTrimmedLen = useMemo(() => quote.trim().length, [quote]);
  const quoteOk = quoteTrimmedLen >= QUOTE_MIN_LENGTH && quoteTrimmedLen <= QUOTE_MAX_LENGTH;
  const slugNormalized = useMemo(() => normalizeSlug(slug), [slug]);
  const slugOk = slugNormalized.length > 0;

  // Persist unfinished values so route/tab navigation never loses them.
  const draftValues: TestimonialDraft = useMemo(
    () => ({
      clientName,
      clientRole: clientRole || null,
      companyName: companyName || null,
      category,
      quote,
      slug,
      featured,
      displayOrder,
      consentConfirmed,
      internalNotes: internalNotes || null,
      slugTouched,
    }),
    [
      clientName,
      clientRole,
      companyName,
      category,
      quote,
      slug,
      featured,
      displayOrder,
      consentConfirmed,
      internalNotes,
      slugTouched,
    ],
  );

  // Only start autosaving once the user actually edits something so the
  // initial mount doesn't overwrite an existing draft with fresh initial values.
  const isDirty = useMemo(() => {
    if (!initial) return draftValues.clientName.trim().length > 0 || draftValues.quote.trim().length > 0 || draftValues.slug.length > 0;
    return (
      (initial.clientName ?? "") !== clientName ||
      (initial.clientRole ?? "") !== clientRole ||
      (initial.companyName ?? "") !== companyName ||
      (initial.category ?? TESTIMONIAL_CATEGORIES[0]) !== category ||
      (initial.quote ?? "") !== quote ||
      (initial.slug ?? "") !== slug ||
      !!initial.featured !== featured ||
      (initial.displayOrder ?? 0) !== displayOrder ||
      !!initial.consentConfirmed !== consentConfirmed ||
      (initial.internalNotes ?? "") !== internalNotes
    );
  }, [
    initial,
    clientName,
    clientRole,
    companyName,
    category,
    quote,
    slug,
    featured,
    displayOrder,
    consentConfirmed,
    internalNotes,
    draftValues,
  ]);

  useAutosaveDraft<TestimonialDraft>(draftKey, draftValues, {
    version: TESTIMONIAL_DRAFT_VERSION,
    skip: !isDirty,
    onSaved: () => {
      setRestored(false);
      setSavedFlash(true);
    },
  });

  function discardDraft() {
    clearDraft(draftKey);
    setRestored(false);
    setSavedFlash(false);
    setClientName(initial?.clientName ?? "");
    setClientRole(initial?.clientRole ?? "");
    setCompanyName(initial?.companyName ?? "");
    setCategory(initial?.category ?? TESTIMONIAL_CATEGORIES[0]);
    setQuote(initial?.quote ?? "");
    setSlug(initial?.slug ?? "");
    setSlugTouched(!!initial?.slug);
    setFeatured(!!initial?.featured);
    setDisplayOrder(initial?.displayOrder ?? 0);
    setConsentConfirmed(!!initial?.consentConfirmed);
    setInternalNotes(initial?.internalNotes ?? "");
    setClientErr({});
  }


  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!clientName.trim()) errs.clientName = "Client name is required.";
    if (!(TESTIMONIAL_CATEGORIES as readonly string[]).includes(category)) errs.category = "Choose a category.";
    if (!quoteOk) {
      errs.quote =
        quoteTrimmedLen < QUOTE_MIN_LENGTH
          ? `Quote must be at least ${QUOTE_MIN_LENGTH} characters.`
          : `Quote must be at most ${QUOTE_MAX_LENGTH} characters.`;
    }
    if (!slugOk) errs.slug = "Slug is required.";
    if (!Number.isInteger(displayOrder) || displayOrder < 0) errs.displayOrder = "Enter a non-negative whole number.";
    if (initial?.isPublished && !consentConfirmed)
      errs.consentConfirmed = "Published testimonials require consent. Unpublish first to remove consent.";
    setClientErr(errs);
    return Object.keys(errs).length === 0;
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!validate()) return;
    onSubmit({
      clientName: clientName.trim(),
      clientRole: clientRole.trim() || null,
      companyName: companyName.trim() || null,
      category,
      quote: quote.trim(),
      slug: slugNormalized,
      featured,
      displayOrder,
      consentConfirmed,
      internalNotes: internalNotes.trim() || null,
    });
  }

  const inputCls =
    "h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const labelCls = "flex flex-col gap-1.5 text-xs font-medium text-muted-foreground";
  const fieldErr = (msg?: string) =>
    msg ? (
      <span className="text-[11px] font-normal text-destructive" role="alert">
        {msg}
      </span>
    ) : null;

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6" noValidate>
      {errorMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive-foreground"
        >
          {errorMessage}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className={labelCls}>
          <span>
            Client name <span className="text-destructive">*</span>
          </span>
          <input
            className={inputCls}
            value={clientName}
            maxLength={200}
            onChange={(e) => setClientName(e.target.value)}
            required
          />
          {fieldErr(clientErr.clientName)}
        </label>
        <label className={labelCls}>
          <span>Client role</span>
          <input
            className={inputCls}
            value={clientRole}
            maxLength={200}
            onChange={(e) => setClientRole(e.target.value)}
            placeholder="e.g. Founder & CEO"
          />
        </label>
        <label className={labelCls}>
          <span>Company</span>
          <input
            className={inputCls}
            value={companyName}
            maxLength={200}
            onChange={(e) => setCompanyName(e.target.value)}
          />
        </label>
        <label className={labelCls}>
          <span>
            Category <span className="text-destructive">*</span>
          </span>
          <select
            className={inputCls}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {TESTIMONIAL_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          {fieldErr(clientErr.category)}
        </label>
      </div>

      <label className={labelCls}>
        <span>
          Quote <span className="text-destructive">*</span>{" "}
          <span className="ml-1 font-normal text-muted-foreground">
            ({quoteTrimmedLen}/{QUOTE_MAX_LENGTH})
          </span>
        </span>
        <textarea
          className="min-h-[140px] w-full rounded-lg border border-border bg-surface p-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          value={quote}
          maxLength={QUOTE_MAX_LENGTH + 200}
          onChange={(e) => setQuote(e.target.value)}
          required
        />
        {fieldErr(clientErr.quote)}
      </label>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className={labelCls}>
          <span>
            Slug <span className="text-destructive">*</span>
          </span>
          <input
            className={inputCls}
            value={slug}
            maxLength={120}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value);
            }}
            onBlur={() => setSlug(normalizeSlug(slug))}
          />
          <span className="text-[11px] font-normal text-muted-foreground">
            Normalized: <code className="text-foreground/80">{slugNormalized || "—"}</code>
          </span>
          {fieldErr(clientErr.slug)}
          {slugConflict ? fieldErr("A testimonial with this slug already exists.") : null}
        </label>
        <label className={labelCls}>
          <span>Display order</span>
          <input
            type="number"
            min={0}
            max={100000}
            step={1}
            className={inputCls}
            value={displayOrder}
            onChange={(e) => setDisplayOrder(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
          />
          {fieldErr(clientErr.displayOrder)}
        </label>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-border bg-surface"
            checked={featured}
            onChange={(e) => setFeatured(e.target.checked)}
          />
          <span>Featured on marketing surfaces</span>
        </label>
        <label className="flex items-start gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 rounded border-border bg-surface"
            checked={consentConfirmed}
            disabled={!canEditConsent}
            onChange={(e) => setConsentConfirmed(e.target.checked)}
          />
          <span>
            Client has given written consent to publish this testimonial.
            <span className="mt-1 block text-xs text-muted-foreground">
              Required before this testimonial can be published.
            </span>
          </span>
        </label>
        {fieldErr(clientErr.consentConfirmed)}
      </div>

      <label className={labelCls}>
        <span>Internal notes</span>
        <textarea
          className="min-h-[80px] w-full rounded-lg border border-border bg-surface p-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          value={internalNotes}
          maxLength={2000}
          onChange={(e) => setInternalNotes(e.target.value)}
          placeholder="Only visible to the internal team."
        />
      </label>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground" aria-live="polite">
          {restored ? (
            <span>Unsaved draft restored.</span>
          ) : savedFlash && draftKey ? (
            <span>Draft saved in this browser.</span>
          ) : null}
          {draftKey && (restored || savedFlash) ? (
            <ConfirmDialog
              trigger={
                <button
                  type="button"
                  className="rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  disabled={submitting}
                >
                  Discard draft
                </button>
              }
              title="Discard unsaved draft?"
              description="Your unsaved changes will be removed from this browser."
              confirmLabel="Discard"
              destructive
              onConfirm={discardDraft}
            />
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {onCancel ? (
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              onClick={onCancel}
              disabled={submitting}
            >
              Cancel
            </Button>
          ) : null}
          <Button type="submit" className="rounded-full" disabled={submitting}>
            {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
            {submitLabel}
          </Button>
        </div>
      </div>

    </form>
  );
}
