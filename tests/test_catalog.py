import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from scripts import catalog
from scripts.collectors import aptel, samantel, shatel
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


def shatel_card(title, includes, price, code, dial="*1*2*1*6*1#"):
    return f"""<div class="lte-pack-new"><div class="lte2-title">{title}</div>
<div class="lte2-includes"><span>{includes}</span></div>
<div class="lte2-price"><a href="https://shop.shatelmobile.ir/Product/{code}">{price} تومان</a></div>
<div class="lte2-buy"><a href="https://shop.shatelmobile.ir/Product/{code}">خرید</a></div>
<a href="tel:{dial}"><span>{dial}”</span></a>
<div class="filter-range-info hidden"><span class="price">{price.translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹", "0123456789")).replace("،", "")}</span>
<span class="prepaid">prepaid</span></div></div>"""


def shatel_page(extra=()):
    cards = [shatel_card("بسته ۳۰ روزه", f"{n} گیگابایت", f"{n}۰،۰۰۰", f"FD_M_{n}G_NNT", f"*1*2*1*6*{n}#")
             for n in range(1, 40)]
    return "<html><body>" + "".join(cards + list(extra)) + "</body></html>"


def aptel_item(name, volume, days, rial, billing="0", kind=1, code="*99*3*3*1#", **extra):
    return {"packageName": name, "internetDescription": volume, "packageInitialDeltaDays": str(days),
            "packagePrice": rial, "packageBillingType": billing, "packageType": kind, "ussd": code,
            "specialPackageType": 0, "isGift": False, "urlcraCode": "https://etebar-basteh.cra.ir/?OperatorId=89",
            "voiceCallInDoorDescription": None, "voiceCallOutDoorDescription": None,
            "smsDescription": None, "smsCount": None} | extra


def aptel_api(extra=(), rate="10"):
    items = [aptel_item(f"{n} گیگ 30 روزه", f"{n} گیگابایت", 30, n * 100000, billing)
             for n in range(1, 21) for billing in ("0", "1")]
    responses = {
        aptel.TAX: {"ok": True, "result": rate},
        aptel.API: {"ok": True, "result": {"items": items + list(extra)}},
    }
    return lambda op, url, **kwargs: json.dumps(responses[url], ensure_ascii=False)


