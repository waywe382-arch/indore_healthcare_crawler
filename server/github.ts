import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { parse as parseCsv } from "csv-parse/sync";
import { buildXlsxWorkbook } from "./xlsx.js";
import type {
  DashboardStats,
  GitHubConfigStatus,
  JobRecord,
  JobStatus,
  NormalizedLead,
  ParsedArtifactData,
  TrackedDispatch,
} from "./types.js";

const GITHUB_API_BASE = "https://api.github.com";
const REQUEST_TIMEOUT_MS = 25_000;
const MAX_CACHED_ARTIFACTS = 15;
const DEFAULT_PINCODE_COUNT = 33;

interface GitHubEnvConfig {
  token: string;
  owner: string;
  repo: string;
  workflowFile: string;
  branch: string;
}

interface GitHubWorkflowRun {
  id: number;
  run_number: number;
  status: string;
  conclusion: string | null;
  event: string;
  html_url: string;
  created_at: string;
  run_started_at?: string;
  updated_at: string;
  display_title?: string;
  name?: string;
}

interface GitHubArtifact {
  id: number;
  name: string;
  expired: boolean;
  size_in_bytes: number;
  created_at: string;
}

const SAFE_OWNER_OR_REPO = /^[A-Za-z0-9._-]+$/;
const SAFE_WORKFLOW_FILE = /^[A-Za-z0-9._-]+\.(?:yml|yaml)$/;
const SAFE_BRANCH = /^[A-Za-z0-9._/-]+$/;
const SAFE_RUN_ID = /^\d+$/;

function readGitHubEnv(): GitHubEnvConfig {
  return {
    token: (process.env.GITHUB_TOKEN || "").trim(),
    owner: (process.env.GITHUB_OWNER || "waywe382-arch").trim(),
    repo: (process.env.GITHUB_REPO || "indore_healthcare_crawler").trim(),
    workflowFile: (
      process.env.GITHUB_WORKFLOW_FILE || "indore-healthcare-crawler.yml"
    ).trim(),
    branch: (process.env.GITHUB_BRANCH || "main").trim(),
  };
}

export function getGitHubConfigStatus(rootDir: string): GitHubConfigStatus {
  const cfg = readGitHubEnv();
  const missing: string[] = [];
  if (!cfg.token) missing.push("GITHUB_TOKEN");
  if (!cfg.owner || !SAFE_OWNER_OR_REPO.test(cfg.owner)) missing.push("GITHUB_OWNER");
  if (!cfg.repo || !SAFE_OWNER_OR_REPO.test(cfg.repo)) missing.push("GITHUB_REPO");
  if (!cfg.workflowFile || !SAFE_WORKFLOW_FILE.test(cfg.workflowFile)) {
    missing.push("GITHUB_WORKFLOW_FILE");
  }
  if (!cfg.branch || !SAFE_BRANCH.test(cfg.branch)) missing.push("GITHUB_BRANCH");

  return {
    configured: missing.length === 0,
    missing_env_vars: missing,
    owner: cfg.owner,
    repo: cfg.repo,
    workflow_file: cfg.workflowFile,
    branch: cfg.branch,
    has_token: Boolean(cfg.token),
    default_pincode_count: DEFAULT_PINCODE_COUNT,
    repo_files: {
      scraper_exists: fs.existsSync(
        path.join(rootDir, "crawler_indore_healthcare.py")
      ),
      workflow_exists: fs.existsSync(
        path.join(rootDir, ".github", "workflows", cfg.workflowFile)
      ),
      requirements_exists: fs.existsSync(path.join(rootDir, "requirements.txt")),
    },
  };
}

