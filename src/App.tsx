import { useCallback, useEffect, useState } from "react";
import { Menu } from "lucide-react";
import { api } from "./lib/api";
import type {
  ApiStatus,
  AvailableRunSummary,
  DashboardStats,
  GitHubConfigStatus,
  JobRecord,
  NavPage,
  ResultsPayload,
} from "./types";
import { AppSidebar, LeadForgeMark } from "./components/AppSidebar";
import { LiveScraperPage } from "./components/LiveScraperPage";
import { ScrapedResultsPage } from "./components/ScrapedResultsPage";
import { AboutUsPage } from "./components/AboutUsPage";

const EMPTY_STATS: DashboardStats = {
  total_jobs: 0,
  completed_jobs: 0,
  running_jobs: 0,
  queued_jobs: 0,
  failed_jobs: 0,
  total_businesses_collected: 0,
};

function parsePageFromLocation(): NavPage {
  const pageParam = new URLSearchParams(window.location.search).get("page");
  if (pageParam === "scraper") return "scraper";
  if (pageParam === "results") return "results";
  if (pageParam === "about") return "about";
  const hash = window.location.hash.replace(/^#\/?/, "");
  if (hash === "scraper") return "scraper";
  if (hash === "results") return "results";
  if (hash === "about") return "about";
  return "about";
}

function buildPageUrl(page: NavPage): URL {
  const url = new URL(window.location.href);
  url.hash = "";
  if (page === "scraper" || page === "results") {
    url.searchParams.set("page", page);
  } else {
    url.searchParams.delete("page");
  }
  return url;
}

export default function App() {
  const [activePage, setActivePage] = useState<NavPage>(() =>
    parsePageFromLocation()
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [config, setConfig] = useState<GitHubConfigStatus | null>(null);
  const [configChecked, setConfigChecked] = useState(false);
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [focusedJobId, setFocusedJobId] = useState<string | null>(null);

  const [results, setResults] = useState<ResultsPayload | null>(null);
  const [availableRuns, setAvailableRuns] = useState<AvailableRunSummary[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [resultsError, setResultsError] = useState<string | null>(null);

  useEffect(() => {
    function handlePopState() {
      setActivePage(parsePageFromLocation());
      setMobileMenuOpen(false);
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Legacy #/results links are rewritten to ?page=results so the page route is
  // never treated as an element id by hash-scrolling scripts.
  useEffect(() => {
    if (!window.location.hash) return;
    window.history.replaceState(
      null,
      "",
      buildPageUrl(parsePageFromLocation())
    );
  }, []);

  const navigate = useCallback((page: NavPage) => {
    setMobileMenuOpen(false);
    setActivePage(page);
    window.scrollTo(0, 0);
    const nextUrl = buildPageUrl(page);
    const currentPath = `${window.location.pathname}${window.location.search}`;
    const nextPath = `${nextUrl.pathname}${nextUrl.search}`;
    if (window.location.hash || currentPath !== nextPath) {
      window.history.pushState({ page }, "", nextUrl);
    }
  }, []);

  const fetchConfig = useCallback(async () => {
    try {
      const data = await api.getConfig();
      setConfig(data);
    } catch {
      setConfig(null);
    } finally {
      setConfigChecked(true);
    }
  }, []);

  const fetchJobs = useCallback(async (silent = false) => {
    if (!silent) setJobsLoading(true);
    setJobsError(null);
    try {
      const data = await api.getJobs();
      setJobs(data.jobs);
      setStats(data.stats || EMPTY_STATS);
    } catch (err) {
      setJobsError(
        err instanceof Error ? err.message : "Unable to load scraping jobs."
      );
    } finally {
      setJobsLoading(false);
    }
  }, []);

  const fetchResults = useCallback(async (runId?: number | null) => {
    setResultsLoading(true);
    setResultsError(null);
    try {
      const data = await api.getResults(runId);
      setResults(data);
      if (Array.isArray(data.available_runs)) {
        setAvailableRuns(data.available_runs);
      }
      if (data.run_id !== null && data.run_id !== undefined) {
        setSelectedRunId(data.run_id);
      }
    } catch (err) {
      setResultsError(
        err instanceof Error ? err.message : "Unable to load scraped results."
      );
    } finally {
      setResultsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchConfig();
    void fetchJobs();
  }, [fetchConfig, fetchJobs]);

  // Load the latest results the first time the Results page is opened.
  useEffect(() => {
    if (activePage !== "results") return;
    if (results !== null || resultsLoading || resultsError) return;
    void fetchResults(selectedRunId);
  }, [
    activePage,
    results,
    resultsLoading,
    resultsError,
    selectedRunId,
    fetchResults,
  ]);

  // Poll while any workflow run is queued or running.
  useEffect(() => {
    const hasActiveJob = jobs.some(
      (job) => job.status === "Queued" || job.status === "Running"
    );
    if (!hasActiveJob) return;
    const timer = window.setInterval(() => {
      void fetchJobs(true);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [jobs, fetchJobs]);

  const handleJobDispatched = useCallback(
    (job: JobRecord) => {
      setJobs((prev) =>
        prev.some((item) => item.job_id === job.job_id)
          ? prev
          : [job, ...prev]
      );
      setStats((prev) => ({
        ...prev,
        total_jobs: prev.total_jobs + 1,
        queued_jobs: prev.queued_jobs + 1,
      }));
      setFocusedJobId(job.job_id);
      window.setTimeout(() => {
        void fetchJobs(true);
      }, 4000);
    },
    [fetchJobs]
  );

  const handleCancelRun = useCallback(
    async (runId: number) => {
      await api.cancelJob(runId);
      await fetchJobs(true);
    },
    [fetchJobs]
  );

  const handleSelectRun = useCallback(
    (runId: number) => {
      setSelectedRunId(runId);
      void fetchResults(runId);
    },
    [fetchResults]
  );

  const handleViewResults = useCallback(
    (runId: number) => {
      setSelectedRunId(runId);
      navigate("results");
      void fetchResults(runId);
    },
    [navigate, fetchResults]
  );

  const refreshJobs = useCallback(async () => {
    await fetchJobs();
  }, [fetchJobs]);

  const refreshResultsPage = useCallback(async () => {
    await Promise.all([fetchJobs(true), fetchResults(selectedRunId)]);
  }, [fetchJobs, fetchResults, selectedRunId]);

  const apiStatus: ApiStatus = !configChecked
    ? "checking"
    : !config
      ? "unreachable"
      : config.configured
        ? "connected"
        : "not-configured";

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <AppSidebar
        activePage={activePage}
        mobileOpen={mobileMenuOpen}
        onNavigate={navigate}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-14 items-center gap-2.5 border-b border-border bg-surface px-4 md:hidden">
          <button
            type="button"
            aria-label="Open navigation menu"
            onClick={() => setMobileMenuOpen(true)}
            className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <LeadForgeMark className="h-7 w-7" />
          <span className="font-display text-base font-bold tracking-tight text-foreground">
            LeadForge
          </span>
        </div>

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {activePage === "scraper" ? (
            <LiveScraperPage
              apiStatus={apiStatus}
              config={config}
              jobs={jobs}
              jobsLoading={jobsLoading}
              jobsError={jobsError}
              focusedJobId={focusedJobId}
              onFocusJob={(jobId) => setFocusedJobId(jobId)}
              onRefreshJobs={refreshJobs}
              onCancelRun={handleCancelRun}
              onJobDispatched={handleJobDispatched}
              onViewResults={handleViewResults}
            />
          ) : activePage === "results" ? (
            <ScrapedResultsPage
              apiStatus={apiStatus}
              config={config}
              jobs={jobs}
              stats={stats}
              jobsLoading={jobsLoading}
              jobsError={jobsError}
              results={results}
              availableRuns={availableRuns}
              selectedRunId={selectedRunId}
              resultsLoading={resultsLoading}
              resultsError={resultsError}
              onRefresh={refreshResultsPage}
              onRetryResults={() => void fetchResults(selectedRunId)}
              onSelectRun={handleSelectRun}
              onOpenScraper={() => navigate("scraper")}
            />
          ) : (
            <AboutUsPage
              onOpenScraper={() => navigate("scraper")}
              onOpenResults={() => navigate("results")}
            />
          )}
        </main>
      </div>
    </div>
  );
}
