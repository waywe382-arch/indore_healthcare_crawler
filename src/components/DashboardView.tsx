import { ArrowRight, ExternalLink, RefreshCw } from "lucide-react";
import type {
  DashboardStats,
  GitHubConfigStatus,
  JobRecord,
  NavPage,
} from "../types";
import { formatDateTime, isSafeHttpUrl } from "../lib/format";
import { StatusLabel } from "./StatusBadge";

interface DashboardViewProps {
  config: GitHubConfigStatus | null;
  stats: DashboardStats;
  jobs: JobRecord[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onNavigate: (page: NavPage) => void;
  onViewResults: (runId: number) => void;
}

export function DashboardView({
  config,
  stats,
  jobs,
  loading,
  error,
  onRefresh,
  onNavigate,
  onViewResults,
}: DashboardViewProps) {
  const recentJobs = jobs.slice(0, 6);

  const metrics = [
    {
      label: "Total scraping jobs",
      value: stats.total_jobs,
      helper: "From GitHub Actions workflow runs",
    },
    {
      label: "Completed jobs",
      value: stats.completed_jobs,
      helper: "Finished with success conclusion",
    },
    {
      label: "Running jobs",
      value: stats.running_jobs,
      helper:
        stats.queued_jobs > 0
          ? `${stats.queued_jobs} queued waiting for runner`
          : "Active workflow executions",
    },
    {
      label: "Total businesses collected",
      value: stats.total_businesses_collected,
      helper: "Across loaded output artifacts",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#0F172A] text-balance">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Live status of your Python scraper workflows on GitHub Actions.
          </p>
        </div>
        <div className="flex items-center gap-2">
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
            Refresh
          </button>
          <button
            type="button"
            onClick={() => onNavigate("scraper")}
            className="inline-flex items-center gap-2 rounded-md bg-[#0F172A] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#1E293B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] whitespace-nowrap shrink-0"
          >
            New Scrape Job
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {config && !config.configured && (
        <div className="flex flex-col gap-4 rounded-lg border border-[#CBD5E1] bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h2 className="text-[15px] font-semibold text-[#0F172A]">
              Connect GitHub Actions to run live scrapes
            </h2>
            <p className="text-[13px] text-[#475569] max-w-2xl">
              Add your server-side <span className="font-mono text-[#0F172A]">GITHUB_TOKEN</span> secret to trigger{" "}
              <span className="font-mono text-[#0F172A]">{config.owner}/{config.repo}</span> and stream real workflow runs and downloadable artifacts into LeadForge. No simulated jobs or fake leads are shown.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("configuration")}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1D4ED8] bg-white px-4 py-2 text-[13px] font-medium text-[#1D4ED8] transition-colors hover:bg-[#EFF6FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] whitespace-nowrap shrink-0"
          >
            View Setup Guide
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B]"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((item) => (
          <div
            key={item.label}
            className="rounded-lg border border-[#E2E8F0] bg-white p-5"
          >
            <div className="text-[13px] font-medium text-[#475569]">
              {item.label}
            </div>
            <div className="mt-2 font-mono text-[30px] font-semibold leading-none tracking-tight text-[#0F172A] tabular-nums">
              {loading && jobs.length === 0 ? "—" : item.value.toLocaleString()}
            </div>
            <div className="mt-2 text-[12px] text-[#64748B]">{item.helper}</div>
          </div>
        ))}
      </div>

      <section className="rounded-lg border border-[#E2E8F0] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
          <div>
            <h2 className="text-[15px] font-semibold text-[#0F172A]">
              Recent scraping activity
            </h2>
            <p className="mt-0.5 text-[12px] text-[#64748B]">
              Latest workflow executions synchronized from GitHub Actions
            </p>
          </div>
          {jobs.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate("jobs")}
              className="text-[13px] font-medium text-[#1D4ED8] hover:text-[#1E40AF] whitespace-nowrap shrink-0"
            >
              View all jobs
            </button>
          )}
        </div>

        {loading && recentJobs.length === 0 ? (
          <div className="divide-y divide-[#F1F5F9]">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center justify-between px-5 py-4">
                <div className="h-4 w-28 rounded bg-[#E2E8F0] animate-pulse" />
                <div className="h-4 w-44 rounded bg-[#E2E8F0] animate-pulse" />
                <div className="h-4 w-20 rounded bg-[#E2E8F0] animate-pulse" />
              </div>
            ))}
          </div>
        ) : recentJobs.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <h3 className="text-[15px] font-semibold text-[#0F172A]">
              No scraping jobs yet
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-[13px] text-[#475569]">
              {config?.configured
                ? "Launch a scrape job with business categories and cities to trigger your GitHub Actions workflow."
                : "Configure your server-side GitHub token, then trigger your first workflow from the Scraper page."}
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <button
                type="button"
                onClick={() =>
                  onNavigate(config?.configured ? "scraper" : "configuration")
                }
                className="inline-flex items-center gap-2 rounded-md bg-[#0F172A] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1E293B] whitespace-nowrap shrink-0"
              >
                {config?.configured ? "Open Scraper" : "Configure GitHub"}
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-medium text-[#475569]">
                  <th className="px-5 py-3">Job ID</th>
                  <th className="px-5 py-3">Categories &amp; cities</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Started</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {recentJobs.map((job) => (
                  <tr
                    key={`${job.job_id}-${job.run_id ?? "pending"}`}
                    className="transition-colors hover:bg-[#F8FAFC]"
                  >
                    <td className="px-5 py-3.5 font-mono text-[12px] font-medium text-[#0F172A] tabular-nums whitespace-nowrap">
                      {job.job_id}
                    </td>
                    <td className="px-5 py-3.5 text-[#334155]">
                      <div className="font-medium text-[#0F172A]">
                        {job.categories.join(", ")}
                      </div>
                      <div className="mt-0.5 text-[12px] text-[#64748B]">
                        {job.cities.length > 0
                          ? job.cities.join(", ")
                          : `Default ${config?.default_pincode_count ?? 33} Indore PIN codes`}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <StatusLabel status={job.status} />
                    </td>
                    <td className="px-5 py-3.5 font-mono text-[12px] text-[#475569] tabular-nums whitespace-nowrap">
                      {formatDateTime(job.started_at)}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3">
                        {job.has_artifacts && job.run_id !== null && (
                          <button
                            type="button"
                            onClick={() => onViewResults(job.run_id!)}
                            className="text-[12px] font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
                          >
                            View Results
                          </button>
                        )}
                        {isSafeHttpUrl(job.github_run_url) && (
                          <a
                            href={job.github_run_url!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[12px] font-medium text-[#475569] hover:text-[#0F172A]"
                          >
                            Run
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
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
