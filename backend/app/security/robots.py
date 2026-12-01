import time
from urllib.parse import urlparse
from urllib.robotparser import RobotFileParser
import httpx
from app.config import get_settings
from app.security.ssrf import validate_outbound_url

_robots_cache: dict[str, tuple[float, RobotFileParser | None]] = {}
_host_last_hit: dict[str, float] = {}


async def enforce_host_rate_limit(hostname: str, min_delay_sec: float = 1.0) -> None:
    now = time.monotonic()
    last = _host_last_hit.get(hostname)
    if last is not None and (now - last) < min_delay_sec:
        import asyncio
        await asyncio.sleep(min_delay_sec - (now - last))
    _host_last_hit[hostname] = time.monotonic()


async def check_robots_allowed(target_url: str) -> tuple[bool, str | None]:
    parsed = urlparse(target_url)
    origin = f"{parsed.scheme}://{parsed.netloc}"
    robots_url = f"{origin}/robots.txt"
    now = time.time()

    cached = _robots_cache.get(origin)
    parser: RobotFileParser | None = None
    if cached and (now - cached[0]) < 1800:
        parser = cached[1]
    else:
        check = validate_outbound_url(robots_url)
        if not check.valid:
            return False, check.reason
        settings = get_settings()
        try:
            async with httpx.AsyncClient(timeout=4.0, follow_redirects=False) as client:
                resp = await client.get(robots_url, headers={"User-Agent": settings.omniradar_user_agent})
                if resp.status_code == 200:
                    rp = RobotFileParser()
                    rp.parse(resp.text.splitlines())
                    parser = rp
        except httpx.HTTPError:
            parser = None
        _robots_cache[origin] = (now, parser)

    if parser is None:
        return True, None

    settings = get_settings()
    allowed = parser.can_fetch(settings.omniradar_user_agent, target_url)
    if not allowed:
        return False, f"Blocked by {origin}/robots.txt"
    return True, None
