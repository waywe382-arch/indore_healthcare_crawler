# Indore-region healthcare lead crawler

## What it searches

The script uses the PIN codes listed in the supplied ZIP-code document (deduplicated) and these four categories:

1. Homeopathic Doctor
2. Sleep Specialist
3. Acupuncture and Acupressure Doctor
4. Physiotherapist

That produces **51 PIN codes × 4 categories = 204 PIN-code/category combinations**. It runs three search phrases per combination (up to 612 Maps search requests, before retries).

The supplied document includes Indore city, nearby towns, industrial belts, and regional extensions such as Dhar, Dewas, Ujjain, Ratlam and Jaora. Those are retained rather than silently restricted to Indore municipal limits.

## Run locally

```bash
python -m pip install -r requirements.txt
python crawler_indore_healthcare.py
```

Optional environment variables:

- `MAX_WORKERS` (default `5`)
- `REQUEST_DELAY_SECONDS` (default `0.6`)
- `OUTPUT_DIR` (default `output`)

## Run on GitHub Actions

1. Add these files to the root of your GitHub repository, preserving the `.github/workflows/` folder.
2. Commit and push.
3. Open **Actions → Indore Healthcare Business Crawler → Run workflow**.
4. After completion, open the run and download the `indore-healthcare-leads-*` artifact.

The workflow also runs weekly (Monday at 08:00 India time is not guaranteed by GitHub cron; cron is UTC). To disable the schedule, remove the `schedule` block and keep `workflow_dispatch`.

## Output

- `output/indore_healthcare_leads.csv` and `.json`: consolidated unique lead list
- `output/by_pincode/`: files grouped by PIN code
- `output/by_category/`: files grouped by category
- `output/by_combination/`: files for each PIN-code/category combination
- `output/checkpoint.json`: completed combinations
- `output/run_summary.json`: run statistics and failed combinations

The script rebuilds the master export from combination files, so a rerun in the same workspace does not lose previously saved combination results. GitHub-hosted runners are temporary; artifacts are downloadable but are not automatically restored as the next run's workspace. Download/restore the previous artifact or use a persistent storage solution if cross-run resume is required.

## Important limitations

- The original script and this rewrite both rely on an undocumented Google Maps search response layout. Google can change it without notice, which may stop extraction or cause fields to move.
- Search results are not guaranteed to include every business in a PIN code. A PIN code can cover multiple localities, and Google Maps may interpret the query geographically rather than as a strict postal boundary.
- Some locations in the source sheet are explicitly marked for address/PIN verification. The script preserves those notes in `areas_from_source_sheet`; it does not claim that every named campus or industrial sector belongs exclusively to that PIN code.
- Respect Google's terms, rate limits, privacy requirements, and applicable law. Do not treat the output as a verified directory. Review results before outreach.
- `Sleep Specialist` is searched as a business category phrase; Google Maps may return hospitals, clinics, or doctors using related terminology rather than an exact specialty match.
