export type JobStatus = "Queued" | "Running" | "Completed" | "Failed";

export type NavPage = "scraper" | "results" | "about";

export type ApiStatus =
  | "checking"
  | "connected"
  | "not-configured"
  | "unreachable";

export type DownloadFormat = "csv" | "xlsx" | "json";

export interface GitHubConfigStatus {
  configured: boolean;
  missing_env_vars: string[];
  owner: string;
  repo: string;
  workflow_file: string;
  branch: string;
  has_token: boolean;
  default_pincode_count: number;
  repo_files: {
    scraper_exists: boolean;
    workflow_exists: boolean;
    requirements_exists: boolean;
  };
}

export interface JobRecord {
  job_id: string;
  run_id: number | null;
  run_number: number | null;
  status: JobStatus;
  raw_status: string;
  raw_conclusion: string | null;
  categories: string[];
  cities: string[];
  event: string;
  started_at: string | null;
  completed_at: string | null;
  github_run_url: string | null;
  has_artifacts: boolean;
  artifact_name: string | null;
  artifact_expired: boolean;
  leads_count: number | null;
  error_message: string | null;
}

export interface DashboardStats {
  total_jobs: number;
  completed_jobs: number;
  running_jobs: number;
  queued_jobs: number;
  failed_jobs: number;
  total_businesses_collected: number;
}

export interface NormalizedLead {
  s_no: number;
  business_name: string;
  category: string;
  primary_category: string;
  search_category: string;
  city: string;
  pincode: string;
  phone_number: string;
  email: string;
  website: string;
  address: string;
  area: string;
  rating: string | number;
  reviews_count: string | number;
  source: string;
  place_url: string;
  crawled_at: string;
}

export interface AvailableRunSummary {
  run_id: number;
  job_id: string;
  run_number: number | null;
  completed_at: string | null;
  artifact_name: string | null;
}

export interface ResultsPayload {
  configured?: boolean;
  run_id: number | null;
  artifact_id?: number;
  job_id?: string | null;
  artifact_name: string | null;
  source_file: string | null;
  categories: string[];
  cities: string[];
  leads: NormalizedLead[];
  available_runs?: AvailableRunSummary[];
  fetched_at?: string;
}
