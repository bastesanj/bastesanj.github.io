import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from scripts import catalog
from scripts.collectors.common import package, quota

FIRST = "2026-12-10T06:00:00Z"
SECOND = "2026-12-10T12:00:00Z"
THIRD = "2026-12-10T18:00:00Z"


def example(id_, when=FIRST, price=100):
    return package("mci", id_, "بسته آزمون", when, durationDays=30,
                   priceToman=price, taxStatus="included", quotas=[quota(1024)],
                   simTypes=["prepaid"])


def rightel_example(when=FIRST):
    return package("rightel", "fixture", "بسته آزمون", when, durationDays=30,
                   priceToman=100, taxStatus="included", quotas=[quota(1024)],
                   simTypes=["prepaid"])


class CatalogTest(unittest.TestCase):
    def test_failed_collection_retains_rows_and_last_success(self):
        state = catalog.empty()
        catalog.apply_rows(state, "mci", [example("one")], FIRST, complete=True)
        with patch.dict(catalog.COLLECT, {"mci": lambda now: []}):
            result = catalog.refresh(state, ["mci"], SECOND)
        self.assertEqual(result["packages"][0]["status"], "active")
        self.assertEqual(result["operators"]["mci"]["lastSuccess"], FIRST)
        self.assertEqual(result["operators"]["mci"]["lastAttempt"], SECOND)

    def test_authoritative_removal_requires_two_healthy_observations(self):
        state = catalog.empty()
        catalog.apply_rows(state, "mci", [example("one"), example("two")], FIRST, complete=True)
        catalog.apply_rows(state, "mci", [example("one", SECOND, 200)], SECOND, complete=True)
        self.assertEqual(state["packages"][1]["status"], "active")
        catalog.apply_rows(state, "mci", [example("one", THIRD, 200)], THIRD, complete=True)
        self.assertEqual(state["packages"][1]["status"], "removed")
        self.assertEqual([event["type"] for event in state["history"]], ["added", "added", "changed", "removed"])
        catalog.validate(state)

    def test_restore_preserves_newer_catalog_and_reviewed_rows(self):
        main = catalog.empty()
        previous = catalog.empty()
        catalog.apply_rows(main, "mci", [example("one") | {"sourceScope": "reviewed"}], FIRST)
        catalog.apply_rows(previous, "mci", [example("one", SECOND, 300), example("two", SECOND, 300)], SECOND)
        result = catalog.merge(main, previous)
        self.assertEqual(result["packages"][0]["priceToman"], 100)
        self.assertEqual(result["packages"][1]["priceToman"], 300)
        self.assertEqual(result["operators"]["mci"]["lastSuccess"], SECOND)

    def test_schema_rejects_unofficial_source_and_missing_tax(self):
        for patch_values in ({"sourceUrl": "https://unverified.test"}, {"taxStatus": "excluded"}):
            state = catalog.empty()
            catalog.apply_rows(state, "mci", [example("one") | patch_values], FIRST)
            with self.assertRaises(ValueError):
                catalog.validate(state)


    def test_rightel_review_retains_observation_and_newer_source_attempt(self):
        state = catalog.empty()
        state["operators"]["rightel"].update(lastAttempt=SECOND, status="unavailable")
        catalog.import_reviewed(state, "rightel", [rightel_example()], THIRD)
        catalog.validate(state)
        self.assertEqual(state["packages"][0]["verifiedAt"], FIRST)
        self.assertEqual(state["packages"][0]["sourceScope"], "reviewed")
        self.assertEqual(state["operators"]["rightel"]["lastSuccess"], FIRST)
        self.assertEqual(state["operators"]["rightel"]["lastAttempt"], SECOND)
        self.assertEqual(state["operators"]["rightel"]["status"], "unavailable")

    def test_rightel_review_rejects_unverified_incomplete_and_outdated_rows(self):
        state = catalog.empty()
        catalog.import_reviewed(state, "rightel", [rightel_example(SECOND)], THIRD)
        for row in (
            rightel_example(THIRD) | {"status": "unverified"},
            rightel_example(THIRD) | {"taxStatus": "unknown"},
            rightel_example(THIRD) | {"kind": "unlimited"},
            rightel_example(),
        ):
            with self.subTest(row=row), self.assertRaises(ValueError):
                catalog.import_reviewed(state, "rightel", [row], THIRD)
        self.assertEqual(state["packages"][0]["verifiedAt"], SECOND)

    def test_rightel_refresh_keeps_reviewed_rows_and_filters_unverified_listings(self):
        state = catalog.empty()
        catalog.import_reviewed(state, "rightel", [rightel_example()], SECOND)
        candidate = rightel_example(THIRD) | {"status": "unverified", "id": "rightel-unconfirmed"}
        with patch.dict(catalog.COLLECT, {"rightel": lambda now: [candidate]}):
            result = catalog.refresh(state, ["rightel"], THIRD)
        self.assertEqual([item["id"] for item in result["packages"]], ["rightel-fixture"])
        self.assertEqual(result["operators"]["rightel"]["lastSuccess"], FIRST)
        self.assertEqual(result["operators"]["rightel"]["status"], "unavailable")

    def test_rightel_dry_run_does_not_write_catalog(self):
        with tempfile.TemporaryDirectory() as direc:
            destination = Path(direc) / "catalog.json"
            source = Path(direc) / "rightel.json"
            catalog.write(destination, catalog.empty())
            original = destination.read_bytes()
            source.write_text(json.dumps([rightel_example()]), encoding="utf-8")
            command = [sys.executable, "-m", "scripts.catalog", "import", "--operator",
                       "rightel", "--catalog", str(destination), "--input", str(source)]
            preview = subprocess.check_output([*command, "--dry-run"], text=True)
            self.assertIn("added: rightel-fixture", preview)
            self.assertEqual(destination.read_bytes(), original)
            subprocess.run(command, check=True, capture_output=True)
            self.assertEqual(catalog.load(destination)["packages"][0]["verifiedAt"], FIRST)


if __name__ == "__main__":
    unittest.main()
