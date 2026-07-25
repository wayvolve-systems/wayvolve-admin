import { useEffect, useRef } from "react";

/**
 * Small typed sessionStorage-backed draft helpers.
 *
 * - Storage is scoped to sessionStorage only (never localStorage).
 * - All keys carry a Wayvolve prefix + explicit schema version so we can
 *   safely evolve the shape without applying stale drafts to new forms.
 * - Every access is SSR-safe and never throws — malformed payloads, quota
 *   errors, or private-mode failures are all silently ignored.
 */

const KEY_PREFIX = "wv-draft:";
export const DEFAULT_DRAFT_SCHEMA_VERSION = 1;

type Envelope<T> = { v: number; ts: number; data: T };

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.sessionStorage !== "undefined";
}

function isEnvelope(value: unknown): value is Envelope<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    "v" in value &&
    "data" in value &&
    typeof (value as { v: unknown }).v === "number"
  );
}

/**
 * Compose a stable storage key from ordered parts.
 * Falsy parts are skipped so callers can pass optional ids.
 */
export function buildDraftKey(parts: ReadonlyArray<string | null | undefined>): string {
  return KEY_PREFIX + parts.filter((p): p is string => !!p && p.length > 0).join(":");
}

export function readDraft<T>(
  key: string,
  expectedVersion: number = DEFAULT_DRAFT_SCHEMA_VERSION,
): T | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isEnvelope(parsed)) return null;
    if (parsed.v !== expectedVersion) return null;
    return parsed.data as T;
  } catch {
    return null;
  }
}

export function writeDraft<T>(
  key: string,
  data: T,
  version: number = DEFAULT_DRAFT_SCHEMA_VERSION,
): void {
  if (!isBrowser()) return;
  try {
    const env: Envelope<T> = { v: version, ts: Date.now(), data };
    window.sessionStorage.setItem(key, JSON.stringify(env));
  } catch {
    /* quota / disabled storage — ignore */
  }
}

export function clearDraft(key: string | null | undefined): void {
  if (!isBrowser() || !key) return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/**
 * Debounced autosave. Writes `value` to sessionStorage under `key` after
 * `debounceMs` of inactivity. Timers are cleared on unmount and on key
 * changes so a form remounting for a different record never overwrites the
 * previous record's draft.
 */
export function useAutosaveDraft<T>(
  key: string | null,
  value: T,
  opts?: {
    enabled?: boolean;
    version?: number;
    debounceMs?: number;
    /** When true, skip persisting (e.g. no meaningful changes yet). */
    skip?: boolean;
    /** Fired after each successful debounced write. */
    onSaved?: () => void;
  },
): void {
  const enabled = opts?.enabled !== false && !!key;
  const version = opts?.version ?? DEFAULT_DRAFT_SCHEMA_VERSION;
  const debounceMs = opts?.debounceMs ?? 400;
  const skip = opts?.skip === true;
  const onSavedRef = useRef<(() => void) | undefined>(opts?.onSaved);
  onSavedRef.current = opts?.onSaved;
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled || !key || skip || !isBrowser()) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      writeDraft(key, value, version);
      timerRef.current = null;
      onSavedRef.current?.();
    }, debounceMs);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [key, value, enabled, version, debounceMs, skip]);
}
