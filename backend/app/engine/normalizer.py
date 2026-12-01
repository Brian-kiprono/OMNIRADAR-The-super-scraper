import hashlib
import re
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

TRACKING_PARAMS = {
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "fbclid",
    "gclid",
    "mc_cid",
    "mc_eid",
    "ref",
}


def normalize_url(raw_url: str) -> str:
    parsed = urlparse(raw_url.strip())
    if parsed.scheme not in ("http", "https"):
        return ""
    clean_query = sorted((k, v) for k, v in parse_qsl(parsed.query) if k.lower() not in TRACKING_PARAMS)
    path = parsed.path.rstrip("/") if parsed.path != "/" else "/"
    return urlunparse(
        (
            parsed.scheme.lower(),
            parsed.netloc.lower(),
            path,
            "",
            urlencode(clean_query),
            "",
        )
    )


def parse_price(raw_value: str | float | int | None) -> tuple[float | None, str | None]:
    if raw_value is None:
        return None, None
    if isinstance(raw_value, (int, float)):
        return float(raw_value), "USD"
    text = str(raw_value).strip()
    if not text:
        return None, None

    currency = "USD"
    if "£" in text or "GBP" in text.upper():
        currency = "GBP"
    elif "€" in text or "EUR" in text.upper():
        currency = "EUR"
    elif "¥" in text or "JPY" in text.upper():
        currency = "JPY"

    match = re.search(r"([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)", text)
    if not match:
        return None, currency
    return float(match.group(1).replace(",", "")), currency


def compute_stable_key(source_id: int, canonical_url: str, title: str, guid: str | None = None) -> str:
    basis = (guid or canonical_url or title.lower()).strip()
    return hashlib.sha256(f"{source_id}::{basis}".encode("utf-8")).hexdigest()


def compute_content_hash(payload: dict) -> str:
    serialized = repr(sorted(payload.items())).encode("utf-8")
    return hashlib.sha256(serialized).hexdigest()
