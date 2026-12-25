import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from "lucide-react";
import type { NormalizedLead } from "../types";
import {
  cleanText,
  formatDateTime,
  formatHost,
  isEmailAddress,
  isSafeHttpUrl,
} from "../lib/format";
import { NotAvailable } from "./NotAvailable";

type SortKey =
  | "business_name"
  | "category"
  | "city"
  | "phone_number"
  | "email"
  | "website"
  | "address"
  | "rating"
  | "source"
  | "crawled_at";

type SortDirection = "asc" | "desc";

interface BusinessTableProps {
  leads: NormalizedLead[];
  loading: boolean;
  resetKey: string;
}

const COLUMNS: Array<{ key: SortKey; label: string }> = [
  { key: "business_name", label: "Business name" },
  { key: "category", label: "Category" },
  { key: "city", label: "City" },
  { key: "phone_number", label: "Phone" },
  { key: "email", label: "Email" },
  { key: "website", label: "Website" },
  { key: "address", label: "Address" },
  { key: "rating", label: "Rating" },
  { key: "source", label: "Source" },
  { key: "crawled_at", label: "Scraped" },
];

const PAGE_SIZES = [10, 25, 50];

function sortValue(
  lead: NormalizedLead,
  key: SortKey
): string | number | null {
  if (key === "rating") {
    const value = Number.parseFloat(String(lead.rating));
    return Number.isFinite(value) ? value : null;
  }
  if (key === "crawled_at") {
    const time = Date.parse(lead.crawled_at);
    return Number.isFinite(time) ? time : null;
  }
  return cleanText(lead[key]);
}

