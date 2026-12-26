import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { parse as parseCsv } from "csv-parse/sync";
import type {
  ActiveJobResponse,
  ActiveJobState,
  ActiveJobStatusKey,
  ActiveJobStatusLabel,
  ExtractedCsvArtifact,
  GitHubConfigStatus,
  PersistedLockRecord,
} from "./types.js";

const GITHUB_API_BASE = "https://api.github.com";
const REQUEST_TIMEOUT_MS = 25_000;
const MAX_RESULTS_PER_COMBINATION = 5;
const PREPARING_STALE_MS = 60_000;
const UNMATCHED_QUEUE_STALE_MS = 180_000;
const MAX_ARTIFACT_BYTES = 50 * 1024 * 1024;
const MAX_CACHED_ARTIFACTS = 5;

export const LOCK_CONFLICT_MESSAGE =
  "A scraping task is currently in progress. Please wait until it finishes.";

export const STATUS_LABELS: Record<ActiveJobStatusKey, ActiveJobStatusLabel> = {
  preparing: "Preparing your search",
  queued: "Queued",
  running: "Scraping in progress",
  processing: "Processing results",
  completed: "Completed",
  failed: "Failed",
};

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

const ACTIVE_GITHUB_STATUSES = new Set([
  "queued",
  "waiting",
  "requested",
  "pending",
  "in_progress",
]);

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
    max_results_per_combination: MAX_RESULTS_PER_COMBINATION,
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
    throw Object.assign(new Error("Invalid workflow run ID."), {
      statusCode: 400,
    });
  }
  const num = Number.parseInt(runIdRaw, 10);
  if (!Number.isSafeInteger(num) || num <= 0) {
    throw Object.assign(new Error("Invalid workflow run ID."), {
      statusCode: 400,
    });
  }
  return num;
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
    throw Object.assign(new Error("Enter at least one business category."), {
      statusCode: 400,
    });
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

function isAllowedRedirectHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === "github.com" ||
    lower === "api.github.com" ||
    lower.endsWith(".github.com") ||
    lower.endsWith(".githubusercontent.com") ||
    lower.endsWith(".blob.core.windows.net")
  );
}

function buildCsvFilename(isoDate?: string | null): string {
  const dateObj = isoDate ? new Date(isoDate) : new Date();
  const validDate = Number.isNaN(dateObj.getTime()) ? new Date() : dateObj;
  const datePart = validDate.toISOString().slice(0, 10);
  return `leadforge-results-${datePart}.csv`;
}

function isActiveStatus(status: ActiveJobStatusKey): boolean {
  return (
    status === "preparing" ||
    status === "queued" ||
    status === "running" ||
    status === "processing"
  );
}

function defaultStatusMessage(
  status: ActiveJobStatusKey,
  errorMessage?: string | null
): string {
  switch (status) {
    case "preparing":
      return "Submitting your search to the automated crawler workflow.";
    case "queued":
      return "Your search is queued and waiting for a GitHub Actions runner.";
    case "running":
      return "The Python crawler is collecting publicly listed businesses for your selected categories and cities.";
    case "processing":
      return "The crawler finished and your CSV results are being prepared for download.";
    case "completed":
      return "Your CSV file is ready to download.";
    case "failed":
      return errorMessage || "The scraping workflow did not complete successfully.";
  }
}

function toPublicJobState(record: PersistedLockRecord): ActiveJobState {
  return {
    job_id: record.job_id,
    run_id: record.run_id,
    run_number: record.run_number,
    status_key: record.status_key,
    status_label: STATUS_LABELS[record.status_key],
    status_message: defaultStatusMessage(record.status_key, record.error_message),
    categories: record.categories,
    cities: record.cities,
    started_at: record.started_at,
    completed_at: record.completed_at,
    github_run_url: record.github_run_url,
    results_count: record.results_count,
    csv_ready: record.csv_ready,
    csv_filename: record.csv_filename,
    error_message: record.error_message,
    can_cancel:
      (record.status_key === "queued" || record.status_key === "running") &&
      record.run_id !== null,
  };
}