function assertConfigured(): GitHubEnvConfig {
  const cfg = readGitHubEnv();
  const missing: string[] = [];
  if (!cfg.token) missing.push("GITHUB_TOKEN");
  if (!cfg.owner || !SAFE_OWNER_OR_REPO.test(cfg.owner)) missing.push("GITHUB_OWNER");
  if (!cfg.repo || !SAFE_OWNER_OR_REPO.test(cfg.repo)) missing.push("GITHUB_REPO");
  if (!cfg.workflowFile || !SAFE_WORKFLOW_FILE.test(cfg.workflowFile)) {
    missing.push("GITHUB_WORKFLOW_FILE");
  }
  if (!cfg.branch || !SAFE_BRANCH.test(cfg.branch)) missing.push("GITHUB_BRANCH");

  if (missing.length > 0) {
    const err = new Error(
      `GitHub Actions integration is not configured. Missing or invalid server environment variable(s): ${missing.join(", ")}.`
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }
  return cfg;
}

export function assertValidRunId(runIdRaw: string): number {
  if (!SAFE_RUN_ID.test(runIdRaw)) {
    const err = new Error("Invalid workflow run ID.") as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }
  const num = Number.parseInt(runIdRaw, 10);
  if (!Number.isSafeInteger(num) || num <= 0) {
    const err = new Error("Invalid workflow run ID.") as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }
  return num;
}

function mapGitHubStatus(
  status: string,
  conclusion: string | null
): JobStatus {
  const s = (status || "").toLowerCase();
  if (s === "queued" || s === "waiting" || s === "requested" || s === "pending") {
    return "Queued";
  }
  if (s === "in_progress") {
    return "Running";
  }
  if (s === "completed") {
    return conclusion === "success" ? "Completed" : "Failed";
  }
  return "Queued";
}

function sanitizeInputValue(raw: string): string {
  return raw.replace(/[\r\n\t]+/g, " ").trim().slice(0, 100);
}

export function validateScrapeInputs(
  categoriesRaw: unknown,
  citiesRaw: unknown
): { categories: string[]; cities: string[] } {
  if (!Array.isArray(categoriesRaw)) {
    throw Object.assign(new Error("Categories must be an array of strings."), {
      statusCode: 400,
    });
  }
  const categories = Array.from(
    new Set(
      categoriesRaw
        .filter((x): x is string => typeof x === "string")
        .map(sanitizeInputValue)
        .filter(Boolean)
    )
  );
  if (categories.length === 0) {
    throw Object.assign(
      new Error("Enter at least one business category."),
      { statusCode: 400 }
    );
  }
  if (categories.length > 20) {
    throw Object.assign(
      new Error("Please limit each run to 20 business categories or fewer."),
      { statusCode: 400 }
    );
  }

  if (!Array.isArray(citiesRaw)) {
    throw Object.assign(new Error("Cities must be an array of strings."), {
      statusCode: 400,
    });
  }
  const cities = Array.from(
    new Set(
      citiesRaw
        .filter((x): x is string => typeof x === "string")
        .map(sanitizeInputValue)
        .filter(Boolean)
    )
  );
  if (cities.length === 0) {
    throw Object.assign(new Error("Enter at least one city."), {
      statusCode: 400,
    });
  }
  if (cities.length > 30) {
    throw Object.assign(
      new Error("Please limit each run to 30 cities or fewer."),
      { statusCode: 400 }
    );
  }

  return { categories, cities };
}

async function githubFetch(
  cfg: GitHubEnvConfig,
  apiPath: string,
  init: RequestInit = {}
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${cfg.token}`);
    headers.set("Accept", "application/vnd.github+json");
    headers.set("X-GitHub-Api-Version", "2022-11-28");
    headers.set("User-Agent", "LeadForge-Dashboard");

    return await fetch(`${GITHUB_API_BASE}${apiPath}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw Object.assign(
        new Error("Request to GitHub Actions API timed out."),
        { statusCode: 504 }
      );
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

async function readGitHubErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { message?: string };
    if (data?.message) return `${data.message} (HTTP ${res.status})`;
  } catch {
    // Ignore non-JSON body.
  }
  return `GitHub API returned HTTP ${res.status} ${res.statusText}`;
}

export class GitHubActionsService {
  private dispatches: TrackedDispatch[] = [];
  private artifactCache = new Map<number, ParsedArtifactData>();
  private inflightArtifacts = new Map<number, Promise<ParsedArtifactData>>();
  private leadCountFailures = new Set<number>();

