import { apiUrl } from "./lib/api";
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Database,
  LayoutDashboard,
  Menu,
  PlayCircle,
  Settings,
  X,
} from "lucide-react";
import type {
  AvailableRunSummary,
  DashboardStats,
  GitHubConfigStatus,
  JobRecord,
  NavPage,
  ResultsPayload,
} from "./types";
import { DashboardView } from "./components/DashboardView";
import { ScraperView } from "./components/ScraperView";
import { JobsView } from "./components/JobsView";
import { ResultsView } from "./components/ResultsView";
import { ConfigView } from "./components/ConfigView";

const EMPTY_STATS: DashboardStats = {
  total_jobs: 0,
  completed_jobs: 0,
  running_jobs: 0,
  queued_jobs: 0,
  failed_jobs: 0,
  total_businesses_collected: 0,
};

const NAV_ITEMS: Array<{
  id: NavPage;
  label: string;
  Icon: typeof LayoutDashboard;
}> = [
  { id: "dashboard", label: "Dashboard", Icon: LayoutDashboard },
  { id: "scraper", label: "Scraper", Icon: PlayCircle },
  { id: "jobs", label: "Job Monitoring", Icon: Activity },
  { id: "results", label: "Results", Icon: Database },
  { id: "configuration", label: "Configuration", Icon: Settings },
];

