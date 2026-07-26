import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  ChevronLeft,
  ChevronRight,
  Home,
  Image as ImageIcon,
  MessageSquareQuote,
  Plus,
  RefreshCw,
  User,
} from "lucide-react";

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
import { CanView } from "@/lib/permission-gate";
import {
  listTestimonials,
  TESTIMONIAL_CATEGORIES,
  TESTIMONIAL_CATEGORY_LABELS,
  TESTIMONIAL_STATUSES,
  type TestimonialListResult,
} from "@/lib/testimonials.functions";

type TestimonialsSearch = {
  q?: string;
  status?: string;
  category?: string;
  page?: number;
};

const VALID_STATUSES = new Set<string>(TESTIMONIAL_STATUSES);
const VALID_CATEGORIES = new Set<string>(TESTIMONIAL_CATEGORIES);

export const Route = createFileRoute("/admin/testimonials/")({
  ssr: false,
  validateSearch: (raw: Record<string, unknown>): TestimonialsSearch => {
    const out: TestimonialsSearch = {};
    if (typeof raw.q === "string" && raw.q.length > 0) out.q = raw.q.slice(0, 100);
    if (typeof raw.status === "string" && VALID_STATUSES.has(raw.status)) out.status = raw.status;
    if (typeof raw.category === "string" && VALID_CATEGORIES.has(raw.category))
      out.category = raw.category;
    const pageNum = typeof raw.page === "number" ? raw.page : Number(raw.page);
    if (Number.isFinite(pageNum) && pageNum > 1) out.page = Math.floor(pageNum);
    return out;
  },
  head: () => ({
    meta: [
      { title: "Testimonials · Wayvolve Admin" },
      { name: "description", content: "Manage client testimonials." },
      { property: "og:title", content: "Testimonials · Wayvolve Admin" },
      { property: "og:description", content: "Manage client testimonials." },
    ],
  }),
  component: () => (
    <RequireAuth permission="content.view">
      <TestimonialsListPage />
    </RequireAuth>
  ),
});

const PAGE_SIZE = 20;
const TESTIMONIALS_LIST_STATE_KEY = "wayvolve:admin:testimonials:list-state";

function normalizeTestimonialsSearch(input: TestimonialsSearch): TestimonialsSearch {
  const out: TestimonialsSearch = {};
  if (typeof input.q === "string" && input.q.length > 0) out.q = input.q.slice(0, 100);
  if (typeof input.status === "string" && VALID_STATUSES.has(input.status)) {
    out.status = input.status;
  }
  if (typeof input.category === "string" && VALID_CATEGORIES.has(input.category)) {
    out.category = input.category;
  }
  const pageNum = typeof input.page === "number" ? input.page : Number(input.page);
  if (Number.isFinite(pageNum) && pageNum > 1) out.page = Math.floor(pageNum);
  return out;
}

function hasTestimonialsListState(state: TestimonialsSearch): boolean {
  return Boolean(state.q || state.status || state.category || (state.page && state.page > 1));
}

function canUseSessionStorage(): boolean {
  return typeof window !== "undefined" && typeof window.sessionStorage !== "undefined";
}

function clearTestimonialsListState(): void {
  if (!canUseSessionStorage()) return;
  try {
    window.sessionStorage.removeItem(TESTIMONIALS_LIST_STATE_KEY);
  } catch {
    /* ignore unavailable storage */
  }
}

function readTestimonialsListState(): TestimonialsSearch | null {
  if (!canUseSessionStorage()) return null;
  try {
    const raw = window.sessionStorage.getItem(TESTIMONIALS_LIST_STATE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      clearTestimonialsListState();
      return null;
    }
    const normalized = normalizeTestimonialsSearch(parsed as TestimonialsSearch);
    if (!hasTestimonialsListState(normalized)) {
      clearTestimonialsListState();
      return null;
    }
    return normalized;
  } catch {
    clearTestimonialsListState();
    return null;
  }
}

