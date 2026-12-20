import { CheckCircle2, AlertCircle, ShieldCheck } from "lucide-react";
import type { GitHubConfigStatus } from "../types";

interface ConfigViewProps {
  config: GitHubConfigStatus | null;
}

export function ConfigView({ config }: ConfigViewProps) {
  const envItems = [
    {
      name: "GITHUB_TOKEN",
      ok: Boolean(config?.has_token),
      detail: "Fine-grained PAT with Actions (read/write) & Contents (read)",
    },
    {
      name: "GITHUB_OWNER",
      ok: !config?.missing_env_vars.includes("GITHUB_OWNER"),
      detail: config?.owner || "waywe382-arch",
    },
    {
      name: "GITHUB_REPO",
      ok: !config?.missing_env_vars.includes("GITHUB_REPO"),
      detail: config?.repo || "indore_healthcare_crawler",
    },
    {
      name: "GITHUB_WORKFLOW_FILE",
      ok: !config?.missing_env_vars.includes("GITHUB_WORKFLOW_FILE"),
      detail: config?.workflow_file || "indore-healthcare-crawler.yml",
    },
    {
      name: "GITHUB_BRANCH",
      ok: !config?.missing_env_vars.includes("GITHUB_BRANCH"),
      detail: config?.branch || "main",
    },
  ];

  const repoChecks = [
    {
      path: "crawler_indore_healthcare.py",
      ok: Boolean(config?.repo_files.scraper_exists),
      note: "Original Python scraper with minimal dynamic env-var support",
    },
    {
      path: ".github/workflows/indore-healthcare-crawler.yml",
      ok: Boolean(config?.repo_files.workflow_exists),
      note: "Workflow updated with workflow_dispatch inputs (categories, cities, job_id)",
    },
    {
      path: "requirements.txt",
      ok: Boolean(config?.repo_files.requirements_exists),
      note: "requests, urllib3, and optional openpyxl for .xlsx export",
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-semibold tracking-tight text-[#0F172A] text-balance">
          Configuration
        </h1>
        <p className="mt-1 text-sm text-[#475569]">
          Server-side GitHub Actions connection status and repository integration overview.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-[#E2E8F0] bg-white p-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-[#0F172A]">
              Server environment variables
            </h2>
          </div>
          <p className="mt-1.5 text-[13px] text-[#475569]">
            Tokens stay strictly inside the backend runtime and are never sent to browser JavaScript.
          </p>

          <ul className="mt-5 divide-y divide-[#F1F5F9]">
            {envItems.map((item) => (
              <li
                key={item.name}
                className="flex items-start justify-between gap-4 py-3"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[13px] font-medium text-[#0F172A]">
                    {item.name}
                  </div>
                  <div className="mt-0.5 text-[12px] text-[#64748B] break-all">
                    {item.detail}
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-[12px] font-medium whitespace-nowrap shrink-0 ${
                    item.ok ? "text-[#15803D]" : "text-[#B45309]"
                  }`}
                >
                  {item.ok ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Set
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Missing
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-lg border border-[#E2E8F0] bg-white p-6">
          <h2 className="text-[15px] font-semibold text-[#0F172A]">
            Backend repository files
          </h2>
          <p className="mt-1.5 text-[13px] text-[#475569]">
            Existing Python scraper and GitHub Actions workflow preserved inside the repository.
          </p>

          <ul className="mt-5 divide-y divide-[#F1F5F9]">
            {repoChecks.map((item) => (
              <li
                key={item.path}
                className="flex items-start justify-between gap-4 py-3"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[12px] font-medium text-[#0F172A] break-all">
                    {item.path}
                  </div>
                  <div className="mt-0.5 text-[12px] text-[#64748B]">
                    {item.note}
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-[12px] font-medium whitespace-nowrap shrink-0 ${
                    item.ok ? "text-[#15803D]" : "text-[#B91C1C]"
                  }`}
                >
                  {item.ok ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Present
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Missing
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-6 border-t border-[#E2E8F0] pt-5">
            <h3 className="text-[13px] font-semibold text-[#0F172A]">
              How to enable live GitHub Actions execution
            </h3>
            <ol className="mt-2.5 space-y-2 text-[12px] text-[#475569]">
              <li>
                1. Push the updated <span className="font-mono text-[#0F172A]">crawler_indore_healthcare.py</span>,{" "}
                <span className="font-mono text-[#0F172A]">requirements.txt</span>, and{" "}
                <span className="font-mono text-[#0F172A]">.github/workflows/indore-healthcare-crawler.yml</span> to your GitHub repository.
              </li>
              <li>
                2. Create a GitHub fine-grained Personal Access Token scoped to{" "}
                <span className="font-mono text-[#0F172A]">
                  {config?.owner || "waywe382-arch"}/{config?.repo || "indore_healthcare_crawler"}
                </span>{" "}
                with Actions (Read and write) permission.
              </li>
              <li>
                3. Save <span className="font-mono text-[#0F172A]">GITHUB_TOKEN</span> in your server environment / Secrets settings and restart the app.
              </li>
            </ol>
          </div>
        </section>
      </div>
    </div>
  );
}
