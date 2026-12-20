#!/usr/bin/env python3
"""
Indore-region healthcare business lead crawler.

Searches the PIN codes supplied in the accompanying ZIP-code document for:
  * Homeopathic Doctor

Supports optional dynamic category and city inputs via environment variables
(SCRAPER_CATEGORIES, SCRAPER_CITIES, LEADFORGE_JOB_ID) passed by GitHub Actions
workflow_dispatch. When SCRAPER_CITIES is blank, defaults to the original 33
Indore-region PIN codes.

This uses Google's public-facing Maps search response format, which is
undocumented and may change. Use moderate request rates and comply with
Google's applicable terms and local law.
"""

from __future__ import annotations

import csv
import json
import logging
import os
import random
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

PART_ID = "indore_healthcare_part_01"
DEFAULT_CATEGORIES = [
    "Homeopathic Doctor"
]


def parse_list_env(name: str, default: list[str] | None = None) -> list[str]:
    """Parse a comma-separated or JSON-array environment variable."""
    raw = os.getenv(name, "").strip()
    if not raw:
        return list(default) if default else []
    if raw.startswith("["):
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                items = [str(item).strip() for item in parsed if str(item).strip()]
                return list(dict.fromkeys(items))
        except json.JSONDecodeError:
            pass
    items = [part.strip() for part in raw.split(",") if part.strip()]
    return list(dict.fromkeys(items))


CATEGORIES = parse_list_env("SCRAPER_CATEGORIES", DEFAULT_CATEGORIES)
TARGET_CITIES = parse_list_env("SCRAPER_CITIES", [])
JOB_ID = os.getenv("LEADFORGE_JOB_ID", "").strip()

MAX_WORKERS = int(os.getenv("MAX_WORKERS", "5"))
REQUEST_DELAY_SECONDS = float(os.getenv("REQUEST_DELAY_SECONDS", "0.6"))
REQUEST_TIMEOUT = (10, 25)
OUTPUT_DIR = Path(os.getenv("OUTPUT_DIR", "output"))
CHECKPOINT_FILE = OUTPUT_DIR / "checkpoint.json"
MASTER_CSV = OUTPUT_DIR / "indore_healthcare_leads.csv"
MASTER_JSON = OUTPUT_DIR / "indore_healthcare_leads.json"
MASTER_XLSX = OUTPUT_DIR / "indore_healthcare_leads.xlsx"

# All distinct PIN codes appearing in the supplied document, including the
# peripheral and regional-extension sections. Repeated PINs are listed once.
PINCODE_AREAS = {
    "452001": "Indore GPO; Tukoganj; Manorama Ganj; Palda; Takshashila; Udhyog Nagar; Crystal IT Park; Bhawarkua; IT Circle",
    "452002": "Indore City-2; Cloth Market; Rajwada adjoining areas",
    "452003": "Vallabhnagar; Pardesipura; New Palasia; New Siyaganj",
    "452005": "Bijasan Road",
    "452006": "Army Headquarters; Mhow Road adjoining areas",
    "452007": "Indore Nagar HO; Siyaganj; Ranipura",
    "452008": "Nipania; Indore Nipania",
    "452009": "Sudama Nagar; Sinhasa IT Park (verify campus address); Sanwer Road corridor",
    "452010": "Vijay Nagar; Scheme No. 54; Scheme No. 78; AB Road commercial belt; NRK Business Park; C21 Business Park; Scheme 131",
    "452011": "Nanda Nagar; industrial-residential eastern localities",
    "452012": "Rajendra Nagar",
    "452013": "Indore CAT",
    "452014": "Khatiwala Tank",
    "452015": "Industrial Estate; Sanwer Road Industrial Area (verify exact office)",
    "452016": "Kanadia Road",
    "452017": "Khudel",
    "452018": "Tillak Nagar",
    "452019": "Kanadia",
    "452020": "Kasturbagram; Datoda; Kampel",
    "453001": "Betma and surrounding localities",
    "453111": "Hatod; Alwasa; Jamburdi Sarwar; Palia; Airport-Super Corridor",
    "453112": "Gandhinagar; Jamburdi Hapsi; Palakhedi",
    "453115": "Depalpur; Agra; Aroda Kot; Banedia",
    "453220": "Gautampura; Bachhoda; Chambal; Farkoda",
    "453331": "Rau; Pigdambar; Rangwasa; Tihi; Umria",
    "453332": "Sonway; Bhensolay industrial area",
    "453441": "Mhow; Dr Ambedkar Nagar; Mhow Cantonment",
    "453446": "Rasalpura industrial belt",
    "453551": "Sanwer and surrounding villages",
    "453552": "Simrol; Choral; Bai; Barkheda; Mendal",
    "453555": "Shri Aurobindo area",
    "453556": "IIM Indore Campus; Rau",
    "453771": "Manglia",
}

