import type {
  DashboardStats,
  DownloadFormat,
  GitHubConfigStatus,
  JobRecord,
  ResultsPayload,
} from "../types";

// Same-origin by default (Vercel + local dev). The GitHub Pages build sets
// VITE_API_BASE_URL to the deployed API because Pages has no backend.
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path), init);
  } catch {
    throw new ApiError(
      "Could not reach the LeadForge API. Check your connection and try again.",
      0
    );
  }

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const message =
      data &&
      typeof data === "object" &&
      "error" in data &&
      typeof (data as { error?: unknown }).error === "string"
        ? (data as { error: string }).error
        : `Request failed with status ${res.status}.`;
    throw new ApiError(message, res.status);
  }

  return data as T;
}

interface JobListResponse {
  configured?: boolean;
  missing_env_vars?: string[];
  jobs?: JobRecord[];
  stats?: DashboardStats;
}

export interface JobListResult {
  configured?: boolean;
  jobs: JobRecord[];
  stats?: DashboardStats;
}

export const api = {
  getConfig: () => request<GitHubConfigStatus>("/api/config"),

  getJobs: async (): Promise<JobListResult> => {
    const data = await request<JobListResponse>("/api/jobs");
    return {
      configured: data.configured,
      jobs: Array.isArray(data.jobs) ? data.jobs : [],
      stats: data.stats,
    };
  },

  createJob: (categories: string[], cities: string[]) =>
    request<{ job: JobRecord }>("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categories, cities }),
    }),

  cancelJob: (runId: number) =>
    request<{ ok: boolean; run_id: number }>(`/api/jobs/${runId}/cancel`, {
      method: "POST",
    }),

  getResults: (runId?: number | null) =>
    request<ResultsPayload>(
      runId && runId > 0
        ? `/api/results?runId=${encodeURIComponent(String(runId))}`
        : "/api/results"
    ),

  downloadUrl: (runId: number, format: DownloadFormat) =>
    apiUrl(`/api/jobs/${runId}/download?format=${format}`),
};