export default function App() {
  const [activePage, setActivePage] = useState<NavPage>("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [config, setConfig] = useState<GitHubConfigStatus | null>(null);
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [jobsError, setJobsError] = useState<string | null>(null);

  const [results, setResults] = useState<ResultsPayload | null>(null);
  const [availableRuns, setAvailableRuns] = useState<AvailableRunSummary[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [resultsError, setResultsError] = useState<string | null>(null);

  const fetchConfig = useCallback(async () => {
    try {
      const res = await fetch(apiUrl("/api/config"));
      if (res.ok) {
        setConfig((await res.json()) as GitHubConfigStatus);
      }
    } catch {
      // Keep previous config state on transient network errors.
    }
  }, []);

  const fetchJobs = useCallback(async (silent = false) => {
    if (!silent) setJobsLoading(true);
    setJobsError(null);
    try {
      const res = await fetch(apiUrl("/api/jobs"));
      const data = (await res.json()) as {
        jobs?: JobRecord[];
        stats?: DashboardStats;
        error?: string;
      };
      if (!res.ok) {
        setJobsError(data.error || "Unable to fetch GitHub Actions runs.");
        return;
      }
      setJobs(Array.isArray(data.jobs) ? data.jobs : []);
      setStats(data.stats || EMPTY_STATS);
    } catch (err) {
      setJobsError(
        err instanceof Error
          ? err.message
          : "Network error while loading jobs."
      );
    } finally {
      setJobsLoading(false);
    }
  }, []);

  const fetchResults = useCallback(async (runId?: number | null) => {
    setResultsLoading(true);
    setResultsError(null);
    try {
      const url =
        runId && runId > 0
          ? apiUrl(`/api/results?runId=${encodeURIComponent(String(runId))}`)
          : apiUrl("/api/results");
      const res = await fetch(url);
      const data = (await res.json()) as ResultsPayload & { error?: string };
      if (!res.ok) {
        setResultsError(data.error || "Unable to load scraper artifact data.");
        return;
      }
      setResults(data);
      if (Array.isArray(data.available_runs)) {
        setAvailableRuns(data.available_runs);
      }
      if (data.run_id !== null) {
        setSelectedRunId(data.run_id);
      }
    } catch (err) {
      setResultsError(
        err instanceof Error
          ? err.message
          : "Network error while loading results."
      );
    } finally {
      setResultsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchConfig();
    void fetchJobs();
  }, [fetchConfig, fetchJobs]);

  useEffect(() => {
    if (activePage === "results" && results === null && !resultsLoading) {
      void fetchResults(selectedRunId);
    }
  }, [activePage, results, resultsLoading, selectedRunId, fetchResults]);

  // Poll automatically when any GitHub Actions job is queued or running.
  useEffect(() => {
    const hasActiveJob = jobs.some(
      (j) => j.status === "Queued" || j.status === "Running"
    );
    if (!hasActiveJob) return;
    const timer = window.setInterval(() => {
      void fetchJobs(true);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [jobs, fetchJobs]);

  function handleNavigate(page: NavPage) {
    setActivePage(page);
    setMobileMenuOpen(false);
  }

  function handleViewResults(runId: number) {
    setSelectedRunId(runId);
    setActivePage("results");
    setMobileMenuOpen(false);
    void fetchResults(runId);
  }

  function handleJobDispatched(job: JobRecord) {
    setJobs((prev) => [job, ...prev]);
    setStats((prev) => ({
      ...prev,
      total_jobs: prev.total_jobs + 1,
      queued_jobs: prev.queued_jobs + 1,
    }));
    window.setTimeout(() => {
      void fetchJobs(true);
    }, 3000);
  }

  async function handleCancelRun(runId: number) {
    setJobsError(null);
    const res = await fetch(apiUrl(`/api/jobs/${runId}/cancel`), { method: "POST" });
    if (!res.ok) {
      const data = (await res.json()) as { error?: string };
      setJobsError(data.error || "Failed to cancel workflow run.");
      return;
    }
    await fetchJobs(true);
  }

  const activeLabel =
    NAV_ITEMS.find((item) => item.id === activePage)?.label || "Dashboard";

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[248px] lg:shrink-0 lg:flex-col lg:border-r lg:border-[#E2E8F0] lg:bg-white">
        <div className="flex h-[60px] items-center gap-2.5 border-b border-[#E2E8F0] px-5">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect width="24" height="24" rx="6" fill="#0F172A" />
            <path
              d="M7 7.5H12.5V11H9.8V16.5H7V7.5Z"
              fill="#FFFFFF"
            />
            <path d="M13.5 11H17L14.5 16.5H11.5L13.5 11Z" fill="#60A5FA" />
          </svg>
          <span className="font-[family-name:var(--font-display)] text-[17px] font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0">
            LeadForge
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Primary navigation">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = activePage === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNavigate(id)}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-[14px] font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                  active
                    ? "bg-[#EFF6FF] text-[#1D4ED8]"
                    : "text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#E2E8F0] p-4 text-[12px] text-[#475569]">
          <div className="font-medium text-[#0F172A]">GitHub Actions</div>
          <div className="mt-1 font-mono text-[11px] text-[#64748B] truncate">
            {config ? `${config.owner}/${config.repo}` : "Checking connection..."}
          </div>
          <div className="mt-1 text-[11px]">
            {config?.configured
              ? "Connected via server secret"
              : "Setup required (GITHUB_TOKEN)"}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-[#0F172A]/30"
          />
          <aside className="relative z-10 flex w-[264px] max-w-[82vw] flex-col bg-white border-r border-[#E2E8F0]">
            <div className="flex h-[60px] items-center justify-between border-b border-[#E2E8F0] px-5">
              <span className="font-[family-name:var(--font-display)] text-[17px] font-bold tracking-tight text-[#0F172A]">
                LeadForge
              </span>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md p-1.5 text-[#475569] hover:bg-[#F1F5F9]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3" aria-label="Mobile navigation">
              {NAV_ITEMS.map(({ id, label, Icon }) => {
                const active = activePage === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleNavigate(id)}
                    className={`flex w-full items-center gap-3 rounded-md px-3 py-3 text-[14px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? "bg-[#EFF6FF] text-[#1D4ED8]"
                        : "text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[60px] items-center justify-between gap-4 border-b border-[#E2E8F0] bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md p-2 text-[#475569] hover:bg-[#F1F5F9] lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-[13px] min-w-0">
              <span className="text-[#64748B] whitespace-nowrap">LeadForge</span>
              <span className="text-[#CBD5E1]" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-[#0F172A] truncate">
                {activeLabel}
              </span>
            </div>
          </div>

          {activePage !== "scraper" && (
            <button
              type="button"
              onClick={() => handleNavigate("scraper")}
              className="rounded-md bg-[#1D4ED8] px-3.5 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#1E40AF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] whitespace-nowrap shrink-0"
            >
              Start Scraping
            </button>
          )}
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {activePage === "dashboard" && (
            <DashboardView
              config={config}
              stats={stats}
              jobs={jobs}
              loading={jobsLoading}
              error={jobsError}
              onRefresh={() => void fetchJobs()}
              onNavigate={handleNavigate}
              onViewResults={handleViewResults}
            />
          )}

          {activePage === "scraper" && (
            <ScraperView
              config={config}
              onJobDispatched={handleJobDispatched}
              onNavigate={handleNavigate}
            />
          )}

          {activePage === "jobs" && (
            <JobsView
              jobs={jobs}
              configured={Boolean(config?.configured)}
              loading={jobsLoading}
              error={jobsError}
              onRefresh={() => void fetchJobs()}
              onViewResults={handleViewResults}
              onCancelRun={handleCancelRun}
            />
          )}

          {activePage === "results" && (
            <ResultsView
              configured={Boolean(config?.configured)}
              results={results}
              availableRuns={availableRuns}
              selectedRunId={selectedRunId}
              loading={resultsLoading}
              error={resultsError}
              onSelectRun={(runId) => {
                setSelectedRunId(runId);
                void fetchResults(runId);
              }}
              onRefresh={() => void fetchResults(selectedRunId)}
            />
          )}

          {activePage === "configuration" && <ConfigView config={config} />}
        </main>
      </div>
    </div>
  );
}


