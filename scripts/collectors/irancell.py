import json
import re

from bs4 import BeautifulSoup

from .common import SOURCES, fetch, package, plain, quota, ussd

URL = SOURCES["irancell"]
AMOUNT = r"([0-9]+(?:\.[0-9]+)?)\s*(MB|GB)"


def amount(number, unit):
    return round(float(number) * (1024 if unit == "GB" else 1))


def collect(now, read=fetch):
    page = BeautifulSoup(read("irancell", URL), "html.parser")
    section = page.select_one('.package-section[packages-type="internet"][packages-id]')
    if not section or not re.fullmatch("[a-f0-9]{24}", section["packages-id"]):
        raise ValueError("Irancell public group missing")
    items = json.loads(read("irancell", "https://irancell.ir/e/products/" + section["packages-id"],
                            Accept="application/json"))
    if not isinstance(items, list) or len(items) < 24:
        raise ValueError("Irancell public list missing or unexpectedly short")
    result = []
    for item in items:
        fields = {entry["key"]: entry for entry in item["specification_contents"]}
        duration = fields["package_type"]["value"]
        match_days = re.fullmatch(r"(\d+)days", duration)
        days = 1 if duration == "daily" else int(match_days[1]) if match_days else None
        sim_types = fields["simcard_type"]["value"].split("-")
        if not set(sim_types) <= {"prepaid", "postpaid"}:
            raise ValueError("Unrecognized Irancell SIM type")
        name = item["name"]["fa"].strip()
        en = plain(item["name"]["en"])
        conditions = []
        groups = [amount(*m) for m in re.findall(AMOUNT, en)]
        hours = [120, 420] if re.search(r"2\s*-\s*7\s*AM", en) else None
        template = item["sub_title"]["en"].strip().lower()
        bonus = len(groups) == 2 and hours and "+" in en
        kind = "combo" if bonus or "Winning Combo" in en or template == "friday" else "timed" if hours else "regular"
        if template == "friday":
            kind = "promo"
            conditions.append("عرضه ویژه جمعه؛ شرایط خرید و تکرار خرید نیازمند تأیید است.")
        if en.startswith("OOB usage"):
            kind = "metered"
            details = BeautifulSoup(item["desc"]["fa"], "html.parser").get_text(" ", strip=True)
            if details:
                conditions.append(details)
            conditions.append("اشتراک تعرفه آزاد؛ هزینه مصرف به مبلغ اشتراک اضافه می‌شود.")
        traffic_flag = fields["traffic"].get("value")
        status = "active"
        if not days or (not groups and kind != "metered") or traffic_flag == "unlimited":
            status = "unverified"
            conditions.append("جزئیات حجم یا اعتبار در داده رسمی نیازمند تطبیق است.")
        if bonus:
            quotas = [quota(groups[0], domestic=500), quota(groups[1], hours)]
        else:
            quotas = [quota(groups[0], hours, 500 if kind == "regular" else 1000)] if groups else []
        vat = item["vat_percentage"]
        result.append(package(
            "irancell", item["id"], name, now, kind=kind, status=status, durationDays=days,
            priceToman=item["price"], taxStatus="excluded", taxBasisPoints=round(vat * 10000),
            simTypes=sim_types, quotas=quotas, conditions=conditions,
            ussd=ussd(fields.get("ussd", {}).get("desc", {}).get("en", "")),
            rules={"repeatable": None if template == "friday" or kind == "metered" else True,
                   "maxPurchases": None, "reservable": False,
                   "overlap": "all" if kind != "metered" and template != "friday" else "unknown",
                   "renewal": "manual", "priority": 0 if kind == "timed" else 10},
        ))
    return result
