import json
from urllib.parse import urljoin
import feedparser
from bs4 import BeautifulSoup
from app.engine.normalizer import normalize_url, parse_price


def extract_records(
    body: str,
    content_type: str,
    base_url: str,
    source_type: str,
    extraction_config: dict | None = None,
) -> list[dict]:
    cfg = extraction_config or {}
    stripped = body.lstrip()

    if source_type in ("rss", "atom") or "xml" in content_type or stripped.startswith(("<?xml", "<rss", "<feed")):
        parsed = feedparser.parse(body)
        records = []
        for entry in parsed.entries[:100]:
            link = normalize_url(entry.get("link", base_url)) or base_url
            summary = BeautifulSoup(entry.get("summary", ""), "lxml").get_text(" ", strip=True)[:400]
            records.append(
                {
                    "title": entry.get("title", link),
                    "summary": summary,
                    "url": link,
                    "guid": entry.get("id"),
                    "author": entry.get("author"),
                    "published_at": entry.get("published") or entry.get("updated"),
                    "price_numeric": None,
                    "currency": None,
                    "availability": None,
                    "fields": {"title": entry.get("title", ""), "summary": summary, "url": link},
                }
            )
        return records

    if source_type in ("json", "api") or "application/json" in content_type or stripped.startswith(("{", "[")):
        data = json.loads(body)
        items = data if isinstance(data, list) else data.get("items") or data.get("results") or [data]
        records = []
        for item in items[:100]:
            if not isinstance(item, dict):
                continue
            price_num, currency = parse_price(item.get("price"))
            link = normalize_url(str(item.get("url") or base_url)) or base_url
            records.append(
                {
                    "title": str(item.get("title") or item.get("name") or "JSON Item"),
                    "summary": str(item.get("summary") or item.get("description") or "")[:400],
                    "url": link,
                    "guid": str(item.get("id")) if "id" in item else None,
                    "author": item.get("author"),
                    "published_at": item.get("published_at"),
                    "price_numeric": price_num,
                    "currency": currency,
                    "availability": item.get("availability"),
                    "fields": {k: str(v) for k, v in item.items() if isinstance(v, (str, int, float))},
                }
            )
        return records

    soup = BeautifulSoup(body, "lxml")

    json_ld_meta: dict[str, str] = {}
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            ld = json.loads(script.get_text() or "{}")
            nodes = ld.get("@graph", [ld]) if isinstance(ld, dict) else (ld if isinstance(ld, list) else [])
            for node in nodes:
                if not isinstance(node, dict):
                    continue
                if not json_ld_meta.get("title"):
                    json_ld_meta["title"] = str(node.get("name") or node.get("headline") or "")
                if not json_ld_meta.get("summary") and node.get("description"):
                    json_ld_meta["summary"] = str(node.get("description"))[:400]
                offers = node.get("offers")
                offer = offers[0] if isinstance(offers, list) and offers else (offers if isinstance(offers, dict) else {})
                if not json_ld_meta.get("price") and isinstance(offer, dict) and offer.get("price") is not None:
                    cur = offer.get("priceCurrency", "")
                    json_ld_meta["price"] = f"{cur} {offer['price']}".strip()
                if not json_ld_meta.get("availability") and isinstance(offer, dict) and offer.get("availability"):
                    json_ld_meta["availability"] = str(offer["availability"]).split("/")[-1]
        except Exception:
            continue

    og_title_el = soup.select_one('meta[property="og:title"]')
    og_desc_el = soup.select_one('meta[property="og:description"], meta[name="description"]')
    og_price_el = soup.select_one('meta[property="product:price:amount"], meta[property="og:price:amount"]')

    for tag in soup(["script", "style", "noscript"]):
        tag.decompose()

    fields_cfg = cfg.get("fields", [])
    item_selector = cfg.get("item_selector", "").strip()
    if source_type == "auto" and not item_selector and not fields_cfg:
        for auto_sel in (".product_pod", '[data-component="product"]', "article", ".job-listing", ".posting", "tr.athing", "li.item"):
            if len(soup.select(auto_sel)) >= 3:
                item_selector = auto_sel
                break
    scopes = soup.select(item_selector)[:100] if item_selector else [soup]
    records = []

    for scope in scopes:
        extracted_fields: dict[str, str] = {}
        for rule in fields_cfg:
            sel = rule.get("selector", "")
            attr = rule.get("attribute", "text")
            if not sel:
                continue
            el = scope.select_one(sel)
            if not el:
                extracted_fields[rule["field"]] = ""
                continue
            if attr == "text":
                extracted_fields[rule["field"]] = el.get_text(" ", strip=True)
            elif attr in ("href", "src"):
                extracted_fields[rule["field"]] = normalize_url(urljoin(base_url, el.get(attr, "")))
            else:
                extracted_fields[rule["field"]] = str(el.get(attr, "")).strip()

        title = (
            extracted_fields.get("title")
            or json_ld_meta.get("title")
            or (str(og_title_el.get("content", "")).strip() if og_title_el else "")
            or (scope.find("h1").get_text(" ", strip=True) if scope.find("h1") else base_url)
        )
        raw_price = (
            extracted_fields.get("price")
            or json_ld_meta.get("price")
            or (str(og_price_el.get("content", "")).strip() if og_price_el else "")
        )
        price_num, currency = parse_price(raw_price)
        summary = (
            extracted_fields.get("summary")
            or json_ld_meta.get("summary")
            or (str(og_desc_el.get("content", "")).strip() if og_desc_el else "")
            or scope.get_text(" ", strip=True)[:320]
        )
        records.append(
            {
                "title": title,
                "summary": summary,
                "url": extracted_fields.get("url") or base_url,
                "guid": None,
                "author": extracted_fields.get("author"),
                "published_at": extracted_fields.get("published_at"),
                "price_numeric": price_num,
                "currency": currency,
                "availability": extracted_fields.get("availability") or json_ld_meta.get("availability"),
                "location": extracted_fields.get("location"),
                "fields": extracted_fields,
            }
        )

    return records


