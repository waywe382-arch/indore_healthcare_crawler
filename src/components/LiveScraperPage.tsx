import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Building2,
  Loader2,
  Lock,
  MapPin,
  Play,
} from "lucide-react";
import { api } from "../lib/api";
import type {
  ApiStatus,
  GitHubConfigStatus,
  JobRecord,
} from "../types";
import { ApiStatusBadge, ConnectionNotice } from "./ApiStatusBadge";
import { TagInput, mergeTags } from "./TagInput";
import { JobMonitor } from "./JobMonitor";
import { Modal } from "./Modal";

interface LiveScraperPageProps {
  apiStatus: ApiStatus;
  config: GitHubConfigStatus | null;
  jobs: JobRecord[];
  jobsLoading: boolean;
  jobsError: string | null;
  focusedJobId: string | null;
  onFocusJob: (jobId: string) => void;
  onRefreshJobs: () => Promise<void>;
  onCancelRun: (runId: number) => Promise<void>;
  onJobDispatched: (job: JobRecord) => void;
  onViewResults: (runId: number) => void;
}

const CATEGORY_SUGGESTIONS = [
  "Dentist",
  "Bakery",
  "Hospital",
  "Hotel",
  "Gym",
  "Software Company",
];

const CITY_SUGGESTIONS = [
  "Chennai",
  "Madurai",
  "Coimbatore",
  "Bengaluru",
  "Mumbai",
];

// Fixed by the Python crawler: 5 unique businesses per city/category.
const RESULT_LIMIT_PER_COMBINATION = 5;

const PRIMARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60";
const SECONDARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-border-strong bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60";

function chunkList(values: string[]): string {
  return values.join(", ");
}