def samantel_item(offer, group, days, gb, rial, tag="2", night=False, **extra):
    return {"OfferID": str(offer), "groupId": group, "expireDay": days, "totaldata": gb,
            "daydata": 0 if night else gb, "nightdata": gb if night else 0, "price": rial,
            "priceNoTax": rial * 10 // 11, "ussdTag": tag, "desc": ""} | extra


def samantel_api(extra=(), count=12, page='var OFFER_PROMOTION = {\n  "385": true,\n};', err=0, as_list=False):
    items = [samantel_item(300 + n, 4, 60, n, n * 110000) for n in range(1, count + 1)] + list(extra)
    result = items if as_list else {str(index): item for index, item in enumerate(items)}

    def read(op, url, **kwargs):
        if url == samantel.URL:
            if page is None:
                raise OSError("page unreachable")
            return page
        return json.dumps({samantel.API: {"errCode": err, "result": result}}[url], ensure_ascii=False)
    return read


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

    def test_older_snapshots_gain_new_operators_before_validation(self):
        state = catalog.empty()
        del state["operators"]["shatel"]
        upgraded = catalog.upgrade(state)
        self.assertEqual(upgraded["operators"]["shatel"]["status"], "pending")
        catalog.validate(upgraded)

    def test_shatel_collector_reads_cards_and_skips_unmodelled_offers(self):
        extra = [
            shatel_card("بسته ۹۰ روزه", "۶ گیگابایت (ماهانه ۲ گیگابایت) + ۳۰۰ دقیقه مکالمه", "۱۰۴،۱۰۰", "FD_3M_6G_Combo"),
            shatel_card("بسته ۲ ساعته", "۴ گیگابایت", "۳۲،۱۰۰", "FD_2H_4G"),
            shatel_card("بسته ۳۰ روزه", "۱۰۰ دقیقه مکالمه شاتل موبایلی", "۴۱،۸۰۰", "FD_M_100ON"),
            shatel_card("بسته ۳۰ روزه", "۱۰ گیگابایت همراه + ۳۰ گیگابایت ثابت", "۳۰۹،۰۰۰", "FD_M_10G_DSL", "*1*2*1*6*1#"),
            shatel_card("بسته ۳ِِ۶۵ روزه", "۱۵۰ گیگابایت", "۲،۳۲۴،۰۰۰", "FD_1Y_150G"),
        ]
        rows = shatel.collect(FIRST, read=lambda op, url: shatel_page(extra))
        self.assertEqual(len(rows), 40)
        combo = next(row for row in rows if row["id"] == "shatel-fd-m-10g-dsl")
        self.assertEqual((combo["kind"], combo["quotas"][0]["mb"], combo["priceToman"]), ("combo", 10240, 309000))
        self.assertIn("ثابت", " ".join(combo["conditions"]))
        # A USSD code printed on two cards is dropped from both.
        self.assertIsNone(combo["ussd"])
        self.assertIsNone(next(row for row in rows if row["id"] == "shatel-fd-m-1g-nnt")["ussd"])
        self.assertEqual(next(row for row in rows if row["id"] == "shatel-fd-m-2g-nnt")["ussd"], "*1*2*1*6*2#")
        state = catalog.empty()
        catalog.apply_rows(state, "shatel", rows, FIRST, complete=True)
        catalog.validate(state)

    def test_shatel_collector_rejects_short_or_inconsistent_pages(self):
        with self.assertRaises(ValueError):
            shatel.collect(FIRST, read=lambda op, url: "<html></html>")
        broken = shatel_page().replace('<span class="price">10000</span>', '<span class="price">99</span>')
        with self.assertRaises(ValueError):
            shatel.collect(FIRST, read=lambda op, url: broken)


    def test_aptel_collector_merges_sim_twins_and_reads_combos(self):
        extra = [
            aptel_item("10 گیگ 30 روزه", "10 گیگابایت", 30, 1100000, kind=2, code="*99*3*4*5#",
                       voiceCallInDoorDescription="200 دقیقه", voiceCallOutDoorDescription="200 دقیقه",
                       smsDescription="200 عدد", smsCount=200),
            aptel_item("500 مگ 3 روزه", "500 مگابایت", 3, 110000, code="*99*3*2*3#"),
            aptel_item("1 گیگ 7 روزه", "1 گیگابایت", 7, 210000, code="*99*3*2*3#"),
            aptel_item("1 گیگ 7 روزه", "1 گیگابایت", 7, 230000, billing="1", code="*99*3*2*3#"),
            aptel_item("رومینگ ترکیه", "5 گیگابایت", 7, 5000000, kind=12, specialPackageType=1),
        ]
        rows = aptel.collect(FIRST, read=aptel_api(extra))
        ids = [row["id"] for row in rows]
        self.assertEqual(len(rows), 24)
        self.assertNotIn("roaming", " ".join(row["name"] for row in rows))
        regular = next(row for row in rows if row["id"] == "aptel-30d-20gb")
        self.assertEqual((regular["priceToman"], regular["simTypes"], regular["taxBasisPoints"]),
                         (200000, ["prepaid", "postpaid"], 1000))
        self.assertEqual(regular["ussd"], "*99*3*3*1#")
        combo = next(row for row in rows if row["id"] == "aptel-30d-10gb-combo")
        self.assertEqual((combo["kind"], combo["quotas"][0]["mb"], combo["priceToman"]), ("combo", 10240, 110000))
        self.assertIn("200 دقیقه مکالمه", combo["name"])
        # A code shared by two durations is replaced by the general purchase menu.
        self.assertEqual(next(row for row in rows if row["id"] == "aptel-3d-500mb")["ussd"], "*99#")
        # Twins priced differently become one record per SIM type.
        self.assertIn("aptel-7d-1gb-prepaid", ids)
        self.assertEqual(next(row for row in rows if row["id"] == "aptel-7d-1gb-postpaid")["priceToman"], 23000)
        state = catalog.empty()
        catalog.apply_rows(state, "aptel", rows, FIRST, complete=True)
        catalog.validate(state)

    def test_aptel_collector_rejects_missing_tax_or_short_lists(self):
        with self.assertRaises(ValueError):
            aptel.collect(FIRST, read=aptel_api(rate=""))
        short = aptel_api()
        with self.assertRaises(ValueError):
            aptel.collect(FIRST, read=lambda op, url, **kwargs: short(op, url) if url == aptel.TAX
                          else json.dumps({"result": {"items": []}}))

    def test_official_urls_accept_queries_only_when_asked(self):
        from scripts.collectors.common import official_url
        self.assertFalse(official_url("aptel", aptel.API))
        self.assertTrue(official_url("aptel", aptel.API, query=True))
        self.assertFalse(official_url("aptel", "https://aptel.ir.example.com/api?x=1", query=True))

    def test_samantel_collector_reads_groups_promotions_and_tax(self):
        extra = [
            samantel_item(385, 4, 30, 8, 1298000),
            samantel_item(851, 1, 30, 14, 1738000),
            samantel_item(878, 2, 30, 14, 1001000, tag="11", night=True,
                          desc="شبانه 14گیگ 30روز+200دقیقه مکالمه درون شبکه(هدیه)"),
            samantel_item(1077, 10, 7, 0.3, 990000, tag="10"),
            samantel_item(1065, 12, 30, 0, 132000, tag="5"),
            samantel_item(350, 4, 1, 1, 105600, tag="1"),
        ]
        for as_list in (False, True):
            rows = {row["id"]: row for row in samantel.collect(FIRST, samantel_api(extra, as_list=as_list))}
            self.assertEqual(len(rows), 16)
            doubled = rows["samantel-30d-8gb"]
            self.assertEqual((doubled["priceToman"], doubled["taxStatus"], doubled["ussd"]), (129800, "included", "*9*3*1*2#"))
            self.assertEqual((doubled["kind"], doubled["conditions"][0]), ("promo", samantel.DOUBLED))
            self.assertEqual(doubled["simTypes"], ["prepaid", "postpaid"])
            nazr = rows["samantel-30d-14gb-nazr"]
            self.assertEqual((nazr["name"], nazr["kind"], nazr["conditions"][0]),
                             ("30 روزه 14 گیگابایت نذر آب", "regular", samantel.EXTRA["nazr"]))
            night = rows["samantel-30d-14gb-night"]
            self.assertEqual((night["kind"], night["quotas"][0]["hours"], night["ussd"]), ("timed", [60, 360], "*9*3#"))
            self.assertIn("۲۰۰ دقیقه مکالمه درون‌شبکه هم هدیه می‌دهد.", night["conditions"])
            self.assertEqual(night["conditions"][-1], samantel.MENU_NOTE[False])
            self.assertEqual(rows["samantel-1d-1gb"]["ussd"], "*9*3*1*1#")
        state = catalog.empty()
        catalog.apply_rows(state, "samantel", list(rows.values()), FIRST, complete=True)
        catalog.validate(state)

    def test_samantel_badges_follow_the_purchase_page(self):
        rows = samantel.collect(FIRST, samantel_api([samantel_item(385, 4, 30, 8, 1298000)], page="<html></html>"))
        row = next(row for row in rows if row["id"] == "samantel-30d-8gb")
        self.assertEqual(row["kind"], "regular")
        self.assertNotIn(samantel.DOUBLED, row["conditions"])
        with self.assertRaises(OSError):
            samantel.collect(FIRST, samantel_api(page=None))

    def test_samantel_collector_rejects_changed_or_short_lists(self):
        broken = (
            samantel_api(err=1),
            samantel_api(count=11),
            samantel_api([samantel_item(999, 4, 30, 5, 550000, nightdata=2)]),
            samantel_api([samantel_item(998, 4, 30, 5, 550000, priceNoTax=550000)]),
            samantel_api([samantel_item(997, 4, 30, 5, 550000), samantel_item(996, 4, 30, 5, 660000)]),
        )
        for read in broken:
            with self.assertRaises(ValueError):
                samantel.collect(FIRST, read)


if __name__ == "__main__":
    unittest.main()
