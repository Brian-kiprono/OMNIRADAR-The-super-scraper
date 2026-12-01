from app.engine.extractor import extract_records, inspect_page_structure
from app.engine.normalizer import compute_content_hash, compute_stable_key, normalize_url, parse_price
from app.security.ssrf import is_restricted_ip, validate_url_syntax


def test_ssrf_blocks_private_and_metadata_hosts():
    assert validate_url_syntax("http://127.0.0.1:8000").valid is False
    assert validate_url_syntax("http://localhost/admin").valid is False
    assert validate_url_syntax("http://169.254.169.254/latest/meta-data").valid is False
    assert validate_url_syntax("file:///etc/passwd").valid is False
    assert is_restricted_ip("10.0.0.1") is True
    assert is_restricted_ip("192.168.1.10") is True
    assert is_restricted_ip("8.8.8.8") is False


def test_normalization_and_dedup_keys():
    u1 = normalize_url("https://Example.COM/product/?utm_source=x&id=42")
    u2 = normalize_url("https://example.com/product?id=42")
    assert u1 == u2

    k1 = compute_stable_key(1, u1, "Widget")
    k2 = compute_stable_key(1, u2, "Widget")
    assert k1 == k2

    h1 = compute_content_hash({"title": "Widget", "price": 49.99})
    h2 = compute_content_hash({"price": 49.99, "title": "Widget"})
    assert h1 == h2


def test_price_parsing_and_html_extraction():
    price, currency = parse_price("$1,299.50")
    assert price == 1299.50
    assert currency == "USD"

    html = """
    <html><body>
      <div class="product_main">
        <h1>Telemetry Sensor Pro</h1>
        <p class="price_color">$399.00</p>
        <p class="instock">In stock</p>
      </div>
    </body></html>
    """
    cfg = {
        "fields": [
            {"field": "title", "selector": ".product_main h1", "attribute": "text"},
            {"field": "price", "selector": ".price_color", "attribute": "text"},
            {"field": "availability", "selector": ".instock", "attribute": "text"},
        ]
    }
    records = extract_records(html, "text/html", "https://example.com/sensor", "html", cfg)
    assert len(records) == 1
    assert records[0]["title"] == "Telemetry Sensor Pro"
    assert records[0]["price_numeric"] == 399.0
    assert records[0]["availability"] == "In stock"

    inspected = inspect_page_structure(html, "text/html", "https://example.com/sensor", "html", cfg)
    assert inspected["detectedType"] == "html"
    assert len(inspected["detectedPriceCandidates"]) >= 1


def test_csv_formula_neutralization_and_ai_runtime():
    from app.engine.ai import resolve_ai_runtime
    from app.engine.exporter import csv_safe_cell

    assert csv_safe_cell("=CMD('calc')") == "'=CMD('calc')"
    assert csv_safe_cell("+1234") == "'+1234"
    assert csv_safe_cell("Normal Title") == "Normal Title"

    runtime = resolve_ai_runtime()
    assert runtime.provider in ("none", "gemini", "openai_compatible", "anthropic", "ollama")

