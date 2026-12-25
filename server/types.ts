export type JobStatus = "Queued" | "Running" | "Completed" | "Failed";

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

export interface TrackedDispatch {
  job_id: string;
  categories: string[];
  cities: string[];
  created_at: string;
  matched_run_id?: number;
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

export interface ParsedArtifactData {
  run_id: number;
  artifact_id: number;
  artifact_name: string;
  job_id: string | null;
  categories: string[];
  cities: string[];
  leads: NormalizedLead[];
  source_file: string;
  fetched_at: string;
}
