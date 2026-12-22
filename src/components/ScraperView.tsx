import { apiUrl } from "../lib/api";
import { useState, type KeyboardEvent, type FormEvent } from "react";
import { ArrowRight, Loader2, Play, Plus, X } from "lucide-react";
import type { GitHubConfigStatus, JobRecord, NavPage } from "../types";

interface ScraperViewProps {
  config: GitHubConfigStatus | null;
  onJobDispatched: (job: JobRecord) => void;
  onNavigate: (page: NavPage) => void;
}

const CATEGORY_PRESETS = [
  "Homeopathic Doctor",
  "Hospital",
  "Dental Clinic",
  "Physiotherapist",
  "Restaurant",
];

const CITY_PRESETS = [
  "Indore",
  "Chennai",
  "Coimbatore",
  "Bangalore",
  "Hyderabad",
];

export function ScraperView({
  config,
  onJobDispatched,
  onNavigate,
}: ScraperViewProps) {
  const [categories, setCategories] = useState<string[]>([
    "Homeopathic Doctor",
  ]);
  const [categoryInput, setCategoryInput] = useState("");
  const [cities, setCities] = useState<string[]>([]);
  const [cityInput, setCityInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [successJob, setSuccessJob] = useState<JobRecord | null>(null);

  const defaultPinCount = config?.default_pincode_count ?? 33;
  const effectiveCityCount = cities.length > 0 ? cities.length : defaultPinCount;
  const totalCombinations = categories.length * effectiveCityCount;

  function addCategory(raw?: string) {
    const value = (raw ?? categoryInput).trim();
    if (!value) return;
    const parts = value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    setCategories((prev) => {
      const next = [...prev];
      for (const part of parts) {
        if (!next.some((item) => item.toLowerCase() === part.toLowerCase())) {
          next.push(part);
        }
      }
      return next;
    });
    if (!raw) setCategoryInput("");
    setValidationError(null);
  }

  function removeCategory(target: string) {
    setCategories((prev) => prev.filter((item) => item !== target));
  }

  function addCity(raw?: string) {
    const value = (raw ?? cityInput).trim();
    if (!value) return;
    const parts = value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    setCities((prev) => {
      const next = [...prev];
      for (const part of parts) {
        if (!next.some((item) => item.toLowerCase() === part.toLowerCase())) {
          next.push(part);
        }
      }
      return next;
    });
    if (!raw) setCityInput("");
    setValidationError(null);
  }

  function removeCity(target: string) {
    setCities((prev) => prev.filter((item) => item !== target));
  }

  function handleCategoryKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addCategory();
    }
  }

  function handleCityKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addCity();
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setValidationError(null);
    setApiError(null);
    setSuccessJob(null);

    let nextCategories = [...categories];
    if (categoryInput.trim()) {
      const pending = categoryInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      for (const p of pending) {
        if (!nextCategories.some((c) => c.toLowerCase() === p.toLowerCase())) {
          nextCategories.push(p);
        }
      }
      setCategories(nextCategories);
      setCategoryInput("");
    }

    let nextCities = [...cities];
    if (cityInput.trim()) {
      const pending = cityInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      for (const p of pending) {
        if (!nextCities.some((c) => c.toLowerCase() === p.toLowerCase())) {
          nextCities.push(p);
        }
      }
      setCities(nextCities);
      setCityInput("");
    }

    if (nextCategories.length === 0) {
      setValidationError("Add at least one business category before scraping.");
      return;
    }

    if (nextCities.length === 0) {
      setValidationError(
        "Add at least one city (for example: Chennai, Coimbatore, Bangalore, Hyderabad)."
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(apiUrl("/api/jobs"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categories: nextCategories,
          cities: nextCities,
        }),
      });
      const data = (await res.json()) as { job?: JobRecord; error?: string };
      if (!res.ok || !data.job) {
        setApiError(
          data.error || "Failed to dispatch GitHub Actions workflow."
        );
        return;
      }
      setSuccessJob(data.job);
      onJobDispatched(data.job);
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : "Network error while triggering workflow."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-semibold tracking-tight text-[#0F172A] text-balance">
          Scraper
        </h1>
        <p className="mt-1 text-sm text-[#475569]">
          Configure business categories and cities to dispatch your Python scraper on GitHub Actions.
        </p>
      </div>

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="flex flex-col justify-between rounded-lg border border-[#E2E8F0] bg-white p-6 lg:col-span-8"
        >
          <div className="space-y-7">
            <div>
              <label
                htmlFor="category-entry"
                className="block text-[14px] font-semibold text-[#0F172A]"
              >
                Business Categories
              </label>
              <p className="mt-1 text-[12px] text-[#64748B]">
                Add one or more categories separated by Enter or commas.
              </p>

              <div className="mt-3 flex gap-2">
                <input
                  id="category-entry"
                  type="text"
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value)}
                  onKeyDown={handleCategoryKeyDown}
                  placeholder="e.g. Hospitals, Restaurants, Dental Clinics"
                  className="min-w-0 flex-1 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20"
                />
                <button
                  type="button"
                  onClick={() => addCategory()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-4 py-2.5 text-[13px] font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add
                </button>
              </div>

              {categories.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {categories.map((cat) => (
                    <span
                      key={cat}
                      className="inline-flex items-center gap-1.5 rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-[13px] font-medium text-[#0F172A]"
                    >
                      <span>{cat}</span>
                      <button
                        type="button"
                        onClick={() => removeCategory(cat)}
                        aria-label={`Remove category ${cat}`}
                        className="rounded p-0.5 text-[#64748B] hover:bg-[#E2E8F0] hover:text-[#0F172A]"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-[#64748B]">
                <span>Quick add:</span>
                {CATEGORY_PRESETS.filter(
                  (preset) =>
                    !categories.some(
                      (c) => c.toLowerCase() === preset.toLowerCase()
                    )
                ).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => addCategory(preset)}
                    className="font-medium text-[#1D4ED8] hover:underline whitespace-nowrap"
                  >
                    + {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-[#F1F5F9] pt-6">
              <label
                htmlFor="city-entry"
                className="block text-[14px] font-semibold text-[#0F172A]"
              >
                Cities
              </label>
              <p className="mt-1 text-[12px] text-[#64748B]">
                Enter the target cities to scrape with your Python backend.
              </p>

              <div className="mt-3 flex gap-2">
                <input
                  id="city-entry"
                  type="text"
                  value={cityInput}
                  onChange={(e) => setCityInput(e.target.value)}
                  onKeyDown={handleCityKeyDown}
                  placeholder="e.g. Chennai, Coimbatore, Bangalore, Hyderabad"
                  className="min-w-0 flex-1 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20"
                />
                <button
                  type="button"
                  onClick={() => addCity()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-4 py-2.5 text-[13px] font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add
                </button>
              </div>

              {cities.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {cities.map((city) => (
                    <span
                      key={city}
                      className="inline-flex items-center gap-1.5 rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-[13px] font-medium text-[#0F172A]"
                    >
                      <span>{city}</span>
                      <button
                        type="button"
                        onClick={() => removeCity(city)}
                        aria-label={`Remove city ${city}`}
                        className="rounded p-0.5 text-[#64748B] hover:bg-[#E2E8F0] hover:text-[#0F172A]"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-[#64748B]">
                <span>Quick add:</span>
                {CITY_PRESETS.filter(
                  (preset) =>
                    !cities.some(
                      (c) => c.toLowerCase() === preset.toLowerCase()
                    )
                ).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => addCity(preset)}
                    className="font-medium text-[#1D4ED8] hover:underline whitespace-nowrap"
                  >
                    + {preset}
                  </button>
                ))}
              </div>
            </div>

            {validationError && (
              <div
                role="alert"
                className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-[13px] text-[#92400E]"
              >
                {validationError}
              </div>
            )}

            {apiError && (
              <div
                role="alert"
                className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B]"
              >
                <div className="font-medium">{apiError}</div>
                {config && !config.configured && (
                  <button
                    type="button"
                    onClick={() => onNavigate("configuration")}
                    className="mt-2 inline-flex items-center gap-1 font-medium text-[#991B1B] underline"
                  >
                    Open Configuration guide
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            {successJob && (
              <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-[13px] text-[#166534]">
                <div className="font-semibold">
                  Workflow dispatched â€” Job {successJob.job_id}
                </div>
                <p className="mt-1">
                  GitHub Actions has queued your Python scraper run. Track live progress on Job Monitoring.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate("jobs")}
                  className="mt-2 inline-flex items-center gap-1 font-medium text-[#15803D] underline"
                >
                  Open Job Monitoring
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          <div className="mt-8 flex flex-col gap-3 border-t border-[#E2E8F0] pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-[13px] text-[#475569]">
              <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                {cities.length > 0 ? totalCombinations : 0}
              </span>{" "}
              {cities.length > 0
                ? "category-city combination(s) selected"
                : "cities selected (add at least one city)"}
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-[#1D4ED8] px-6 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#1E40AF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Starting Scraping...
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  Start Scraping
                </>
              )}
            </button>
          </div>
        </form>

        <aside className="flex flex-col justify-between rounded-lg border border-[#E2E8F0] bg-white p-6 lg:col-span-4">
          <div className="space-y-6">
            <div>
              <div className="text-[12px] font-medium text-[#64748B]">
                Combination summary
              </div>
              <div className="mt-2 font-mono text-[40px] font-semibold leading-none text-[#0F172A] tabular-nums">
                {cities.length > 0 ? totalCombinations : 0}
              </div>
              <div className="mt-2 text-[13px] text-[#475569]">
                <span className="font-mono tabular-nums">{categories.length}</span>{" "}
                categor{categories.length === 1 ? "y" : "ies"} Ã—{" "}
                <span className="font-mono tabular-nums">{cities.length}</span>{" "}
                cit{cities.length === 1 ? "y" : "ies"}
              </div>
              <p className="mt-2 text-[12px] text-[#64748B]">
                Each combination runs 3 Maps search queries (up to{" "}
                <span className="font-mono tabular-nums">
                  {(cities.length > 0 ? totalCombinations : 0) * 3}
                </span>{" "}
                requests before retries).
              </p>
            </div>

            <div className="border-t border-[#E2E8F0] pt-5">
              <h2 className="text-[13px] font-semibold text-[#0F172A]">
                Workflow dispatch inputs
              </h2>
              <dl className="mt-3 space-y-2.5 text-[12px]">
                <div>
                  <dt className="font-mono text-[#64748B]">workflow_file</dt>
                  <dd className="mt-0.5 font-mono text-[#0F172A] break-all">
                    {config?.workflow_file || "indore-healthcare-crawler.yml"}
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-[#64748B]">categories</dt>
                  <dd className="mt-0.5 font-mono text-[#0F172A] break-words">
                    {categories.length > 0 ? categories.join(", ") : "â€”"}
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-[#64748B]">cities</dt>
                  <dd className="mt-0.5 font-mono text-[#0F172A] break-words">
                    {cities.length > 0 ? cities.join(", ") : "â€”"}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="border-t border-[#E2E8F0] pt-5">
              <h2 className="text-[13px] font-semibold text-[#0F172A]">
                Execution pipeline
              </h2>
              <ol className="mt-3 space-y-2 text-[12px] text-[#475569]">
                <li>1. LeadForge validates categories &amp; cities</li>
                <li>2. Backend calls GitHub workflow_dispatch API</li>
                <li>3. GitHub Actions runs crawler_indore_healthcare.py</li>
                <li>4. Artifacts (JSON, CSV, Excel) sync to Results</li>
              </ol>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}