def inspect_page_structure(
    body: str,
    content_type: str,
    base_url: str,
    source_type: str,
    extraction_config: dict | None = None,
) -> dict:
    stripped = body.lstrip()
    is_xml = source_type in ("rss", "atom") or "xml" in content_type or stripped.startswith(("<?xml", "<rss", "<feed"))
    is_json = source_type in ("json", "api") or "application/json" in content_type or stripped.startswith(("{", "["))
    preview = extract_records(body, content_type, base_url, source_type, extraction_config)[:15]

    if is_xml:
        return {
            "pageTitle": preview[0]["title"] if preview else base_url,
            "metaDescription": "",
            "detectedType": "atom" if "<feed" in stripped[:300] else "rss",
            "detectedFeeds": [],
            "suggestedItemSelectors": [],
            "detectedPriceCandidates": [],
            "headings": [r["title"] for r in preview[:8]],
            "linksCount": len(preview),
            "tablesCount": 0,
            "previewRecords": preview,
            "warnings": [],
        }

    if is_json:
        return {
            "pageTitle": base_url,
            "metaDescription": "",
            "detectedType": "json",
            "detectedFeeds": [],
            "suggestedItemSelectors": [],
            "detectedPriceCandidates": [],
            "headings": [r["title"] for r in preview[:8]],
            "linksCount": len(preview),
            "tablesCount": 0,
            "previewRecords": preview,
            "warnings": [],
        }

    soup = BeautifulSoup(body, "lxml")
    title_el = soup.find("title")
    page_title = title_el.get_text(" ", strip=True) if title_el else base_url
    meta_desc_el = soup.find("meta", attrs={"name": "description"})
    meta_desc = str(meta_desc_el.get("content", "")).strip() if meta_desc_el else ""

    detected_feeds = []
    for link in soup.select('link[rel="alternate"]')[:6]:
        ltype = str(link.get("type", "")).lower()
        if "rss" in ltype or "atom" in ltype or "xml" in ltype:
            href = urljoin(base_url, str(link.get("href", "")))
            detected_feeds.append(
                {
                    "title": str(link.get("title") or ("Atom Feed" if "atom" in ltype else "RSS Feed")),
                    "url": href,
                    "type": "atom" if "atom" in ltype else "rss",
                }
            )

    suggested_selectors = []
    for sel in ("article", ".product_pod", ".product-card", ".job-card", "li.item", "table tbody tr"):
        found = soup.select(sel)
        if len(found) >= 2:
            suggested_selectors.append(
                {
                    "selector": sel,
                    "count": len(found),
                    "sampleTitle": found[0].get_text(" ", strip=True)[:80],
                }
            )

    price_candidates = []
    for sel in ('[itemprop="price"]', ".price_color", ".price", ".amount"):
        found = soup.select(sel)
        if found:
            txt = found[0].get_text(" ", strip=True)[:50]
            pnum, _cur = parse_price(txt)
            price_candidates.append({"selector": sel, "text": txt, "numeric": pnum})

    headings = [h.get_text(" ", strip=True)[:120] for h in soup.select("h1, h2, h3")[:10] if h.get_text(strip=True)]
    warnings = []
    if len(body.strip()) < 400:
        warnings.append("Response HTML is very small; site may require a public RSS/JSON endpoint or API.")

    return {
        "pageTitle": page_title,
        "metaDescription": meta_desc,
        "detectedType": "html",
        "detectedFeeds": detected_feeds,
        "suggestedItemSelectors": suggested_selectors,
        "detectedPriceCandidates": price_candidates,
        "headings": headings,
        "linksCount": len(soup.select("a")),
        "tablesCount": len(soup.select("table")),
        "previewRecords": preview,
        "warnings": warnings,
    }
