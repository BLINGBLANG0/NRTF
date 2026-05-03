"""
Build a clean ML dataset for CO2 prediction from the pipeline SQLite DB.

Outputs a CSV where each row is a CO2 estimate joined with its source record.
"""

from __future__ import annotations

import argparse
import csv
import json
import sqlite3
from pathlib import Path
from typing import Any


BASE_FIELDS = [
    "record_id",
    "date",
    "year",
    "month",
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

BILL_FIELDS = [
    "facture_number",
    "active_energy_kwh",
    "reactive_energy_kvarh",
    "power_subscribed_kva",
    "amount_tnd",
    "district",
]

METER_FIELDS = [
    "client_ref",
    "purchase_jour_kwh",
    "purchase_pointe_kwh",
    "purchase_nuit_kwh",
    "purchase_soir_kwh",
    "purchase_reactive_kvarh",
    "injection_jour_kwh",
    "injection_pointe_kwh",
    "injection_nuit_kwh",
    "injection_soir_kwh",
    "net_consumption_kwh",
    "max_demand_j_kva",
    "max_demand_p_kva",
    "max_demand_s_kva",
]

DERIVED_FIELDS = [
    "purchase_total_kwh",
    "injection_total_kwh",
]


def _parse_year_month(date_str: str | None) -> tuple[int | None, int | None]:
    if not date_str:
        return None, None
    parts = date_str.split("-")
    if len(parts) < 2:
        return None, None
    try:
        return int(parts[0]), int(parts[1])
    except ValueError:
        return None, None


def _sum_fields(record: dict[str, Any], keys: list[str]) -> float | None:
    total = 0.0
    found = False
    for key in keys:
        value = record.get(key)
        if value is None:
            continue
        try:
            total += float(value)
            found = True
        except (TypeError, ValueError):
            continue
    return total if found else None


def _load_energy_records(con: sqlite3.Connection) -> dict[str, dict[str, Any]]:
    con.row_factory = sqlite3.Row
    rows = con.execute("SELECT document_id, payload FROM energy_records").fetchall()
    results: dict[str, dict[str, Any]] = {}
    for row in rows:
        try:
            payload = json.loads(row["payload"])
        except json.JSONDecodeError:
            continue
        results[row["document_id"]] = payload
    return results


def _load_co2_estimates(con: sqlite3.Connection) -> list[dict[str, Any]]:
    con.row_factory = sqlite3.Row
    rows = con.execute("SELECT payload FROM co2_estimates ORDER BY date").fetchall()
    results: list[dict[str, Any]] = []
    for row in rows:
        try:
            payload = json.loads(row["payload"])
        except json.JSONDecodeError:
            continue
        results.append(payload)
    return results


def _build_row(co2: dict[str, Any], record: dict[str, Any] | None) -> dict[str, Any]:
    year, month = _parse_year_month(co2.get("date"))
    row: dict[str, Any] = {
        "record_id": co2.get("record_id"),
        "date": co2.get("date"),
        "year": year,
        "month": month,
        "scope": co2.get("scope"),
        "energy_type": co2.get("energy_type"),
        "zone": co2.get("zone"),
        "quantity_kwh": co2.get("quantity_kwh"),
        "emission_factor": co2.get("emission_factor"),
        "co2_kg": co2.get("co2_kg"),
        "note": co2.get("note"),
    }

    if record:
        row.update({
            "document_type": record.get("document_type"),
            "source_file": record.get("source_file"),
            "supplier": record.get("supplier"),
            "site": record.get("site"),
            "quantity_raw": record.get("quantity_raw"),
            "unit_raw": record.get("unit_raw"),
            "record_quantity_kwh": record.get("quantity_kwh"),
            "conversion_factor": record.get("conversion_factor"),
            "conversion_formula": record.get("conversion_formula"),
            "extraction_confidence": record.get("extraction_confidence"),
            "extraction_method": record.get("extraction_method"),
            "facture_number": record.get("facture_number"),
            "active_energy_kwh": record.get("active_energy_kwh"),
            "reactive_energy_kvarh": record.get("reactive_energy_kvarh"),
            "power_subscribed_kva": record.get("power_subscribed_kva"),
            "amount_tnd": record.get("amount_tnd"),
            "district": record.get("district"),
            "client_ref": record.get("client_ref"),
            "purchase_jour_kwh": record.get("purchase_jour_kwh"),
            "purchase_pointe_kwh": record.get("purchase_pointe_kwh"),
            "purchase_nuit_kwh": record.get("purchase_nuit_kwh"),
            "purchase_soir_kwh": record.get("purchase_soir_kwh"),
            "purchase_reactive_kvarh": record.get("purchase_reactive_kvarh"),
            "injection_jour_kwh": record.get("injection_jour_kwh"),
            "injection_pointe_kwh": record.get("injection_pointe_kwh"),
            "injection_nuit_kwh": record.get("injection_nuit_kwh"),
            "injection_soir_kwh": record.get("injection_soir_kwh"),
            "net_consumption_kwh": record.get("net_consumption_kwh"),
            "max_demand_j_kva": record.get("max_demand_j_kva"),
            "max_demand_p_kva": record.get("max_demand_p_kva"),
            "max_demand_s_kva": record.get("max_demand_s_kva"),
        })

        row["purchase_total_kwh"] = _sum_fields(record, [
            "purchase_jour_kwh",
            "purchase_pointe_kwh",
            "purchase_nuit_kwh",
            "purchase_soir_kwh",
        ])
        row["injection_total_kwh"] = _sum_fields(record, [
            "injection_jour_kwh",
            "injection_pointe_kwh",
            "injection_nuit_kwh",
            "injection_soir_kwh",
        ])
    else:
        for key in RECORD_FIELDS + BILL_FIELDS + METER_FIELDS + DERIVED_FIELDS:
            row[key] = None

    return row


def build_dataset(db_path: Path, out_path: Path) -> int:
    if not db_path.exists():
        print(f"ERROR: DB not found: {db_path}")
        return 2

    with sqlite3.connect(str(db_path)) as con:
        energy_records = _load_energy_records(con)
        co2_estimates = _load_co2_estimates(con)

    if not co2_estimates:
        print("ERROR: No CO2 estimates found in DB. Run the pipeline first.")
        return 3

    rows = []
    for co2 in co2_estimates:
        record_id = co2.get("record_id")
        record = energy_records.get(record_id)
        rows.append(_build_row(co2, record))

    out_path.parent.mkdir(parents=True, exist_ok=True)

    fieldnames = BASE_FIELDS + RECORD_FIELDS + BILL_FIELDS + METER_FIELDS + DERIVED_FIELDS
    with out_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    print(f"Wrote {len(rows)} rows to {out_path}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Build CO2 ML dataset from pipeline DB")
    parser.add_argument(
        "--db",
        default=str(Path("data") / "pipeline.db"),
        help="Path to pipeline.db",
    )
    parser.add_argument(
        "--out",
        default=str(Path("data") / "co2_dataset.csv"),
        help="Output CSV path",
    )
    args = parser.parse_args()

    return build_dataset(Path(args.db), Path(args.out))


if __name__ == "__main__":
    raise SystemExit(main())
