import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Loader2, Upload, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import {
  LOGO_DISPLAY_TYPES,
  LOGO_DISPLAY_TYPE_LABELS,
  METRIC_LABEL_MAX,
  METRIC_VALUE_MAX,
  QUOTE_MAX_LENGTH,
  QUOTE_MIN_LENGTH,
  TESTIMONIAL_CATEGORIES,
  TESTIMONIAL_CATEGORY_LABELS,
  normalizeSlug,
  type LogoDisplayType,
  type TestimonialWriteInput,
} from "@/lib/testimonials.functions";
import {
  LOGO_MIME_TYPES,
  PHOTO_MIME_TYPES,
  getPublicMediaUrl,
  validateMedia,
} from "@/lib/testimonial-media";
import { clearDraft, readDraft, useAutosaveDraft } from "@/lib/session-form-draft";

export type TestimonialFormValues = TestimonialWriteInput;

export type TestimonialFormInitial = Partial<TestimonialFormValues> & {
  isPublished?: boolean;
  companyLogoPath?: string | null;
  clientPhotoPath?: string | null;
};

export type TestimonialFormMediaChange = {
  companyLogoFile: File | null;
  clientPhotoFile: File | null;
  removeCompanyLogo: boolean;
  removeClientPhoto: boolean;
};

const TESTIMONIAL_DRAFT_VERSION = 2;

type TestimonialDraft = TestimonialFormValues & { slugTouched: boolean };

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map((p) => p[0]!.toUpperCase()).join("") || "•";
}