  private setCache(runId: number, data: ParsedArtifactData): void {
    if (this.artifactCache.has(runId)) {
      this.artifactCache.delete(runId);
    }
    this.artifactCache.set(runId, data);
    if (this.artifactCache.size > MAX_CACHED_ARTIFACTS) {
      const oldestKey = this.artifactCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.artifactCache.delete(oldestKey);
      }
    }
  }

  async dispatchWorkflow(
    categories: string[],
    cities: string[]
  ): Promise<JobRecord> {
    const cfg = assertConfigured();
    const jobId = `LF-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;

    const apiPath = `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(
      cfg.repo
    )}/actions/workflows/${encodeURIComponent(cfg.workflowFile)}/dispatches`;

    const res = await githubFetch(cfg, apiPath, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ref: cfg.branch,
        inputs: {
          categories: categories.join(", "),
          cities: cities.join(", "),
          job_id: jobId,
        },
      }),
    });

    if (!res.ok) {
      const message = await readGitHubErrorMessage(res);
      const statusCode = res.status === 401 || res.status === 403 ? 401 : 502;
      throw Object.assign(new Error(message), { statusCode });
    }

    const tracked: TrackedDispatch = {
      job_id: jobId,
      categories,
      cities,
      created_at: new Date().toISOString(),
    };
    this.dispatches.unshift(tracked);
    if (this.dispatches.length > 50) {
      this.dispatches.length = 50;
    }

    return {
      job_id: jobId,
      run_id: null,
      run_number: null,
      status: "Queued",
      raw_status: "queued",
      raw_conclusion: null,
      categories,
      cities,
      event: "workflow_dispatch",
      started_at: tracked.created_at,
      completed_at: null,
      github_run_url: `https://github.com/${encodeURIComponent(
        cfg.owner
      )}/${encodeURIComponent(cfg.repo)}/actions/workflows/${encodeURIComponent(
        cfg.workflowFile
      )}`,
      has_artifacts: false,
      artifact_name: null,
      artifact_expired: false,
      leads_count: null,
      error_message: null,
    };
  }

  private async listArtifactsForRun(
    cfg: GitHubEnvConfig,
    runId: number
  ): Promise<GitHubArtifact[]> {
    const res = await githubFetch(
      cfg,
      `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(
        cfg.repo
      )}/actions/runs/${runId}/artifacts?per_page=10`
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { artifacts?: GitHubArtifact[] };
    return Array.isArray(data.artifacts) ? data.artifacts : [];
  }

  async listJobs(): Promise<{ jobs: JobRecord[]; stats: DashboardStats }> {
    const cfg = assertConfigured();
    const apiPath = `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(
      cfg.repo
    )}/actions/workflows/${encodeURIComponent(cfg.workflowFile)}/runs?per_page=25`;

    const res = await githubFetch(cfg, apiPath);
    if (!res.ok) {
      const message = await readGitHubErrorMessage(res);
      throw Object.assign(new Error(message), {
        statusCode: res.status === 401 || res.status === 403 ? 401 : 502,
      });
    }

    const payload = (await res.json()) as {
      workflow_runs?: GitHubWorkflowRun[];
    };
    const runs = Array.isArray(payload.workflow_runs)
      ? payload.workflow_runs
      : [];

    const usedDispatchIds = new Set<string>();
    const artifactChecks = await Promise.all(
      runs.map(async (run) => {
        if (run.status !== "completed") return [] as GitHubArtifact[];
        return this.listArtifactsForRun(cfg, run.id);
      })
    );

    const jobs: JobRecord[] = runs.map((run, idx) => {
      const cached = this.artifactCache.get(run.id);
      const artifacts = artifactChecks[idx];
      const primaryArtifact =
        artifacts.find((a) => !a.expired) || artifacts[0] || null;

      // Match against tracked dispatches by cached job_id or closest dispatch time.
      let matchedDispatch: TrackedDispatch | undefined;
      if (cached?.job_id) {
        matchedDispatch = this.dispatches.find(
          (d) => d.job_id === cached.job_id
        );
      }
      if (!matchedDispatch) {
        matchedDispatch = this.dispatches.find((d) => d.matched_run_id === run.id);
      }
      if (!matchedDispatch && run.event === "workflow_dispatch") {
        const runCreatedMs = Date.parse(run.created_at);
        matchedDispatch = this.dispatches.find((d) => {
          if (d.matched_run_id || usedDispatchIds.has(d.job_id)) return false;
          const dispatchMs = Date.parse(d.created_at);
          return (
            Number.isFinite(runCreatedMs) &&
            Number.isFinite(dispatchMs) &&
            runCreatedMs >= dispatchMs - 10_000 &&
            runCreatedMs <= dispatchMs + 180_000
          );
        });
        if (matchedDispatch) {
          matchedDispatch.matched_run_id = run.id;
        }
      }
      if (matchedDispatch) {
        usedDispatchIds.add(matchedDispatch.job_id);
      }

      const status = mapGitHubStatus(run.status, run.conclusion);
      const errorMessage =
        status === "Failed"
          ? `Workflow finished with conclusion: ${run.conclusion || "unknown"}`
          : null;

      return {
        job_id: matchedDispatch?.job_id || cached?.job_id || `GH-${run.run_number}`,
        run_id: run.id,
        run_number: run.run_number,
        status,
        raw_status: run.status,
        raw_conclusion: run.conclusion,
        categories:
          cached?.categories && cached.categories.length > 0
            ? cached.categories
            : matchedDispatch?.categories || [],
        cities:
          cached?.cities && cached.cities.length > 0
            ? cached.cities
            : matchedDispatch?.cities || [],
        event: run.event,
        started_at: run.run_started_at || run.created_at,
        completed_at: run.status === "completed" ? run.updated_at : null,
        github_run_url: run.html_url,
        has_artifacts: Boolean(primaryArtifact && !primaryArtifact.expired),
        artifact_name: primaryArtifact ? primaryArtifact.name : null,
        artifact_expired: Boolean(primaryArtifact?.expired),
        leads_count: cached ? cached.leads.length : null,
        error_message: errorMessage,
      };
    });

    // Include newly dispatched jobs not yet visible in GitHub's runs list.
    for (const dispatch of this.dispatches) {
      if (usedDispatchIds.has(dispatch.job_id)) continue;
      const ageMs = Date.now() - Date.parse(dispatch.created_at);
      if (ageMs < 180_000) {
        jobs.unshift({
          job_id: dispatch.job_id,
          run_id: null,
          run_number: null,
          status: "Queued",
          raw_status: "queued",
          raw_conclusion: null,
          categories: dispatch.categories,
          cities: dispatch.cities,
          event: "workflow_dispatch",
          started_at: dispatch.created_at,
          completed_at: null,
          github_run_url: `https://github.com/${encodeURIComponent(
            cfg.owner
          )}/${encodeURIComponent(
            cfg.repo
          )}/actions/workflows/${encodeURIComponent(cfg.workflowFile)}`,
          has_artifacts: false,
          artifact_name: null,
          artifact_expired: false,
          leads_count: null,
          error_message: null,
        });
      }
    }

    await this.hydrateLeadCounts(jobs);

    const stats: DashboardStats = {
      total_jobs: jobs.length,
      completed_jobs: jobs.filter((j) => j.status === "Completed").length,
      running_jobs: jobs.filter((j) => j.status === "Running").length,
      queued_jobs: jobs.filter((j) => j.status === "Queued").length,
      failed_jobs: jobs.filter((j) => j.status === "Failed").length,
      total_businesses_collected: jobs.reduce(
        (sum, j) => sum + (j.leads_count || 0),
        0
      ),
    };

    return { jobs, stats };
  }

  async cancelRun(runId: number): Promise<void> {
    const cfg = assertConfigured();
    const res = await githubFetch(
      cfg,
      `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(
        cfg.repo
      )}/actions/runs/${runId}/cancel`,
      { method: "POST" }
    );
    if (!res.ok) {
      throw Object.assign(new Error(await readGitHubErrorMessage(res)), {
        statusCode: res.status === 401 || res.status === 403 ? 401 : 502,
      });
    }
  }

  private async hydrateLeadCounts(jobs: JobRecord[]): Promise<void> {
    const pending = jobs.filter(
      (job) =>
        job.status === "Completed" &&
        job.has_artifacts &&
        job.run_id !== null &&
        job.leads_count === null &&
        !this.leadCountFailures.has(job.run_id)
    );

    for (let i = 0; i < pending.length; i += 4) {
      const batch = pending.slice(i, i + 4);
      await Promise.all(
        batch.map(async (job) => {
          const runId = job.run_id;
          if (runId === null) return;
          try {
            const artifact = await this.getArtifactData(runId);
            job.leads_count = artifact.leads.length;
            if (artifact.job_id && job.job_id.startsWith("GH-")) {
              job.job_id = artifact.job_id;
            }
            if (job.categories.length === 0 && artifact.categories.length > 0) {
              job.categories = artifact.categories;
            }
            if (job.cities.length === 0 && artifact.cities.length > 0) {
              job.cities = artifact.cities;
            }
          } catch {
            this.leadCountFailures.add(runId);
          }
        })
      );
    }
  }

  async getArtifactData(
    runId: number,
    forceRefresh = false
  ): Promise<ParsedArtifactData> {
    if (!forceRefresh) {
      const cached = this.artifactCache.get(runId);
      if (cached) return cached;
      const inflight = this.inflightArtifacts.get(runId);
      if (inflight) return inflight;
    }

    const request = this.loadArtifactData(runId);
    this.inflightArtifacts.set(runId, request);
    try {
      return await request;
    } finally {
      this.inflightArtifacts.delete(runId);
    }
  }

  private async loadArtifactData(runId: number): Promise<ParsedArtifactData> {
    const cfg = assertConfigured();
    const artifacts = await this.listArtifactsForRun(cfg, runId);
    const activeArtifacts = artifacts.filter((a) => !a.expired);

    if (activeArtifacts.length === 0) {
      const expired = artifacts.length > 0 && artifacts.every((a) => a.expired);
      throw Object.assign(
        new Error(
          expired
            ? "The output artifact for this workflow run has expired on GitHub."
            : "No downloadable output artifact was found for this workflow run."
        ),
        { statusCode: 404 }
      );
    }

    const target =
      activeArtifacts.find((a) => {
        const lower = a.name.toLowerCase();
        return (
          lower.includes("business-leads") ||
          lower.includes("healthcare-leads")
        );
      }) || activeArtifacts[0];

    const zipRes = await githubFetch(
      cfg,
      `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(
        cfg.repo
      )}/actions/artifacts/${target.id}/zip`,
      { redirect: "manual" }
    );

    let zipBuffer: ArrayBuffer;
    if (zipRes.status >= 300 && zipRes.status < 400) {
      const location = zipRes.headers.get("location");
      if (!location) {
        throw Object.assign(
          new Error("GitHub artifact download redirect was missing a location."),
          { statusCode: 502 }
        );
      }
      const parsedRedirect = new URL(location);
      if (parsedRedirect.protocol !== "https:") {
        throw Object.assign(
          new Error("Blocked non-HTTPS artifact redirect."),
          { statusCode: 502 }
        );
      }
      // Download signed artifact URL without forwarding the GitHub token header.
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 45_000);
      try {
        const signedRes = await fetch(parsedRedirect.toString(), {
          signal: controller.signal,
        });
        if (!signedRes.ok) {
          throw Object.assign(
            new Error(
              `Failed to download artifact archive (HTTP ${signedRes.status}).`
            ),
            { statusCode: 502 }
          );
        }
        zipBuffer = await signedRes.arrayBuffer();
      } finally {
        clearTimeout(timeout);
      }
    } else if (zipRes.ok) {
      zipBuffer = await zipRes.arrayBuffer();
    } else {
      throw Object.assign(new Error(await readGitHubErrorMessage(zipRes)), {
        statusCode: 502,
      });
    }

    if (zipBuffer.byteLength > 50 * 1024 * 1024) {
      throw Object.assign(
        new Error("Artifact archive exceeds the 50 MB inspection limit."),
        { statusCode: 413 }
      );
    }

    const zip = await JSZip.loadAsync(zipBuffer);
    const fileNames = Object.keys(zip.files).filter((n) => !zip.files[n].dir);

    let jobId: string | null = null;
    let categories: string[] = [];
    let cities: string[] = [];

    const metaName = fileNames.find((n) =>
      n.toLowerCase().endsWith("job_metadata.json")
    );
    if (metaName) {
      try {
        const meta = JSON.parse(await zip.files[metaName].async("string"));
        if (meta && typeof meta === "object") {
          if (typeof meta.job_id === "string" && meta.job_id) jobId = meta.job_id;
          if (Array.isArray(meta.categories)) {
            categories = meta.categories.map(String).filter(Boolean);
          }
          if (Array.isArray(meta.cities)) {
            cities = meta.cities.map(String).filter(Boolean);
          }
        }
      } catch {
        // Ignore malformed metadata.
      }
    }

    const summaryName = fileNames.find((n) =>
      n.toLowerCase().endsWith("run_summary.json")
    );
    if (summaryName && (!jobId || categories.length === 0)) {
      try {
        const summary = JSON.parse(await zip.files[summaryName].async("string"));
        if (summary && typeof summary === "object") {
          if (!jobId && typeof summary.job_id === "string" && summary.job_id) {
            jobId = summary.job_id;
          }
          if (categories.length === 0 && Array.isArray(summary.categories)) {
            categories = summary.categories.map(String).filter(Boolean);
          }
          if (cities.length === 0 && Array.isArray(summary.cities)) {
            cities = summary.cities.map(String).filter(Boolean);
          }
        }
      } catch {
        // Ignore malformed summary.
      }
    }

    const masterJson = fileNames.find((n) =>
      n.toLowerCase().endsWith("indore_healthcare_leads.json")
    );
    const masterCsv = fileNames.find((n) =>
      n.toLowerCase().endsWith("indore_healthcare_leads.csv")
    );
    const fallbackJson = fileNames.find((n) => {
      const lower = n.toLowerCase();
      return (
        lower.endsWith(".json") &&
        !lower.includes("checkpoint") &&
        !lower.includes("run_summary") &&
        !lower.includes("job_metadata") &&
        !lower.includes("by_combination/") &&
        !lower.includes("by_pincode/") &&
        !lower.includes("by_category/") &&
        !lower.includes("by_city/")
      );
    });

    let rawRows: Record<string, unknown>[] = [];
    let sourceFile = "";

    if (masterJson) {
      sourceFile = masterJson;
      const parsed = JSON.parse(await zip.files[masterJson].async("string"));
      rawRows = Array.isArray(parsed) ? parsed : [];
    } else if (fallbackJson) {
      sourceFile = fallbackJson;
      const parsed = JSON.parse(await zip.files[fallbackJson].async("string"));
      rawRows = Array.isArray(parsed) ? parsed : [];
    } else if (masterCsv) {
      sourceFile = masterCsv;
      const csvText = (await zip.files[masterCsv].async("string")).replace(
        /^\uFEFF/,
        ""
      );
      rawRows = parseCsv(csvText, {
        columns: true,
        skip_empty_lines: true,
      }) as Record<string, unknown>[];
    } else {
      throw Object.assign(
        new Error(
          "Artifact archive does not contain a recognized leads JSON or CSV file."
        ),
        { statusCode: 404 }
      );
    }

    const leads: NormalizedLead[] = rawRows.map((row, idx) => {
      const primaryCategory = String(row.primary_category || "").trim();
      const searchCategory = String(row.search_category || row.category || "").trim();
      const pincode = String(row.pincode || "").trim();
      const city = String(row.city || row.area || "").trim();
      const placeUrl = normalizeOptionalField(row.place_url);

      return {
        s_no: Number(row.s_no) || idx + 1,
        business_name: String(row.business_name || row.name || "").trim(),
        category: primaryCategory || searchCategory || "",
        primary_category: primaryCategory,
        search_category: searchCategory,
        city,
        pincode,
        phone_number: normalizeOptionalField(row.phone_number || row.phone),
        email: normalizeEmail(row.email || row.email_address),
        website: normalizeWebsite(row.website),
        address: normalizeOptionalField(row.address),
        area: String(row.area || "").trim(),
        rating:
          row.rating !== undefined && row.rating !== null && row.rating !== ""
            ? String(row.rating)
            : "",
        reviews_count:
          row.reviews_count !== undefined &&
          row.reviews_count !== null &&
          row.reviews_count !== ""
            ? String(row.reviews_count)
            : "",
        source:
          normalizeOptionalField(row.source) || (placeUrl ? "Google Maps" : ""),
        place_url: placeUrl,
        crawled_at: String(row.crawled_at || "").trim(),
      };
    });

    if (categories.length === 0) {
      categories = Array.from(
        new Set(leads.map((l) => l.search_category || l.category).filter(Boolean))
      );
    }
    if (cities.length === 0) {
      cities = Array.from(new Set(leads.map((l) => l.city).filter(Boolean)));
    }

    const parsedData: ParsedArtifactData = {
      run_id: runId,
      artifact_id: target.id,
      artifact_name: target.name,
      job_id: jobId,
      categories,
      cities,
      leads,
      source_file: sourceFile,
      fetched_at: new Date().toISOString(),
    };

    this.setCache(runId, parsedData);
    return parsedData;
  }
}

function normalizeOptionalField(value: unknown): string {
  const str = String(value ?? "").trim();
  if (!str || str.toUpperCase() === "N/A") return "";
  return str;
}

function normalizeEmail(value: unknown): string {
  const str = normalizeOptionalField(value);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str) ? str : "";
}

function normalizeWebsite(value: unknown): string {
  const raw = normalizeOptionalField(value);
  if (!raw) return "";

  // Google Maps responses sometimes wrap the site in a /url?q=... redirect.
  if (raw.startsWith("/url?")) {
    const match = /[?&]q=([^&]+)/.exec(raw);
    if (match) {
      try {
        const target = decodeURIComponent(match[1]);
        if (/^https?:\/\//i.test(target)) return target;
      } catch {
        // Fall through to the raw value.
      }
    }
  }

  if (/^https?:\/\//i.test(raw)) return raw;
  if (/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(?:\/.*)?$/i.test(raw)) {
    return `https://${raw}`;
  }
  return raw;
}

