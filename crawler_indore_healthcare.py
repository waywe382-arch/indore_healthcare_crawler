
#!/usr/bin/env python3
"""
Generic Business Lead Crawler

Accepts any city and business category through environment variables:

    SCRAPER_CATEGORIES
    SCRAPER_CITIES
    LEADFORGE_JOB_ID

Maximum results: 5 unique businesses per city/category combination.

Note:
This version retains the existing Google Maps response parser.
That response format is undocumented and can change. For a
production deployment, use an authorized Places API or another
data source whose terms permit your intended use.
"""

from __future__ import annotations

import csv
import json
import logging
import os
import re
import sys
import threading
import time

from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry


# ============================================================
# CONFIGURATION
# ============================================================

PART_ID = "generic_business_crawler_part_01"

MAX_RESULTS_PER_SEARCH = 5

def parse_list_env(
    name: str,
    default: list[str] | None = None
) -> list[str]:
    """Parse comma-separated or JSON-array environment variables."""

    raw = os.getenv(name, "").strip()

    if not raw:
        return list(default) if default else []

    if raw.startswith("["):
        try:
            parsed = json.loads(raw)

            if isinstance(parsed, list):
                items = [
                    str(item).strip()
                    for item in parsed
                    if str(item).strip()
                ]

                return list(dict.fromkeys(items))

        except json.JSONDecodeError:
            pass

    items = [
        part.strip()
        for part in raw.split(",")
        if part.strip()
    ]

    return list(dict.fromkeys(items))


CATEGORIES = parse_list_env("SCRAPER_CATEGORIES")
TARGET_CITIES = parse_list_env("SCRAPER_CITIES")

JOB_ID = os.getenv("LEADFORGE_JOB_ID", "").strip()

MAX_WORKERS = max(1, int(os.getenv("MAX_WORKERS", "3")))

REQUEST_DELAY_SECONDS = max(
    1.0,
    float(os.getenv("REQUEST_DELAY_SECONDS", "1.0"))
)

REQUEST_TIMEOUT = (10, 25)

OUTPUT_DIR = Path(os.getenv("OUTPUT_DIR", "output"))

CHECKPOINT_FILE = OUTPUT_DIR / "checkpoint.json"

# Keep these filenames for compatibility with the existing app.
MASTER_CSV = OUTPUT_DIR / "indore_healthcare_leads.csv"
MASTER_JSON = OUTPUT_DIR / "indore_healthcare_leads.json"
MASTER_XLSX = OUTPUT_DIR / "indore_healthcare_leads.xlsx"


# ============================================================
# LOGGING
# ============================================================

LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO").upper()

logging.basicConfig(
    level=LOG_LEVEL,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)

log = logging.getLogger("generic-business-crawler")


# ============================================================
# GOOGLE MAPS RESPONSE CONFIGURATION
# ============================================================

# Existing undocumented response format retained for compatibility.
# This is not an official Google API contract.

MAPS_PB = (
    "!7i20!10b1!12m59!1m5!18b1!30b1!31m1!1b1!34e1!2m4!5m1!6e2!20e3!39b1"
    "!6m31!32i1!49b1!63m0!66b1!85b1!114b1!149b1!206b1!209b1!212b1!215b1"
    "!216b1!222b1!223b1!232b1!234b1!235b1!246b1!253b1!260b1!262b1!266b1"
    "!270b1!271b1!273b1!280b1!281b1!291m0!294b1!302i300!303i100!10b1!12b1"
    "!13b1!14b1!16b1!17m1!3e1!20m4!5e2!6b1!8b1!14b1!46m1!1b0!96b1!99b1"
    "!19m4!2m3!1i360!2i120!4i8!20m57!2m2!1i0!2i20!3m2!2i4!5b1!6m6!1m2"
    "!1i86!2i86!1m2!1i408!2i240!7m33!1m3!1e1!2b0!3e3!1m3!1e2!2b1!3e2"
    "!1m3!1e2!2b0!3e3!1m3!1e8!2b0!3e3!1m3!1e10!2b0!3e3!1m3!1e10!2b1"
    "!3e2!1m3!1e10!2b0!3e4!1m3!1e9!2b1!3e2!2b1!9b0!15m8!1m7!1m2!1m1"
    "!1e2!2m2!1i195!2i195!3i20"
)


