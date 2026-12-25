import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Download,
  Eye,
  Play,
} from "lucide-react";
import { api } from "../lib/api";
import type { DownloadFormat, JobRecord } from "../types";
import { formatDateTime } from "../lib/format";
import { StatusBadge } from "./StatusBadge";
import { NotAvailable } from "./NotAvailable";

interface JobHistoryTableProps {
  jobs: JobRecord[];
  loading: boolean;
  onViewResults: (runId: number) => void;
  onOpenDetails: (job: JobRecord) => void;
  onOpenScraper: () => void;
}

const DOWNLOAD_FORMATS: Array<{ format: DownloadFormat; label: string }> = [
  { format: "csv", label: "CSV (.csv)" },
  { format: "xlsx", label: "Excel (.xlsx)" },
  { format: "json", label: "JSON (.json)" },
];

const ACTION_BUTTON =
  "inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary-soft disabled:cursor-not-allowed disabled:text-subtle-foreground disabled:hover:bg-transparent";

function DownloadMenu({
  runId,
  disabled,
  disabledReason,
}: {
  runId: number | null;
  disabled: boolean;
  disabledReason: string;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(
    null
  );
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    function close() {
      setOpen(false);
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const width = 176;
    const estimatedHeight = 124;
    const top =
      rect.bottom + 6 + estimatedHeight > window.innerHeight
        ? Math.max(8, rect.top - estimatedHeight - 6)
        : rect.bottom + 6;
    const left = Math.min(
      Math.max(8, rect.right - width),
      window.innerWidth - width - 8
    );
    setPosition({ top, left });
    setOpen(true);
  }

  const isDisabled = disabled || runId === null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={isDisabled}
        aria-haspopup="menu"
        aria-expanded={open}
        title={isDisabled ? disabledReason : "Download this run's results"}
        onClick={toggle}
        className={ACTION_BUTTON}
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        Download
        <ChevronDown
          className={`h-3 w-3 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && !isDisabled && position && runId !== null && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Download format"
          style={{ top: position.top, left: position.left, width: 176 }}
          className="fixed z-50 rounded-xl border border-border bg-surface p-1 shadow-xl"
        >
          {DOWNLOAD_FORMATS.map((item) => (
            <a
              key={item.format}
              role="menuitem"
              href={api.downloadUrl(runId, item.format)}
              download
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] text-foreground transition-colors hover:bg-muted"
            >
              <Download
                className="h-3.5 w-3.5 text-subtle-foreground"
                aria-hidden="true"
              />
              {item.label}
            </a>
          ))}
        </div>
      )}
    </>
  );
}

export function JobHistoryTable({
  jobs,
  loading,
  onViewResults,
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
                  <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
                    <button
                      type="button"
                      disabled={!canViewResults}
                      title={
                        canViewResults
                          ? "Open collected businesses for this run"
                          : unavailableReason
                      }
                      onClick={() => {
                        if (job.run_id !== null) onViewResults(job.run_id);
                      }}
                      className={ACTION_BUTTON}
                    >
                      View Results
                    </button>
                    <DownloadMenu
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