function workflowUrl(cfg: GitHubEnvConfig): string {
  return `https://github.com/${encodeURIComponent(
    cfg.owner
  )}/${encodeURIComponent(cfg.repo)}/actions/workflows/${encodeURIComponent(
    cfg.workflowFile
  )}`;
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
    headers.set("User-Agent", "LeadForge-SingleJob-App");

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

class AsyncMutex {
  private queue: Promise<void> = Promise.resolve();

  async runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prev = this.queue;
    this.queue = next;
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }
}

const CSV_EXPORT_COLUMNS: Array<{ key: string; header: string }> = [
  { key: "s_no", header: "S.No" },
  { key: "business_name", header: "Business Name" },
  { key: "category", header: "Category" },
  { key: "city", header: "City" },
  { key: "pincode", header: "PIN Code" },
  { key: "phone_number", header: "Phone Number" },
  { key: "email", header: "Email" },
  { key: "website", header: "Website" },
  { key: "address", header: "Address" },
  { key: "rating", header: "Rating" },
  { key: "reviews_count", header: "Reviews" },
  { key: "source", header: "Source" },
  { key: "place_url", header: "Google Maps URL" },
  { key: "crawled_at", header: "Crawled At" },
];

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsvBufferFromRows(rows: Record<string, unknown>[]): Buffer {
  const header = CSV_EXPORT_COLUMNS.map((c) => escapeCsvCell(c.header)).join(",");
  const body = rows.map((row, idx) => {
    const mapped: Record<string, unknown> = {
      s_no: row.s_no ?? idx + 1,
      business_name: row.business_name ?? row.name ?? "",
      category: row.primary_category || row.search_category || row.category || "",
      city: row.city ?? row.area ?? "",
      pincode: row.pincode ?? "",
      phone_number: row.phone_number ?? row.phone ?? "",
      email: row.email ?? row.email_address ?? "",
      website: row.website ?? "",
      address: row.address ?? "",
      rating: row.rating ?? "",
      reviews_count: row.reviews_count ?? "",
      source: row.source ?? "",
      place_url: row.place_url ?? "",
      crawled_at: row.crawled_at ?? "",
    };
    return CSV_EXPORT_COLUMNS.map((c) => escapeCsvCell(mapped[c.key])).join(",");
  });
  return Buffer.from(`\uFEFF${[header, ...body].join("\r\n")}\r\n`, "utf-8");
}

function neutralizeExistingCsv(csvText: string): {
  buffer: Buffer;
  rowCount: number;
} {
  const clean = csvText.replace(/^\uFEFF/, "");
  const rows = parseCsv(clean, {
    columns: false,
    skip_empty_lines: true,
    relax_column_count: true,
  }) as unknown[][];

  const rowCount = Math.max(0, rows.length - 1);
  const serialized = rows
    .map((cells) => cells.map((cell) => escapeCsvCell(cell)).join(","))
    .join("\r\n");
  return {
    buffer: Buffer.from(`\uFEFF${serialized}\r\n`, "utf-8"),
    rowCount,
  };
}

/**
 * Single-job coordinator backed by:
 * 1. An in-process async mutex to serialize concurrent dispatch requests.
 * 2. An atomic persisted lock record on disk (temp-file + rename).
 * 3. Live GitHub Actions workflow run inspection as the execution source of truth.
 */
export class SingleJobCoordinator {
  private readonly lockFilePath: string;
  private readonly mutex = new AsyncMutex();
  private artifactCache = new Map<number, ExtractedCsvArtifact>();
  private inflightArtifacts = new Map<number, Promise<ExtractedCsvArtifact>>();

  constructor(rootDir: string) {
    this.lockFilePath = path.resolve(rootDir, ".leadforge-active-job.json");
  }