# ============================================================
# CSV FIELDS
# ============================================================

CSV_FIELDS = [
    "business_name",
    "search_category",
    "primary_category",
    "all_categories",
    "city",
    "pincode",
    "areas_from_source_sheet",
    "phone_number",
    "website",
    "rating",
    "reviews_count",
    "address",
    "area",
    "latitude",
    "longitude",
    "place_id",
    "place_url",
    "part_id",
    "job_id",
    "search_query",
    "crawled_at",
]


# ============================================================
# HTTP SESSION
# ============================================================

def make_session() -> requests.Session:

    session = requests.Session()

    retry = Retry(
        total=3,
        connect=3,
        read=2,
        backoff_factor=2.0,
        status_forcelist=(500, 502, 503, 504),
        allowed_methods=frozenset(["GET"]),
        respect_retry_after_header=True,
    )

    adapter = HTTPAdapter(
        max_retries=retry,
        pool_connections=4,
        pool_maxsize=4,
    )

    session.mount("https://", adapter)

    session.headers.update({
        "User-Agent": "GenericBusinessCrawler/1.0",
        "Accept-Language": "en-IN,en;q=0.9",
        "Accept": "*/*",
    })

    return session


# ============================================================
# PHONE NUMBER EXTRACTION
# ============================================================

def deep_phone_search(obj: Any) -> str:
    """Find a plausible phone number in nested response data."""

    if isinstance(obj, str):

        candidate = re.sub(r"[^\d+]", "", obj.strip())

        if re.fullmatch(r"(?:\+91|91)?[6-9]\d{9}", candidate):
            return candidate

        if re.fullmatch(r"0\d{2,4}\d{6,8}", candidate):
            return candidate

    elif isinstance(obj, list):

        for value in obj:

            found = deep_phone_search(value)

            if found:
                return found

    elif isinstance(obj, dict):

        for value in obj.values():

            found = deep_phone_search(value)

            if found:
                return found

    return ""


# ============================================================
# RESPONSE CLEANING
# ============================================================

def clean_json_response(raw_text: str) -> Any:

    raw_text = raw_text.lstrip()

    if raw_text.startswith(")]}'"):

        raw_text = (
            raw_text[raw_text.find("\n") + 1:]
            if "\n" in raw_text
            else raw_text[4:]
        )

    return json.loads(raw_text)


# ============================================================
# PLACE PARSING
# ============================================================

