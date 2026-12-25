import { useState } from "react";
import { Download, Eye, Loader2, Play } from "lucide-react";
import { api } from "../lib/api";
import type { JobRecord } from "../types";
import { formatDateTime } from "../lib/format";
import { StatusBadge } from "./StatusBadge";
import { NotAvailable } from "./NotAvailable";

interface JobHistoryTableProps {
  jobs: JobRecord[];
  loading: boolean;
  onOpenDetails: (job: JobRecord) => void;
  onOpenScraper: () => void;
}

const ACTION_BUTTON =
  "inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary-soft disabled:cursor-not-allowed disabled:text-subtle-foreground disabled:hover:bg-transparent";

function getFilenameFromHeader(
  headerValue: string | null,
  fallback: string
): string {
  if (!headerValue) return fallback;
  const match = /filename="?([^";]+)"?/i.exec(headerValue);
  return match?.[1]?.trim() || fallback;
}

function DownloadButton({
  runId,
  disabled,
  disabledReason,
}: {
  runId: number | null;
  disabled: boolean;
  disabledReason: string;
}) {
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const isDisabled = disabled || runId === null || downloading;

  async function handleDownload() {
    if (runId === null || disabled || downloading) return;
    setDownloading(true);
    setDownloadError(null);
    let response: Response;
    try {
      response = await fetch(api.downloadUrl(runId, "csv"));
    } catch {
      // Fall back to direct attachment link if fetch/blob download is blocked.
      const link = document.createElement("a");
      link.href = api.downloadUrl(runId, "csv");
      link.download = `leadforge-run-${runId}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setDownloading(false);
      return;
    }

    try {
      if (!response.ok) {
        let message = `Download failed (HTTP ${response.status}).`;
        try {
          const data = (await response.json()) as { error?: unknown };
          if (typeof data?.error === "string" && data.error) {
            message = data.error;
          }
        } catch {
          // Ignore non-JSON error body.
        }
        setDownloadError(message);
        return;
      }

      const blob = await response.blob();
      const filename = getFilenameFromHeader(
        response.headers.get("content-disposition"),
        `leadforge-run-${runId}.csv`
      );
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <button
      type="button"
      disabled={isDisabled}
      title={
        downloadError
          ? downloadError
          : disabled || runId === null
            ? disabledReason
            : "Download this run's results (CSV)"
      }
      onClick={() => void handleDownload()}
      className={
        downloadError
          ? `${ACTION_BUTTON} text-danger hover:bg-danger-soft`
          : ACTION_BUTTON
      }
    >
      {downloading ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      ) : (
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {downloading
        ? "Downloading..."
        : downloadError
          ? "Retry Download"
          : "Download"}
    </button>
  );
}

export function JobHistoryTable({
  jobs,
  loading,
  onOpenDetails,
  onOpenScraper,
}: JobHistoryTableProps) {
  if (loading && jobs.length === 0) {
    return (
      <div className="space-y-3 px-5 py-5 sm:px-6" aria-busy="true">
        {[0, 1, 2, 3].map((row) => (
          <div
            key={row}
            className="grid grid-cols-2 items-center gap-4 sm:grid-cols-5"
          >
            <div className="h-4 w-28 animate-pulse rounded bg-muted" />
            <div className="h-4 w-32 animate-pulse rounded bg-muted" />
            <div className="h-4 w-24 animate-pulse rounded bg-muted" />
            <div className="h-6 w-20 animate-pulse rounded-full bg-muted" />
            <div className="h-4 w-28 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
    );
  }

  if (jobs.length === 0) {
    return (
      <div className="px-5 py-12 text-center sm:px-6">
        <h3 className="font-display text-[15px] font-semibold text-foreground">
          No scraping jobs yet
        </h3>
        <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-muted-foreground">
          Start a scrape from the Live Scraper page. Completed runs and their
          collected businesses will appear here.
        </p>
        <button
          type="button"
          onClick={onOpenScraper}
          className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-[13px] font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary-hover"
        >
          <Play className="h-4 w-4" aria-hidden="true" />
          Go to Live Scraper
        </button>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1060px] border-collapse text-left text-[13px]">
        <caption className="sr-only">
          Scraping history with categories, cities, results and actions
        </caption>
        <thead>
          <tr className="border-b border-border bg-muted text-xs text-muted-foreground">
            <th scope="col" className="px-5 py-3 font-medium sm:px-6">
              Job ID
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Status
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Categories
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Cities
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Businesses
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Created
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Completed
            </th>
            <th
              scope="col"
              className="sticky right-0 z-10 border-l border-border bg-muted px-5 py-3 text-right font-medium shadow-[-8px_0_10px_-10px_rgba(11,27,51,0.25)] sm:px-6"
            >
              Actions
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {jobs.map((job) => {
            const canViewResults =
              job.status === "Completed" &&
              job.has_artifacts &&
              job.run_id !== null;
            const unavailableReason =
              job.status === "Completed"
                ? job.artifact_expired
                  ? "The output artifact for this run has expired on GitHub."
                  : "This run did not upload a downloadable artifact."
                : job.status === "Failed"
                  ? "This run failed and produced no results."
                  : "Results become available after the run completes.";
            const categoryText = job.categories.join(", ");
            const cityText = job.cities.join(", ");

            return (
              <tr
                key={`${job.job_id}-${job.run_id ?? "pending"}`}
                className="group transition-colors hover:bg-muted"
              >
                <td className="px-5 py-3.5 whitespace-nowrap sm:px-6">
                  <span className="font-mono text-xs font-semibold text-foreground">
                    {job.job_id}
                  </span>
                  {job.run_number !== null && (
                    <span className="mt-0.5 block font-mono text-[11px] text-subtle-foreground">
                      Run #{job.run_number}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap">
                  <StatusBadge status={job.status} />
                </td>
                <td className="px-4 py-3.5">
                  {categoryText ? (
                    <span
                      className="block max-w-[170px] truncate text-muted-foreground"
                      title={categoryText}
                    >
                      {categoryText}
                    </span>
                  ) : (
                    <NotAvailable />
                  )}
                </td>
                <td className="px-4 py-3.5">
                  {cityText ? (
                    <span
                      className="block max-w-[150px] truncate text-muted-foreground"
                      title={cityText}
                    >
                      {cityText}
                    </span>
                  ) : (
                    <NotAvailable />
                  )}
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap">
                  {job.leads_count !== null ? (
                    <span className="font-medium tabular-nums text-foreground">
                      {job.leads_count.toLocaleString()}
                    </span>
                  ) : job.status === "Completed" ? (
                    <NotAvailable />
                  ) : (
                    <span className="text-subtle-foreground">—</span>
                  )}
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap tabular-nums text-muted-foreground">
                  {formatDateTime(job.started_at)}
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap tabular-nums">
                  {job.completed_at ? (
                    <span className="text-muted-foreground">
                      {formatDateTime(job.completed_at)}
                    </span>
                  ) : job.status === "Queued" || job.status === "Running" ? (
                    <span className="text-muted-foreground">In progress</span>
                  ) : (
                    <span className="text-subtle-foreground">—</span>
                  )}
                </td>
                <td className="sticky right-0 z-[1] border-l border-border bg-surface px-5 py-3.5 shadow-[-8px_0_10px_-10px_rgba(11,27,51,0.25)] group-hover:bg-muted sm:px-6">
                  <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                    <DownloadButton
                      runId={job.run_id}
                      disabled={!canViewResults}
                      disabledReason={unavailableReason}
                    />
                    <button
                      type="button"
                      onClick={() => onOpenDetails(job)}
                      className={ACTION_BUTTON}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Details
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
