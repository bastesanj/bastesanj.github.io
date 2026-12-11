import re

from bs4 import BeautifulSoup

from .common import SIMS, SOURCES, fetch, package, plain, quota, ussd

URL = SOURCES["mci"]
DURATIONS = {
    "one-day": 1, "three-days": 3, "seven-days": 7, "fifteen-days": 15,
    "thirty-days": 30, "unlimited-monthly": 30, "three-months": 90,
    "four-months": 120, "six-months": 180, "one-year": 365,
}


def collect(now, read=fetch):
    page = BeautifulSoup(read("mci", URL), "html.parser")
    result = []
    for row in page.select("li.package-list-item[data-duration][data-price]"):
        tag = row["data-package-type"]
        days = DURATIONS[row["data-duration"]]
        name_node = row.select_one(".package-volume-info .td-inner-wrapper")
        fair = name_node.select_one(".fair-use-policy")
        fair_text = fair.extract().get_text(" ", strip=True) if fair else ""
        name = name_node.get_text(" ", strip=True)
        code_node = row.select_one(".ussd-code-widget")
        code = ussd(code_node.get_text(strip=True)) if code_node else None
        button = row.select_one("[data-package-code]")
        key = button["data-package-code"] if button else None
        special = tag == "new-sub"
        mb = int(row["data-volume"])
        conditions = []
        hours = None
        domestic = 500
        cap = None
        if tag == "unlimited":
            # The customer-facing fair-use label conflicts with the HTML filter attribute.
            limit = re.search(r"بالای\s+(\d+)\s+گیگابایت", plain(fair_text))
            window = re.search(r"(\d+)\s+بامداد\s+تا\s+(\d+)\s+صبح", plain(name))
            if not limit or not window or not code:
                raise ValueError("Unrecognized MCI fair-use limits")
            start, end = map(int, window.groups())
            hours = [start * 60, end * 60]
            mb = int(limit[1]) * 1024
            cap = {"mb": mb, "after": "throttle", "speedKbps": None}
            domestic = 1000
            key = key or "night-unlimited-" + code.strip("*#").replace("*", "-")
            conditions = ["پس از سقف مصرف منصفانه سرعت کاهش می‌یابد و سرعت بعد از سقف مشخص نیست."]
        if tag not in {"short-time", "monthly", "new-sub", "long-time", "unlimited"} or not key:
            raise ValueError("Unexpected MCI classification")
        if row["data-simcard"] != "postpaid-prepaid":
            raise ValueError("Unexpected MCI SIM type")
        if not cap:
            display = plain(name).split()
            amount = float(display[0])
            mb = int(amount * 1024) if display[1] == "گیگابایت" else int(amount)
        result.append(package(
            "mci", key, name, now, kind="unlimited" if cap else "promo" if special else "regular",
            durationDays=days, priceToman=int(row["data-price"]), taxStatus="excluded",
            taxBasisPoints=1000, simTypes=SIMS, quotas=[quota(mb, hours, domestic)],
            fairUse=cap, ussd=code, conditions=conditions + (["ویژه خطوطی که حداکثر ۳۰ روز از فعال‌سازی آن‌ها گذشته باشد."] if special else []),
            rules={"repeatable": None if special else True, "maxPurchases": None,
                   "reservable": False if cap or days < 30 else True,
                   # Official rules: regular packages run side by side; only one
                   # night-unlimited package can be active at a time.
                   "overlap": "regular" if cap else "all",
                   "renewal": "auto" if tag == "monthly" else "manual",
                   "priority": 0 if cap else 10},
        ))
    if len(result) < 20:
        raise ValueError("MCI public list missing or unexpectedly short")
    return result