def parse_places(
    data: Any,
    location: str,
    category: str,
    query: str,
) -> list[dict]:

    records = []

    if not (
        isinstance(data, list)
        and data
        and isinstance(data[0], list)
        and len(data[0]) > 1
    ):
        return records

    places = data[0][1]

    if not isinstance(places, list):
        return records

    for place in places:

        try:

            if not isinstance(place, list) or len(place) <= 14:
                continue

            details = place[14]

            if not isinstance(details, list) or len(details) <= 11:
                continue

            name = (
                details[11]
                if isinstance(details[11], str)
                else ""
            )

            if not name.strip():
                continue

            place_id = (
                details[78]
                if len(details) > 78 and details[78]
                else (
                    details[0]
                    if details and isinstance(details[0], str)
                    else ""
                )
            )

            categories = (
                details[13]
                if len(details) > 13
                and isinstance(details[13], list)
                else []
            )

            primary_category = (
                categories[0]
                if categories
                else category
            )

            rating_block = (
                details[4]
                if len(details) > 4
                and isinstance(details[4], list)
                else []
            )

            website_block = (
                details[7]
                if len(details) > 7
                and isinstance(details[7], list)
                else []
            )

            location_block = (
                details[9]
                if len(details) > 9
                and isinstance(details[9], list)
                else []
            )

            website = (
                str(website_block[0])
                if website_block and website_block[0]
                else ""
            )

            latitude = (
                location_block[2]
                if len(location_block) > 2
                else ""
            )

            longitude = (
                location_block[3]
                if len(location_block) > 3
                else ""
            )

            address = (
                details[39]
                if len(details) > 39 and details[39]
                else (
                    details[18]
                    if len(details) > 18 and details[18]
                    else f"{name}, {location}"
                )
            )

            area = (
                details[14]
                if len(details) > 14 and details[14]
                else ""
            )

            pin_match = re.search(
                r"\b\d{6}\b",
                str(address)
            )

            pincode = (
                pin_match.group(0)
                if pin_match
                else ""
            )

            place_url = (
                f"https://www.google.com/maps/place/?q=place_id:{place_id}"
                if place_id
                else ""
            )

            records.append({

                "business_name": name.strip(),

                "search_category": category,

                "primary_category": primary_category,

                "all_categories": ", ".join(
                    str(x) for x in categories
                ),

                "city": location,

                "pincode": pincode,

                "areas_from_source_sheet": "",

                "phone_number": (
                    deep_phone_search(details) or "N/A"
                ),

                "website": website or "N/A",

                "rating": (
                    rating_block[7]
                    if len(rating_block) > 7
                    else ""
                ),

                "reviews_count": (
                    rating_block[8]
                    if len(rating_block) > 8
                    else ""
                ),

                "address": address,

                "area": area,

                "latitude": latitude,

                "longitude": longitude,

                "place_id": place_id or "N/A",

                "place_url": place_url or "N/A",

                "part_id": PART_ID,

                "job_id": JOB_ID,

                "search_query": query,

                "crawled_at": datetime.now(
                    timezone.utc
                ).isoformat(),

            })

        except (IndexError, TypeError, ValueError):

            continue

    return records


# ============================================================
# GENERIC BUSINESS CRAWLER
# ============================================================

