import re
from datetime import datetime

from bs4 import BeautifulSoup

from .common import SOURCES, fetch, package, plain, quota

URL = SOURCES["rightel"]


def collect(now, read=fetch):
    page = BeautifulSoup(read("rightel", URL), "html.parser")
    result = []
    for table in page.select("table"):
        headers = [plain(node.get_text(" ", strip=True)) for node in table.select("thead th")]
        expected = ("شناسه بسته", "نام بسته", "حجم", "اعتبار (روز)", "قیمت (تومان)", "نوع سیم کارت")
        if not all(label in headers for label in expected):
            continue
        for row in table.select("tbody tr"):
            values = [plain(node.get_text(" ", strip=True)) for node in row.find_all("td", recursive=False)]
            entry = dict(zip(headers, values, strict=True))
            name = entry["نام بسته"]
            volume = re.fullmatch(r"(\d+(?:\.\d+)?)\s+(گیگابایت|مگابایت)", entry["حجم"])
            sim = [type_ for label, type_ in (("دائمی", "postpaid"), ("اعتباری", "prepaid"))
                   if label in entry["نوع سیم کارت"]]
            if not volume or not sim or not re.fullmatch(r"[a-zA-Z0-9-]+", entry["شناسه بسته"]):
                raise ValueError("Unrecognized Rightel package format")
            result.append(package(
                "rightel", entry["شناسه بسته"].lower(), name, now, status="unverified",
                durationDays=int(entry["اعتبار (روز)"]), simTypes=sim,
                priceToman=int(entry["قیمت (تومان)"].replace(",", "")),
                quotas=[quota(round(float(volume[1]) * (1024 if volume[2] == "گیگابایت" else 1)))],
                conditions=["مالیات و شرایط خرید و زمان مصرف نیازمند تأیید از رایتل است."],
            ))
    if not result:
        if "مسدود" in page.get_text():
            raise ValueError("Rightel public source blocked access")
        raise ValueError("Rightel public catalog unavailable or format unverified")
    # An observed listing alone is not proof of a complete catalog.
    return result


def review_rows(rows, existing, now):
    """Normalize the observation date without replacing it with the import date."""
    current = {item["id"]: item for item in existing if item["operator"] == "rightel"}
    review_time = datetime.fromisoformat(now)
    reviewed = []
    for item in rows:
        if not isinstance(item, dict) or item.get("operator") != "rightel":
            raise ValueError("Every reviewed record must be a Rightel package")
        key = item.get("id")
        if not isinstance(key, str):
            raise ValueError("Every reviewed Rightel record needs an ID")
        observed = item.get("verifiedAt")
        if not isinstance(observed, str) or not observed.endswith("Z"):
            raise ValueError(f"{key}: supply the official observation time in UTC")
        try:
            check_time = datetime.fromisoformat(observed)
        except ValueError as error:
            raise ValueError(f"{key}: invalid official observation date") from error
        if check_time > review_time:
            raise ValueError(f"{key}: observation is newer than the import time")
        old = current.get(key)
        if old and check_time < datetime.fromisoformat(old["verifiedAt"]):
            raise ValueError(f"{key}: observation is older than the existing record")
        status = item.get("status")
        if status == "removed" and old is None:
            raise ValueError(f"{key}: only an existing package can be removed")
        if status not in ("active", "removed") or item.get("kind") == "personal":
            raise ValueError(f"{key}: expected an officially verified public offer or withdrawal")
        if status == "active":
            if (item.get("priceToman") is None or item.get("taxStatus") not in ("included", "excluded")
                    or item.get("durationDays") is None or not item.get("simTypes")
                    or (item.get("kind") != "metered" and not item.get("quotas"))):
                raise ValueError(f"{key}: public price, taxes, duration, SIM eligibility and quota must be documented")
            if item.get("kind") == "unlimited" and not item.get("fairUse"):
                raise ValueError(f"{key}: an unlimited package needs its documented fair-use policy")
        reviewed.append(item | {
            "sourceScope": "reviewed",
            "verifiedAt": check_time.isoformat(timespec="seconds").replace("+00:00", "Z"),
        })
    return reviewed
