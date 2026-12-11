import json
import re

from .common import SOURCES, fetch, package, plain, quota, ussd

URL = SOURCES["aptel"]
# The public package list behind https://www.aptel.ir/packages and the VAT
# rate its purchase dialog adds to every listed price.
API = "https://www.aptel.ir/api/ep/query?scope=public"
TAX = "https://www.aptel.ir/api/base/tax"
VOLUME = re.compile(r"(\d+(?:\.\d+)?)\s*(گیگابایت|مگابایت)")
COUNT = re.compile(r"\d+")
SIMS = {"0": "prepaid", "1": "postpaid"}
# 1 is internet and 2 internet with calls and SMS; roaming (12) and other
# groups are left out.
KINDS = {1: "regular", 2: "combo"}
# Aptel's FAQ names *99# as the purchase menu for every package.
MENU = "*99#"
NOTES = [
    "قیمت سایت آپتل بدون مالیات ارزش افزوده است و هنگام خرید ۱۰٪ به آن اضافه می‌شود.",
    "کد دستوری فهرست بسته‌ها را باز می‌کند؛ بسته را از همان فهرست انتخاب کن.",
]


def number(text):
    found = COUNT.search(plain(str(text or "")))
    return int(found[0]) if found else 0


def collect(now, read=fetch):
    rate = plain(str(json.loads(read("aptel", TAX)).get("result", "")))
    if not re.fullmatch(r"\d{1,2}", rate) or not 0 < int(rate) <= 20:
        raise ValueError("Aptel tax rate missing or unexpected")
    items = json.loads(read("aptel", API, query=True))["result"]["items"]
    groups = {}
    for item in items:
        kind = KINDS.get(item.get("packageType"))
        sim = SIMS.get(str(item.get("packageBillingType")))
        if not kind or not sim or item.get("specialPackageType") or item.get("isGift"):
            continue
        volume = VOLUME.fullmatch(plain(item.get("internetDescription") or ""))
        days = number(item.get("packageInitialDeltaDays"))
        rial = item.get("packagePrice")
        if not volume or not 0 < days <= 400 or not isinstance(rial, int) or rial <= 0 or rial % 10:
            raise ValueError("Aptel package structure changed")
        amount = float(volume[1])
        gigabytes = volume[2] == "گیگابایت"
        mb = round(amount * 1024) if gigabytes else round(amount)
        size = f"{int(amount)}gb" if gigabytes and amount.is_integer() else f"{mb}mb"
        key = f"{days}d-{size}" + ("-combo" if kind == "combo" else "")
        group = groups.setdefault(key, {"sims": {}, "codes": set(), "item": item, "kind": kind,
                                        "days": days, "mb": mb, "volume": volume[0]})
        if group["sims"].setdefault(sim, rial) != rial:
            raise ValueError(f"Aptel lists two prices for {key}")
        group["codes"].add(ussd(item.get("ussd") or ""))
    # Codes open a duration group's menu; one printed for different durations
    # cannot be trusted for either of them.
    durations = {}
    for group in groups.values():
        for code in group["codes"] - {None}:
            durations.setdefault(code, set()).add((group["kind"], group["days"]))
    rows = []
    for key, group in groups.items():
        item, kind = group["item"], group["kind"]
        name = f"{group['days']} روزه {group['volume']}"
        conditions = list(NOTES)
        if kind == "combo":
            minutes = max(number(item.get("voiceCallInDoorDescription")), number(item.get("voiceCallOutDoorDescription")))
            messages = number(item.get("smsCount")) or number(item.get("smsDescription"))
            extras = ([f"{minutes} دقیقه مکالمه آپتلی و غیرآپتلی"] if minutes else []) + ([f"{messages} پیامک"] if messages else [])
            if extras:
                name += " + " + " + ".join(extras)
                conditions.insert(0, "شامل " + " و ".join(extras) + " هم هست.")
        codes = [code for code in group["codes"] - {None} if len(durations[code]) == 1]
        # Prepaid and postpaid twins normally share one price and one record.
        sims = [sim for sim in ("prepaid", "postpaid") if sim in group["sims"]]
        split = len({group["sims"][sim] for sim in sims}) > 1
        for sim_types in ([[sim] for sim in sims] if split else [sims]):
            rows.append(package(
                "aptel", key + (f"-{sim_types[0]}" if split else ""), name, now,
                kind=kind, durationDays=group["days"], priceToman=group["sims"][sim_types[0]] // 10,
                taxStatus="excluded", taxBasisPoints=int(rate) * 100, simTypes=sim_types,
                quotas=[quota(group["mb"])], conditions=conditions, buyUrl=URL,
                ussd=codes[0] if len(codes) == 1 else MENU,
                rules={"repeatable": True, "maxPurchases": None, "reservable": None,
                       "overlap": "unknown", "renewal": "manual", "priority": 10},
            ))
    if sum(item["kind"] == "regular" for item in rows) < 20:
        raise ValueError("Aptel public list missing or unexpectedly short")
    return sorted(rows, key=lambda item: item["id"])