  private readLock(): PersistedLockRecord | null {
    try {
      if (!fs.existsSync(this.lockFilePath)) return null;
      const raw = fs.readFileSync(this.lockFilePath, "utf-8");
      const parsed = JSON.parse(raw) as Partial<PersistedLockRecord>;
      if (!parsed || typeof parsed.job_id !== "string" || !parsed.status_key) {
        return null;
      }
      return {
        job_id: parsed.job_id,
        status_key: parsed.status_key,
        categories: Array.isArray(parsed.categories)
          ? parsed.categories.map(String)
          : [],
        cities: Array.isArray(parsed.cities) ? parsed.cities.map(String) : [],
        started_at:
          typeof parsed.started_at === "string"
            ? parsed.started_at
            : new Date().toISOString(),
        updated_at:
          typeof parsed.updated_at === "string"
            ? parsed.updated_at
            : new Date().toISOString(),
        completed_at:
          typeof parsed.completed_at === "string" ? parsed.completed_at : null,
        run_id: typeof parsed.run_id === "number" ? parsed.run_id : null,
        run_number:
          typeof parsed.run_number === "number" ? parsed.run_number : null,
        github_run_url:
          typeof parsed.github_run_url === "string"
            ? parsed.github_run_url
            : null,
        results_count:
          typeof parsed.results_count === "number"
            ? parsed.results_count
            : null,
        csv_ready: Boolean(parsed.csv_ready),
        csv_filename:
          typeof parsed.csv_filename === "string" ? parsed.csv_filename : null,
        error_message:
          typeof parsed.error_message === "string" ? parsed.error_message : null,
        acknowledged: Boolean(parsed.acknowledged),
      };
    } catch {
      return null;
    }
  }

