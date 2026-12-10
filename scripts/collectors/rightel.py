import re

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
