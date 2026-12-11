import argparse
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

from scripts.collectors import aptel, irancell, mci, rightel, samantel, shatel
from scripts.collectors.common import OPERATORS, SOURCES, official_url

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data/catalog.json"
SCHEMA = ROOT / "data/catalog.schema.json"
COLLECT = {"mci": mci.collect, "irancell": irancell.collect, "rightel": rightel.collect, "shatel": shatel.collect,
           "aptel": aptel.collect, "samantel": samantel.collect}


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write(path, value):
    target = path.with_suffix(".tmp")
    target.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    target.replace(path)


def pending(op):
    return {"sourceUrl": SOURCES[op], "lastAttempt": None, "lastSuccess": None, "status": "pending"}


def empty():
    return {"version": 1, "packages": [], "history": [], "pendingRemovals": {},
            "operators": {op: pending(op) for op in OPERATORS}}


def upgrade(catalog):
    """Adds operators introduced after an older snapshot was published."""
    for op in OPERATORS:
        catalog["operators"].setdefault(op, pending(op))
    return catalog


def validate(catalog):
    Draft202012Validator(load(SCHEMA), format_checker=FormatChecker()).validate(catalog)
    ids = set()
    for op, state in catalog["operators"].items():
        if not official_url(op, state["sourceUrl"]):
            raise ValueError("Non-official operator URL")
    for item in catalog["packages"]:
        op = item["operator"]
        key = item["id"]
        if key in ids or not key.startswith(op + "-"):
            raise ValueError(f"Duplicate or mismatched package ID: {key}")
        ids.add(key)
        if any(not official_url(op, item[field]) for field in ("sourceUrl", "buyUrl") if item[field]):
            raise ValueError(f"Non-official package URL: {key}")
        if item["taxStatus"] == "excluded" and item["taxBasisPoints"] is None:
            raise ValueError(f"Base pricing without tax rate: {key}")
        for item_quota in item["quotas"]:
            hours = item_quota["hours"]
            if hours and hours[0] == hours[1]:
                raise ValueError(f"Empty consumption window: {key}")


def revision(item):
    return {k: item[k] for k in ("priceToman", "taxStatus", "taxBasisPoints", "durationDays", "status")} | {
        "quotaMb": sum(quota["mb"] for quota in item["quotas"]),
    }


def change(old, new, now):
    before = revision(old) if old else None
    after = revision(new)
    if before == after:
        return None
    event = "added" if before is None else "changed"
    if after["status"] == "removed":
        event = "removed"
    elif before and before["status"] == "removed":
        event = "restored"
    return {k: new[k] for k in ("id", "name", "operator")} | {
        "type": event, "at": now, "before": before, "after": after,
    }


def apply_rows(catalog, op, rows, now, complete=False):
    old = {p["id"]: p for p in catalog["packages"] if p["operator"] == op}
    seen = set()
    missing = catalog.setdefault("pendingRemovals", {})
    merged = {p["id"]: p for p in catalog["packages"]}
    for new in rows:
        key = new["id"]
        if new["operator"] != op or key in seen:
            raise ValueError("Unexpected operator or duplicate in source snapshot")
        seen.add(key)
        missing.pop(key, None)
        if old.get(key, {}).get("sourceScope") == "reviewed" and new.get("sourceScope") != "reviewed":
            continue
        if event := change(old.get(key), new, now):
            catalog["history"].append(event)
        merged[key] = new
    if complete:
        for key, item in old.items():
            if (key not in seen and item["status"] not in {"removed", "personal"}
                    and item.get("sourceScope") != "reviewed"):
                first_missing = missing.setdefault(key, now)
                later = datetime.fromisoformat(now) - datetime.fromisoformat(first_missing)
                if later.total_seconds() < 6 * 3600:
                    continue
                missing.pop(key)
                new = item | {"status": "removed", "verifiedAt": now}
                catalog["history"].append(change(item, new, now))
                merged[key] = new
    catalog["packages"] = sorted(merged.values(), key=lambda item: item["id"])
    previous = catalog["operators"][op]
    catalog["operators"][op] = previous | {
        "lastAttempt": now, "lastSuccess": now, "status": "ok" if complete else "partial",
    }