function writeTestimonialsListState(state: TestimonialsSearch): void {
  const normalized = normalizeTestimonialsSearch(state);
  if (!hasTestimonialsListState(normalized)) {
    clearTestimonialsListState();
    return;
  }
  if (!canUseSessionStorage()) return;
  try {
    window.sessionStorage.setItem(TESTIMONIALS_LIST_STATE_KEY, JSON.stringify(normalized));
  } catch {
    /* ignore unavailable storage */
  }
}

function statusTone(status: string): StatusTone {
  switch (status) {
    case "Published":
      return "success";
    case "Draft":
      return "warning";
    case "Unpublished":
      return "neutral";
    default:
      return "neutral";
  }
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
    });
  } catch {
    return iso ?? "—";
  }
}

function TestimonialsListPage() {
  const urlSearch = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const urlHasListState = hasTestimonialsListState(urlSearch);
  const [listStateReady, setListStateReady] = useState(
    () => urlHasListState || readTestimonialsListState() === null,
  );
  const initialRestoreCheckedRef = useRef(false);
  const intentionalCleanRef = useRef(false);

  const search = urlSearch.q ?? "";
  const status = urlSearch.status ?? "";
  const category = urlSearch.category ?? "";
  const page = urlSearch.page ?? 1;

  // Local search input state (kept responsive while debouncing writes to URL).
  const [searchInput, setSearchInput] = useState(search);
  const lastUrlSearchRef = useRef(search);

  useEffect(() => {
    if (initialRestoreCheckedRef.current) return;
    initialRestoreCheckedRef.current = true;
    if (urlHasListState) {
      setListStateReady(true);
      return;
    }
    const savedState = readTestimonialsListState();
    if (!savedState) {
      setListStateReady(true);
      return;
    }
    void navigate({ search: savedState, replace: true }).finally(() => setListStateReady(true));
  }, [navigate, urlHasListState]);

  useEffect(() => {
    if (!listStateReady) return;
    const normalized = normalizeTestimonialsSearch({
      q: search || undefined,
      status: status || undefined,
      category: category || undefined,
      page,
    });
    if (hasTestimonialsListState(normalized)) {
      intentionalCleanRef.current = false;
      writeTestimonialsListState(normalized);
      return;
    }
    if (intentionalCleanRef.current) {
      intentionalCleanRef.current = false;
      clearTestimonialsListState();
    }
  }, [category, listStateReady, page, search, status]);

  const rememberIntentionalClean = (nextState: TestimonialsSearch) => {
    if (hasTestimonialsListState(nextState)) return;
    intentionalCleanRef.current = true;
    clearTestimonialsListState();
  };

  // Sync local input when the URL changes externally (back/forward, clear, etc.).
  useEffect(() => {
    if (search !== lastUrlSearchRef.current) {
      lastUrlSearchRef.current = search;
      setSearchInput(search);
    }
  }, [search]);

  // Debounce writing searchInput → URL.
  useEffect(() => {
    if (searchInput === search) return;
    const handle = setTimeout(() => {
      lastUrlSearchRef.current = searchInput;
      rememberIntentionalClean(
        normalizeTestimonialsSearch({
          q: searchInput ? searchInput : undefined,
          status: status || undefined,
          category: category || undefined,
          page: undefined,
        }),
      );
      navigate({
        search: (prev: TestimonialsSearch) =>
          normalizeTestimonialsSearch({
            ...prev,
            q: searchInput ? searchInput : undefined,
            page: undefined,
          }),
        replace: true,
      });
    }, 300);
    return () => clearTimeout(handle);
  }, [category, navigate, search, searchInput, status]);

  const setStatus = (value: string) => {
    rememberIntentionalClean(
      normalizeTestimonialsSearch({
        q: search || undefined,
        status: value || undefined,
        category: category || undefined,
        page: undefined,
      }),
    );
    navigate({
      search: (prev: TestimonialsSearch) =>
        normalizeTestimonialsSearch({
          ...prev,
          status: value || undefined,
          page: undefined,
        }),
    });
  };
  const setCategory = (value: string) => {
    rememberIntentionalClean(
      normalizeTestimonialsSearch({
        q: search || undefined,
        status: status || undefined,
        category: value || undefined,
        page: undefined,
      }),
    );
    navigate({
      search: (prev: TestimonialsSearch) =>
        normalizeTestimonialsSearch({
          ...prev,
          category: value || undefined,
          page: undefined,
        }),
    });
  };
  const setPage = (updater: (p: number) => number) => {
    const next = Math.max(1, updater(page));
    rememberIntentionalClean(
      normalizeTestimonialsSearch({
        q: search || undefined,
        status: status || undefined,
        category: category || undefined,
        page: next > 1 ? next : undefined,
      }),
    );
    navigate({
      search: (prev: TestimonialsSearch) =>
        normalizeTestimonialsSearch({ ...prev, page: next > 1 ? next : undefined }),
    });
  };

  const query = useQuery<TestimonialListResult>({
    queryKey: ["testimonials", { search, status, category, page }],
    queryFn: () =>
      listTestimonials({
        data: {
          page,
          pageSize: PAGE_SIZE,
          search: search || undefined,
          status: status || null,
          category: category || null,
        },
      }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    enabled: listStateReady,
  });

  // If the current page is out of range for a filtered result set, fall back to page 1.
  useEffect(() => {
    if (!query.data) return;
    if (page > 1 && query.data.rows.length === 0) {
      rememberIntentionalClean(
        normalizeTestimonialsSearch({
          q: search || undefined,
          status: status || undefined,
          category: category || undefined,
          page: undefined,
        }),
      );
      navigate({
        search: (prev: TestimonialsSearch) =>
          normalizeTestimonialsSearch({ ...prev, page: undefined }),
        replace: true,
      });
    }
  }, [category, navigate, page, query.data, search, status]);

  const rows = query.data?.rows ?? [];
  const total = query.data?.total ?? null;
  const from = rows.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = rows.length === 0 ? 0 : from + rows.length - 1;
  const hasNext = total != null ? to < total : rows.length === PAGE_SIZE;
  const hasPrev = page > 1;

  const rangeLabel = useMemo(() => {
    if (rows.length === 0) return "0 testimonials";
    if (total != null) return `${from}–${to} of ${total}`;
    return `${from}–${to}`;
  }, [rows.length, from, to, total]);

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Content"
          title="Testimonials"
          description="Client testimonials visible to your role."
          breadcrumbs={
            <Breadcrumbs
              items={[
                { label: "Home", href: "/" },
                { label: "Content" },
                { label: "Testimonials" },
              ]}
            />
          }
          actions={
            <div className="flex items-center gap-3">
              <span className="text-xs text-muted-foreground" aria-live="polite">
                {rangeLabel}
              </span>
              <CanView permission="content.create">
                <Link
                  to="/admin/testimonials/new"
                  className="inline-flex h-9 items-center rounded-full bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="mr-1.5 h-4 w-4" aria-hidden />
                  New testimonial
                </Link>
              </CanView>
            </div>
          }
        />

        <SectionCard
          title="All testimonials"
          description="Filtering, search and pagination run server-side under Supabase RLS."
        >
          <FilterBar className="mb-4">
            <input
              type="search"
              aria-label="Search testimonials"
              placeholder="Search client, company, quote, slug…"
              value={searchInput}
              maxLength={100}
              onChange={(e) => setSearchInput(e.target.value.slice(0, 100))}
              className="h-10 min-w-0 flex-1 rounded-full border border-border bg-surface px-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-md"
            />
            <select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="h-10 rounded-full border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">All statuses</option>
              {TESTIMONIAL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-10 rounded-full border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">All categories</option>
              {TESTIMONIAL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {TESTIMONIAL_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </FilterBar>

          {query.isError ? (
            <ErrorState
              title="Couldn't load testimonials"
              description="Please try again in a moment."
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
            (() => {
              const filtersActive = !!(search || status || category);
              const isTrulyEmpty = !filtersActive && total === 0;
              return isTrulyEmpty ? (
                <EmptyState
                  icon={MessageSquareQuote}
                  title="No testimonials yet"
                  description="Create your first testimonial to get started."
                  action={
                    <CanView permission="content.create">
                      <Link
                        to="/admin/testimonials/new"
                        className="inline-flex h-9 items-center rounded-full bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Plus className="mr-1.5 h-4 w-4" aria-hidden />
                        New testimonial
                      </Link>
                    </CanView>
                  }
                />
              ) : (
                <EmptyState
                  icon={MessageSquareQuote}
                  title="No testimonials match"
                  description="Try clearing your filters or adjusting your search."
                />
              );
            })()
          ) : (
            <div className="hidden md:block">
              <DataTableShell
                caption="Testimonials"
                columns={[
                  "Client",
                  "Company",
                  "Category",
                  "Status",
                  "Home",
                  "Media",
                  "Metrics",
                  "Order",
                  "Updated",
                  "",
                ]}
              >
                {rows.map((r) => {
                  const metricCount =
                    (r.metric_1_value && r.metric_1_label ? 1 : 0) +
                    (r.metric_2_value && r.metric_2_label ? 1 : 0);
                  const categoryLabel =
                    (TESTIMONIAL_CATEGORY_LABELS as Record<string, string>)[r.category] ??
                    r.category;
                  return (
                    <tr key={r.id} className="border-b border-border last:border-b-0">
                      <td className="px-4 py-3 text-sm text-foreground">
                        <Link
                          to="/admin/testimonials/$testimonialId"
                          params={{ testimonialId: r.id }}
                          className="rounded-sm font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {r.client_name}
                        </Link>
                        {r.client_role ? (
                          <div className="text-xs text-muted-foreground">{r.client_role}</div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">
                        {r.company_name ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{categoryLabel}</td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={statusTone(r.status)}>{r.status}</StatusBadge>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {r.show_on_home ? (
                          <span className="inline-flex items-center gap-1 text-success">
                            <Home className="h-3.5 w-3.5" aria-hidden />
                            Yes
                          </span>
                        ) : (
                          <span className="text-muted-foreground">No</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        <span className="flex items-center gap-2">
                          <span
                            className={
                              r.company_logo_path ? "text-foreground" : "text-muted-foreground/60"
                            }
                            title={r.company_logo_path ? "Logo attached" : "No logo"}
                          >
                            <ImageIcon className="h-3.5 w-3.5" aria-hidden />
                            <span className="sr-only">
                              {r.company_logo_path ? "Logo attached" : "No logo"}
                            </span>
                          </span>
                          <span
                            className={
                              r.client_photo_path ? "text-foreground" : "text-muted-foreground/60"
                            }
                            title={r.client_photo_path ? "Photo attached" : "No photo"}
                          >
                            <User className="h-3.5 w-3.5" aria-hidden />
                            <span className="sr-only">
                              {r.client_photo_path ? "Photo attached" : "No photo"}
                            </span>
                          </span>
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{metricCount}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{r.display_order}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {formatDate(r.updated_at)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to="/admin/testimonials/$testimonialId"
                          params={{ testimonialId: r.id }}
                          className="inline-flex h-8 items-center rounded-full border border-border bg-surface-2 px-3 text-xs font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Open
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </DataTableShell>
            </div>
          )}

          {rows.length > 0 && (
            <ul className="flex flex-col gap-3 md:hidden">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link
                    to="/admin/testimonials/$testimonialId"
                    params={{ testimonialId: r.id }}
                    className="block rounded-2xl border border-border bg-surface p-4 text-sm hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate font-medium text-foreground">{r.client_name}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {r.company_name ?? "—"}
                        </div>
                      </div>
                      <StatusBadge tone={statusTone(r.status)}>{r.status}</StatusBadge>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
                      <span>
                        {(TESTIMONIAL_CATEGORY_LABELS as Record<string, string>)[r.category] ??
                          r.category}
                      </span>
                      <span>·</span>
                      <span>Order {r.display_order}</span>
                      {r.show_on_home ? (
                        <>
                          <span>·</span>
                          <span className="text-success">Home</span>
                        </>
                      ) : null}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">{rangeLabel}</span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={!hasPrev || query.isFetching}
              >
                <ChevronLeft className="mr-1 h-4 w-4" aria-hidden />
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => setPage((p) => p + 1)}
                disabled={!hasNext || query.isFetching}
              >
                Next
                <ChevronRight className="ml-1 h-4 w-4" aria-hidden />
              </Button>
            </div>
          </div>
        </SectionCard>
      </div>
    </AppShell>
  );
}
