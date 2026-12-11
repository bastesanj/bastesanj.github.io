import json
import re

from .common import SIMS, SOURCES, fetch, package, quota

URL = SOURCES["samantel"]
# The public list https://payment.samantel.ir/package loads before a number is
# entered. Each row carries the VAT-free price the page shows (priceNoTax) and
# the price charged at checkout (price).
API = "https://payment.samantel.ir/api/mediator/samantel/?method=getpackagebyproduct&productId=1"
# Packages the purchase page marks with its «دو برابر» (double internet) badge.
PROMOTION = re.compile(r"OFFER_PROMOTION\s*=\s*\{([^}]*)\}")
# General internet (4), Nazr-e Ab internet (1) and night internet (2). Roaming,
# voice and any other group are left out.
GROUPS = {4: "", 1: "nazr", 2: "night"}
# The package page note: night packages work from 1 to 6 AM.
NIGHT = [60, 360]
# Samantel's USSD guide: *9*3*1*1#, *9*3*1*2# and *9*3*1*3# open the short-,
# mid- and long-term internet menus (the list's ussdTag), *9*3# buys packages.
MENUS = {"1": "*9*3*1*1#", "2": "*9*3*1*2#", "3": "*9*3*1*3#"}
MENU = "*9*3#"
GIFT = re.compile(r"\+\s*(\d+)\s*دقیقه")
DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")
TAX = "قیمت با مالیات ارزش افزوده است؛ سامانتل در فهرست خودش قیمت بدون مالیات را نشان می‌دهد."
MENU_NOTE = {
    True: "کد دستوری فهرست بسته‌های هم‌مدت را باز می‌کند؛ بسته را از همان فهرست انتخاب کن.",
    False: "کد دستوری منوی خرید بسته را باز می‌کند؛ بسته را از همان منو انتخاب کن.",
}
EXTRA = {
    "night": "فقط از ساعت ۱ بامداد تا ۶ صبح مصرف می‌شود.",
    "nazr": "از بسته‌های طرح نذر آب سامانتل برای تأمین آب آشامیدنی دانش‌آموزان سیستان و بلوچستان است.",
}
# Samantel's double-internet page and its purchase page disagree on which
# packages double, and the list keeps the plain volume, so badged packages are
# kept out of plans (promo) instead of being planned or warned about wrongly.
DOUBLED = ("سامانتل در صفحه خرید روی این بسته نشان «دو برابر» گذاشته، ولی در فهرستش همین حجم را ثبت کرده است. "
           "چون حجم نهایی روشن نیست، بسته‌سنج آن را در برنامه خرید حساب نمی‌کند؛ موقع خرید حجم را ببین.")
NAMES = {"": "", "nazr": " نذر آب", "night": " شبانه"}


def promoted(read):
    """IDs the purchase page marks with its double-internet badge. The page is
    on the API's host, so a failed load fails the refresh rather than letting
    badged packages drift back into plans."""
    found = PROMOTION.search(read("samantel", URL))
    return set(re.findall(r'"(\d+)"\s*:\s*true', found[1])) if found else set()


def collect(now, read=fetch):
    data = json.loads(read("samantel", API, query=True))
    result = data.get("result")
    if data.get("errCode") != 0 or not isinstance(result, (list, dict)):
        raise ValueError("Samantel package list unavailable")
    items = result if isinstance(result, list) else [item for item in result.values() if isinstance(item, dict)]
    doubled = promoted(read)
    rows, seen, general = [], set(), 0
    for item in items:
        group = GROUPS.get(item.get("groupId"))
        if group is None:
            continue
        night = group == "night"
        days, total = item.get("expireDay"), item.get("totaldata")
        usable, other = (item.get("nightdata"), item.get("daydata")) if night else (item.get("daydata"), item.get("nightdata"))
        rial, base = item.get("price"), item.get("priceNoTax")
        if (not isinstance(days, int) or not 0 < days <= 400 or not isinstance(total, (int, float)) or total <= 0
                or usable != total or other != 0 or not all(isinstance(value, int) for value in (rial, base))
                or not 0 < base < rial or rial % 10):
            raise ValueError("Samantel package structure changed")
        mb = round(total * 1024)
        size = f"{int(total)}gb" if float(total).is_integer() else f"{mb}mb"
        volume = f"{int(total)} گیگابایت" if float(total).is_integer() else f"{mb} مگابایت"
        key = f"{days}d-{size}" + (f"-{group}" if group else "")
        if key in seen:
            raise ValueError(f"Samantel lists {key} twice")
        seen.add(key)
        general += not group
        code = MENUS.get(str(item.get("ussdTag")), MENU)
        conditions = [TAX, MENU_NOTE[code != MENU]]
        if group:
            conditions.insert(0, EXTRA[group])
        gift = GIFT.search(str(item.get("desc") or ""))
        if gift:
            conditions.insert(1, f"{gift[1].translate(DIGITS)} دقیقه مکالمه درون‌شبکه هم هدیه می‌دهد.")
        badge = str(item.get("OfferID")) in doubled
        if badge:
            conditions.insert(0, DOUBLED)
        rows.append(package(
            "samantel", key, f"{days} روزه {volume}{NAMES[group]}", now,
            kind="promo" if badge else "timed" if night else "regular", durationDays=days, priceToman=rial // 10,
            taxStatus="included", simTypes=list(SIMS), quotas=[quota(mb, list(NIGHT) if night else None)],
            conditions=conditions, buyUrl=URL, ussd=code,
            rules={"repeatable": True, "maxPurchases": None, "reservable": None,
                   "overlap": "unknown", "renewal": "manual", "priority": 10},
        ))
    if general < 12:
        raise ValueError("Samantel public list missing or unexpectedly short")
    return sorted(rows, key=lambda item: item["id"])
