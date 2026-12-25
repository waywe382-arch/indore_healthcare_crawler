# LeadForge — Business Data Scraping Platform

LeadForge searches for any type of business in any city, runs a Python crawler on GitHub Actions, tracks job status, and lets you inspect and export the collected business records.

It collects a maximum of **5 unique businesses per city per category**, de-duplicates them, and produces JSON, CSV, and Excel (`.xlsx`) outputs.

## Architecture

```
Frontend (React + Vite + TypeScript)
  → Backend API (Express on Vercel / local Node)
    → GitHub Actions workflow_dispatch
      → Python business crawler (crawler_indore_healthcare.py)
        → JSON / CSV / XLSX artifact
          → Scraped Results dashboard
```

The Python crawler runs only inside GitHub Actions. The frontend never talks to GitHub directly, and `GITHUB_TOKEN` never leaves the server.

## Pages

- **Live Scraper** — enter any business categories and cities as removable chips, review the fixed 5-per-city-per-category limit, confirm and dispatch a run, and follow the live job status (with cancel and refresh actions).
- **Scraped Results** — summary cards, scraping history with exports and job details, plus a searchable, filterable, sortable, paginated business table with CSV / Excel / JSON downloads.

## Environment variables (server only)

| Variable | Default | Notes |
| --- | --- | --- |
| `GITHUB_TOKEN` | — | Required. Fine-grained token with Actions read/write access to the repository. |
| `GITHUB_OWNER` | `waywe382-arch` | Repository owner. |
| `GITHUB_REPO` | `indore_healthcare_crawler` | Repository containing the crawler workflow. |
| `GITHUB_WORKFLOW_FILE` | `indore-healthcare-crawler.yml` | Workflow file under `.github/workflows/`. |
| `GITHUB_BRANCH` | `main` | Branch used for `workflow_dispatch`. |
| `VITE_API_BASE_URL` | same origin | Optional build-time API origin for static hosting (e.g. GitHub Pages). |

## Run locally

```bash
npm install
npm run dev          # Express + Vite dev middleware on http://localhost:3000
```

Add `GITHUB_TOKEN` to `.env.development.local` (or the project environment) to enable dispatching and results.

```bash
npm run lint         # Type-check frontend and server
npm run build        # Production build (Vite client + compiled server)
```

## API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/config` | GitHub integration status and missing env vars. |
| `GET` | `/api/jobs` | Workflow runs mapped to jobs plus dashboard stats. |
| `POST` | `/api/jobs` | Dispatch a scrape: `{ "categories": string[], "cities": string[] }`. The result limit is not accepted from the client. |
| `POST` | `/api/jobs/:runId/cancel` | Cancel an in-progress workflow run. |
| `GET` | `/api/results?runId=` | Parsed leads, categories, cities, and available runs for a completed job. |
| `GET` | `/api/jobs/:runId/download?format=json\|csv\|xlsx` | Download that run's records in the requested format. |

## Python crawler

The crawler is dispatched by the workflow `.github/workflows/indore-healthcare-crawler.yml` with `categories`, `cities`, and `job_id` inputs (comma-separated). It writes:

- `output/indore_healthcare_leads.json`, `.csv`, `.xlsx` — consolidated unique leads
- `output/job_metadata.json`, `output/run_summary.json` — job, category, city, and count metadata
- `output/by_city/`, `output/by_category/`, `output/by_combination/` — grouped copies

Run it manually:

```bash
python -m pip install -r requirements.txt
SCRAPER_CATEGORIES="Dentist, Bakery" SCRAPER_CITIES="Chennai, Madurai" python crawler_indore_healthcare.py
```

## Important limitations

- Google Maps responses are not an official API contract and can change without notice.
- Results are not guaranteed to cover every business in a city, and some fields (for example email) may not be available; the UI shows "Not available" instead of inventing values.
- Per-city progress and log lines are not exposed while a GitHub Actions run is in flight, so the monitoring panel reports real workflow status rather than estimated percentages.
- Respect the data source's terms, rate limits, and applicable privacy law. Review collected records before outreach.