def refresh(catalog, operators, now):
    from copy import deepcopy

    with ThreadPoolExecutor(max_workers=len(operators)) as pool:
        tasks = {op: pool.submit(COLLECT[op], now) for op in operators}
        for op, task in tasks.items():
            try:
                rows = task.result()
                if op == "rightel":
                    rows = [item for item in rows if item.get("status") == "active"]
                    if not rows:
                        raise ValueError("Rightel listing has no independently verified offers")
                previous = [p for p in catalog["packages"] if p["operator"] == op
                            and p["status"] != "removed" and p.get("sourceScope") != "reviewed"]
                if not rows or len(rows) < len(previous) * 0.8:
                    raise ValueError("Unexpectedly incomplete catalog; previous data retained")
                candidate = deepcopy(catalog)
                apply_rows(candidate, op, rows, now, complete=op != "rightel")
                validate(candidate)
                catalog = candidate
                print(f"{op}: {len(rows)} public listings checked")
            except Exception as error:
                print(f"{op}: {type(error).__name__}: {error}", file=sys.stderr)
                catalog["operators"][op].update(lastAttempt=now, status="unavailable")
    return catalog


def merge(checked_in, previous):
    def merge_key(catalog, field, key):
        return {value[key]: value for value in catalog[field]}

    by_id = merge_key(previous, "packages", "id")
    for key, local in merge_key(checked_in, "packages", "id").items():
        old = by_id.get(key)
        local_rank = (local.get("sourceScope") == "reviewed", local["verifiedAt"])
        if old is None or local_rank >= (old.get("sourceScope") == "reviewed", old["verifiedAt"]):
            by_id[key] = local
    states = {}
    for op in OPERATORS:
        local = checked_in["operators"][op]
        old = previous["operators"][op]
        state = local if (local["lastAttempt"] or "") >= (old["lastAttempt"] or "") else old
        last_success = max(local["lastSuccess"] or "", old["lastSuccess"] or "")
        states[op] = state | {"lastSuccess": last_success or None}
    events = {(event["id"], event["at"], event["type"]): event
              for catalog in (previous, checked_in) for event in catalog["history"]}
    return checked_in | {
        "packages": sorted(by_id.values(), key=lambda item: item["id"]),
        "history": sorted(events.values(), key=lambda event: (event["at"], event["id"])),
        "operators": states,
        "pendingRemovals": previous.get("pendingRemovals", {}) | checked_in.get("pendingRemovals", {}),
    }


def import_reviewed(catalog, operator, rows, now):
    if not isinstance(rows, list) or not rows or not all(isinstance(item, dict) for item in rows):
        raise ValueError("Input must be a nonempty JSON array of package objects")
    previous = catalog["operators"][operator]
    if operator == "rightel":
        reviewed = rightel.review_rows(rows, catalog["packages"], now)
    else:
        reviewed = [item | {"sourceScope": "reviewed", "verifiedAt": now} for item in rows]
    apply_rows(catalog, operator, reviewed, now)
    if operator == "rightel":
        observed = max(item["verifiedAt"] for item in reviewed)
        last_success = max(observed, previous["lastSuccess"] or "")
        if observed < (previous["lastAttempt"] or ""):
            catalog["operators"][operator] = previous | {"lastSuccess": last_success}
        else:
            catalog["operators"][operator].update(lastAttempt=observed, lastSuccess=last_success)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["validate", "refresh", "import", "restore"])
    parser.add_argument("--catalog", type=Path, default=CATALOG)
    parser.add_argument("--operator", choices=OPERATORS, action="append")
    parser.add_argument("--input", type=Path)
    parser.add_argument("--dry-run", action="store_true", help="Preview a reviewed import without writing it")
    args = parser.parse_args()
    if args.dry_run and args.command != "import":
        parser.error("--dry-run applies only to import")
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    catalog = upgrade(load(args.catalog)) if args.catalog.exists() else empty()
    validate(catalog)
    if args.command == "refresh":
        catalog = refresh(catalog, args.operator or OPERATORS, now)
    elif args.command == "restore":
        if not args.input:
            parser.error("restore needs --input")
        previous = upgrade(load(args.input))
        validate(previous)
        catalog = merge(catalog, previous)
    elif args.command == "import":
        if not args.input or not args.operator or len(args.operator) != 1:
            parser.error("import needs one --operator and an --input JSON array")
        rows = load(args.input)
        history_size = len(catalog["history"])
        import_reviewed(catalog, args.operator[0], rows, now)
    validate(catalog)
    if args.dry_run:
        for event in catalog["history"][history_size:]:
            print(f"{event['type']}: {event['id']}")
        print(f"Previewed {len(rows)} reviewed records. Catalog file unchanged.")
    elif args.command != "validate":
        write(args.catalog, catalog)
    print(f"Validated {len(catalog['packages'])} package records")


if __name__ == "__main__":
    main()