class BusinessCrawler:

    def __init__(self) -> None:

        OUTPUT_DIR.mkdir(
            parents=True,
            exist_ok=True
        )

        self.lock = threading.Lock()

        self.seen_ids: set[str] = set()

        self.completed: set[str] = set()

        self.errors: list[dict] = []

        self.results: list[dict] = []

        self.locations = TARGET_CITIES

        self.mode = "cities"

        self.load_existing_outputs()

        self.load_checkpoint()

    # --------------------------------------------------------
    # COMBINATION KEY
    # --------------------------------------------------------

    @staticmethod
    def combo_key(
        location: str,
        category: str
    ) -> str:

        return f"{location}::{category}"

    # --------------------------------------------------------
    # DEDUPLICATION KEY
    # --------------------------------------------------------

    @staticmethod
    def get_dedup_key(row: dict, location: str, category: str) -> str:

        pid = str(row.get("place_id", ""))

        if pid and pid != "N/A":
            return pid

        return (
            f"{row.get('business_name', '').strip().lower()}"
            f"|{location.lower()}"
            f"|{category.lower()}"
        )

    # --------------------------------------------------------
    # LOAD EXISTING OUTPUTS
    # --------------------------------------------------------

    def load_existing_outputs(self) -> None:

        combo_dir = OUTPUT_DIR / "by_combination"

        combo_dir.mkdir(
            parents=True,
            exist_ok=True
        )

        for file in combo_dir.glob("*.json"):

            try:

                rows = json.loads(
                    file.read_text(encoding="utf-8")
                )

                if isinstance(rows, list):

                    self.results.extend(rows)

                    for row in rows:

                        pid = row.get("place_id")

                        if pid and pid != "N/A":
                            self.seen_ids.add(str(pid))

            except (OSError, json.JSONDecodeError):

                log.warning(
                    "Could not read prior output file: %s",
                    file
                )

    # --------------------------------------------------------
    # LOAD CHECKPOINT
    # --------------------------------------------------------

    def load_checkpoint(self) -> None:

        if CHECKPOINT_FILE.exists():

            try:

                data = json.loads(
                    CHECKPOINT_FILE.read_text(
                        encoding="utf-8"
                    )
                )

                self.completed = set(
                    data.get("completed", [])
                )

            except (OSError, json.JSONDecodeError):

                log.warning(
                    "Checkpoint unreadable; starting without checkpoint."
                )

    # --------------------------------------------------------
    # SAVE CHECKPOINT
    # --------------------------------------------------------

    def save_checkpoint(self) -> None:

        temp = CHECKPOINT_FILE.with_suffix(".tmp")

        temp.write_text(
            json.dumps(
                {
                    "completed": sorted(self.completed),

                    "updated_at": datetime.now(
                        timezone.utc
                    ).isoformat(),
                },
                indent=2,
            ),
            encoding="utf-8",
        )

        temp.replace(CHECKPOINT_FILE)

    # --------------------------------------------------------
    # BUILD SEARCH QUERIES
    # --------------------------------------------------------

    def search_queries(
        self,
        location: str,
        category: str
    ) -> list[str]:

        return [
            f"{category} in {location}",
            f"best {category} in {location}",
            f"{category} near {location}",
        ]

    # --------------------------------------------------------
    # FETCH QUERY
    # --------------------------------------------------------

    def fetch_query(
        self,
        session: requests.Session,
        query: str
    ) -> Any:

        url = (
            "https://www.google.com/search"
            "?tbm=map&authuser=0&hl=en&gl=in"
            f"&q={quote(query)}"
            f"&pb=!1s{quote(query)}{MAPS_PB}"
        )

        response = session.get(
            url,
            timeout=REQUEST_TIMEOUT
        )

        response.raise_for_status()

        return clean_json_response(response.text)

    # --------------------------------------------------------
    # SCRAPE ONE CITY + CATEGORY
    # --------------------------------------------------------

    def scrape_combination(
        self,
        location: str,
        category: str
    ) -> tuple[str, list[dict], str]:

        key = self.combo_key(
            location,
            category
        )

        session = make_session()

        combo_rows: list[dict] = []

        combo_ids: set[str] = set()

        had_successful_response = False

        last_error = ""

        try:

            for query in self.search_queries(
                location,
                category
            ):

                # Stop after reaching the five-result limit.
                if len(combo_rows) >= MAX_RESULTS_PER_SEARCH:
                    break

                try:

                    data = self.fetch_query(
                        session,
                        query
                    )

                    had_successful_response = True

                    parsed_rows = parse_places(
                        data,
                        location,
                        category,
                        query,
                    )

                    for row in parsed_rows:

                        dedup_key = self.get_dedup_key(
                            row,
                            location,
                            category,
                        )

                        if dedup_key in combo_ids:
                            continue

                        combo_ids.add(dedup_key)

                        combo_rows.append(row)

                        if len(combo_rows) >= MAX_RESULTS_PER_SEARCH:
                            break

                except Exception as exc:

                    last_error = (
                        f"{type(exc).__name__}: {exc}"
                    )

                    log.warning(
                        "Query failed (%s / %s): %s",
                        location,
                        category,
                        last_error,
                    )

                time.sleep(REQUEST_DELAY_SECONDS)

        finally:

            session.close()

        # Save results if at least one request succeeded.
        if had_successful_response:

            safe_location = re.sub(
                r"[^a-z0-9]+",
                "_",
                location.lower()
            ).strip("_") or "loc"

            safe_category = re.sub(
                r"[^a-z0-9]+",
                "_",
                category.lower()
            ).strip("_") or "cat"

            combo_dir = OUTPUT_DIR / "by_combination"

            combo_dir.mkdir(
                parents=True,
                exist_ok=True
            )

            base = (
                combo_dir
                / f"{safe_location}_{safe_category}"
            )

            write_json_atomic(
                base.with_suffix(".json"),
                combo_rows
            )

            write_csv_atomic(
                base.with_suffix(".csv"),
                combo_rows,
                CSV_FIELDS
            )

            with self.lock:

                for row in combo_rows:

                    dedup_key = self.get_dedup_key(
                        row,
                        location,
                        category,
                    )

                    if dedup_key not in self.seen_ids:

                        self.seen_ids.add(dedup_key)

                        self.results.append(row)

                self.completed.add(key)

                self.save_checkpoint()

            return key, combo_rows, ""

        return (
            key,
            [],
            last_error or "No successful HTTP response",
        )

    # --------------------------------------------------------
    # EXPORT ALL RESULTS
    # --------------------------------------------------------

    def export_all(self) -> None:

        all_rows: list[dict] = []

        combo_dir = OUTPUT_DIR / "by_combination"

        for file in combo_dir.glob("*.json"):

            try:

                rows = json.loads(
                    file.read_text(encoding="utf-8")
                )

                if isinstance(rows, list):
                    all_rows.extend(rows)

            except (OSError, json.JSONDecodeError):

                log.warning(
                    "Skipping invalid combination file %s",
                    file
                )

        unique: dict[str, dict] = {}

        for row in all_rows:

            pid = str(row.get("place_id", ""))

            key = (
                pid
                if pid and pid != "N/A"
                else (
                    f"{row.get('business_name', '').lower()}"
                    f"|{row.get('city', '')}"
                    f"|{row.get('search_category', '')}"
                )
            )

            unique.setdefault(key, row)

        rows = list(unique.values())

        rows.sort(
            key=lambda x: (
                x.get("city", ""),
                x.get("search_category", ""),
                x.get("business_name", ""),
            )
        )

        for index, row in enumerate(rows, 1):
            row["s_no"] = index

        fields = ["s_no"] + CSV_FIELDS

        write_json_atomic(
            MASTER_JSON,
            rows
        )

        write_csv_atomic(
            MASTER_CSV,
            rows,
            fields
        )

        write_xlsx_atomic(
            MASTER_XLSX,
            rows,
            fields
        )

        # Group results by city and category.
        for key_name, field_name in (
            ("by_city", "city"),
            ("by_category", "search_category"),
        ):

            folder = OUTPUT_DIR / key_name

            folder.mkdir(
                parents=True,
                exist_ok=True
            )

            grouped: dict[str, list[dict]] = {}

            for row in rows:

                label_val = str(
                    row.get(field_name) or "unknown"
                )

                grouped.setdefault(
                    label_val,
                    []
                ).append(row)

            for label, group_rows in grouped.items():

                safe = re.sub(
                    r"[^a-zA-Z0-9_-]+",
                    "_",
                    label
                )

                write_csv_atomic(
                    folder / f"{safe}.csv",
                    group_rows,
                    fields
                )

                write_json_atomic(
                    folder / f"{safe}.json",
                    group_rows
                )

        summary = {

            "part_id": PART_ID,

            "job_id": JOB_ID,

            "mode": self.mode,

            "cities": self.locations,

            "categories": CATEGORIES,

            "max_results_per_combination": MAX_RESULTS_PER_SEARCH,

            "planned_combinations": (
                len(self.locations) * len(CATEGORIES)
            ),

            "completed_combinations": len(self.completed),

            "failed_combinations": self.errors,

            "unique_leads_in_master": len(rows),

            "generated_at": datetime.now(
                timezone.utc
            ).isoformat(),
        }

        write_json_atomic(
            OUTPUT_DIR / "run_summary.json",
            summary
        )

        write_json_atomic(
            OUTPUT_DIR / "job_metadata.json",
            {
                "job_id": JOB_ID,

                "categories": CATEGORIES,

                "cities": self.locations,

                "mode": self.mode,

                "total_combinations": (
                    len(self.locations) * len(CATEGORIES)
                ),

                "max_results_per_combination": MAX_RESULTS_PER_SEARCH,

                "unique_leads": len(rows),

                "generated_at": summary["generated_at"],
            }
        )

        log.info(
            "Exported %d unique leads.",
            len(rows)
        )

    # --------------------------------------------------------
    # RUN CRAWLER
    # --------------------------------------------------------

    def run(self) -> None:

        if not CATEGORIES:

            raise ValueError(
                "No business categories supplied. "
                "Set SCRAPER_CATEGORIES."
            )

        if not self.locations:

            raise ValueError(
                "No cities supplied. "
                "Set SCRAPER_CITIES."
            )

        tasks = [

            (location, category)

            for location in self.locations

            for category in CATEGORIES

            if self.combo_key(
                location,
                category
            ) not in self.completed
        ]

        total = len(
            self.locations
        ) * len(CATEGORIES)

        log.info(
            "Part: %s | Job: %s | Cities: %d | Categories: %d | Combinations: %d",
            PART_ID,
            JOB_ID or "manual",
            len(self.locations),
            len(CATEGORIES),
            total,
        )

        log.info(
            "Maximum results per combination: %d",
            MAX_RESULTS_PER_SEARCH,
        )

        log.info(
            "Already completed: %d | Remaining: %d | Workers: %d",
            len(self.completed),
            len(tasks),
            MAX_WORKERS,
        )

        with ThreadPoolExecutor(
            max_workers=MAX_WORKERS
        ) as pool:

            futures = {
                pool.submit(
                    self.scrape_combination,
                    location,
                    category,
                ): (location, category)

                for location, category in tasks
            }

            for future in as_completed(futures):

                location, category = futures[future]

                try:

                    key, rows, error = future.result()

                    if error:

                        self.errors.append({
                            "location": location,
                            "category": category,
                            "error": error,
                        })

                        log.error(
                            "FAILED %s | %s | %s",
                            location,
                            category,
                            error,
                        )

                    else:

                        log.info(
                            "DONE %s | %s | %d results",
                            location,
                            category,
                            len(rows),
                        )

                except Exception as exc:

                    self.errors.append({
                        "location": location,
                        "category": category,
                        "error": repr(exc),
                    })

                    log.exception(
                        "Worker crashed for %s | %s",
                        location,
                        category,
                    )

        self.export_all()

        log.info(
            "Run finished. Completed: %d/%d | Failed this run: %d",
            len(self.completed),
            total,
            len(self.errors),
        )


