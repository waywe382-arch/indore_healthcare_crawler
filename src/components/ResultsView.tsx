import { apiUrl } from "../lib/api";
import { useMemo, useState } from "react";
import { Download, ExternalLink, RefreshCw, Search } from "lucide-react";
import type { AvailableRunSummary, ResultsPayload } from "../types";
import { formatDateTime, formatHost, isSafeHttpUrl } from "../lib/format";

interface ResultsViewProps {
  configured: boolean;
  results: ResultsPayload | null;
  availableRuns: AvailableRunSummary[];
  selectedRunId: number | null;
  loading: boolean;
  error: string | null;
  onSelectRun: (runId: number) => void;
  onRefresh: () => void;
}

export function ResultsView({
  configured,
  results,
  availableRuns,
  selectedRunId,
  loading,
  error,
  onSelectRun,
  onRefresh,
}: ResultsViewProps) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [cityFilter, setCityFilter] = useState("all");

  const leads = results?.leads || [];

  const uniqueCategories = useMemo(
    () =>
      Array.from(
        new Set(leads.map((l) => l.category).filter(Boolean))
      ).sort(),
    [leads]
  );

  const uniqueCities = useMemo(
    () =>
      Array.from(new Set(leads.map((l) => l.city).filter(Boolean))).sort(),
    [leads]
  );

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((lead) => {
      if (categoryFilter !== "all" && lead.category !== categoryFilter) {
        return false;
      }
      if (cityFilter !== "all" && lead.city !== cityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        lead.business_name.toLowerCase().includes(q) ||
        lead.category.toLowerCase().includes(q) ||
        lead.city.toLowerCase().includes(q) ||
        lead.phone_number.toLowerCase().includes(q) ||
        lead.address.toLowerCase().includes(q)
      );
    });
  }, [leads, search, categoryFilter, cityFilter]);

  const activeRunId = selectedRunId ?? results?.run_id ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#0F172A] text-balance">
            Results
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Inspect and export actual business records parsed from your Python scraper artifacts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-[13px] font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Reload
          </button>

          {activeRunId !== null && leads.length > 0 && (
            <>
              <a
                href={apiUrl(`/api/jobs/${activeRunId}/download?format=json`)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-[13px] font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                JSON
              </a>
              <a
                href={apiUrl(`/api/jobs/${activeRunId}/download?format=csv`)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-[13px] font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                CSV
              </a>
              <a
                href={apiUrl(`/api/jobs/${activeRunId}/download?format=xlsx`)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#1E293B] whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Excel (.xlsx)
              </a>
            </>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B]"
        >
          {error}
        </div>
      )}

      <section className="rounded-lg border border-[#E2E8F0] bg-white p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-5">
            <label htmlFor="results-search" className="sr-only">
              Search businesses
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                id="results-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search business name, phone, address..."
                className="w-full rounded-md border border-[#CBD5E1] bg-white py-2 pl-9 pr-3 text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="results-run" className="sr-only">
              Workflow run
            </label>
            <select
              id="results-run"
              value={activeRunId ?? ""}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isFinite(val) && val > 0) {
                  setCategoryFilter("all");
                  setCityFilter("all");
                  onSelectRun(val);
                }
              }}
              disabled={availableRuns.length === 0}
              className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-[13px] text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
            >
              {availableRuns.length === 0 ? (
                <option value="">No completed runs with artifacts</option>
              ) : (
                availableRuns.map((run) => (
                  <option key={run.run_id} value={run.run_id}>
                    {run.job_id} â€” {formatDateTime(run.completed_at)}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="results-category" className="sr-only">
              Filter by category
            </label>
            <select
              id="results-category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-[13px] text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20"
            >
              <option value="all">All categories</option>
              {uniqueCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="results-city" className="sr-only">
              Filter by city
            </label>
            <select
              id="results-city"
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-[13px] text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20"
            >
              <option value="all">All cities</option>
              {uniqueCities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {results?.artifact_name && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-[#64748B]">
            <span className="font-mono text-[#0F172A]">
              {results.artifact_name}
            </span>
            <span aria-hidden="true">Â·</span>
            <span className="font-mono tabular-nums">
              Showing {filteredLeads.length.toLocaleString()} of{" "}
              {leads.length.toLocaleString()} records
            </span>
            {results.source_file && (
              <>
                <span aria-hidden="true">Â·</span>
                <span className="font-mono">{results.source_file}</span>
              </>
            )}
          </div>
        )}
      </section>

      <section className="rounded-lg border border-[#E2E8F0] bg-white">
        {loading ? (
          <div className="divide-y divide-[#F1F5F9]">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center justify-between px-5 py-4">
                <div className="h-4 w-40 rounded bg-[#E2E8F0] animate-pulse" />
                <div className="h-4 w-28 rounded bg-[#E2E8F0] animate-pulse" />
                <div className="h-4 w-56 rounded bg-[#E2E8F0] animate-pulse" />
              </div>
            ))}
          </div>
        ) : filteredLeads.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <h2 className="text-[15px] font-semibold text-[#0F172A]">
              {!configured
                ? "No scraped data loaded yet"
                : leads.length === 0
                  ? "No completed artifact records available"
                  : "No records match your filters"}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-[13px] text-[#475569]">
              {!configured
                ? "Once GitHub Actions is connected and a workflow run finishes, LeadForge parses the real JSON/CSV artifact here for inspection and JSON, CSV, or Excel (.xlsx) export."
                : leads.length === 0
                  ? "Run a scraping job and wait for the GitHub Actions workflow to complete and upload its artifact."
                  : "Clear or broaden your search query, category, or city filters."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-medium text-[#475569]">
                  <th className="px-5 py-3">Business name</th>
                  <th className="px-5 py-3">Category</th>
                  <th className="px-5 py-3">City</th>
                  <th className="px-5 py-3">Phone</th>
                  <th className="px-5 py-3">Website</th>
                  <th className="px-5 py-3">Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredLeads.slice(0, 250).map((lead, idx) => (
                  <tr
                    key={`${lead.s_no}-${lead.business_name}-${idx}`}
                    className="transition-colors hover:bg-[#F8FAFC]"
                  >
                    <td className="px-5 py-3 align-top font-medium text-[#0F172A]">
                      <div>{lead.business_name}</div>
                      {isSafeHttpUrl(lead.place_url) && (
                        <a
                          href={lead.place_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-normal text-[#1D4ED8] hover:underline"
                        >
                          Maps
                          <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                        </a>
                      )}
                    </td>
                    <td className="px-5 py-3 align-top text-[#334155]">
                      {lead.category}
                    </td>
                    <td className="px-5 py-3 align-top text-[#334155] whitespace-nowrap">
                      {lead.city || "â€”"}
                    </td>
                    <td className="px-5 py-3 align-top font-mono text-[12px] text-[#334155] tabular-nums whitespace-nowrap">
                      {lead.phone_number || "â€”"}
                    </td>
                    <td className="px-5 py-3 align-top max-w-[200px] truncate">
                      {isSafeHttpUrl(lead.website) ? (
                        <a
                          href={lead.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#1D4ED8] hover:underline"
                        >
                          {formatHost(lead.website)}
                        </a>
                      ) : (
                        <span className="text-[#94A3B8]">â€”</span>
                      )}
                    </td>
                    <td className="px-5 py-3 align-top text-[12px] text-[#475569] max-w-[300px]">
                      {lead.address || "â€”"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredLeads.length > 250 && (
              <div className="border-t border-[#E2E8F0] px-5 py-3 text-[12px] text-[#64748B]">
                Showing first 250 rows in preview. Download JSON, CSV, or Excel (.xlsx) for all{" "}
                <span className="font-mono tabular-nums">
                  {filteredLeads.length.toLocaleString()}
                </span>{" "}
                records.
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}


