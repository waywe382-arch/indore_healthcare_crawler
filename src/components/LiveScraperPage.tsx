import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Info,
  Loader2,
  Lock,
  MapPin,
  Play,
  RefreshCw,
  Square,
  XCircle,
} from "lucide-react";
import { api, ApiError } from "../lib/api";
import { formatDateTime, isSafeHttpUrl } from "../lib/format";
import type {
  ActiveJobState,
  ActiveJobStatusKey,
  ApiStatus,
  GitHubConfigStatus,
} from "../types";
import { ApiStatusBadge, ConnectionNotice } from "./ApiStatusBadge";
import { TagInput, mergeTags } from "./TagInput";
import { Modal } from "./Modal";

interface LiveScraperPageProps {
  apiStatus: ApiStatus;
  config: GitHubConfigStatus | null;
  locked: boolean;
  lockMessage: string | null;
  activeJob: ActiveJobState | null;
  jobLoading: boolean;
  jobError: string | null;
  onRefreshJob: () => Promise<void>;
  onJobStarted: (job: ActiveJobState) => void;
  onJobAcknowledged: (jobId: string) => Promise<void>;
  onCancelRun: (runId: number) => Promise<void>;
  onConflictDetected: (message: string, job?: ActiveJobState | null) => void;
}

const CATEGORY_SUGGESTIONS = [
  "Dentist",
  "Bakery",
  "Hospital",
  "Hotel",
  "Gym",
  "Software Company",
];

const RESULT_LIMIT_PER_COMBINATION = 5;

const PRIMARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60";
const SECONDARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-border-strong bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60";

const STATUS_BADGE_STYLES: Record<
  ActiveJobStatusKey,
  { container: string; Icon: typeof Clock; spin?: boolean }
> = {
  preparing: {
    container: "border-primary/25 bg-primary-soft text-primary",
    Icon: Loader2,
    spin: true,
  },
  queued: {
    container: "border-warning/25 bg-warning-soft text-warning",
    Icon: Clock,
  },
  running: {
    container: "border-primary/25 bg-primary-soft text-primary",
    Icon: Loader2,
    spin: true,
  },
  processing: {
    container: "border-primary/25 bg-primary-soft text-primary",
    Icon: Loader2,
    spin: true,
  },
  completed: {
    container: "border-success/25 bg-success-soft text-success",
    Icon: CheckCircle2,
  },
  failed: {
    container: "border-danger/25 bg-danger-soft text-danger",
    Icon: XCircle,
  },
};

function stageIndex(status: ActiveJobStatusKey): number {
  switch (status) {
    case "preparing":
      return 0;
    case "queued":
      return 1;
    case "running":
      return 2;
    case "processing":
    case "completed":
    case "failed":
      return 3;
  }
}

function segmentClass(status: ActiveJobStatusKey, index: number): string {
  const current = stageIndex(status);
  if (status === "completed") return "bg-success";
  if (status === "failed") {
    return index === 3 ? "bg-danger" : "bg-danger/25";
  }
  if (index < current) return "bg-primary";
  if (index === current) {
    return status === "queued" ? "bg-warning" : "bg-primary animate-pulse";
  }
  return "bg-border";
}

function stageLabelClass(status: ActiveJobStatusKey, index: number): string {
  const current = stageIndex(status);
  if (index > current) return "text-subtle-foreground";
  if (index < current) return "text-muted-foreground";
  if (status === "completed") return "font-semibold text-success";
  if (status === "failed") return "font-semibold text-danger";
  if (status === "queued") return "font-semibold text-warning";
  return "font-semibold text-primary";
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
}

