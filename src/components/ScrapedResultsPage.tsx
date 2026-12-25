import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Building2,
  CheckCircle2,
  ChevronDown,
  Database,
  Download,
  Play,
  RefreshCw,
  Search,
} from "lucide-react";
import { api } from "../lib/api";
import type {
  ApiStatus,
  AvailableRunSummary,
  DashboardStats,
  DownloadFormat,
  GitHubConfigStatus,
  JobRecord,
  ResultsPayload,
} from "../types";
import { formatDate } from "../lib/format";
import { ApiStatusBadge, ConnectionNotice } from "./ApiStatusBadge";
import { BusinessTable } from "./BusinessTable";
import { JobHistoryTable } from "./JobHistoryTable";
import { JobDetailsDialog } from "./JobDetailsDialog";

interface ScrapedResultsPageProps {
  apiStatus: ApiStatus;
  config: GitHubConfigStatus | null;
  jobs: JobRecord[];
  stats: DashboardStats;
  jobsLoading: boolean;
  jobsError: string | null;
  results: ResultsPayload | null;
  availableRuns: AvailableRunSummary[];
  selectedRunId: number | null;
  resultsLoading: boolean;
  resultsError: string | null;
  onRefresh: () => Promise<void>;
  onRetryResults: () => void;
  onSelectRun: (runId: number) => void;
  onViewResults: (runId: number) => void;
  onOpenScraper: () => void;
}

const FIELD_CLASS =
  "w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-[13px] text-foreground transition-colors placeholder:text-subtle-foreground focus:border-primary";
const EXPORT_BUTTON_CLASS =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-2 text-[13px] font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50";
const PRIMARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-[13px] font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary-hover";

const EXPORT_FORMATS: Array<{ format: DownloadFormat; label: string }> = [
  { format: "csv", label: "CSV" },
  { format: "xlsx", label: "Excel" },
  { format: "json", label: "JSON" },
];

