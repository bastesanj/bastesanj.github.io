import unittest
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


if __name__ == "__main__":
    unittest.main()