export function TestimonialForm({
  initial,
  submitLabel,
  submitting,
  onSubmit,
  onCancel,
  backAction,
  errorMessage,
  slugConflict,
  canEditConsent = true,
  draftKey = null,
}: {
  initial?: TestimonialFormInitial;
  submitLabel: string;
  submitting?: boolean;
  onSubmit: (values: TestimonialFormValues, media: TestimonialFormMediaChange) => void;
  onCancel?: () => void;
  backAction?: { to: string; label: string };
  errorMessage?: string | null;
  slugConflict?: boolean;
  canEditConsent?: boolean;
  draftKey?: string | null;
}) {
  const initialDraft = useMemo<TestimonialDraft | null>(
    () => (draftKey ? readDraft<TestimonialDraft>(draftKey, TESTIMONIAL_DRAFT_VERSION) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [restored, setRestored] = useState<boolean>(!!initialDraft);
  const [savedFlash, setSavedFlash] = useState<boolean>(false);

  const pick = <K extends keyof TestimonialFormValues>(
    key: K,
    fallback: TestimonialFormValues[K],
  ): TestimonialFormValues[K] =>
    initialDraft && key in initialDraft
      ? (initialDraft[key] as TestimonialFormValues[K])
      : fallback;

  const [clientName, setClientName] = useState<string>(
    pick("clientName", initial?.clientName ?? ""),
  );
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
  const [showOnHome, setShowOnHome] = useState<boolean>(pick("showOnHome", !!initial?.showOnHome));
  const [displayOrder, setDisplayOrder] = useState<number>(
    pick("displayOrder", initial?.displayOrder ?? 0),
  );
  const [consentConfirmed, setConsentConfirmed] = useState<boolean>(
    pick("consentConfirmed", !!initial?.consentConfirmed),
  );
  const [internalNotes, setInternalNotes] = useState<string>(
    pick("internalNotes", initial?.internalNotes ?? "") ?? "",
  );
  const [metric1Value, setMetric1Value] = useState<string>(
    pick("metric1Value", initial?.metric1Value ?? "") ?? "",
  );
  const [metric1Label, setMetric1Label] = useState<string>(
    pick("metric1Label", initial?.metric1Label ?? "") ?? "",
  );
  const [metric2Value, setMetric2Value] = useState<string>(
    pick("metric2Value", initial?.metric2Value ?? "") ?? "",
  );
  const [metric2Label, setMetric2Label] = useState<string>(
    pick("metric2Label", initial?.metric2Label ?? "") ?? "",
  );
  const [logoDisplayType, setLogoDisplayType] = useState<LogoDisplayType | null>(
    pick("companyLogoDisplayType", initial?.companyLogoDisplayType ?? null),
  );

  // Media state — File objects are ephemeral and NOT written to sessionStorage.
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [removeLogo, setRemoveLogo] = useState<boolean>(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState<boolean>(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const savedLogoPath = initial?.companyLogoPath ?? null;
  const savedPhotoPath = initial?.clientPhotoPath ?? null;

  // Object URLs for local previews — revoke on change / unmount.
  const logoPreviewUrl = useMemo(
    () => (logoFile ? URL.createObjectURL(logoFile) : null),
    [logoFile],
  );
  const photoPreviewUrl = useMemo(
    () => (photoFile ? URL.createObjectURL(photoFile) : null),
    [photoFile],
  );
  useEffect(
    () => () => {
      if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    },
    [logoPreviewUrl],
  );
  useEffect(
    () => () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    },
    [photoPreviewUrl],
  );

  // Auto-suggest slug from client + company while user hasn't touched slug.
  useEffect(() => {
    if (slugTouched) return;
    const base = [clientName, companyName].filter(Boolean).join(" ");
    setSlug(normalizeSlug(base));
  }, [clientName, companyName, slugTouched]);

  // Clear the display type when no logo is present. Do NOT auto-select a
  // default when a logo appears — the user must explicitly pick wordmark or
  // symbol, and validation blocks save until they do.
  useEffect(() => {
    const hasLogo = !!logoFile || (!!savedLogoPath && !removeLogo);
    if (!hasLogo && logoDisplayType !== null) setLogoDisplayType(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logoFile, savedLogoPath, removeLogo]);

  const quoteTrimmedLen = useMemo(() => quote.trim().length, [quote]);
  const quoteOk = quoteTrimmedLen >= QUOTE_MIN_LENGTH && quoteTrimmedLen <= QUOTE_MAX_LENGTH;
  const slugNormalized = useMemo(() => normalizeSlug(slug), [slug]);
  const slugOk = slugNormalized.length > 0;
  const [clientErr, setClientErr] = useState<Record<string, string>>({});

  const draftValues: TestimonialDraft = useMemo(
    () => ({
      clientName,
      clientRole: clientRole || null,
      companyName: companyName || null,
      category,
      quote,
      slug,
      showOnHome,
      displayOrder,
      consentConfirmed,
      internalNotes: internalNotes || null,
      metric1Value: metric1Value || null,
      metric1Label: metric1Label || null,
      metric2Value: metric2Value || null,
      metric2Label: metric2Label || null,
      companyLogoDisplayType: logoDisplayType,
      slugTouched,
    }),
    [
      clientName,
      clientRole,
      companyName,
      category,
      quote,
      slug,
      showOnHome,
      displayOrder,
      consentConfirmed,
      internalNotes,
      metric1Value,
      metric1Label,
      metric2Value,
      metric2Label,
      logoDisplayType,
      slugTouched,
    ],
  );

  const isDirty = useMemo(() => {
    if (!initial) {
      return (
        clientName.trim().length > 0 ||
        quote.trim().length > 0 ||
        slug.length > 0 ||
        !!logoFile ||
        !!photoFile
      );
    }
    return (
      (initial.clientName ?? "") !== clientName ||
      (initial.clientRole ?? "") !== clientRole ||
      (initial.companyName ?? "") !== companyName ||
      (initial.category ?? TESTIMONIAL_CATEGORIES[0]) !== category ||
      (initial.quote ?? "") !== quote ||
      (initial.slug ?? "") !== slug ||
      !!initial.showOnHome !== showOnHome ||
      (initial.displayOrder ?? 0) !== displayOrder ||
      !!initial.consentConfirmed !== consentConfirmed ||
      (initial.internalNotes ?? "") !== internalNotes ||
      (initial.metric1Value ?? "") !== metric1Value ||
      (initial.metric1Label ?? "") !== metric1Label ||
      (initial.metric2Value ?? "") !== metric2Value ||
      (initial.metric2Label ?? "") !== metric2Label ||
      (initial.companyLogoDisplayType ?? null) !== logoDisplayType ||
      !!logoFile ||
      !!photoFile ||
      removeLogo ||
      removePhoto
    );
  }, [
    initial,
    clientName,
    clientRole,
    companyName,
    category,
    quote,
    slug,
    showOnHome,
    displayOrder,
    consentConfirmed,
    internalNotes,
    metric1Value,
    metric1Label,
    metric2Value,
    metric2Label,
    logoDisplayType,
    logoFile,
    photoFile,
    removeLogo,
    removePhoto,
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
    setShowOnHome(!!initial?.showOnHome);
    setDisplayOrder(initial?.displayOrder ?? 0);
    setConsentConfirmed(!!initial?.consentConfirmed);
    setInternalNotes(initial?.internalNotes ?? "");
    setMetric1Value(initial?.metric1Value ?? "");
    setMetric1Label(initial?.metric1Label ?? "");
    setMetric2Value(initial?.metric2Value ?? "");
    setMetric2Label(initial?.metric2Label ?? "");
    setLogoDisplayType(initial?.companyLogoDisplayType ?? null);
    setLogoFile(null);
    setPhotoFile(null);
    setLogoError(null);
    setPhotoError(null);
    setRemoveLogo(false);
    setRemovePhoto(false);
    setClientErr({});
  }

  function handleLogoSelect(file: File | null) {
    setLogoError(null);
    if (!file) return;
    const err = validateMedia(file, "company-logo");
    if (err) {
      setLogoError(err);
      return;
    }
    setLogoFile(file);
    setRemoveLogo(false);
  }

  function handlePhotoSelect(file: File | null) {
    setPhotoError(null);
    if (!file) return;
    const err = validateMedia(file, "client-photo");
    if (err) {
      setPhotoError(err);
      return;
    }
    setPhotoFile(file);
    setRemovePhoto(false);
  }

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!clientName.trim()) errs.clientName = "Client name is required.";
    if (!(TESTIMONIAL_CATEGORIES as readonly string[]).includes(category))
      errs.category = "Choose a category.";
    if (!quoteOk) {
      errs.quote =
        quoteTrimmedLen < QUOTE_MIN_LENGTH
          ? `Quote must be at least ${QUOTE_MIN_LENGTH} characters.`
          : `Quote must be at most ${QUOTE_MAX_LENGTH} characters.`;
    }
    if (!slugOk) errs.slug = "Slug is required.";
    if (!Number.isInteger(displayOrder) || displayOrder < 0)
      errs.displayOrder = "Enter a non-negative whole number.";
    if (initial?.isPublished && !consentConfirmed)
      errs.consentConfirmed =
        "Published testimonials require consent. Unpublish first to remove consent.";

    const m1v = metric1Value.trim();
    const m1l = metric1Label.trim();
    const m2v = metric2Value.trim();
    const m2l = metric2Label.trim();
    if ((m1v && !m1l) || (!m1v && m1l))
      errs.metric1 = "Enter both the metric value and its label, or clear both.";
    if ((m2v && !m2l) || (!m2v && m2l))
      errs.metric2 = "Enter both the metric value and its label, or clear both.";
    if ((m2v || m2l) && !(m1v && m1l)) errs.metric2 = "Fill metric 1 before adding metric 2.";
    if (m1v.length > METRIC_VALUE_MAX)
      errs.metric1 = `Value must be at most ${METRIC_VALUE_MAX} characters.`;
    if (m1l.length > METRIC_LABEL_MAX)
      errs.metric1 = `Label must be at most ${METRIC_LABEL_MAX} characters.`;
    if (m2v.length > METRIC_VALUE_MAX)
      errs.metric2 = `Value must be at most ${METRIC_VALUE_MAX} characters.`;
    if (m2l.length > METRIC_LABEL_MAX)
      errs.metric2 = `Label must be at most ${METRIC_LABEL_MAX} characters.`;

    const willHaveLogo = !!logoFile || (!!savedLogoPath && !removeLogo);
    if (willHaveLogo && !logoDisplayType)
      errs.logoDisplayType = "Choose whether the logo is a wordmark or symbol.";
    if (logoError) errs.logoFile = logoError;
    if (photoError) errs.photoFile = photoError;

    setClientErr(errs);
    return Object.keys(errs).length === 0;
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!validate()) return;
    const values: TestimonialFormValues = {
      clientName: clientName.trim(),
      clientRole: clientRole.trim() || null,
      companyName: companyName.trim() || null,
      category,
      quote: quote.trim(),
      slug: slugNormalized,
      showOnHome: category === "general" || category === "ai-systems" ? true : showOnHome,
      displayOrder,
      consentConfirmed,
      internalNotes: internalNotes.trim() || null,
      metric1Value: metric1Value.trim() || null,
      metric1Label: metric1Label.trim() || null,
      metric2Value: metric2Value.trim() || null,
      metric2Label: metric2Label.trim() || null,
      companyLogoDisplayType: logoDisplayType,
    };
    const media: TestimonialFormMediaChange = {
      companyLogoFile: logoFile,
      clientPhotoFile: photoFile,
      removeCompanyLogo: removeLogo,
      removeClientPhoto: removePhoto,
    };
    onSubmit(values, media);
  }

  // ---------- Styles ----------
  const inputCls =
    "h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const labelCls = "flex flex-col gap-1.5 text-xs font-medium text-muted-foreground";
  const sectionCls = "flex flex-col gap-4 rounded-xl border border-border bg-surface p-4";
  const sectionTitleCls = "text-sm font-semibold text-foreground";
  const fieldErr = (msg?: string) =>
    msg ? (
      <span className="text-[11px] font-normal text-destructive" role="alert">
        {msg}
      </span>
    ) : null;

  // ---------- Media preview URLs ----------
  const savedLogoUrl = getPublicMediaUrl(savedLogoPath);
  const savedPhotoUrl = getPublicMediaUrl(savedPhotoPath);
  const activeLogoUrl = logoPreviewUrl ?? (removeLogo ? null : savedLogoUrl);
  const activePhotoUrl = photoPreviewUrl ?? (removePhoto ? null : savedPhotoUrl);
  const activeLogoType: LogoDisplayType | null = logoDisplayType;
  const activeShowsCompanyName = !activeLogoUrl || activeLogoType === "symbol";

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

      {/* 1. Client and company */}
      <section className={sectionCls}>
        <h3 className={sectionTitleCls}>Client and company</h3>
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
              aria-invalid={!!clientErr.clientName}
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
              onChange={(e) => {
                const next = e.target.value;
                // Switching to ai-voice-agents from an auto-home category must not
                // silently inherit true — reset the optional checkbox to unchecked.
                if (
                  next === "ai-voice-agents" &&
                  (category === "general" || category === "ai-systems")
                ) {
                  setShowOnHome(false);
                }
                setCategory(next);
              }}
            >
              {TESTIMONIAL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {TESTIMONIAL_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
            {fieldErr(clientErr.category)}
          </label>
        </div>
      </section>

      {/* 2. Testimonial quote */}
      <section className={sectionCls}>
        <h3 className={sectionTitleCls}>Testimonial quote</h3>
        <label className={labelCls}>
          <span>
            Quote <span className="text-destructive">*</span>{" "}
            <span className="ml-1 font-normal text-muted-foreground">
              ({quoteTrimmedLen}/{QUOTE_MAX_LENGTH})
            </span>
          </span>
          <textarea
            className="min-h-[140px] w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            value={quote}
            maxLength={QUOTE_MAX_LENGTH + 200}
            onChange={(e) => setQuote(e.target.value)}
            required
            aria-invalid={!!clientErr.quote}
          />
          {fieldErr(clientErr.quote)}
        </label>
      </section>

      {/* 3. Results and metrics */}
      <section className={sectionCls}>
        <h3 className={sectionTitleCls}>Results and metrics</h3>
        <p className="text-xs text-muted-foreground">
          Up to two metric pairs. Both value and label are required for a valid metric. Examples:
          "78%" · "faster response", "24/7" · "coverage".
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-2/40 p-3">
            <span className="text-xs font-medium text-muted-foreground">Metric 1</span>
            <input
              className={inputCls}
              value={metric1Value}
              maxLength={METRIC_VALUE_MAX}
              onChange={(e) => setMetric1Value(e.target.value)}
              placeholder="Value (e.g. 78%)"
              aria-label="Metric 1 value"
            />
            <input
              className={inputCls}
              value={metric1Label}
              maxLength={METRIC_LABEL_MAX}
              onChange={(e) => setMetric1Label(e.target.value)}
              placeholder="Label (e.g. faster response)"
              aria-label="Metric 1 label"
            />
            {fieldErr(clientErr.metric1)}
          </div>
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-2/40 p-3">
            <span className="text-xs font-medium text-muted-foreground">Metric 2</span>
            <input
              className={inputCls}
              value={metric2Value}
              maxLength={METRIC_VALUE_MAX}
              onChange={(e) => setMetric2Value(e.target.value)}
              placeholder="Value (e.g. 24/7)"
              aria-label="Metric 2 value"
            />
            <input
              className={inputCls}
              value={metric2Label}
              maxLength={METRIC_LABEL_MAX}
              onChange={(e) => setMetric2Label(e.target.value)}
              placeholder="Label (e.g. coverage)"
              aria-label="Metric 2 label"
            />
            {fieldErr(clientErr.metric2)}
          </div>
        </div>
      </section>

      {/* 4. Company logo */}
      <section className={sectionCls}>
        <h3 className={sectionTitleCls}>Company logo</h3>
        <p className="text-xs text-muted-foreground">
          JPEG, PNG, WebP, AVIF or SVG. Up to 5 MB. Choose Wordmark if the logo already contains the
          company name; choose Symbol / icon to render the icon alongside the company name.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div
            className="flex h-24 w-40 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2/50"
            aria-label={activeLogoUrl ? "Current company logo" : "No company logo"}
          >
            {activeLogoUrl ? (
              <img
                src={activeLogoUrl}
                alt="Company logo preview"
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <span className="text-[11px] text-muted-foreground" aria-hidden>
                No logo
              </span>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={logoInputRef}
                type="file"
                accept={LOGO_MIME_TYPES.join(",")}
                className="hidden"
                onChange={(e) => handleLogoSelect(e.target.files?.[0] ?? null)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => logoInputRef.current?.click()}
              >
                <Upload className="mr-1.5 h-4 w-4" aria-hidden />
                {activeLogoUrl ? "Replace" : "Upload"}
              </Button>
              {activeLogoUrl ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-full text-destructive hover:text-destructive"
                  onClick={() => {
                    setLogoFile(null);
                    if (logoInputRef.current) logoInputRef.current.value = "";
                    if (savedLogoPath) setRemoveLogo(true);
                    setLogoError(null);
                  }}
                >
                  <X className="mr-1.5 h-4 w-4" aria-hidden />
                  Remove
                </Button>
              ) : null}
            </div>
            {activeLogoUrl ? (
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-muted-foreground">Logo type</span>
                <div className="flex gap-2">
                  {LOGO_DISPLAY_TYPES.map((t) => (
                    <label
                      key={t}
                      className={
                        "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs " +
                        (logoDisplayType === t
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border bg-surface text-muted-foreground")
                      }
                    >
                      <input
                        type="radio"
                        name="logo-display-type"
                        value={t}
                        checked={logoDisplayType === t}
                        onChange={() => setLogoDisplayType(t)}
                        className="sr-only"
                      />
                      {LOGO_DISPLAY_TYPE_LABELS[t]}
                    </label>
                  ))}
                </div>
                {fieldErr(clientErr.logoDisplayType)}
              </div>
            ) : null}
            {fieldErr(logoError ?? clientErr.logoFile)}
            {logoFile ? (
              <span className="text-[11px] text-muted-foreground">
                Selected: {logoFile.name} · uploads when you save.
              </span>
            ) : null}
            {removeLogo && savedLogoPath ? (
              <span className="text-[11px] text-warning">Will be removed when you save.</span>
            ) : null}
          </div>
        </div>
      </section>

      {/* 5. Client photograph */}
      <section className={sectionCls}>
        <h3 className={sectionTitleCls}>Client photograph</h3>
        <p className="text-xs text-muted-foreground">
          JPEG, PNG, WebP or AVIF. Up to 8 MB. When absent, the public card shows the client's
          initials.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div
            className="flex h-28 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface-2/50"
            aria-label={activePhotoUrl ? "Current client photograph" : "No client photograph"}
          >
            {activePhotoUrl ? (
              <img
                src={activePhotoUrl}
                alt={`Client photograph preview${clientName ? ` of ${clientName}` : ""}`}
                className="h-full w-full object-cover"
              />
            ) : (
              <span
                className="text-lg font-semibold text-muted-foreground"
                aria-hidden={!clientName}
                aria-label={clientName ? `Initials fallback for ${clientName}` : undefined}
              >
                {initials(clientName)}
              </span>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={photoInputRef}
                type="file"
                accept={PHOTO_MIME_TYPES.join(",")}
                className="hidden"
                onChange={(e) => handlePhotoSelect(e.target.files?.[0] ?? null)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => photoInputRef.current?.click()}
              >
                <Upload className="mr-1.5 h-4 w-4" aria-hidden />
                {activePhotoUrl ? "Replace" : "Upload"}
              </Button>
              {activePhotoUrl ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-full text-destructive hover:text-destructive"
                  onClick={() => {
                    setPhotoFile(null);
                    if (photoInputRef.current) photoInputRef.current.value = "";
                    if (savedPhotoPath) setRemovePhoto(true);
                    setPhotoError(null);
                  }}
                >
                  <X className="mr-1.5 h-4 w-4" aria-hidden />
                  Remove
                </Button>
              ) : null}
            </div>
            {fieldErr(photoError ?? clientErr.photoFile)}
            {photoFile ? (
              <span className="text-[11px] text-muted-foreground">
                Selected: {photoFile.name} · uploads when you save.
              </span>
            ) : null}
            {removePhoto && savedPhotoPath ? (
              <span className="text-[11px] text-warning">Will be removed when you save.</span>
            ) : null}
          </div>
        </div>
      </section>

      {/* 6. Placement and ordering */}
      <section className={sectionCls}>
        <h3 className={sectionTitleCls}>Placement and ordering</h3>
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
              aria-invalid={!!clientErr.slug || !!slugConflict}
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
              onChange={(e) =>
                setDisplayOrder(Math.max(0, Math.floor(Number(e.target.value) || 0)))
              }
            />
            {fieldErr(clientErr.displayOrder)}
          </label>
        </div>
        {category === "ai-voice-agents" ? (
          <label className="flex items-start gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 rounded border-border bg-surface"
              checked={showOnHome}
              onChange={(e) => setShowOnHome(e.target.checked)}
            />
            <span>
              Also show on Home page
              <span className="mt-1 block text-xs text-muted-foreground">
                When enabled, this testimonial will appear on both the Home page and the AI Voice
                Agents page after publishing.
              </span>
            </span>
          </label>
        ) : (
          <div className="rounded-lg border border-border bg-surface p-3 text-sm">
            <div className="font-medium text-foreground">Home page placement</div>
            <p className="mt-1 text-xs text-muted-foreground">
              This testimonial will automatically appear on the Home page when published.
            </p>
          </div>
        )}
      </section>

      {/* 7. Publishing consent */}
      <section className={sectionCls}>
        <h3 className={sectionTitleCls}>Publishing consent</h3>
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
      </section>

      {/* 8. Internal notes */}
      <section className={sectionCls}>
        <h3 className={sectionTitleCls}>Internal notes</h3>
        <label className={labelCls}>
          <span className="sr-only">Internal notes</span>
          <textarea
            className="min-h-[80px] w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            value={internalNotes}
            maxLength={2000}
            onChange={(e) => setInternalNotes(e.target.value)}
            placeholder="Only visible to the internal team."
          />
        </label>
      </section>

      {/* 9. Public preview */}
      <section className={sectionCls} aria-label="Public preview">
        <h3 className={sectionTitleCls}>Public preview</h3>
        <p className="text-xs text-muted-foreground">
          Approximates the public testimonial card. Uploads render after you save.
        </p>
        <div className="rounded-2xl border border-border bg-surface-2/40 p-5">
          <div className="mb-3 flex items-center gap-3">
            {activeLogoUrl ? (
              <img src={activeLogoUrl} alt="" className="h-8 max-w-[140px] object-contain" />
            ) : null}
            {activeShowsCompanyName && companyName ? (
              <span className="text-sm font-semibold text-foreground">{companyName}</span>
            ) : null}
          </div>
          <blockquote className="text-sm leading-relaxed text-foreground">
            {quote.trim() ? (
              `"${quote.trim()}"`
            ) : (
              <span className="text-muted-foreground">
                Your testimonial quote will appear here.
              </span>
            )}
          </blockquote>
          <div className="mt-4 flex flex-wrap gap-2">
            {metric1Value.trim() && metric1Label.trim() ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-xs text-foreground">
                <strong className="font-semibold">{metric1Value.trim()}</strong>
                <span className="text-muted-foreground">{metric1Label.trim()}</span>
              </span>
            ) : null}
            {metric2Value.trim() && metric2Label.trim() ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-xs text-foreground">
                <strong className="font-semibold">{metric2Value.trim()}</strong>
                <span className="text-muted-foreground">{metric2Label.trim()}</span>
              </span>
            ) : null}
          </div>
          <div className="mt-5 flex items-center gap-3 border-t border-border pt-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-surface">
              {activePhotoUrl ? (
                <img src={activePhotoUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="text-xs font-semibold text-muted-foreground" aria-hidden>
                  {initials(clientName)}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-foreground">
                {clientName || "Client name"}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {[clientRole, companyName].filter(Boolean).join(" · ") || "Role · Company"}
              </div>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className="uppercase tracking-wide">Placement:</span>
            <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-foreground">
              {category === "general" || category === "ai-systems"
                ? "Home"
                : showOnHome
                  ? "Home · AI Voice Agents"
                  : "AI Voice Agents"}
            </span>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <div
          className="flex items-center gap-3 text-[11px] text-muted-foreground"
          aria-live="polite"
        >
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
          {backAction ? (
            <Link
              to={backAction.to}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 text-xs font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              {backAction.label}
            </Link>
          ) : null}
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