USER_AGENTS = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
]

LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO").upper()
logging.basicConfig(
    level=LOG_LEVEL,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
log = logging.getLogger("indore-healthcare-crawler")

# This is the same Maps search-response family used by the original script.
# Google can change this undocumented parameter structure at any time.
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

CSV_FIELDS = [
    "business_name", "search_category", "primary_category", "all_categories",
    "city", "pincode", "areas_from_source_sheet", "phone_number", "website",
    "rating", "reviews_count", "address", "area", "latitude", "longitude",
    "place_id", "place_url", "part_id", "job_id", "search_query", "crawled_at",
]


def make_session() -> requests.Session:
    session = requests.Session()
    retry = Retry(
        total=4,
        connect=4,
        read=3,
        backoff_factor=1.0,
        status_forcelist=(429, 500, 502, 503, 504),
        allowed_methods=frozenset(["GET"]),
        respect_retry_after_header=True,
    )
    adapter = HTTPAdapter(max_retries=retry, pool_connections=8, pool_maxsize=8)
    session.mount("https://", adapter)
    session.headers.update({
        "User-Agent": random.choice(USER_AGENTS),
        "Accept-Language": "en-IN,en;q=0.9",
        "Accept": "*/*",
        "Referer": "https://www.google.com/maps",
    })
    return session


def deep_phone_search(obj: Any) -> str:
    """Find a plausible Indian phone number within nested Maps response data."""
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


def clean_json_response(raw_text: str) -> Any:
    raw_text = raw_text.lstrip()
    if raw_text.startswith(")]}'"):
        raw_text = raw_text[raw_text.find("\n") + 1:] if "\n" in raw_text else raw_text[4:]
    return json.loads(raw_text)


def parse_places(
    data: Any,
    location: str,
    category: str,
    query: str,
    city_label: str = "",
) -> list[dict]:
    records = []
    if not (isinstance(data, list) and data and isinstance(data[0], list) and len(data[0]) > 1):
        return records

    places = data[0][1]
    if not isinstance(places, list):
        return records

    is_pincode = location in PINCODE_AREAS

    for place in places:
        try:
            if not isinstance(place, list) or len(place) <= 14:
                continue
            details = place[14]
            if not isinstance(details, list) or len(details) <= 11:
                continue

            name = details[11] if isinstance(details[11], str) else ""
            if not name.strip():
                continue

            place_id = details[78] if len(details) > 78 and details[78] else (
                details[0] if details and isinstance(details[0], str) else ""
            )
            categories = details[13] if len(details) > 13 and isinstance(details[13], list) else []
            primary_category = categories[0] if categories else category
            rating_block = details[4] if len(details) > 4 and isinstance(details[4], list) else []
            website_block = details[7] if len(details) > 7 and isinstance(details[7], list) else []
            location_block = details[9] if len(details) > 9 and isinstance(details[9], list) else []

            website = str(website_block[0]) if website_block and website_block[0] else ""
            latitude = location_block[2] if len(location_block) > 2 else ""
            longitude = location_block[3] if len(location_block) > 3 else ""
            address = (
                details[39] if len(details) > 39 and details[39]
                else details[18] if len(details) > 18 and details[18]
                else f"{name}, {location}, India"
            )
            area = details[14] if len(details) > 14 and details[14] else ""
            place_url = (
                f"https://www.google.com/maps/place/?q=place_id:{place_id}"
                if place_id else ""
            )

            pin_match = re.search(r"\b\d{6}\b", str(address))
            pincode = location if is_pincode else (pin_match.group(0) if pin_match else "")
            resolved_city = city_label or ("Indore" if is_pincode else location)

            records.append({
                "business_name": name.strip(),
                "search_category": category,
                "primary_category": primary_category,
                "all_categories": ", ".join(str(x) for x in categories),
                "city": resolved_city,
                "pincode": pincode,
                "areas_from_source_sheet": PINCODE_AREAS[location] if is_pincode else "",
                "phone_number": deep_phone_search(details) or "N/A",
                "website": website or "N/A",
                "rating": rating_block[7] if len(rating_block) > 7 else "",
                "reviews_count": rating_block[8] if len(rating_block) > 8 else "",
                "address": address,
                "area": area,
                "latitude": latitude,
                "longitude": longitude,
                "place_id": place_id or "N/A",
                "place_url": place_url or "N/A",
                "part_id": PART_ID,
                "job_id": JOB_ID,
                "search_query": query,
                "crawled_at": datetime.now(timezone.utc).isoformat(),
            })
        except (IndexError, TypeError, ValueError):
            # A malformed/unexpected place record should not stop the whole search.
            continue
    return records


class IndoreHealthcareCrawler:
    def __init__(self) -> None:
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        self.lock = threading.Lock()
        self.seen_ids: set[str] = set()
        self.completed: set[str] = set()
        self.errors: list[dict] = []
        self.results: list[dict] = []
        self.locations = TARGET_CITIES if TARGET_CITIES else list(PINCODE_AREAS.keys())
        self.mode = "cities" if TARGET_CITIES else "pincodes"
        self.load_existing_outputs()
        self.load_checkpoint()

    @staticmethod
    def combo_key(location: str, category: str) -> str:
        return f"{location}::{category}"

    def load_existing_outputs(self) -> None:
        # Rebuild in-memory state from per-combination files on rerun.
        combo_dir = OUTPUT_DIR / "by_combination"
        combo_dir.mkdir(parents=True, exist_ok=True)
        for file in combo_dir.glob("*.json"):
            try:
                rows = json.loads(file.read_text(encoding="utf-8"))
                if isinstance(rows, list):
                    self.results.extend(rows)
                    for row in rows:
                        pid = row.get("place_id")
                        if pid and pid != "N/A":
                            self.seen_ids.add(str(pid))
            except (OSError, json.JSONDecodeError):
                log.warning("Could not read prior output file: %s", file)

    def load_checkpoint(self) -> None:
        if CHECKPOINT_FILE.exists():
            try:
                data = json.loads(CHECKPOINT_FILE.read_text(encoding="utf-8"))
                self.completed = set(data.get("completed", []))
            except (OSError, json.JSONDecodeError):
                log.warning("Checkpoint unreadable; starting without checkpoint.")

    def save_checkpoint(self) -> None:
        temp = CHECKPOINT_FILE.with_suffix(".tmp")
        temp.write_text(json.dumps({
            "completed": sorted(self.completed),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }, indent=2), encoding="utf-8")
        temp.replace(CHECKPOINT_FILE)

    def search_queries(self, location: str, category: str) -> list[str]:
        if location in PINCODE_AREAS:
            # Search both the postal code and named localities from the supplied sheet.
            area_names = [x.strip() for x in PINCODE_AREAS[location].split(";")]
            area = area_names[0]
            return [
                f"{category} in {location}, Madhya Pradesh, India",
                f"{category} in {area}, Madhya Pradesh, India",
                f"best {category} near {location}, Madhya Pradesh, India",
            ]
        return [
            f"{category} in {location}, India",
            f"best {category} in {location}, India",
            f"{category} near {location}, India",
        ]

    def fetch_query(self, session: requests.Session, query: str) -> list[dict]:
        url = (
            "https://www.google.com/search?tbm=map&authuser=0&hl=en&gl=in"
            f"&q={quote(query)}&pb=!1s{quote(query)}{MAPS_PB}"
        )
        response = session.get(url, timeout=REQUEST_TIMEOUT)
        response.raise_for_status()
        data = clean_json_response(response.text)
        return data

    def scrape_combination(self, location: str, category: str) -> tuple[str, list[dict], str]:
        key = self.combo_key(location, category)
        session = make_session()
        combo_rows: list[dict] = []
        combo_ids: set[str] = set()
        had_successful_response = False
        last_error = ""
        city_label = "Indore" if location in PINCODE_AREAS else location

        try:
            for query in self.search_queries(location, category):
                try:
                    data = self.fetch_query(session, query)
                    had_successful_response = True
                    for row in parse_places(data, location, category, query, city_label=city_label):
                        pid = str(row.get("place_id", ""))
                        dedup_key = pid if pid and pid != "N/A" else (
                            f"{row['business_name'].lower()}|{location}|{category}"
                        )
                        if dedup_key not in combo_ids:
                            combo_ids.add(dedup_key)
                            combo_rows.append(row)
                except Exception as exc:
                    last_error = f"{type(exc).__name__}: {exc}"
                    log.warning("Query failed (%s / %s): %s", location, category, last_error)
                time.sleep(REQUEST_DELAY_SECONDS + random.uniform(0.1, 0.5))
        finally:
            session.close()

        # Do not mark a combination complete if every request failed.
        if had_successful_response:
            safe_location = re.sub(r"[^a-z0-9]+", "_", location.lower()).strip("_") or "loc"
            safe_category = re.sub(r"[^a-z0-9]+", "_", category.lower()).strip("_") or "cat"
            combo_dir = OUTPUT_DIR / "by_combination"
            combo_dir.mkdir(parents=True, exist_ok=True)
            base = combo_dir / f"{safe_location}_{safe_category}"
            write_json_atomic(base.with_suffix(".json"), combo_rows)
            write_csv_atomic(base.with_suffix(".csv"), combo_rows, CSV_FIELDS)

            with self.lock:
                new_rows = []
                for row in combo_rows:
                    pid = str(row.get("place_id", ""))
                    dedup_key = pid if pid and pid != "N/A" else (
                        f"{row['business_name'].lower()}|{location}|{category}"
                    )
                    if dedup_key not in self.seen_ids:
                        self.seen_ids.add(dedup_key)
                        new_rows.append(row)
                self.results.extend(new_rows)
                self.completed.add(key)
                self.save_checkpoint()
            return key, combo_rows, ""

        return key, [], last_error or "No successful HTTP response"

    def export_all(self) -> None:
        # Reload combination files so exports include prior-run results as well.
        all_rows: list[dict] = []
        for file in (OUTPUT_DIR / "by_combination").glob("*.json"):
            try:
                rows = json.loads(file.read_text(encoding="utf-8"))
                if isinstance(rows, list):
                    all_rows.extend(rows)
            except (OSError, json.JSONDecodeError):
                log.warning("Skipping invalid combination file %s", file)

        unique: dict[str, dict] = {}
        for row in all_rows:
            pid = str(row.get("place_id", ""))
            key = pid if pid and pid != "N/A" else (
                f"{row.get('business_name','').lower()}|{row.get('city', row.get('pincode', ''))}|{row.get('search_category')}"
            )
            unique.setdefault(key, row)
        rows = list(unique.values())
        rows.sort(key=lambda x: (
            x.get("city", ""),
            x.get("pincode", ""),
            x.get("search_category", ""),
            x.get("business_name", ""),
        ))
        for index, row in enumerate(rows, 1):
            row["s_no"] = index

        fields = ["s_no"] + CSV_FIELDS
        write_json_atomic(MASTER_JSON, rows)
        write_csv_atomic(MASTER_CSV, rows, fields)
        write_xlsx_atomic(MASTER_XLSX, rows, fields)

        # Separate files by PIN code, city, and category.
        for key_name, field_name in (
            ("by_pincode", "pincode"),
            ("by_city", "city"),
            ("by_category", "search_category"),
        ):
            folder = OUTPUT_DIR / key_name
            folder.mkdir(parents=True, exist_ok=True)
            grouped: dict[str, list[dict]] = {}
            for row in rows:
                label_val = str(row.get(field_name) or "unknown")
                grouped.setdefault(label_val, []).append(row)
            for label, group_rows in grouped.items():
                safe = re.sub(r"[^a-zA-Z0-9_-]+", "_", label)
                write_csv_atomic(folder / f"{safe}.csv", group_rows, fields)
                write_json_atomic(folder / f"{safe}.json", group_rows)

        summary = {
            "part_id": PART_ID,
            "job_id": JOB_ID,
            "mode": self.mode,
            "unique_pincodes": len(PINCODE_AREAS) if self.mode == "pincodes" else 0,
            "cities": TARGET_CITIES if TARGET_CITIES else ["Indore"],
            "categories": CATEGORIES,
            "planned_combinations": len(self.locations) * len(CATEGORIES),
            "completed_combinations": len(self.completed),
            "failed_combinations": self.errors,
            "unique_leads_in_master": len(rows),
            "generated_at": datetime.now(timezone.utc).isoformat(),
        }
        write_json_atomic(OUTPUT_DIR / "run_summary.json", summary)
        write_json_atomic(OUTPUT_DIR / "job_metadata.json", {
            "job_id": JOB_ID,
            "categories": CATEGORIES,
            "cities": TARGET_CITIES if TARGET_CITIES else ["Indore (33 PIN codes)"],
            "mode": self.mode,
            "total_combinations": len(self.locations) * len(CATEGORIES),
            "unique_leads": len(rows),
            "generated_at": summary["generated_at"],
        })
        log.info("Exported %d unique leads.", len(rows))

    def run(self) -> None:
        tasks = [
            (loc, category)
            for loc in self.locations
            for category in CATEGORIES
            if self.combo_key(loc, category) not in self.completed
        ]
        total = len(self.locations) * len(CATEGORIES)
        log.info(
            "Part: %s | job_id: %s | mode: %s | locations: %d | categories: %d | combinations: %d",
            PART_ID, JOB_ID or "manual", self.mode, len(self.locations), len(CATEGORIES), total
        )
        log.info("Already completed: %d | remaining: %d | workers: %d",
                 len(self.completed), len(tasks), MAX_WORKERS)

        with ThreadPoolExecutor(max_workers=MAX_WORKERS) as pool:
            futures = {pool.submit(self.scrape_combination, loc, cat): (loc, cat) for loc, cat in tasks}
            for future in as_completed(futures):
                loc, category = futures[future]
                try:
                    key, rows, error = future.result()
                    if error:
                        self.errors.append({"location": loc, "pincode": loc if loc in PINCODE_AREAS else "", "category": category, "error": error})
                        log.error("FAILED %s | %s | %s", loc, category, error)
                    else:
                        log.info("DONE %s | %s | %d results", loc, category, len(rows))
                except Exception as exc:
                    self.errors.append({"location": loc, "pincode": loc if loc in PINCODE_AREAS else "", "category": category, "error": repr(exc)})
                    log.exception("Worker crashed for %s | %s", loc, category)

        self.export_all()
        log.info("Run finished. Completed combinations: %d/%d; failed this run: %d",
                 len(self.completed), total, len(self.errors))


def write_json_atomic(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    temp.replace(path)


def write_csv_atomic(path: Path, rows: list[dict], fields: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".tmp")
    with temp.open("w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    temp.replace(path)


def write_xlsx_atomic(path: Path, rows: list[dict], fields: list[str]) -> None:
    try:
        from openpyxl import Workbook
    except ImportError:
        log.warning("openpyxl not installed; skipping Excel (.xlsx) export.")
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".tmp")
    wb = Workbook()
    ws = wb.active
    ws.title = "Leads"
    ws.append(fields)
    for row in rows:
        ws.append([row.get(field, "") for field in fields])
    wb.save(temp)
    temp.replace(path)


if __name__ == "__main__":
    IndoreHealthcareCrawler().run()
