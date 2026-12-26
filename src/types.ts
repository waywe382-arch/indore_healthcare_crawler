export type NavPage = "scraper" | "about";

export type ApiStatus =
  | "checking"
  | "connected"
  | "not-configured"
  | "unreachable";

export type ActiveJobStatusKey =
  | "preparing"
  | "queued"
  | "running"
  | "processing"
  | "completed"
  | "failed";

export type ActiveJobStatusLabel =
  | "Preparing your search"
  | "Queued"
  | "Scraping in progress"
  | "Processing results"
  | "Completed"
  | "Failed";

export interface GitHubConfigStatus {
  configured: boolean;
  missing_env_vars: string[];
  owner: string;
  repo: string;
  workflow_file: string;
  branch: string;
  has_token: boolean;
  max_results_per_combination: number;
  repo_files: {
    scraper_exists: boolean;
    workflow_exists: boolean;
    requirements_exists: boolean;
  };
}

export interface ActiveJobState {
  job_id: string;
  run_id: number | null;
  run_number: number | null;
  status_key: ActiveJobStatusKey;
  status_label: ActiveJobStatusLabel;
  status_message: string;
  categories: string[];
  cities: string[];
  started_at: string;
  completed_at: string | null;
  github_run_url: string | null;
  results_count: number | null;
  csv_ready: boolean;
  csv_filename: string | null;
  error_message: string | null;
  can_cancel: boolean;
}

export interface ActiveJobResponse {
  configured: boolean;
  missing_env_vars: string[];
  locked: boolean;
  lock_message: string | null;
  job: ActiveJobState | null;
}
