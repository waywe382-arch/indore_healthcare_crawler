import { apiUrl } from "../lib/api";
import { useMemo, useState } from "react";
import { Download, ExternalLink, RefreshCw, Square } from "lucide-react";
import type { JobRecord, JobStatus } from "../types";
import { formatDateTime, formatDuration, isSafeHttpUrl } from "../lib/format";
import { StatusLabel } from "./StatusBadge";

interface JobsViewProps {
  jobs: JobRecord[];
  configured: boolean;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onViewResults: (runId: number) => void;
  onCancelRun: (runId: number) => Promise<void>;
}

const FILTER_TABS: Array<"All" | JobStatus> = [
  "All",
  "Queued",
  "Running",
  "Completed",
  "Failed",
];

export function JobsView({
  jobs,
  configured,
  loading,
  error,
  onRefresh,
  onViewResults,
  onCancelRun,
}: JobsViewProps) {
  const [filter, setFilter] = useState<"All" | JobStatus>("All");
  const [cancelingId, setCancelingId] = useState<number | null>(null);

  const filteredJobs = useMemo(() => {
    if (filter === "All") return jobs;
    return jobs.filter((job) => job.status === filter);
  }, [jobs, filter]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {
      All: jobs.length,
      Queued: 0,
      Running: 0,
      Completed: 0,
      Failed: 0,
    };
    for (const job of jobs) {
      map[job.status] = (map[job.status] || 0) + 1;
    }
    return map;
  }, [jobs]);

  async function handleCancel(runId: number) {
    setCancelingId(runId);
    try {
      await onCancelRun(runId);
    } finally {
      setCancelingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#0F172A] text-balance">
            Job Monitoring
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Track real GitHub Actions workflow runs, execution times, and downloadable artifacts.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-[13px] font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          Sync Status
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B]"
        >
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#E2E8F0]/60 p-1 w-fit">
        {FILTER_TABS.map((tab) => {
          const active = filter === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? "bg-white text-[#0F172A] shadow-sm"
                  : "text-[#475569] hover:text-[#0F172A]"
              }`}
            >
              {tab}{" "}
              <span className="ml-1 font-mono text-[11px] text-[#64748B] tabular-nums">
                {counts[tab] ?? 0}
              </span>
            </button>
          );
        })}
      </div>

      <section className="rounded-lg border border-[#E2E8F0] bg-white">
        {loading && jobs.length === 0 ? (
          <div className="divide-y divide-[#F1F5F9]">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex items-center justify-between px-5 py-4">
                <div className="h-4 w-28 rounded bg-[#E2E8F0] animate-pulse" />
                <div className="h-4 w-56 rounded bg-[#E2E8F0] animate-pulse" />
                <div className="h-4 w-24 rounded bg-[#E2E8F0] animate-pulse" />
              </div>
            ))}
          </div>
        ) : filteredJobs.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <h2 className="text-[15px] font-semibold text-[#0F172A]">
              {configured
                ? filter === "All"
                  ? "No workflow runs found"
                  : `No ${filter.toLowerCase()} jobs`
                : "GitHub Actions is not connected"}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-[13px] text-[#475569]">
              {configured
                ? "Workflow runs triggered from LeadForge or GitHub Actions will appear here automatically."
                : "Set your server-side GITHUB_TOKEN environment variable to monitor live workflow executions."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-medium text-[#475569]">
                  <th className="px-5 py-3">Job ID</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Categories</th>
                  <th className="px-5 py-3">Cities</th>
                  <th className="px-5 py-3">Start Time</th>
                  <th className="px-5 py-3">Completion Time</th>
                  <th className="px-5 py-3 text-right">Run &amp; Output</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredJobs.map((job) => (
                  <tr
                    key={`${job.job_id}-${job.run_id ?? "pending"}`}
                    className="transition-colors hover:bg-[#F8FAFC]"
                  >
                    <td className="px-5 py-3.5 align-top whitespace-nowrap">
                      <div className="font-mono text-[12px] font-semibold text-[#0F172A] tabular-nums">
                        {job.job_id}
                      </div>
                      {job.run_number !== null && (
                        <div className="mt-0.5 font-mono text-[11px] text-[#64748B] tabular-nums">
                          Run #{job.run_number}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 align-top whitespace-nowrap">
                      <StatusLabel status={job.status} />
                      {job.error_message && (
                        <div className="mt-1 max-w-[180px] text-[11px] text-[#B91C1C]">
                          {job.error_message}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 align-top text-[#0F172A] max-w-[200px]">
                      {job.categories.join(", ") || "â€”"}
                    </td>
                    <td className="px-5 py-3.5 align-top text-[#334155] max-w-[200px]">
                      {job.cities.length > 0
                        ? job.cities.join(", ")
                        : "Default Indore PIN codes"}
                    </td>
                    <td className="px-5 py-3.5 align-top font-mono text-[12px] text-[#475569] tabular-nums whitespace-nowrap">
                      {formatDateTime(job.started_at)}
                    </td>
                    <td className="px-5 py-3.5 align-top whitespace-nowrap">
                      <div className="font-mono text-[12px] text-[#475569] tabular-nums">
                        {formatDateTime(job.completed_at)}
                      </div>
                      {job.completed_at && (
                        <div className="mt-0.5 font-mono text-[11px] text-[#64748B] tabular-nums">
                          {formatDuration(job.started_at, job.completed_at)}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 align-top text-right whitespace-nowrap">
                      <div className="flex flex-col items-end gap-1.5">
                        <div className="inline-flex items-center gap-3">
                          {isSafeHttpUrl(job.github_run_url) && (
                            <a
                              href={job.github_run_url!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[12px] font-medium text-[#475569] hover:text-[#0F172A]"
                            >
                              GitHub Run
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          )}
                          {(job.status === "Running" ||
                            job.status === "Queued") &&
                            job.run_id !== null && (
                              <button
                                type="button"
                                disabled={cancelingId === job.run_id}
                                onClick={() => handleCancel(job.run_id!)}
                                className="inline-flex items-center gap-1 text-[12px] font-medium text-[#B91C1C] hover:underline disabled:opacity-50"
                              >
                                <Square className="h-3 w-3" aria-hidden="true" />
                                Cancel
                              </button>
                            )}
                        </div>

                        {job.has_artifacts && job.run_id !== null ? (
                          <div className="inline-flex items-center gap-2.5 text-[12px]">
                            <button
                              type="button"
                              onClick={() => onViewResults(job.run_id!)}
                              className="font-medium text-[#1D4ED8] hover:underline"
                            >
                              View Leads
                            </button>
                            <span className="text-[#CBD5E1]" aria-hidden="true">
                              Â·
                            </span>
                            <a
                              href={apiUrl(`/api/jobs/${job.run_id}/download?format=json`)}
                              className="inline-flex items-center gap-1 text-[#334155] hover:text-[#0F172A]"
                            >
                              <Download className="h-3 w-3" aria-hidden="true" />
                              JSON
                            </a>
                            <a
                              href={apiUrl(`/api/jobs/${job.run_id}/download?format=csv`)}
                              className="text-[#334155] hover:text-[#0F172A]"
                            >
                              CSV
                            </a>
                            <a
                              href={apiUrl(`/api/jobs/${job.run_id}/download?format=xlsx`)}
                              className="text-[#334155] hover:text-[#0F172A]"
                            >
                              XLSX
                            </a>
                          </div>
                        ) : job.status === "Completed" ? (
                          <span className="text-[11px] text-[#64748B]">
                            {job.artifact_expired
                              ? "Artifact expired"
                              : "No artifact uploaded"}
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}


