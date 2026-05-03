"""
Build a larger CO2 dataset by expanding Excel time-series into interval deltas.

Outputs a CSV where each row is a CO2 estimate for a single interval.
"""

from __future__ import annotations

import argparse
import csv
import re
from datetime import datetime
from pathlib import Path
from typing import Any

from app.extractors.excel import extract_all_excel_timeseries
from app.pipeline.co2 import estimate_co2
from app.pipeline.normalize import normalize_record


BASE_FIELDS = [
    "record_id",
    "date",
    "year",
    "month",
    "day",
    "hour",
    "scope",
    "energy_type",
    "zone",
    "quantity_kwh",
    "emission_factor",
    "co2_kg",
    "note",
]

RECORD_FIELDS = [
    "document_type",
    "source_file",
    "supplier",
    "site",
    "quantity_raw",
    "unit_raw",
    "record_quantity_kwh",
    "conversion_factor",
    "conversion_formula",
    "extraction_confidence",
    "extraction_method",
]


def _parse_datetime_parts(date_str: str | None) -> tuple[int | None, int | None, int | None, int | None]:
    if not date_str:
        return None, None, None, None
    try:
        dt = datetime.fromisoformat(date_str)
        return dt.year, dt.month, dt.day, dt.hour
    except ValueError:
        pass

    m = re.match(r"(20\d{2})-(\d{2})", date_str)
    if m:
        return int(m.group(1)), int(m.group(2)), None, None

    return None, None, None, None


def build_dataset(data_dir: Path, out_path: Path) -> int:
    if not data_dir.exists():
        print(f"ERROR: Data directory not found: {data_dir}")
        return 2

    records = extract_all_excel_timeseries(str(data_dir))
    if not records:
        print("ERROR: No Excel records found.")
        return 3

    rows: list[dict[str, Any]] = []
    for rec in records:
        normalize_record(rec)
        estimates = estimate_co2(rec)
        if not estimates:
            continue

        for est in estimates:
            year, month, day, hour = _parse_datetime_parts(est.date)
            row: dict[str, Any] = {
                "record_id": est.record_id,
                "date": est.date,
                "year": year,
                "month": month,
                "day": day,
                "hour": hour,
                "scope": est.scope.value,
                "energy_type": est.energy_type.value,
                "zone": est.zone,
                "quantity_kwh": est.quantity_kwh,
                "emission_factor": est.emission_factor,
                "co2_kg": est.co2_kg,
                "note": est.note,
                "document_type": rec.document_type.value,
                "source_file": rec.source_file,
                "supplier": rec.supplier,
                "site": rec.site,
                "quantity_raw": rec.quantity_raw,
                "unit_raw": rec.unit_raw,
                "record_quantity_kwh": rec.quantity_kwh,
                "conversion_factor": rec.conversion_factor,
                "conversion_formula": rec.conversion_formula,
                "extraction_confidence": rec.extraction_confidence,
                "extraction_method": rec.extraction_method,
            }
            rows.append(row)

    if not rows:
        print("ERROR: No CO2 estimates produced from time-series records.")
        return 4

    out_path.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = BASE_FIELDS + RECORD_FIELDS
    with out_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    print(f"Wrote {len(rows)} rows to {out_path}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Build CO2 time-series dataset from Excel files")
    parser.add_argument(
        "--data-dir",
        default=str(Path("db") / "data tri gen"),
        help="Root folder containing Excel files",
    )
    parser.add_argument(
        "--out",
        default=str(Path("data") / "co2_timeseries_dataset.csv"),
        help="Output CSV path",
    )
    args = parser.parse_args()

    return build_dataset(Path(args.data_dir), Path(args.out))


if __name__ == "__main__":
    raise SystemExit(main())
