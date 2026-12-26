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

export interface PersistedLockRecord {
  job_id: string;
  status_key: ActiveJobStatusKey;
  categories: string[];
  cities: string[];
  started_at: string;
  updated_at: string;
  completed_at: string | null;
  run_id: number | null;
  run_number: number | null;
  github_run_url: string | null;
  results_count: number | null;
  csv_ready: boolean;
  csv_filename: string | null;
  error_message: string | null;
  acknowledged: boolean;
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

export interface ExtractedCsvArtifact {
  run_id: number;
  artifact_id: number;
  artifact_name: string;
  job_id: string | null;
  categories: string[];
  cities: string[];
  results_count: number;
  csv_buffer: Buffer;
  filename: string;
  source_file: string;
  fetched_at: string;
}