const EXPORT_COLUMNS: Array<{ key: keyof NormalizedLead; header: string; width: number }> = [
  { key: "s_no", header: "S.No", width: 8 },
  { key: "business_name", header: "Business Name", width: 32 },
  { key: "category", header: "Category", width: 22 },
  { key: "city", header: "City", width: 18 },
  { key: "pincode", header: "PIN Code", width: 12 },
  { key: "phone_number", header: "Phone Number", width: 18 },
  { key: "email", header: "Email", width: 28 },
  { key: "website", header: "Website", width: 32 },
  { key: "address", header: "Address", width: 44 },
  { key: "rating", header: "Rating", width: 10 },
  { key: "reviews_count", header: "Reviews", width: 10 },
  { key: "source", header: "Source", width: 16 },
  { key: "place_url", header: "Google Maps URL", width: 40 },
  { key: "crawled_at", header: "Crawled At", width: 24 },
];

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? "");
  // Neutralize spreadsheet formula triggers in scraped business data.
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvBuffer(leads: NormalizedLead[]): Buffer {
  const header = EXPORT_COLUMNS.map((c) => escapeCsvCell(c.header)).join(",");
  const rows = leads.map((lead) =>
    EXPORT_COLUMNS.map((c) => escapeCsvCell(lead[c.key])).join(",")
  );
  return Buffer.from(`\uFEFF${[header, ...rows].join("\r\n")}\r\n`, "utf-8");
}

export async function buildXlsxBuffer(
  leads: NormalizedLead[],
  sheetName = "LeadForge Results"
): Promise<Buffer> {
  return buildXlsxWorkbook(leads, EXPORT_COLUMNS, sheetName);
}
