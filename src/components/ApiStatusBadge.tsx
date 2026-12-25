import { Info } from "lucide-react";
import type { ApiStatus, GitHubConfigStatus } from "../types";

const STATUS_META: Record<
  ApiStatus,
  { label: string; container: string; dot: string }
> = {
  checking: {
    label: "Checking API",
    container: "border-border bg-surface text-muted-foreground",
    dot: "bg-subtle-foreground animate-pulse",
  },
  connected: {
    label: "API connected",
    container: "border-success/25 bg-success-soft text-success",
    dot: "bg-success",
  },
  "not-configured": {
    label: "API not configured",
    container: "border-warning/25 bg-warning-soft text-warning",
    dot: "bg-warning",
  },
  unreachable: {
    label: "API unreachable",
    container: "border-danger/25 bg-danger-soft text-danger",
    dot: "bg-danger",
  },
};

function badgeTitle(
  status: ApiStatus,
  config: GitHubConfigStatus | null
): string {
  if (status === "connected" && config) {
    return `GitHub Actions: ${config.owner}/${config.repo} · ${config.workflow_file}`;
  }
  if (status === "not-configured" && config) {
    return `Missing server environment variable(s): ${config.missing_env_vars.join(", ") || "unknown"}`;
  }
  if (status === "unreachable") {
    return "The LeadForge API could not be reached.";
  }
  return "Checking the LeadForge API connection.";
}

export function ApiStatusBadge({
  status,
  config,
}: {
  status: ApiStatus;
  config: GitHubConfigStatus | null;
}) {
  const meta = STATUS_META[status];
  return (
    <span
      role="status"
      title={badgeTitle(status, config)}
      className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${meta.container}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${meta.dot}`}
        aria-hidden="true"
      />
      {meta.label}
    </span>
  );
}

export function ConnectionNotice({
  status,
  config,
}: {
  status: ApiStatus;
  config: GitHubConfigStatus | null;
}) {
  if (status !== "not-configured" && status !== "unreachable") return null;

  const isUnreachable = status === "unreachable";
  const missing = config?.missing_env_vars?.join(", ") || "GITHUB_TOKEN";

  return (
    <div
      role="status"
      className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-[13px] leading-relaxed ${
        isUnreachable
          ? "border-danger/25 bg-danger-soft text-danger"
          : "border-warning/25 bg-warning-soft text-warning"
      }`}
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p>
        {isUnreachable
          ? "The LeadForge API could not be reached. Scraping and results stay unavailable until the connection is restored."
          : `GitHub Actions is not connected yet. The server is missing ${missing}. Add it to the project's server environment variables to dispatch crawler runs and load results.`}
      </p>
    </div>
  );
}
