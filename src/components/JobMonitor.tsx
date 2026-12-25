import { useMemo, useState } from "react";
import {
  ArrowRight,
  ExternalLink,
  Info,
  Loader2,
  RefreshCw,
  Square,
} from "lucide-react";
import type { JobRecord } from "../types";
import { cleanText, formatDateTime, isSafeHttpUrl } from "../lib/format";
import { StatusBadge } from "./StatusBadge";
import { Modal } from "./Modal";
import { NotAvailable } from "./NotAvailable";

interface JobMonitorProps {
  jobs: JobRecord[];
  loading: boolean;
  error: string | null;
  focusedJobId: string | null;
  onFocusJob: (jobId: string) => void;
  onRefresh: () => Promise<void>;
  onCancelRun: (runId: number) => Promise<void>;
  onViewResults: (runId: number) => void;
}

const SECONDARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 py-2 text-[13px] font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60";
const PRIMARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-3.5 py-2 text-[13px] font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60";
const TEXT_LINK =
  "text-xs font-medium text-primary transition-colors hover:text-primary-hover hover:underline";

function statusCaption(job: JobRecord): string {
  switch (job.status) {
    case "Queued":
      return "Queued — waiting for a GitHub Actions runner to start the crawler.";
    case "Running":
      return "Running — the Python crawler is working through the selected city and category combinations.";
    case "Completed":
      return "Completed — the crawler finished and uploaded its output artifacts.";
    case "Failed":
      return `Failed — ${job.error_message || "the workflow did not finish successfully."}`;
  }
}

function segmentClass(job: JobRecord, index: number): string {
  if (job.status === "Completed") return "bg-success";
  if (job.status === "Failed") return index === 2 ? "bg-danger" : "bg-danger/25";
  if (job.status === "Running") {
    if (index === 1) return "bg-primary animate-pulse";
    return index === 0 ? "bg-primary" : "bg-border";
  }
  return index === 0 ? "bg-warning" : "bg-border";
}

function labelClass(job: JobRecord, index: number): string {
  const currentIndex =
    job.status === "Queued" ? 0 : job.status === "Running" ? 1 : 2;
  if (index > currentIndex) return "text-subtle-foreground";
  if (index < currentIndex) return "text-muted-foreground";
  if (job.status === "Completed") return "font-semibold text-success";
  if (job.status === "Failed") return "font-semibold text-danger";
  if (job.status === "Running") return "font-semibold text-primary";
  return "font-semibold text-warning";
}