export function ScrapedResultsPage({
  apiStatus,
  config,
  jobs,
  stats,
  jobsLoading,
  jobsError,
  results,
  availableRuns,
  selectedRunId,
  resultsLoading,
  resultsError,
  onRefresh,
  onRetryResults,
  onSelectRun,
  onViewResults,
  onOpenScraper,
}: ScrapedResultsPageProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [cityFilter, setCityFilter] = useState("all");
  const [detailsJob, setDetailsJob] = useState<JobRecord | null>(null);

  const activeRunId = selectedRunId ?? results?.run_id ?? null;
  const leads = results?.leads ?? [];
  const statsPending = jobsLoading && jobs.length === 0;

  useEffect(() => {
    setSearch("");
    setCategoryFilter("all");
    setCityFilter("all");
  }, [activeRunId]);

  const uniqueCategories = useMemo(
    () =>
      Array.from(new Set(leads.map((lead) => lead.category).filter(Boolean))).sort(
        (a, b) => a.localeCompare(b)
      ),
    [leads]
  );

  const uniqueCities = useMemo(
    () =>
      Array.from(new Set(leads.map((lead) => lead.city).filter(Boolean))).sort(
        (a, b) => a.localeCompare(b)
      ),
    [leads]
  );

  const activeCategory =
    categoryFilter !== "all" && uniqueCategories.includes(categoryFilter)
      ? categoryFilter
      : "all";
  const activeCity =
    cityFilter !== "all" && uniqueCities.includes(cityFilter)
      ? cityFilter
      : "all";

  const filteredLeads = useMemo(() => {
    const query = search.trim().toLowerCase();
    return leads.filter((lead) => {
      if (activeCategory !== "all" && lead.category !== activeCategory) {
        return false;
      }
      if (activeCity !== "all" && lead.city !== activeCity) {
        return false;
      }
      if (!query) return true;
      return lead.business_name.toLowerCase().includes(query);
    });
  }, [leads, search, activeCategory, activeCity]);

  const hasActiveFilters =
    search.trim() !== "" || activeCategory !== "all" || activeCity !== "all";

  const resetKey = `${activeRunId ?? "none"}:${activeCategory}:${activeCity}:${search.trim().toLowerCase()}`;

  const summaryCards: Array<{
    label: string;
    value: number;
    Icon: typeof Database;
    iconClass: string;
  }> = [
    {
      label: "Total scraping jobs",
      value: stats.total_jobs,
      Icon: Database,
      iconClass: "bg-primary-soft text-primary",
    },
    {
      label: "Completed jobs",
      value: stats.completed_jobs,
      Icon: CheckCircle2,
      iconClass: "bg-success-soft text-success",
    },
    {
      label: "Running jobs",
      value: stats.running_jobs,
      Icon: Activity,
      iconClass: "bg-primary-soft text-primary",
    },
    {
      label: "Total businesses collected",
      value: stats.total_businesses_collected,
      Icon: Building2,
      iconClass: "bg-primary-soft text-primary",
    },
  ];

  async function handleRefreshAll() {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }

  function handleRunChange(value: string) {
    const runId = Number(value);
    if (!Number.isFinite(runId) || runId <= 0) return;
    setSearch("");
    setCategoryFilter("all");
    setCityFilter("all");
    onSelectRun(runId);
  }

  function clearFilters() {
    setSearch("");
    setCategoryFilter("all");
    setCityFilter("all");
  }

  const selectedRun = availableRuns.find((run) => run.run_id === activeRunId);
  const runNotInOptions =
    activeRunId !== null &&
    !availableRuns.some((run) => run.run_id === activeRunId);
  const resultsReadyForRun =
    results !== null && results.run_id === activeRunId && !resultsLoading;
  const canExport = resultsReadyForRun && leads.length > 0;

  const runDisplay =
    activeRunId === null
      ? null
      : selectedRun?.run_number !== null &&
          selectedRun?.run_number !== undefined
        ? `Run #${selectedRun.run_number}`
        : `Run #${activeRunId}`;
  const jobDisplay = results?.job_id || selectedRun?.job_id || null;
  const businessSubtitle = resultsLoading
    ? "Loading collected businesses..."
    : resultsReadyForRun && activeRunId !== null
      ? `${runDisplay}${jobDisplay ? ` · ${jobDisplay}` : ""} · ${leads.length.toLocaleString()} ${leads.length === 1 ? "business" : "businesses"}${results?.artifact_name ? ` · ${results.artifact_name}` : ""}`
      : "Choose a completed job to inspect the businesses it collected.";

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground text-balance sm:text-[28px]">
            Scraped Results
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Review scraping history, inspect collected businesses, and export
            the dataset.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {apiStatus !== "not-configured" && (
            <ApiStatusBadge status={apiStatus} config={config} />
          )}
          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            disabled={refreshing}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 py-2 text-[13px] font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </header>

      {apiStatus !== "not-configured" && (
        <ConnectionNotice status={apiStatus} config={config} />
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map(({ label, value, Icon, iconClass }) => (
          <div
            key={label}
            className="rounded-2xl border border-border bg-surface p-5 shadow-card"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="text-[13px] font-medium text-muted-foreground">
                {label}
              </p>
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${iconClass}`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            {statsPending ? (
              <span
                className="mt-3 block h-8 w-20 animate-pulse rounded bg-muted"
                aria-hidden="true"
              />
            ) : (
              <p className="mt-3 font-display text-3xl font-bold leading-none tracking-tight text-foreground tabular-nums">
                {value.toLocaleString()}
              </p>
            )}
          </div>
        ))}
      </div>

      {jobsError && (
        <div
          role="alert"
          className="rounded-xl border border-danger/20 bg-danger-soft px-4 py-3 text-[13px] leading-relaxed text-danger"
        >
          {jobsError}
        </div>
      )}

      <section
        aria-labelledby="history-heading"
        className="rounded-2xl border border-border bg-surface shadow-card"
      >
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-border px-5 py-4 sm:px-6">
          <div>
            <h2
              id="history-heading"
              className="font-display text-base font-semibold text-foreground"
            >
              Scraping history
            </h2>
            <p className="mt-1 text-[13px] text-muted-foreground">
              Every workflow run with its categories, cities, and outputs.
            </p>
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            {jobs.length} {jobs.length === 1 ? "job" : "jobs"}
          </span>
        </div>
        <JobHistoryTable
          jobs={jobs}
          loading={jobsLoading}
          onViewResults={onViewResults}
          onOpenDetails={setDetailsJob}
          onOpenScraper={onOpenScraper}
        />
      </section>

      <section
        aria-labelledby="business-heading"
        className="rounded-2xl border border-border bg-surface shadow-card"
      >
        <div className="flex flex-col gap-4 border-b border-border px-5 py-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h2
              id="business-heading"
              className="font-display text-base font-semibold text-foreground"
            >
              Business results
            </h2>
            <p className="mt-1 break-words text-[13px] text-muted-foreground">
              {businessSubtitle}
            </p>
          </div>
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Export options"
          >
            {canExport ? (
              EXPORT_FORMATS.map((item) => (
                <a
                  key={item.format}
                  href={api.downloadUrl(activeRunId!, item.format)}
                  download
                  className={EXPORT_BUTTON_CLASS}
                  title={`Download ${item.label} for run #${activeRunId}`}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {item.label}
                </a>
              ))
            ) : (
              EXPORT_FORMATS.map((item) => (
                <button
                  key={item.format}
                  type="button"
                  disabled
                  className={EXPORT_BUTTON_CLASS}
                  title="Export becomes available once a completed run has businesses."
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {item.label}
                </button>
              ))
            )}
          </div>
        </div>

        <div className="border-b border-border px-5 py-4 sm:px-6">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-12">
            <div className="relative md:col-span-2 xl:col-span-4">
              <label htmlFor="results-search" className="sr-only">
                Search businesses by name
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
                aria-hidden="true"
              />
              <input
                id="results-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by business name..."
                className={`${FIELD_CLASS} pl-9`}
              />
            </div>

            <div className="relative md:col-span-2 xl:col-span-3">
              <label htmlFor="results-job" className="sr-only">
                Filter by scraping job
              </label>
              <select
                id="results-job"
                value={activeRunId ?? ""}
                onChange={(event) => handleRunChange(event.target.value)}
                disabled={availableRuns.length === 0}
                className={`${FIELD_CLASS} appearance-none pr-8 disabled:cursor-not-allowed disabled:bg-muted disabled:text-subtle-foreground`}
              >
                {availableRuns.length === 0 && !runNotInOptions ? (
                  <option value="">No completed jobs yet</option>
                ) : (
                  <>
                    {runNotInOptions && activeRunId !== null && (
                      <option value={activeRunId}>Run #{activeRunId}</option>
                    )}
                    {availableRuns.map((run) => (
                      <option key={run.run_id} value={run.run_id}>
                        {run.job_id} · Run #{run.run_number ?? run.run_id}
                        {run.completed_at
                          ? ` · ${formatDate(run.completed_at)}`
                          : ""}
                      </option>
                    ))}
                  </>
                )}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
                aria-hidden="true"
              />
            </div>

            <div className="relative xl:col-span-2">
              <label htmlFor="results-category" className="sr-only">
                Filter by category
              </label>
              <select
                id="results-category"
                value={activeCategory}
                onChange={(event) => setCategoryFilter(event.target.value)}
                className={`${FIELD_CLASS} appearance-none pr-8`}
              >
                <option value="all">All categories</option>
                {uniqueCategories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
                aria-hidden="true"
              />
            </div>

            <div className="relative xl:col-span-3">
              <label htmlFor="results-city" className="sr-only">
                Filter by city
              </label>
              <select
                id="results-city"
                value={activeCity}
                onChange={(event) => setCityFilter(event.target.value)}
                className={`${FIELD_CLASS} appearance-none pr-8`}
              >
                <option value="all">All cities</option>
                {uniqueCities.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
                aria-hidden="true"
              />
            </div>
          </div>

          {hasActiveFilters && leads.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="tabular-nums">
                {filteredLeads.length.toLocaleString()} of{" "}
                {leads.length.toLocaleString()} businesses match.
              </span>
              <button
                type="button"
                onClick={clearFilters}
                className="font-medium text-primary hover:underline"
              >
                Clear filters
              </button>
            </div>
          )}
        </div>

        {resultsError && (
          <div
            role="alert"
            className="mx-5 mt-4 flex flex-col gap-2 rounded-lg border border-danger/20 bg-danger-soft px-4 py-3 text-[13px] text-danger sm:mx-6 sm:flex-row sm:items-center sm:justify-between"
          >
            <span>{resultsError}</span>
            <button
              type="button"
              onClick={onRetryResults}
              className="self-start rounded-lg border border-danger/25 bg-surface px-3 py-1.5 text-xs font-medium text-danger transition-colors hover:bg-danger-soft sm:self-auto"
            >
              Retry
            </button>
          </div>
        )}

        {!resultsError &&
          (resultsLoading ? (
            <BusinessTable leads={[]} loading resetKey={resetKey} />
          ) : activeRunId === null || results === null ? (
            <div className="px-5 py-12 text-center sm:px-6">
              <h3 className="font-display text-[15px] font-semibold text-foreground">
                No completed runs with results yet
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-muted-foreground">
                Run a scraping job and wait for GitHub Actions to finish. The
                collected businesses load here automatically once an artifact
                is available.
              </p>
              <button
                type="button"
                onClick={onOpenScraper}
                className={`${PRIMARY_BUTTON} mt-4`}
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                Go to Live Scraper
              </button>
            </div>
          ) : leads.length === 0 ? (
            <div className="px-5 py-12 text-center sm:px-6">
              <h3 className="font-display text-[15px] font-semibold text-foreground">
                This run collected no businesses
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-muted-foreground">
                The crawler finished without returning matching businesses for
                the selected categories and cities. Try a broader category or
                another city.
              </p>
            </div>
          ) : filteredLeads.length === 0 ? (
            <div className="px-5 py-12 text-center sm:px-6">
              <h3 className="font-display text-[15px] font-semibold text-foreground">
                No businesses match your filters
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-muted-foreground">
                Clear or broaden your search, category, or city filters to see
                more collected businesses.
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 inline-flex items-center justify-center rounded-lg border border-border-strong bg-surface px-4 py-2 text-[13px] font-medium text-foreground transition-colors hover:bg-muted"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <BusinessTable
              leads={filteredLeads}
              loading={false}
              resetKey={resetKey}
            />
          ))}
      </section>

      <JobDetailsDialog
        job={detailsJob}
        onClose={() => setDetailsJob(null)}
      />
    </div>
  );
}
