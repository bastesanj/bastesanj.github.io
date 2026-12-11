import re
from collections import Counter

from bs4 import BeautifulSoup

from .common import SOURCES, fetch, package, plain, quota, ussd

URL = SOURCES["shatel"]
# The first item of a card is its mobile internet volume, optionally marked as
# mobile ("همراه") when the card also carries fixed-line volume.
VOLUME = re.compile(r"(\d+(?:\.\d+)?)\s*(گیگابایت|مگابایت)(\s+همراه)?")
NOTES = [
    "قیمت‌های اعلام‌شده بدون مالیات ارزش افزوده است و هنگام خرید ۱۰٪ به آن اضافه می‌شود.",
    "کد دستوری فقط از سیم‌کارت شاتل موبایل کار می‌کند؛ از خطوط دیگر کد #724* را بگیر.",
]


def card_text(card, selector):
    node = card.select_one(selector)
    return plain(node.get_text(" ", strip=True)) if node else ""


def collect(now, read=fetch):
    page = BeautifulSoup(read("shatel", URL), "html.parser")
    rows = []
    for card in page.select("div.lte-pack-new"):
        title = card_text(card, ".lte2-title")
        includes = card_text(card, ".lte2-includes")
        days = re.fullmatch(r"بسته (\d+) روزه", title)
        parts = [part.strip() for part in includes.split("+")]
        volume = VOLUME.fullmatch(parts[0])
        # Hourly packs, voice-only packs and monthly allotments do not fit the
        # day-based volume model, so they are left out rather than guessed.
        if not days or not volume or "ماهانه" in includes:
            continue
        price = int(re.sub(r"\D", "", card_text(card, ".lte2-price")) or 0)
        hidden = card_text(card, ".filter-range-info .price")
        if not price or (hidden and int(re.sub(r"\D", "", hidden) or 0) != price):
            raise ValueError("Shatel price markup changed")
        link = card.select_one(".lte2-buy a[href]") or card.select_one(".lte2-price a[href]")
        code = re.sub(r"[^a-z0-9-]", "", link["href"].rstrip("/").rsplit("/", 1)[-1].lower().replace("_", "-")) if link else ""
        amount = float(volume[1])
        mb = round(amount * 1024) if volume[2] == "گیگابایت" else round(amount)
        extras = parts[1:]
        conditions = list(NOTES)
        if extras:
            conditions.insert(0, "شامل " + " + ".join(extras) + " هم هست.")
        if any("ثابت" in part for part in extras):
            conditions.insert(1, "حجم اینترنت ثابت فقط روی سرویس اینترنت ثابت شاتل قابل استفاده است.")
        info = card.select_one(".filter-range-info")
        sims = [sim for sim in ("prepaid", "postpaid") if info and info.select_one("." + sim)] or ["prepaid"]
        dial = card.select_one('a[href^="tel:"] span')
        found = re.search(r"\*[0-9*]+#", plain(dial.get_text(" ", strip=True))) if dial else None
        rows.append(package(
            "shatel", code or f"d{days[1]}-{mb}mb", f"{days[1]} روزه {includes}", now,
            kind="combo" if extras or volume[3] else "regular", durationDays=int(days[1]),
            priceToman=price, taxStatus="excluded", taxBasisPoints=1000, simTypes=sims,
            quotas=[quota(mb)], conditions=conditions,
            buyUrl=link["href"] if link else URL, ussd=ussd(found[0]) if found else None,
            rules={"repeatable": True, "maxPurchases": None, "reservable": None,
                   "overlap": "all", "renewal": "unknown", "priority": 10},
        ))
    # A code printed on two different cards cannot be trusted for either one.
    repeated = Counter(item["ussd"] for item in rows if item["ussd"])
    for item in rows:
        if item["ussd"] and repeated[item["ussd"]] > 1:
            item["ussd"] = None
    if len({item["id"] for item in rows}) != len(rows):
        raise ValueError("Shatel product codes are not unique")
    if len(rows) < 40:
        raise ValueError("Shatel public list missing or unexpectedly short")
    return rows
