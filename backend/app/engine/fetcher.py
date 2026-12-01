from dataclasses import dataclass
import httpx
from urllib.parse import urljoin
from app.config import get_settings
from app.security.robots import check_robots_allowed, enforce_host_rate_limit
from app.security.ssrf import validate_outbound_url


@dataclass
class FetchResponse:
    ok: bool
    status: int
    final_url: str
    content_type: str
    body: str
    error_category: str | None = None
    error_message: str | None = None


async def safe_fetch(url: str, respect_robots: bool = True) -> FetchResponse:
    settings = get_settings()
    check = validate_outbound_url(url)
    if not check.valid or not check.normalized_url:
        return FetchResponse(
            ok=False,
            status=0,
            final_url=url,
            content_type="",
            body="",
            error_category="ssrf_blocked",
            error_message=check.reason or "Blocked by SSRF protection",
        )

    current_url = check.normalized_url
    if respect_robots:
        allowed, reason = await check_robots_allowed(current_url)
        if not allowed:
            return FetchResponse(
                ok=False,
                status=451,
                final_url=current_url,
                content_type="",
                body="",
                error_category="robots_disallowed",
                error_message=reason or "Disallowed by robots.txt",
            )

    from urllib.parse import urlparse
    host = urlparse(current_url).hostname or ""
    if host:
        await enforce_host_rate_limit(host, 0.8)

    headers = {"User-Agent": settings.omniradar_user_agent}

    async with httpx.AsyncClient(timeout=settings.request_timeout_seconds, follow_redirects=False) as client:
        for _ in range(5):
            try:
                resp = await client.get(current_url, headers=headers)
            except httpx.HTTPError as exc:
                return FetchResponse(
                    ok=False,
                    status=0,
                    final_url=current_url,
                    content_type="",
                    body="",
                    error_category="network_error",
                    error_message=str(exc),
                )

            if 300 <= resp.status_code < 400 and "location" in resp.headers:
                next_url = urljoin(current_url, resp.headers["location"])
                hop_check = validate_outbound_url(next_url)
                if not hop_check.valid or not hop_check.normalized_url:
                    return FetchResponse(
                        ok=False,
                        status=resp.status_code,
                        final_url=current_url,
                        content_type="",
                        body="",
                        error_category="ssrf_blocked",
                        error_message=f"Redirect blocked: {hop_check.reason}",
                    )
                current_url = hop_check.normalized_url
                continue

            if len(resp.content) > settings.max_response_bytes:
                return FetchResponse(
                    ok=False,
                    status=resp.status_code,
                    final_url=current_url,
                    content_type=resp.headers.get("content-type", ""),
                    body="",
                    error_category="response_too_large",
                    error_message="Response exceeded configured byte limit.",
                )

            if resp.status_code >= 400:
                return FetchResponse(
                    ok=False,
                    status=resp.status_code,
                    final_url=current_url,
                    content_type=resp.headers.get("content-type", ""),
                    body="",
                    error_category="http_error",
                    error_message=f"HTTP {resp.status_code}",
                )

            return FetchResponse(
                ok=True,
                status=resp.status_code,
                final_url=current_url,
                content_type=resp.headers.get("content-type", "").lower(),
                body=resp.text,
            )

    return FetchResponse(
        ok=False,
        status=310,
        final_url=current_url,
        content_type="",
        body="",
        error_category="too_many_redirects",
        error_message="Exceeded maximum redirects.",
    )
