import type {
  ActiveJobResponse,
  ActiveJobState,
  GitHubConfigStatus,
} from "../types";

// Centralized API base URL (same-origin by default).
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(
  /\/$/,
  ""
);

export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  job?: ActiveJobState | null;

  constructor(
    message: string,
    status: number,
    code?: string,
    job?: ActiveJobState | null
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.job = job;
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
    const obj =
      data && typeof data === "object"
        ? (data as {
            error?: unknown;
            code?: unknown;
            job?: ActiveJobState | null;
          })
        : null;
    const message =
      obj && typeof obj.error === "string"
        ? obj.error
        : `Request failed with status ${res.status}.`;
    const code = obj && typeof obj.code === "string" ? obj.code : undefined;
    const job = obj && "job" in obj ? obj.job : undefined;
    throw new ApiError(message, res.status, code, job);
  }

  return data as T;
}

function parseFilenameFromHeader(header: string | null): string | null {
  if (!header) return null;
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header);
  if (!match) return null;
  const clean = match[1].trim().replace(/[^A-Za-z0-9._-]/g, "");
  return clean || null;
}

export function fallbackCsvFilename(): string {
  const datePart = new Date().toISOString().slice(0, 10);
  return `leadforge-results-${datePart}.csv`;
}

export const api = {
  getConfig: () => request<GitHubConfigStatus>("/api/config"),

  getActiveJob: () => request<ActiveJobResponse>("/api/active-job"),

  createJob: (categories: string[], cities: string[]) =>
    request<{ job: ActiveJobState }>("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categories, cities }),
    }),

  cancelJob: (runId: number) =>
    request<{ ok: boolean; run_id: number }>(`/api/jobs/${runId}/cancel`, {
      method: "POST",
    }),

  acknowledgeJob: (jobId: string) =>
    request<{ ok: boolean }>("/api/active-job/acknowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ job_id: jobId }),
    }),

  downloadUrl: (runId: number) =>
    apiUrl(`/api/jobs/${runId}/download?format=csv`),

  fetchCsvFile: async (
    runId: number,
    preferredFilename?: string | null
  ): Promise<{ blob: Blob; filename: string }> => {
    let res: Response;
    try {
      res = await fetch(apiUrl(`/api/jobs/${runId}/download?format=csv`), {
        cache: "no-store",
      });
    } catch {
      throw new ApiError(
        "Could not download the CSV file. Check your connection and try again.",
        0
      );
    }

    if (!res.ok) {
      let message = `CSV download failed (HTTP ${res.status}).`;
      try {
        const errData = (await res.json()) as { error?: unknown };
        if (typeof errData.error === "string") message = errData.error;
      } catch {
        // Ignore non-JSON error body.
      }
      throw new ApiError(message, res.status);
    }

    const blob = await res.blob();
    const headerName = parseFilenameFromHeader(
      res.headers.get("Content-Disposition")
    );
    const filename = headerName || preferredFilename || fallbackCsvFilename();
    return { blob, filename };
  },
};
