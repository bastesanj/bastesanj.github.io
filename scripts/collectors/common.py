import re
import ssl

import truststore
from urllib.parse import urlparse
from urllib.request import HTTPSHandler, HTTPRedirectHandler, Request, build_opener

OPERATORS = ("mci", "irancell", "rightel", "shatel", "aptel", "samantel")
SOURCES = {
    "mci": "https://mci.ir/internet-plans",
    "irancell": "https://irancell.ir/o/1001/mobile-internet-packages",
    "rightel": "https://package.rightel.ir/packagesList",
    "shatel": "https://shatelmobile.ir/plans-tariffs/internet-packages/",
    "aptel": "https://www.aptel.ir/packages",
    "samantel": "https://payment.samantel.ir/package",
}
DOMAINS = {"mci": "mci.ir", "irancell": "irancell.ir", "rightel": "rightel.ir", "shatel": "shatelmobile.ir",
           "aptel": "aptel.ir", "samantel": "samantel.ir"}
SIMS = ["prepaid", "postpaid"]
NUMBERS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩٫٬،ييك", "01234567890123456789.,,ییک")


def official_url(operator, url, query=False):
    """True for an https URL on the operator's own domain. Query strings are
    only accepted where a collector asks for them (an operator API)."""
    parsed = urlparse(url)
    domain = DOMAINS[operator]
    return (parsed.scheme == "https" and not parsed.username and not parsed.password
            and (query or not parsed.query) and not parsed.fragment
            and (parsed.hostname == domain or (parsed.hostname or "").endswith("." + domain)))


def fetch(operator, url, query=False, **headers):
    class OfficialRedirect(HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, response_headers, newurl):
            if not official_url(operator, newurl, query):
                raise ValueError("Unexpected source redirect")
            return super().redirect_request(req, fp, code, msg, response_headers, newurl)

    if not official_url(operator, url, query):
        raise ValueError("Unexpected source URL")
    request = Request(url, headers={
        "User-Agent": "BasteSanj/1.0 (+https://bastesanj.github.io/about/)",
        "Accept-Language": "fa", **headers,
    })
    context = truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    with build_opener(OfficialRedirect(), HTTPSHandler(context=context)).open(request, timeout=20) as response:
        body = response.read(5_000_001)
    if len(body) > 5_000_000:
        raise ValueError("Source exceeded response limit")
    return body.decode("utf-8-sig")


def plain(text):
    return " ".join(text.translate(NUMBERS).split())


def ussd(value):
    value = plain(value)
    return value if re.fullmatch(r"\*[0-9*]+#", value) else None


def quota(mb, hours=None, domestic=1000):
    return {"mb": mb, "hours": hours, "traffic": "any", "domesticPermille": domestic}


def package(operator, id_, name, now, **fields):
    source = SOURCES[operator]
    result = {
        "id": f"{operator}-{id_}", "name": name.strip(), "operator": operator,
        "kind": "regular", "status": "active", "durationDays": None,
        "priceToman": None, "taxStatus": "unknown", "taxBasisPoints": None,
        "simTypes": [], "quotas": [], "fairUse": None,
        "rules": {"repeatable": None, "maxPurchases": None, "reservable": None,
                  "renewal": "unknown", "overlap": "unknown", "priority": 10},
        "conditions": [], "sourceUrl": source, "buyUrl": source, "ussd": None,
        "verifiedAt": now,
    }
    result.update(fields)
    return result