export function JobMonitor({
  jobs,
  loading,
  error,
  focusedJobId,
  onFocusJob,
  onRefresh,
  onCancelRun,
  onViewResults,
}: JobMonitorProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<JobRecord | null>(null);
  const [canceling, setCanceling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const activeJob = useMemo(() => {
    if (focusedJobId) {
      const focused = jobs.find((job) => job.job_id === focusedJobId);
      if (focused) return focused;
    }
    return (
      jobs.find((job) => job.status === "Running") ??
      jobs.find((job) => job.status === "Queued") ??
      jobs[0] ??
      null
    );
  }, [jobs, focusedJobId]);

  const recentJobs = jobs.slice(0, 5);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }

  function openCancel(job: JobRecord) {
    setCancelError(null);
    setCancelTarget(job);
  }

  async function handleConfirmCancel() {
    if (!cancelTarget || cancelTarget.run_id === null || canceling) return;
    setCanceling(true);
    setCancelError(null);
    try {
      await onCancelRun(cancelTarget.run_id);
      setCancelTarget(null);
    } catch (err) {
      setCancelError(
        err instanceof Error ? err.message : "Failed to cancel the job."
      );
    } finally {
      setCanceling(false);
    }
  }

  const stageLabels = activeJob
    ? [
        "Queued",
        "Running",
        activeJob.status === "Failed" ? "Failed" : "Completed",
      ]
    : [];

  return (
    <div className="space-y-6">
      <section
        aria-labelledby="monitor-heading"
        className="rounded-2xl border border-border bg-surface shadow-card"
      >
        <div className="flex flex-col gap-3 border-b border-border px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h2
              id="monitor-heading"
              className="font-display text-base font-semibold text-foreground"
            >
              Live job monitoring
            </h2>
            <p className="mt-1 text-[13px] text-muted-foreground">
              Track the latest GitHub Actions run. Status refreshes
              automatically while a job is active.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing || loading}
            className={`${SECONDARY_BUTTON} shrink-0 self-start sm:self-auto`}
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh status
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mx-5 mt-4 rounded-lg border border-danger/20 bg-danger-soft px-4 py-3 text-[13px] text-danger sm:mx-6"
          >
            {error}
          </div>
        )}

        {activeJob === null ? (
          loading ? (
            <div className="space-y-4 p-5 sm:p-6" aria-hidden="true">
              <div className="h-5 w-48 animate-pulse rounded bg-muted" />
              <div className="h-2 w-full animate-pulse rounded bg-muted" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="space-y-2">
                    <div className="h-3 w-20 animate-pulse rounded bg-muted" />
                    <div className="h-4 w-32 animate-pulse rounded bg-muted" />
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="px-5 py-10 text-center sm:px-6">
              <h3 className="font-display text-[15px] font-semibold text-foreground">
                No scraping jobs yet
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-muted-foreground">
                Configure categories and cities above, then start scraping. The
                GitHub Actions run will appear here with its real status.
              </p>
            </div>
          )
        ) : (
          <div className="space-y-5 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-sm font-semibold text-foreground">
                  {activeJob.job_id}
                </span>
                <span aria-live="polite">
                  <StatusBadge status={activeJob.status} />
                </span>
                {activeJob.run_number !== null && (
                  <span className="text-xs text-subtle-foreground">
                    Run #{activeJob.run_number}
                  </span>
                )}
              </div>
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
            </div>

            <div>
              <ol className="grid grid-cols-3 gap-2" aria-label="Job stages">
                {stageLabels.map((label, index) => (
                  <li key={label}>
                    <span
                      className={`block h-1.5 rounded-full transition-colors ${segmentClass(activeJob, index)}`}
                      aria-hidden="true"
                    />
                    <span
                      className={`mt-2 block text-xs ${labelClass(activeJob, index)}`}
                    >
                      {label}
                    </span>
                  </li>
                ))}
              </ol>
              <p
                className={`mt-3 text-[13px] ${
                  activeJob.status === "Failed" ? "text-danger" : "text-muted-foreground"
                }`}
              >
                {statusCaption(activeJob)}
              </p>
            </div>

            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 rounded-xl border border-border bg-muted/40 p-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-xs text-subtle-foreground">
                  Business categories
                </dt>
                <dd className="mt-1 text-sm text-foreground">
                  {activeJob.categories.length > 0 ? (
                    activeJob.categories.join(", ")
                  ) : (
                    <NotAvailable />
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-subtle-foreground">Cities</dt>
                <dd className="mt-1 text-sm text-foreground">
                  {activeJob.cities.length > 0 ? (
                    activeJob.cities.join(", ")
                  ) : (
                    <NotAvailable />
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-subtle-foreground">Start time</dt>
                <dd className="mt-1 text-sm tabular-nums text-foreground">
                  {cleanText(activeJob.started_at)
                    ? formatDateTime(activeJob.started_at)
                    : <NotAvailable />}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-subtle-foreground">
                  Completion time
                </dt>
                <dd className="mt-1 text-sm tabular-nums text-foreground">
                  {activeJob.completed_at ? (
                    formatDateTime(activeJob.completed_at)
                  ) : activeJob.status === "Queued" ||
                    activeJob.status === "Running" ? (
                    <span className="text-muted-foreground">In progress</span>
                  ) : (
                    <NotAvailable />
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-subtle-foreground">
                  Results collected
                </dt>
                <dd className="mt-1 text-sm text-foreground">
                  {activeJob.leads_count !== null ? (
                    <span className="tabular-nums">
                      {activeJob.leads_count.toLocaleString()}{" "}
                      {activeJob.leads_count === 1 ? "business" : "businesses"}
                    </span>
                  ) : activeJob.status === "Completed" ? (
                    <NotAvailable />
                  ) : (
                    <span className="text-muted-foreground">
                      Available after completion
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-subtle-foreground">
                  Current city / category
                </dt>
                <dd className="mt-1 text-sm text-muted-foreground">
                  Not reported by the crawler
                </dd>
              </div>
            </dl>

            {activeJob.status === "Queued" ||
            activeJob.status === "Running" ? (
              <p className="flex items-start gap-2 rounded-lg bg-muted px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
                <Info
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  GitHub Actions does not expose per-city progress or log lines
                  while the crawler runs, so no percentage is estimated here.
                  This panel reports the real workflow status and refreshes
                  every 10 seconds until the job finishes.
                </span>
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              {activeJob.status === "Completed" &&
                activeJob.has_artifacts &&
                activeJob.run_id !== null && (
                  <button
                    type="button"
                    onClick={() => onViewResults(activeJob.run_id!)}
                    className={PRIMARY_BUTTON}
                  >
                    View Results
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}

              {(activeJob.status === "Queued" ||
                activeJob.status === "Running") &&
                activeJob.run_id !== null && (
                  <button
                    type="button"
                    onClick={() => openCancel(activeJob)}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-danger/25 bg-surface px-3.5 py-2 text-[13px] font-medium text-danger transition-colors hover:bg-danger-soft"
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    Cancel job
                  </button>
                )}

              {activeJob.status === "Completed" &&
                !activeJob.has_artifacts && (
                  <span className="text-xs text-muted-foreground">
                    {activeJob.artifact_expired
                      ? "The output artifact for this run has expired on GitHub."
                      : "This run finished without uploading an output artifact."}
                  </span>
                )}
            </div>
          </div>
        )}
      </section>

      <section
        aria-labelledby="recent-heading"
        className="rounded-2xl border border-border bg-surface shadow-card"
      >
        <div className="border-b border-border px-5 py-4 sm:px-6">
          <h2
            id="recent-heading"
            className="font-display text-base font-semibold text-foreground"
          >
            Recent job activity
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            The latest runs dispatched from this workflow.
          </p>
        </div>

        {recentJobs.length === 0 ? (
          loading ? (
            <div className="space-y-3 px-5 py-4 sm:px-6" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center justify-between gap-4">
                  <div className="h-4 w-36 animate-pulse rounded bg-muted" />
                  <div className="h-4 w-24 animate-pulse rounded bg-muted" />
                  <div className="h-4 w-16 animate-pulse rounded bg-muted" />
                </div>
              ))}
            </div>
          ) : (
            <div className="px-5 py-8 text-center sm:px-6">
              <p className="text-[13px] text-muted-foreground">
                Workflow runs will appear here after your first scrape starts.
              </p>
            </div>
          )
        ) : (
          <ul className="divide-y divide-border">
            {recentJobs.map((job) => {
              const isActive = activeJob?.job_id === job.job_id;
              const categoryText = job.categories.join(", ");
              const cityText = job.cities.join(", ");
              const canViewResults =
                job.status === "Completed" &&
                job.has_artifacts &&
                job.run_id !== null;
              return (
                <li
                  key={`${job.job_id}-${job.run_id ?? "pending"}`}
                  className={`flex flex-col gap-2 px-5 py-3.5 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6 ${
                    isActive ? "bg-primary-soft/40" : ""
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                      <span className="font-mono text-xs font-semibold text-foreground">
                        {job.job_id}
                      </span>
                      <StatusBadge status={job.status} />
                      {job.run_number !== null && (
                        <span className="font-mono text-[11px] text-subtle-foreground">
                          Run #{job.run_number}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      {categoryText ? (
                        <span className="text-foreground">{categoryText}</span>
                      ) : (
                        <NotAvailable />
                      )}
                      <span aria-hidden="true"> · </span>
                      {cityText ? (
                        <span className="text-foreground">{cityText}</span>
                      ) : (
                        <NotAvailable />
                      )}
                      <span aria-hidden="true"> · </span>
                      Started {formatDateTime(job.started_at)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 whitespace-nowrap">
                    {isActive ? (
                      <span className="text-xs font-medium text-subtle-foreground">
                        Viewing
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onFocusJob(job.job_id)}
                        className={TEXT_LINK}
                      >
                        Monitor
                      </button>
                    )}
                    {canViewResults && (
                      <button
                        type="button"
                        onClick={() => onViewResults(job.run_id!)}
                        className={TEXT_LINK}
                      >
                        View Results
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Modal
        open={cancelTarget !== null}
        title="Cancel this job?"
        description="This asks GitHub Actions to cancel the workflow run. A cancelled run will not produce results."
        onClose={() => {
          if (!canceling) setCancelTarget(null);
        }}
        footer={
          <>
            <button
              type="button"
              disabled={canceling}
              onClick={() => setCancelTarget(null)}
              className={SECONDARY_BUTTON}
            >
              Keep running
            </button>
            <button
              type="button"
              disabled={canceling}
              onClick={() => void handleConfirmCancel()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-danger px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-danger/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {canceling && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              Cancel job
            </button>
          </>
        }
      >
        {cancelTarget && (
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            Job{" "}
            <span className="font-mono font-semibold text-foreground">
              {cancelTarget.job_id}
            </span>{" "}
            is currently {cancelTarget.status.toLowerCase()}. Cancelling it is
            permanent for this run.
          </p>
        )}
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
