/**
 * Created-date filtering for Leads, expressed in Asia/Kolkata (fixed +05:30)
 * calendar days. The URL/session representation is always `YYYY-MM-DD` IST
 * dates; the server converts them into half-open UTC instant bounds
 * `[startUtc, endUtc)` so day boundaries match the Lead Volume chart exactly.
 */

const TZ_OFFSET_MS = 330 * 60_000;

export const DATE_MODES = ["all", "single", "range"] as const;
export type DateMode = (typeof DATE_MODES)[number];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Validate a `YYYY-MM-DD` literal; anything else → undefined. */
export function normalizeDayKey(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !DATE_RE.test(raw)) return undefined;
  const [y, m, d] = raw.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) {
    return undefined;
  }
  return raw;
}

export function normalizeDateMode(raw: unknown): DateMode {
  return typeof raw === "string" && (DATE_MODES as readonly string[]).includes(raw)
    ? (raw as DateMode)
    : "all";
}

/** IST calendar day (`YYYY-MM-DD`) for a UTC ISO instant. */
export function istDayKeyFromIso(iso: string): string {
  const d = new Date(new Date(iso).getTime() + TZ_OFFSET_MS);
  const p = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

/** IST calendar day for the last instant *before* an exclusive end boundary. */
export function istInclusiveEndDayKey(endIso: string): string {
  return istDayKeyFromIso(new Date(new Date(endIso).getTime() - 1).toISOString());
}

/** UTC instant of IST midnight starting the given day. */
export function istDayStartUtcIso(dayKey: string): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) - TZ_OFFSET_MS).toISOString();
}

/** UTC instant of IST midnight ending the given day (exclusive). */
export function istDayEndUtcIso(dayKey: string): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) + 86_400_000 - TZ_OFFSET_MS).toISOString();
}

export type CreatedDateFilter =
  | { mode: "all" }
  | { mode: "single"; day: string }
  | { mode: "range"; from: string; to: string };

/**
 * Normalize raw mode/from/to inputs into a filter. Incomplete or invalid
 * combinations degrade to `{ mode: "all" }`; an inverted range is swapped.
 */
export function normalizeCreatedDateFilter(
  rawMode: unknown,
  rawFrom: unknown,
  rawTo: unknown,
): CreatedDateFilter {
  const mode = normalizeDateMode(rawMode);
  const from = normalizeDayKey(rawFrom);
  const to = normalizeDayKey(rawTo);
  if (mode === "single") {
    return from ? { mode: "single", day: from } : { mode: "all" };
  }
  if (mode === "range") {
    if (!from || !to) return { mode: "all" };
    return from <= to ? { mode: "range", from, to } : { mode: "range", from: to, to: from };
  }
  return { mode: "all" };
}

/** Half-open UTC bounds for a created-date filter, or null when unfiltered. */
export function createdDateBounds(
  filter: CreatedDateFilter,
): { startIso: string; endIso: string } | null {
  if (filter.mode === "single") {
    return { startIso: istDayStartUtcIso(filter.day), endIso: istDayEndUtcIso(filter.day) };
  }
  if (filter.mode === "range") {
    return { startIso: istDayStartUtcIso(filter.from), endIso: istDayEndUtcIso(filter.to) };
  }
  return null;
}

/** Today's IST calendar day (`YYYY-MM-DD`). */
export function todayIstDayKey(): string {
  return istDayKeyFromIso(new Date().toISOString());
}