export function LiveScraperPage({
  apiStatus,
  config,
  jobs,
  jobsLoading,
  jobsError,
  focusedJobId,
  onFocusJob,
  onRefreshJobs,
  onCancelRun,
  onJobDispatched,
  onViewResults,
}: LiveScraperPageProps) {
  const [categories, setCategories] = useState<string[]>([]);
  const [categoryDraft, setCategoryDraft] = useState("");
  const [cities, setCities] = useState<string[]>([]);
  const [cityDraft, setCityDraft] = useState("");
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [cityError, setCityError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const monitorRef = useRef<HTMLDivElement>(null);
  const pendingScrollRef = useRef(false);

  useEffect(() => {
    if (!pendingScrollRef.current || !focusedJobId) return;
    pendingScrollRef.current = false;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    monitorRef.current?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  }, [focusedJobId, jobs]);

  const combinationCount = categories.length * cities.length;
  const maxBusinesses = combinationCount * RESULT_LIMIT_PER_COMBINATION;

  const closeConfirm = useCallback(() => {
    if (!submitting) setConfirmOpen(false);
  }, [submitting]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();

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

    const categoryProblem =
      nextCategories.length === 0
        ? "Add at least one business category to continue."
        : null;
    const cityProblem =
      nextCities.length === 0 ? "Add at least one city to continue." : null;

    setCategoryError(categoryProblem);
    setCityError(cityProblem);
    if (categoryProblem || cityProblem) return;

    setSubmitError(null);
    setConfirmOpen(true);
  }

  async function handleConfirmStart() {
    if (submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const { job } = await api.createJob(categories, cities);
      setConfirmOpen(false);
      pendingScrollRef.current = true;
      onJobDispatched(job);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : "Failed to start the scraping job."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground text-balance sm:text-[28px]">
            Live Business Scraper
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Discover and collect business information across cities.
          </p>
        </div>
        <ApiStatusBadge status={apiStatus} config={config} />
      </header>

      <ConnectionNotice status={apiStatus} config={config} />

      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-2xl border border-border bg-surface shadow-card"
      >
        <div className="border-b border-border px-5 py-5 sm:px-6">
          <h2 className="font-display text-base font-semibold text-foreground">
            Search configuration
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Choose what to search and where. Any business category or city
            works.
          </p>
        </div>

        <div className="px-5 sm:px-6">
          <div className="py-5">
            <TagInput
              id="category-entry"
              label="Business categories"
              helperText="Enter any business category or search keyword. Press Enter or add multiple separated by commas."
              placeholder="e.g. Dentist, Plumber, CA Firm"
              values={categories}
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
              helperText="Enter any city to search in. Press Enter or add multiple separated by commas."
              placeholder="e.g. Chennai, Pune, Jaipur"
              values={cities}
              onChange={(next) => {
                setCities(next);
                setCityError(null);
              }}
              draft={cityDraft}
              onDraftChange={(value) => {
                setCityDraft(value);
                if (value.trim()) setCityError(null);
              }}
              suggestions={CITY_SUGGESTIONS}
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
                    Result limit
                  </h3>
                  <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
                    Maximum 5 unique businesses for each category in each
                    selected city. The limit is fixed and applied by the
                    crawler.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-3 rounded-xl border border-primary/15 bg-primary-soft px-4 py-3">
                <span className="font-display text-2xl font-bold leading-none text-primary tabular-nums">
                  5
                </span>
                <span className="text-xs font-medium leading-tight text-primary">
                  <span className="block">per city</span>
                  <span className="block">per category</span>
                </span>
              </div>
            </section>
          </div>
        </div>

        <div className="flex flex-col gap-4 border-t border-border bg-muted/40 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p
            className="text-[13px] leading-relaxed text-muted-foreground"
            aria-live="polite"
          >
            {combinationCount > 0 ? (
              <>
                <span className="font-semibold text-foreground">
                  {categories.length}{" "}
                  {categories.length === 1 ? "category" : "categories"} ×{" "}
                  {cities.length} {cities.length === 1 ? "city" : "cities"}
                </span>{" "}
                = {combinationCount}{" "}
                {combinationCount === 1 ? "combination" : "combinations"} · up
                to{" "}
                <span className="font-semibold text-foreground tabular-nums">
                  {maxBusinesses}
                </span>{" "}
                unique businesses
              </>
            ) : (
              "Select at least one category and one city to see the run estimate."
            )}
          </p>
          <button
            type="submit"
            disabled={submitting}
            className={`${PRIMARY_BUTTON} shrink-0`}
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
            {submitting ? "Starting..." : "Start Scraping"}
          </button>
        </div>
      </form>

      <div ref={monitorRef} className="scroll-mt-6">
        <JobMonitor
          jobs={jobs}
          loading={jobsLoading}
          error={jobsError}
          focusedJobId={focusedJobId}
          onFocusJob={onFocusJob}
          onRefresh={onRefreshJobs}
          onCancelRun={onCancelRun}
          onViewResults={onViewResults}
        />
      </div>

      <Modal
        open={confirmOpen}
        title="Start scraping job?"
        description="Review the run before it is dispatched to GitHub Actions."
        onClose={closeConfirm}
        footer={
          <>
            <button
              type="button"
              onClick={closeConfirm}
              disabled={submitting}
              className={SECONDARY_BUTTON}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmStart()}
              disabled={submitting}
              className={PRIMARY_BUTTON}
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              {submitting ? "Starting..." : "Confirm & Start"}
            </button>
          </>
        }
      >
        <dl className="space-y-4">
          <div>
            <dt className="text-xs text-subtle-foreground">
              Business categories
            </dt>
            <dd className="mt-1.5 text-sm text-foreground">
              {chunkList(categories)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-subtle-foreground">Cities</dt>
            <dd className="mt-1.5 text-sm text-foreground">
              {chunkList(cities)}
            </dd>
          </div>
          <div className="rounded-xl border border-primary/15 bg-primary-soft px-4 py-3 text-[13px] leading-relaxed text-primary">
            Up to{" "}
            <span className="font-semibold tabular-nums">
              {maxBusinesses}
            </span>{" "}
            unique businesses across{" "}
            <span className="font-semibold tabular-nums">
              {combinationCount}
            </span>{" "}
            {combinationCount === 1 ? "combination" : "combinations"} — 5 per
            city per category.
          </div>
        </dl>
        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
          This dispatches the Python crawler through GitHub Actions. You can
          follow its real status in the monitoring panel below.
        </p>
        {submitError && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[13px] leading-relaxed text-danger"
          >
            {submitError}
          </p>
        )}
      </Modal>
    </div>
  );
}