export function BusinessTable({
  leads,
  loading,
  resetKey,
}: BusinessTableProps) {
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    setPage(1);
  }, [resetKey]);

  const sortedLeads = useMemo(() => {
    if (!sortKey) return leads;
    const direction = sortDirection === "asc" ? 1 : -1;
    return leads
      .map((lead, index) => ({ lead, index }))
      .sort((a, b) => {
        const av = sortValue(a.lead, sortKey);
        const bv = sortValue(b.lead, sortKey);
        if (av === null && bv === null) return a.index - b.index;
        if (av === null) return 1;
        if (bv === null) return -1;
        if (typeof av === "number" && typeof bv === "number") {
          return av === bv ? a.index - b.index : (av - bv) * direction;
        }
        const compared = String(av).localeCompare(String(bv), undefined, {
          sensitivity: "base",
          numeric: true,
        });
        return compared === 0
          ? a.index - b.index
          : compared * direction;
      })
      .map((entry) => entry.lead);
  }, [leads, sortKey, sortDirection]);

  const total = sortedLeads.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  const end = Math.min(start + pageSize, total);
  const pageLeads = sortedLeads.slice(start, end);

  function handleSort(key: SortKey) {
    setPage(1);
    if (sortKey !== key) {
      setSortKey(key);
      setSortDirection("asc");
      return;
    }
    if (sortDirection === "asc") {
      setSortDirection("desc");
      return;
    }
    setSortKey(null);
    setSortDirection("asc");
  }

  if (loading) {
    return (
      <div
        className="space-y-3 px-5 py-5 sm:px-6"
        aria-busy="true"
        aria-label="Loading business results"
      >
        {[0, 1, 2, 3, 4, 5].map((row) => (
          <div
            key={row}
            className="grid grid-cols-2 items-center gap-4 sm:grid-cols-4"
          >
            <div className="h-4 w-40 animate-pulse rounded bg-muted" />
            <div className="h-4 w-28 animate-pulse rounded bg-muted" />
            <div className="h-4 w-24 animate-pulse rounded bg-muted" />
            <div className="h-4 w-32 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
    );
  }

  if (total === 0) return null;

  return (
    <div>
      <p className="border-b border-border bg-muted/40 px-5 py-2 text-xs text-muted-foreground sm:px-6 2xl:hidden">
        Scroll horizontally to view every column.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1360px] border-collapse text-left text-[13px]">
          <caption className="sr-only">
            Collected businesses with contact and source details
          </caption>
          <thead>
            <tr className="border-b border-border bg-muted/60">
              {COLUMNS.map((column) => {
                const isSorted = sortKey === column.key;
                const SortIcon = isSorted
                  ? sortDirection === "asc"
                    ? ArrowUp
                    : ArrowDown
                  : ArrowUpDown;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={
                      isSorted
                        ? sortDirection === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                    className="px-3.5 py-3 text-left text-xs font-medium text-muted-foreground whitespace-nowrap first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6"
                  >
                    <button
                      type="button"
                      onClick={() => handleSort(column.key)}
                      className="inline-flex items-center gap-1.5 rounded text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {column.label}
                      <SortIcon
                        className={`h-3 w-3 ${isSorted ? "text-primary" : "opacity-50"}`}
                        aria-hidden="true"
                      />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {pageLeads.map((lead, index) => {
              const name = cleanText(lead.business_name);
              const category = cleanText(lead.category);
              const city = cleanText(lead.city);
              const phone = cleanText(lead.phone_number);
              const email = cleanText(lead.email);
              const website = cleanText(lead.website);
              const address = cleanText(lead.address);
              const rating = cleanText(lead.rating);
              const reviews = cleanText(lead.reviews_count);
              const source = cleanText(lead.source);
              const scraped = cleanText(lead.crawled_at)
                ? formatDateTime(lead.crawled_at)
                : null;
              const hasScraped = scraped !== null && scraped !== "—";

              return (
                <tr
                  key={`${lead.s_no}-${name ?? "row"}-${start + index}`}
                  className="align-top transition-colors hover:bg-muted/40"
                >
                  <td className="px-3.5 py-3.5 first:pl-5 sm:first:pl-6">
                    <div className="max-w-[240px] min-w-[200px]">
                      {name ? (
                        <span className="font-medium text-foreground">
                          {name}
                        </span>
                      ) : (
                        <NotAvailable />
                      )}
                      {isSafeHttpUrl(lead.place_url) && (
                        <a
                          href={lead.place_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-0.5 flex items-center gap-1 text-xs text-primary hover:underline"
                        >
                          Google Maps
                          <ExternalLink
                            className="h-3 w-3 shrink-0"
                            aria-hidden="true"
                          />
                        </a>
                      )}
                    </div>
                  </td>
                  <td className="px-3.5 py-3.5">
                    {category ? (
                      <span className="block max-w-[160px] min-w-[110px] text-muted-foreground">
                        {category}
                      </span>
                    ) : (
                      <NotAvailable />
                    )}
                  </td>
                  <td className="px-3.5 py-3.5 whitespace-nowrap">
                    {city ? (
                      <span className="text-muted-foreground">{city}</span>
                    ) : (
                      <NotAvailable />
                    )}
                  </td>
                  <td className="px-3.5 py-3.5 whitespace-nowrap">
                    {phone ? (
                      <span className="tabular-nums text-foreground">
                        {phone}
                      </span>
                    ) : (
                      <NotAvailable />
                    )}
                  </td>
                  <td className="px-3.5 py-3.5">
                    {email && isEmailAddress(email) ? (
                      <a
                        href={`mailto:${email}`}
                        className="block max-w-[200px] min-w-[170px] break-all text-primary hover:underline"
                      >
                        {email}
                      </a>
                    ) : email ? (
                      <span className="block max-w-[200px] min-w-[170px] break-all text-muted-foreground">
                        {email}
                      </span>
                    ) : (
                      <NotAvailable />
                    )}
                  </td>
                  <td className="px-3.5 py-3.5">
                    {website ? (
                      isSafeHttpUrl(website) ? (
                        <a
                          href={website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block max-w-[170px] min-w-[120px] truncate text-primary hover:underline"
                          title={website}
                        >
                          {formatHost(website)}
                        </a>
                      ) : (
                        <span className="block max-w-[170px] min-w-[120px] break-all text-muted-foreground">
                          {website}
                        </span>
                      )
                    ) : (
                      <NotAvailable />
                    )}
                  </td>
                  <td className="px-3.5 py-3.5">
                    {address ? (
                      <span className="block max-w-[250px] min-w-[180px] text-xs leading-relaxed text-muted-foreground">
                        {address}
                      </span>
                    ) : (
                      <NotAvailable />
                    )}
                  </td>
                  <td className="px-3.5 py-3.5 whitespace-nowrap">
                    {rating ? (
                      <>
                        <span className="font-medium tabular-nums text-foreground">
                          {rating}
                        </span>
                        {reviews && (
                          <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">
                            {reviews} reviews
                          </span>
                        )}
                      </>
                    ) : (
                      <NotAvailable />
                    )}
                  </td>
                  <td className="px-3.5 py-3.5 whitespace-nowrap">
                    {source ? (
                      <span className="text-muted-foreground">{source}</span>
                    ) : (
                      <NotAvailable />
                    )}
                  </td>
                  <td className="px-3.5 py-3.5 pr-5 whitespace-nowrap tabular-nums sm:pr-6">
                    {hasScraped ? (
                      <span
                        className="text-muted-foreground"
                        title={lead.crawled_at}
                      >
                        {scraped}
                      </span>
                    ) : (
                      <NotAvailable />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-3 border-t border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p className="text-xs text-muted-foreground tabular-nums">
          Showing{" "}
          <span className="font-medium text-foreground">{start + 1}</span>–
          <span className="font-medium text-foreground">{end}</span> of{" "}
          <span className="font-medium text-foreground">
            {total.toLocaleString()}
          </span>{" "}
          {total === 1 ? "business" : "businesses"}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            Rows per page
            <span className="relative">
              <select
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(1);
                }}
                className="appearance-none rounded-lg border border-border-strong bg-surface py-1.5 pl-2.5 pr-7 text-xs font-medium text-foreground"
              >
                {PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle-foreground"
                aria-hidden="true"
              />
            </span>
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage(safePage - 1)}
              disabled={safePage <= 1}
              aria-label="Previous page"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-strong bg-surface text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="text-xs text-muted-foreground tabular-nums">
              Page {safePage} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage(safePage + 1)}
              disabled={safePage >= totalPages}
              aria-label="Next page"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-strong bg-surface text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
