import { useCallback, useEffect, useState } from "react";
import { Menu } from "lucide-react";
import { api } from "./lib/api";
import type {
  ActiveJobState,
  ApiStatus,
  GitHubConfigStatus,
  NavPage,
} from "./types";
import { AppSidebar, LeadForgeMark } from "./components/AppSidebar";
import { LiveScraperPage } from "./components/LiveScraperPage";
import { AboutUsPage } from "./components/AboutUsPage";

function parsePageFromLocation(): NavPage {
  const pageParam = new URLSearchParams(window.location.search).get("page");
  if (pageParam === "about") return "about";
  if (window.location.hash.replace(/^#\/?/, "") === "about") return "about";
  return "scraper";
}

function buildPageUrl(page: NavPage): URL {
  const url = new URL(window.location.href);
  url.hash = "";
  if (page === "about") url.searchParams.set("page", "about");
  else url.searchParams.delete("page");
  return url;
}

function isPollingStatus(job: ActiveJobState | null): boolean {
  if (!job) return false;
  return (
    job.status_key === "preparing" ||
    job.status_key === "queued" ||
    job.status_key === "running" ||
    job.status_key === "processing"
  );
}

export default function App() {
  const [activePage, setActivePage] = useState<NavPage>(() =>
    parsePageFromLocation()
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [config, setConfig] = useState<GitHubConfigStatus | null>(null);
  const [configChecked, setConfigChecked] = useState(false);

  const [locked, setLocked] = useState(false);
  const [lockMessage, setLockMessage] = useState<string | null>(null);
  const [activeJob, setActiveJob] = useState<ActiveJobState | null>(null);
  const [jobLoading, setJobLoading] = useState(true);
  const [jobError, setJobError] = useState<string | null>(null);

  useEffect(() => {
    function handlePopState() {
      setActivePage(parsePageFromLocation());
      setMobileMenuOpen(false);
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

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

  const fetchActiveJob = useCallback(async (silent = false) => {
    if (!silent) setJobLoading(true);
    setJobError(null);
    try {
      const data = await api.getActiveJob();
      setLocked(Boolean(data.locked));
      setLockMessage(data.lock_message || null);
      setActiveJob(data.job || null);
    } catch (err) {
      setJobError(
        err instanceof Error
          ? err.message
          : "Unable to check active scraping job status."
      );
    } finally {
      setJobLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchConfig();
    void fetchActiveJob();
  }, [fetchConfig, fetchActiveJob]);

  // Poll every 10 seconds while a job is active, and gently re-check lock state
  // while the scraper page is open so concurrent users stay in sync.
  useEffect(() => {
    if (!isPollingStatus(activeJob) && !locked) return;
    const timer = window.setInterval(() => {
      void fetchActiveJob(true);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [activeJob, locked, fetchActiveJob]);

  const handleJobStarted = useCallback(
    (job: ActiveJobState) => {
      setLocked(true);
      setLockMessage(
        "A scraping task is currently in progress. Please wait until it finishes."
      );
      setActiveJob(job);
      window.setTimeout(() => {
        void fetchActiveJob(true);
      }, 4000);
    },
    [fetchActiveJob]
  );

  const handleConflictDetected = useCallback(
    (message: string, job?: ActiveJobState | null) => {
      setLocked(true);
      setLockMessage(message);
      if (job) setActiveJob(job);
      void fetchActiveJob(true);
    },
    [fetchActiveJob]
  );

  const handleJobAcknowledged = useCallback(
    async (jobId: string) => {
      try {
        await api.acknowledgeJob(jobId);
      } catch {
        // Still clear local state after confirmed download or dismiss; next poll stays accurate.
      }
      setActiveJob((prev) => (prev?.job_id === jobId ? null : prev));
      void fetchActiveJob(true);
    },
    [fetchActiveJob]
  );

  const handleCancelRun = useCallback(
    async (runId: number) => {
      await api.cancelJob(runId);
      await fetchActiveJob(true);
    },
    [fetchActiveJob]
  );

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
              locked={locked}
              lockMessage={lockMessage}
              activeJob={activeJob}
              jobLoading={jobLoading}
              jobError={jobError}
              onRefreshJob={() => fetchActiveJob()}
              onJobStarted={handleJobStarted}
              onJobAcknowledged={handleJobAcknowledged}
              onCancelRun={handleCancelRun}
              onConflictDetected={handleConflictDetected}
            />
          ) : (
            <AboutUsPage onOpenScraper={() => navigate("scraper")} />
          )}
        </main>
      </div>
    </div>
  );
}