# ============================================================
# FILE EXPORT HELPERS
# ============================================================

def write_json_atomic(
    path: Path,
    data: Any
) -> None:

    path.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    temp = path.with_suffix(
        path.suffix + ".tmp"
    )

    temp.write_text(
        json.dumps(
            data,
            ensure_ascii=False,
            indent=2,
            default=str,
        ),
        encoding="utf-8",
    )

    temp.replace(path)


def write_csv_atomic(
    path: Path,
    rows: list[dict],
    fields: list[str]
) -> None:

    path.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    temp = path.with_suffix(
        path.suffix + ".tmp"
    )

    with temp.open(
        "w",
        newline="",
        encoding="utf-8-sig"
    ) as handle:

        writer = csv.DictWriter(
            handle,
            fieldnames=fields,
            extrasaction="ignore",
        )

        writer.writeheader()

        writer.writerows(rows)

    temp.replace(path)


def write_xlsx_atomic(
    path: Path,
    rows: list[dict],
    fields: list[str]
) -> None:

    try:

        from openpyxl import Workbook

    except ImportError:

        log.warning(
            "openpyxl not installed; skipping Excel export."
        )

        return

    path.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    temp = path.with_suffix(".tmp")

    workbook = Workbook()

    worksheet = workbook.active

    worksheet.title = "Business Leads"

    worksheet.append(fields)

    for row in rows:

        worksheet.append([
            row.get(field, "")
            for field in fields
        ])

    workbook.save(temp)

    temp.replace(path)


# ============================================================
# MAIN
# ============================================================

if __name__ == "__main__":

    try:

        BusinessCrawler().run()

    except Exception as exc:

        log.error("Crawler stopped: %s", exc)

        sys.exit(1)