export function LiveScraperPage({
  apiStatus,
  config,
  locked,
  lockMessage,
  activeJob,
  jobLoading,
  jobError,
  onRefreshJob,
  onJobStarted,
  onJobAcknowledged,
  onCancelRun,
  onConflictDetected,
}: LiveScraperPageProps) {
  const [categories, setCategories] = useState<string[]>([]);
  const [categoryDraft, setCategoryDraft] = useState("");
  const [cities, setCities] = useState<string[]>([]);
  const [cityDraft, setCityDraft] = useState("");
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [cityError, setCityError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [autoDownloadNotice, setAutoDownloadNotice] = useState<string | null>(
    null
  );
  const [resetConfirmation, setResetConfirmation] = useState<string | null>(
    null
  );

  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const autoAttemptedRef = useRef<Set<string>>(new Set());
  const progressRef = useRef<HTMLDivElement>(null);

  const isRunningState =
    activeJob !== null &&
    (activeJob.status_key === "preparing" ||
      activeJob.status_key === "queued" ||
      activeJob.status_key === "running" ||
      activeJob.status_key === "processing");

  const formDisabled = locked || submitting || isRunningState;
  const combinationCount = categories.length * cities.length;
  const maxBusinesses = combinationCount * RESULT_LIMIT_PER_COMBINATION;

  const resetFormInputs = useCallback(() => {
    setCategories([]);
    setCategoryDraft("");
    setCities([]);
    setCityDraft("");
    setCategoryError(null);
    setCityError(null);
    setSubmitError(null);
    setDownloadError(null);
    setAutoDownloadNotice(null);
  }, []);

  const performCsvDownload = useCallback(
    async (job: ActiveJobState, isAutomatic: boolean) => {
      if (job.run_id === null || downloading) return;
      setDownloading(true);
      setDownloadError(null);

      try {
        const { blob, filename } = await api.fetchCsvFile(
          job.run_id,
          job.csv_filename
        );

        const navWithActivation = navigator as Navigator & {
          userActivation?: { isActive: boolean };
        };
        const hasActivation =
          !isAutomatic || Boolean(navWithActivation.userActivation?.isActive);

        triggerBrowserDownload(blob, filename);

        if (!isAutomatic || hasActivation) {
          await onJobAcknowledged(job.job_id);
          resetFormInputs();
          setResetConfirmation(
            `Downloaded ${filename}. Ready for your next search.`
          );
        } else {
          // Keep the manual button visible when a background poll triggers
          // download so the user can always save the file if the browser blocked it.
          setAutoDownloadNotice(
            "Your CSV download was triggered automatically. If your browser blocked it, click Download CSV below."
          );
        }
      } catch (err) {
        setDownloadError(
          err instanceof Error
            ? err.message
            : "Could not download the CSV file. Please try again."
        );
      } finally {
        setDownloading(false);
      }
    },
    [downloading, onJobAcknowledged, resetFormInputs]
  );

  useEffect(() => {
    if (
      !activeJob ||
      activeJob.status_key !== "completed" ||
      !activeJob.csv_ready ||
      activeJob.run_id === null
    ) {
      return;
    }
    if (autoAttemptedRef.current.has(activeJob.job_id)) return;
    autoAttemptedRef.current.add(activeJob.job_id);
    void performCsvDownload(activeJob, true);
  }, [activeJob, performCsvDownload]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (formDisabled) return;

    setResetConfirmation(null);
    setSubmitError(null);

    const nextCategories = mergeTags(categories, categoryDraft);
    if (nextCategories.length !== categories.length) {
      setCategories(nextCategories);
    }
    setCategoryDraft("");

    const nextCities = mergeTags(cities, cityDraft);
    if (nextCities.length !== cities.length) {
      setCities(nextCities);
    }
    setCityDraft("");

    const catProblem =
      nextCategories.length === 0
        ? "Add at least one business category to continue."
        : null;
    const cityProblem =
      nextCities.length === 0 ? "Add at least one city to continue." : null;

    setCategoryError(catProblem);
    setCityError(cityProblem);
    if (catProblem || cityProblem) return;

    setSubmitting(true);
    try {
      const { job } = await api.createJob(nextCategories, nextCities);
      onJobStarted(job);
      window.setTimeout(() => {
        const reduceMotion = window.matchMedia(
          "(prefers-reduced-motion: reduce)"
        ).matches;
        progressRef.current?.scrollIntoView({
          behavior: reduceMotion ? "auto" : "smooth",
          block: "start",
        });
      }, 100);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        onConflictDetected(
          err.message ||
            "A scraping task is currently in progress. Please wait until it finishes.",
          err.job
        );
      } else {
        setSubmitError(
          err instanceof Error
            ? err.message
            : "Failed to start the scraping job."
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await onRefreshJob();
    } finally {
      setRefreshing(false);
    }
  }

  async function handleConfirmCancel() {
    if (!activeJob || activeJob.run_id === null || canceling) return;
    setCanceling(true);
    setCancelError(null);
    try {
      await onCancelRun(activeJob.run_id);
      setCancelModalOpen(false);
    } catch (err) {
      setCancelError(
        err instanceof Error ? err.message : "Failed to cancel the job."
      );
    } finally {
      setCanceling(false);
    }
  }

  async function handleDismissFailed() {
    if (!activeJob) return;
    await onJobAcknowledged(activeJob.job_id);
    setSubmitError(null);
    setDownloadError(null);
    setAutoDownloadNotice(null);
  }

  const stageLabels = activeJob
    ? [
        "Preparing",
        "Queued",
        "Scraping",
        activeJob.status_key === "failed"
          ? "Failed"
          : activeJob.status_key === "completed"
            ? "Completed"
            : "Processing",
      ]
    : [];

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground text-balance sm:text-[28px]">
            Live Business Scraper
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Search any business category across any cities and download the
            results as CSV.
          </p>
        </div>
        <ApiStatusBadge status={apiStatus} config={config} />
      </header>

      <ConnectionNotice status={apiStatus} config={config} />

      {locked && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-warning/25 bg-warning-soft px-4 py-3 text-[13px] font-medium leading-relaxed text-warning"
        >
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {lockMessage ||
              "A scraping task is currently in progress. Please wait until it finishes."}
          </span>
        </div>
      )}

      {resetConfirmation && !activeJob && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-success/25 bg-success-soft px-4 py-3 text-[13px] font-medium text-success"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {resetConfirmation}
          </span>
          <button
            type="button"
            onClick={() => setResetConfirmation(null)}
            className="text-xs font-semibold underline hover:opacity-80"
          >
            Dismiss
          </button>
        </div>
      )}

      <form
        onSubmit={(event) => void handleSubmit(event)}
        noValidate
        className="rounded-2xl border border-border bg-surface shadow-card"
      >
        <div className="border-b border-border px-5 py-5 sm:px-6">
          <h2 className="font-display text-base font-semibold text-foreground">
            New scraping search
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Enter one or more categories and cities. Only one scraping job runs
            at a time across the platform.
          </p>
        </div>

        <div className="px-5 sm:px-6">
          <div className="py-5">
            <TagInput
              id="category-entry"
              label="Business categories"
              helperText="Enter any business type or keyword. Press Enter or separate multiple entries with commas."
              placeholder="e.g. Dentist, Plumber, CA Firm"
              values={categories}
              disabled={formDisabled}
              onChange={(next) => {
                setCategories(next);
                setCategoryError(null);
              }}
              draft={categoryDraft}
              onDraftChange={(value) => {
                setCategoryDraft(value);
                if (value.trim()) setCategoryError(null);
              }}
              suggestions={CATEGORY_SUGGESTIONS}
              Icon={Building2}
              error={categoryError}
            />
          </div>

          <div className="border-t border-border py-5">
            <TagInput
              id="city-entry"
              label="Cities"
              helperText="Enter any city to search in. Press Enter or separate multiple cities with commas."
              placeholder="e.g. Chennai, Pune, Jaipur"
              values={cities}
              disabled={formDisabled}
              onChange={(next) => {
                setCities(next);
                setCityError(null);
              }}
              draft={cityDraft}
              onDraftChange={(value) => {
                setCityDraft(value);
                if (value.trim()) setCityError(null);
              }}
              Icon={MapPin}
              error={cityError}
            />
          </div>

          <div className="border-t border-border py-5">
            <section
              aria-labelledby="limit-label"
              className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                  <Lock className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3
                    id="limit-label"
                    className="text-sm font-semibold text-foreground"
                  >
                    Search limit
                  </h3>
                  <p className="mt-1 max-w-lg text-[13px] leading-relaxed text-muted-foreground">
                    Maximum 5 unique business results per category in each
                    selected city.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2.5 self-start rounded-xl bg-primary-soft px-4 py-2.5 sm:self-auto">
                <span className="font-display text-2xl font-bold leading-none text-primary tabular-nums">
                  {RESULT_LIMIT_PER_COMBINATION}
                </span>
                <span className="text-xs font-medium leading-tight text-primary">
                  <span className="block">per city</span>
                  <span className="block">per category</span>
                </span>
              </div>
            </section>
          </div>
        </div>

        {submitError && (
          <div
            role="alert"
            className="mx-5 mb-4 flex items-start gap-2 rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[13px] leading-relaxed text-danger sm:mx-6"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <div className="flex flex-col gap-4 border-t border-border bg-muted/40 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p
            className="text-[13px] leading-relaxed text-muted-foreground"
            aria-live="polite"
          >
            {combinationCount > 0 ? (
              <>
                <span className="font-semibold text-foreground tabular-nums">
                  {categories.length}{" "}
                  {categories.length === 1 ? "category" : "categories"} ×{" "}
                  {cities.length} {cities.length === 1 ? "city" : "cities"}
                </span>{" "}
                · up to{" "}
                <span className="font-semibold text-foreground tabular-nums">
                  {maxBusinesses}
                </span>{" "}
                unique businesses
              </>
            ) : (
              "Add at least one category and one city to start scraping."
            )}
          </p>
          <button
            type="submit"
            disabled={formDisabled}
            className={`${PRIMARY_BUTTON} shrink-0 whitespace-nowrap`}
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
            {submitting
              ? "Preparing..."
              : locked
                ? "Scraping in progress"
                : "Start Scraping"}
          </button>
        </div>
      </form>

      {jobError && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-xl border border-danger/20 bg-danger-soft px-4 py-3 text-[13px] text-danger sm:flex-row sm:items-center sm:justify-between"
        >
          <span>{jobError}</span>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            className="self-start rounded-lg border border-danger/25 bg-surface px-3 py-1.5 text-xs font-medium text-danger transition-colors hover:bg-danger-soft sm:self-auto"
          >
            Retry
          </button>
        </div>
      )}

      {activeJob && (
        <div ref={progressRef} className="scroll-mt-6">
          <section
            aria-labelledby="progress-heading"
            className="rounded-2xl border border-border bg-surface shadow-card"
          >
            <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2
                  id="progress-heading"
                  className="font-display text-base font-semibold text-foreground"
                >
                  Scraping progress
                </h2>
                <span className="font-mono text-xs text-subtle-foreground">
                  {activeJob.job_id}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {isSafeHttpUrl(activeJob.github_run_url) && (
                  <a
                    href={activeJob.github_run_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:underline"
                  >
                    View on GitHub
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                )}
                {isRunningState && (
                  <button
                    type="button"
                    onClick={() => void handleRefresh()}
                    disabled={refreshing || jobLoading}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                    Refresh
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-5 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {(() => {
                  const style = STATUS_BADGE_STYLES[activeJob.status_key];
                  const StatusIcon = style.Icon;
                  return (
                    <span
                      role="status"
                      aria-live="polite"
                      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${style.container}`}
                    >
                      <StatusIcon
                        className={`h-3.5 w-3.5 shrink-0 ${style.spin ? "animate-spin" : ""}`}
                        aria-hidden="true"
                      />
                      {activeJob.status_label}
                    </span>
                  );
                })()}

                <span className="text-xs text-subtle-foreground tabular-nums">
                  Started {formatDateTime(activeJob.started_at)}
                </span>
              </div>

              <div>
                <ol
                  className="grid grid-cols-4 gap-2"
                  aria-label="Workflow status stages"
                >
                  {stageLabels.map((label, idx) => (
                    <li key={label}>
                      <span
                        aria-hidden="true"
                        className={`block h-1.5 rounded-full transition-colors ${segmentClass(
                          activeJob.status_key,
                          idx
                        )}`}
                      />
                      <span
                        className={`mt-2 block text-xs ${stageLabelClass(
                          activeJob.status_key,
                          idx
                        )}`}
                      >
                        {label}
                      </span>
                    </li>
                  ))}
                </ol>
                <p
                  className={`mt-3 text-[13px] leading-relaxed ${
                    activeJob.status_key === "failed"
                      ? "font-medium text-danger"
                      : "text-muted-foreground"
                  }`}
                >
                  {activeJob.status_message}
                </p>
              </div>

              <dl className="grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-subtle-foreground">
                    Selected categories
                  </dt>
                  <dd className="mt-1 text-sm text-foreground">
                    {activeJob.categories.length > 0
                      ? activeJob.categories.join(", ")
                      : "Reported with workflow output"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-subtle-foreground">
                    Selected cities
                  </dt>
                  <dd className="mt-1 text-sm text-foreground">
                    {activeJob.cities.length > 0
                      ? activeJob.cities.join(", ")
                      : "Reported with workflow output"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-subtle-foreground">
                    Results collected
                  </dt>
                  <dd className="mt-1 text-sm text-foreground tabular-nums">
                    {activeJob.results_count !== null
                      ? `${activeJob.results_count.toLocaleString()} ${
                          activeJob.results_count === 1
                            ? "business"
                            : "businesses"
                        }`
                      : activeJob.status_key === "failed"
                        ? "Unavailable"
                        : "Available when completed"}
                  </dd>
                </div>
              </dl>

              {isRunningState && (
                <p className="flex items-start gap-2 rounded-lg bg-muted px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
                  <Info
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    GitHub Actions does not report step-by-step percentages
                    while the Python crawler runs. Status refreshes
                    automatically every 10 seconds until completion.
                  </span>
                </p>
              )}

              {autoDownloadNotice && activeJob.status_key === "completed" && (
                <p className="rounded-lg border border-primary/20 bg-primary-soft px-3.5 py-2.5 text-[13px] leading-relaxed text-primary">
                  {autoDownloadNotice}
                </p>
              )}

              {downloadError && (
                <p
                  role="alert"
                  className="rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[13px] leading-relaxed text-danger"
                >
                  {downloadError}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {activeJob.status_key === "completed" &&
                  activeJob.csv_ready &&
                  activeJob.run_id !== null && (
                    <button
                      type="button"
                      disabled={downloading}
                      onClick={() => void performCsvDownload(activeJob, false)}
                      className={PRIMARY_BUTTON}
                    >
                      {downloading ? (
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Download className="h-4 w-4" aria-hidden="true" />
                      )}
                      {downloading ? "Downloading..." : "Download CSV"}
                    </button>
                  )}

                {activeJob.can_cancel && (
                  <button
                    type="button"
                    onClick={() => {
                      setCancelError(null);
                      setCancelModalOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-danger/25 bg-surface px-4 py-2.5 text-sm font-medium text-danger transition-colors hover:bg-danger-soft"
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    Cancel job
                  </button>
                )}

                {activeJob.status_key === "failed" && (
                  <button
                    type="button"
                    onClick={() => void handleDismissFailed()}
                    className={SECONDARY_BUTTON}
                  >
                    Retry with a new search
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      <Modal
        open={cancelModalOpen}
        title="Cancel active scraping job?"
        description="This asks GitHub Actions to stop the current workflow run. The lock is released once GitHub confirms cancellation."
        onClose={() => {
          if (!canceling) setCancelModalOpen(false);
        }}
        footer={
          <>
            <button
              type="button"
              disabled={canceling}
              onClick={() => setCancelModalOpen(false)}
              className={SECONDARY_BUTTON}
            >
              Keep running
            </button>
            <button
              type="button"
              disabled={canceling}
              onClick={() => void handleConfirmCancel()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-danger px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-danger/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {canceling && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              Cancel job
            </button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Cancelling stops the active crawler run and will not produce a CSV
          download.
        </p>
        {cancelError && (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[13px] text-danger"
          >
            {cancelError}
          </p>
        )}
      </Modal>
    </div>
  );
}