  private writeLock(record: PersistedLockRecord): void {
    const tmpPath = `${this.lockFilePath}.${process.pid}.${crypto
      .randomBytes(4)
      .toString("hex")}.tmp`;
    try {
      fs.writeFileSync(tmpPath, JSON.stringify(record, null, 2), {
        encoding: "utf-8",
        mode: 0o600,
      });
      fs.renameSync(tmpPath, this.lockFilePath);
    } catch {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup errors.
      }
    }
  }

  private clearLock(): void {
    try {
      if (fs.existsSync(this.lockFilePath)) {
        fs.unlinkSync(this.lockFilePath);
      }
    } catch {
      // Ignore cleanup errors.
    }
  }

  private setCache(runId: number, data: ExtractedCsvArtifact): void {
    if (this.artifactCache.has(runId)) {
      this.artifactCache.delete(runId);
    }
    this.artifactCache.set(runId, data);
    if (this.artifactCache.size > MAX_CACHED_ARTIFACTS) {
      const oldest = this.artifactCache.keys().next().value;
      if (oldest !== undefined) this.artifactCache.delete(oldest);
    }
  }

  private async listRecentRuns(cfg: GitHubEnvConfig): Promise<GitHubWorkflowRun[]> {
    const apiPath = `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(
      cfg.repo
    )}/actions/workflows/${encodeURIComponent(cfg.workflowFile)}/runs?per_page=15`;
    const res = await githubFetch(cfg, apiPath);
    if (!res.ok) {
      throw Object.assign(new Error(await readGitHubErrorMessage(res)), {
        statusCode: res.status === 401 || res.status === 403 ? 401 : 502,
      });
    }
    const payload = (await res.json()) as {
      workflow_runs?: GitHubWorkflowRun[];
    };
    return Array.isArray(payload.workflow_runs) ? payload.workflow_runs : [];
  }

  private async getRunById(
    cfg: GitHubEnvConfig,
    runId: number
  ): Promise<GitHubWorkflowRun | null> {
    const res = await githubFetch(
      cfg,
      `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(
        cfg.repo
      )}/actions/runs/${runId}`
    );
    if (res.status === 404) return null;
    if (!res.ok) {
      throw Object.assign(new Error(await readGitHubErrorMessage(res)), {
        statusCode: res.status === 401 || res.status === 403 ? 401 : 502,
      });
    }
    return (await res.json()) as GitHubWorkflowRun;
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

  private mapActiveRunStatus(rawStatus: string): ActiveJobStatusKey {
    const s = (rawStatus || "").toLowerCase();
    if (s === "in_progress") return "running";
    return "queued";
  }

  private matchRunToLock(
    lock: PersistedLockRecord,
    runs: GitHubWorkflowRun[]
  ): GitHubWorkflowRun | null {
    if (lock.run_id !== null) {
      const exact = runs.find((r) => r.id === lock.run_id);
      if (exact) return exact;
    }

    const lockStartMs = Date.parse(lock.started_at);
    if (!Number.isFinite(lockStartMs)) return null;

    const candidates = runs
      .filter((r) => {
        if (r.event !== "workflow_dispatch") return false;
        const createdMs = Date.parse(r.created_at);
        return (
          Number.isFinite(createdMs) &&
          createdMs >= lockStartMs - 15_000 &&
          createdMs <= lockStartMs + UNMATCHED_QUEUE_STALE_MS
        );
      })
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));

    return candidates[0] ?? null;
  }

  private async reconcileLocked(cfg: GitHubEnvConfig): Promise<{
    locked: boolean;
    record: PersistedLockRecord | null;
  }> {
    const runs = await this.listRecentRuns(cfg);
    let record = this.readLock();

    const activeRun = runs.find((r) =>
      ACTIVE_GITHUB_STATUSES.has((r.status || "").toLowerCase())
    );

    if (record && isActiveStatus(record.status_key)) {
      const matched =
        this.matchRunToLock(record, runs) ??
        (record.run_id !== null ? await this.getRunById(cfg, record.run_id) : null);

      if (matched) {
        const rawStatus = (matched.status || "").toLowerCase();
        record.run_id = matched.id;
        record.run_number = matched.run_number;
        record.github_run_url = matched.html_url;
        record.updated_at = new Date().toISOString();

        if (ACTIVE_GITHUB_STATUSES.has(rawStatus)) {
          record.status_key = this.mapActiveRunStatus(rawStatus);
          this.writeLock(record);
          return { locked: true, record };
        }

        if (rawStatus === "completed") {
          record.completed_at = matched.updated_at;
          if (matched.conclusion === "success") {
            record.status_key = "processing";
            this.writeLock(record);

            try {
              const artifact = await this.getCsvArtifact(matched.id);
              record.status_key = "completed";
              record.csv_ready = true;
              record.results_count = artifact.results_count;
              record.csv_filename = artifact.filename;
              record.error_message = null;
              if (record.categories.length === 0 && artifact.categories.length > 0) {
                record.categories = artifact.categories;
              }
              if (record.cities.length === 0 && artifact.cities.length > 0) {
                record.cities = artifact.cities;
              }
              if (artifact.job_id) record.job_id = artifact.job_id;
              this.writeLock(record);
              return { locked: false, record };
            } catch (err) {
              const message =
                err instanceof Error
                  ? err.message
                  : "The run finished without a downloadable CSV artifact.";
              record.status_key = "failed";
              record.csv_ready = false;
              record.csv_filename = null;
              record.error_message = message;
              this.writeLock(record);
              return { locked: false, record };
            }
          } else {
            const reason =
              matched.conclusion === "cancelled"
                ? "The scraping workflow was cancelled before finishing."
                : matched.conclusion === "timed_out"
                  ? "The scraping workflow timed out before finishing."
                  : `The scraping workflow failed (${matched.conclusion || "unknown conclusion"}).`;
            record.status_key = "failed";
            record.csv_ready = false;
            record.csv_filename = null;
            record.error_message = reason;
            this.writeLock(record);
            return { locked: false, record };
          }
        }
      }

      // No matching GitHub run found yet — check if stale.
      if (!activeRun) {
        const ageMs = Date.now() - Date.parse(record.started_at);
        const staleLimit =
          record.status_key === "preparing"
            ? PREPARING_STALE_MS
            : UNMATCHED_QUEUE_STALE_MS;
        if (!Number.isFinite(ageMs) || ageMs > staleLimit) {
          record.status_key = "failed";
          record.completed_at = new Date().toISOString();
          record.csv_ready = false;
          record.error_message =
            "The previous scraping request did not start on GitHub Actions. The lock has been released so you can try again.";
          this.writeLock(record);
          return { locked: false, record };
        }
        return { locked: true, record };
      }
    }

    // If GitHub Actions has an active run started outside this session or after restart,
    // honor it as the global lock.
    if (activeRun) {
      const synced: PersistedLockRecord = {
        job_id:
          record && record.run_id === activeRun.id
            ? record.job_id
            : `GH-${activeRun.run_number}`,
        status_key: this.mapActiveRunStatus(activeRun.status),
        categories:
          record && record.run_id === activeRun.id ? record.categories : [],
        cities: record && record.run_id === activeRun.id ? record.cities : [],
        started_at: activeRun.run_started_at || activeRun.created_at,
        updated_at: new Date().toISOString(),
        completed_at: null,
        run_id: activeRun.id,
        run_number: activeRun.run_number,
        github_run_url: activeRun.html_url,
        results_count: null,
        csv_ready: false,
        csv_filename: null,
        error_message: null,
        acknowledged: false,
      };
      this.writeLock(synced);
      return { locked: true, record: synced };
    }

    if (record && !record.acknowledged && !isActiveStatus(record.status_key)) {
      return { locked: false, record };
    }

    if (record && record.acknowledged) {
      this.clearLock();
    }

    return { locked: false, record: null };
  }

  async getActiveJobStatus(rootDir: string): Promise<ActiveJobResponse> {
    const cfgStatus = getGitHubConfigStatus(rootDir);
    if (!cfgStatus.configured) {
      return {
        configured: false,
        missing_env_vars: cfgStatus.missing_env_vars,
        locked: false,
        lock_message: null,
        job: null,
      };
    }

    const cfg = assertConfigured();
    const { locked, record } = await this.mutex.runExclusive(() =>
      this.reconcileLocked(cfg)
    );

    return {
      configured: true,
      missing_env_vars: [],
      locked,
      lock_message: locked ? LOCK_CONFLICT_MESSAGE : null,
      job: record ? toPublicJobState(record) : null,
    };
  }

  async startJob(
    categories: string[],
    cities: string[]
  ): Promise<ActiveJobState> {
    const cfg = assertConfigured();

    return this.mutex.runExclusive(async () => {
      const { locked, record: current } = await this.reconcileLocked(cfg);
      if (locked) {
        const err = new Error(LOCK_CONFLICT_MESSAGE) as Error & {
          statusCode?: number;
          code?: string;
          job?: ActiveJobState | null;
        };
        err.statusCode = 409;
        err.code = "JOB_IN_PROGRESS";
        err.job = current ? toPublicJobState(current) : null;
        throw err;
      }

      const now = new Date().toISOString();
      const jobId = `LF-${Date.now().toString(36).toUpperCase()}-${crypto
        .randomBytes(2)
        .toString("hex")
        .toUpperCase()}`;

      const preparing: PersistedLockRecord = {
        job_id: jobId,
        status_key: "preparing",
        categories,
        cities,
        started_at: now,
        updated_at: now,
        completed_at: null,
        run_id: null,
        run_number: null,
        github_run_url: workflowUrl(cfg),
        results_count: null,
        csv_ready: false,
        csv_filename: null,
        error_message: null,
        acknowledged: false,
      };

      // Persist the lock before issuing the GitHub dispatch request.
      this.writeLock(preparing);

      try {
        const apiPath = `/repos/${encodeURIComponent(
          cfg.owner
        )}/${encodeURIComponent(cfg.repo)}/actions/workflows/${encodeURIComponent(
          cfg.workflowFile
        )}/dispatches`;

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
          this.clearLock();
          const message = await readGitHubErrorMessage(res);
          const statusCode = res.status === 401 || res.status === 403 ? 401 : 502;
          throw Object.assign(new Error(message), { statusCode });
        }

        const queued: PersistedLockRecord = {
          ...preparing,
          status_key: "queued",
          updated_at: new Date().toISOString(),
        };
        this.writeLock(queued);
        return toPublicJobState(queued);
      } catch (err) {
        // Release the lock cleanly if dispatching failed before queueing.
        const stored = this.readLock();
        if (stored?.job_id === jobId && stored.status_key === "preparing") {
          this.clearLock();
        }
        throw err;
      }
    });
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

  async acknowledgeFinishedJob(jobId?: string): Promise<boolean> {
    return this.mutex.runExclusive(async () => {
      const record = this.readLock();
      if (!record) return true;
      if (isActiveStatus(record.status_key)) {
        return false;
      }
      if (jobId && record.job_id !== jobId) {
        return false;
      }
      this.clearLock();
      return true;
    });
  }

  async getCsvArtifact(
    runId: number,
    forceRefresh = false
  ): Promise<ExtractedCsvArtifact> {
    if (!forceRefresh) {
      const cached = this.artifactCache.get(runId);
      if (cached) return cached;
      const inflight = this.inflightArtifacts.get(runId);
      if (inflight) return inflight;
    }

    const req = this.loadCsvArtifact(runId);
    this.inflightArtifacts.set(runId, req);
    try {
      return await req;
    } finally {
      this.inflightArtifacts.delete(runId);
    }
  }

  private async loadCsvArtifact(runId: number): Promise<ExtractedCsvArtifact> {
    const cfg = assertConfigured();
    const artifacts = await this.listArtifactsForRun(cfg, runId);
    const activeArtifacts = artifacts.filter((a) => !a.expired);

    if (activeArtifacts.length === 0) {
      const expired = artifacts.length > 0 && artifacts.every((a) => a.expired);
      throw Object.assign(
        new Error(
          expired
            ? "The CSV artifact for this workflow run has expired on GitHub."
            : "No downloadable CSV artifact was found for this workflow run."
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
      if (
        parsedRedirect.protocol !== "https:" ||
        !isAllowedRedirectHost(parsedRedirect.hostname)
      ) {
        throw Object.assign(
          new Error("Blocked untrusted artifact download redirect."),
          { statusCode: 502 }
        );
      }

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

    if (zipBuffer.byteLength > MAX_ARTIFACT_BYTES) {
      throw Object.assign(
        new Error("Artifact archive exceeds the 50 MB limit."),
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

    const masterCsv = fileNames.find((n) =>
      n.toLowerCase().endsWith("indore_healthcare_leads.csv")
    );
    const fallbackCsv = fileNames.find((n) => {
      const lower = n.toLowerCase();
      return (
        lower.endsWith(".csv") &&
        !lower.includes("by_combination/") &&
        !lower.includes("by_pincode/") &&
        !lower.includes("by_category/") &&
        !lower.includes("by_city/")
      );
    });
    const masterJson = fileNames.find((n) =>
      n.toLowerCase().endsWith("indore_healthcare_leads.json")
    );

    let csvBuffer: Buffer;
    let resultsCount = 0;
    let sourceFile = "";

    const csvEntry = masterCsv || fallbackCsv;
    if (csvEntry) {
      sourceFile = csvEntry;
      const rawCsv = await zip.files[csvEntry].async("string");
      const processed = neutralizeExistingCsv(rawCsv);
      csvBuffer = processed.buffer;
      resultsCount = processed.rowCount;
    } else if (masterJson) {
      sourceFile = masterJson;
      const parsed = JSON.parse(await zip.files[masterJson].async("string"));
      const rows = Array.isArray(parsed)
        ? (parsed as Record<string, unknown>[])
        : [];
      resultsCount = rows.length;
      csvBuffer = buildCsvBufferFromRows(rows);
    } else {
      throw Object.assign(
        new Error("Artifact archive does not contain a CSV results file."),
        { statusCode: 404 }
      );
    }

    const extracted: ExtractedCsvArtifact = {
      run_id: runId,
      artifact_id: target.id,
      artifact_name: target.name,
      job_id: jobId,
      categories,
      cities,
      results_count: resultsCount,
      csv_buffer: csvBuffer,
      filename: buildCsvFilename(),
      source_file: sourceFile,
      fetched_at: new Date().toISOString(),
    };

    this.setCache(runId, extracted);
    return extracted;
  }
}
