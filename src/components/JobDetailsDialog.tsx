import { ExternalLink } from "lucide-react";
import type { JobRecord } from "../types";
import {
  cleanText,
  formatDateTime,
  formatDuration,
  isSafeHttpUrl,
} from "../lib/format";
import { Modal } from "./Modal";
import { StatusBadge } from "./StatusBadge";
import { NotAvailable } from "./NotAvailable";

interface JobDetailsDialogProps {
  job: JobRecord | null;
  onClose: () => void;
}

const SECONDARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted";

export function JobDetailsDialog({ job, onClose }: JobDetailsDialogProps) {
  return (
    <Modal
      open={job !== null}
      title="Job details"
      description="Workflow run information reported by GitHub Actions."
      onClose={onClose}
      footer={
        <button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
          Close
        </button>
      }
    >
      {job && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-sm font-semibold text-foreground">
              {job.job_id}
            </span>
            <StatusBadge status={job.status} />
          </div>

          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-subtle-foreground">Run number</dt>
              <dd className="mt-1 text-sm text-foreground">
                {job.run_number !== null ? (
                  <span className="tabular-nums">#{job.run_number}</span>
                ) : (
                  <NotAvailable />
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-subtle-foreground">
                Duration
              </dt>
              <dd className="mt-1 text-sm tabular-nums text-foreground">
                {formatDuration(job.started_at, job.completed_at)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-subtle-foreground">Created</dt>
              <dd className="mt-1 text-sm tabular-nums text-foreground">
                {cleanText(job.started_at) ? (
                  formatDateTime(job.started_at)
                ) : (
                  <NotAvailable />
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-subtle-foreground">Completed</dt>
              <dd className="mt-1 text-sm tabular-nums text-foreground">
                {job.completed_at ? (
                  formatDateTime(job.completed_at)
                ) : job.status === "Queued" || job.status === "Running" ? (
                  <span className="text-muted-foreground">In progress</span>
                ) : (
                  <NotAvailable />
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-subtle-foreground">
                Businesses collected
              </dt>
              <dd className="mt-1 text-sm tabular-nums text-foreground">
                {job.leads_count !== null ? (
                  job.leads_count.toLocaleString()
                ) : (
                  <NotAvailable />
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-subtle-foreground">Artifact</dt>
              <dd className="mt-1 break-all text-sm text-foreground">
                {job.artifact_name ? (
                  <span className="font-mono text-xs">
                    {job.artifact_name}
                  </span>
                ) : job.artifact_expired ? (
                  "Expired on GitHub"
                ) : (
                  <NotAvailable />
                )}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-subtle-foreground">
                Business categories
              </dt>
              <dd className="mt-1 text-sm text-foreground">
                {job.categories.length > 0 ? (
                  job.categories.join(", ")
                ) : (
                  <NotAvailable />
                )}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-subtle-foreground">Cities</dt>
              <dd className="mt-1 text-sm text-foreground">
                {job.cities.length > 0 ? (
                  job.cities.join(", ")
                ) : (
                  <NotAvailable />
                )}
              </dd>
            </div>
          </dl>

          {job.error_message && (
            <p
              role="alert"
              className="rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[13px] leading-relaxed text-danger"
            >
              {job.error_message}
            </p>
          )}

          {isSafeHttpUrl(job.github_run_url) && (
            <a
              href={job.github_run_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:underline"
            >
              Open workflow run on GitHub
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      )}
    </Modal>
  );
}
