import ipaddress
import socket
from dataclasses import dataclass
from urllib.parse import urlparse

BLOCKED_HOSTS = {
    "localhost",
    "localhost.localdomain",
    "ip6-localhost",
    "ip6-loopback",
    "metadata.google.internal",
    "metadata.goog",
    "169.254.169.254",
    "100.100.100.200",
    "0.0.0.0",
    "::",
    "::1",
}

BLOCKED_SUFFIXES = (".localhost", ".local", ".internal", ".lan", ".home", ".arpa")


@dataclass
class UrlCheckResult:
    valid: bool
    normalized_url: str | None = None
    hostname: str | None = None
    reason: str | None = None


def is_restricted_ip(raw_ip: str) -> bool:
    cleaned = raw_ip.strip().strip("[]").split("%")[0]
    try:
        ip_obj = ipaddress.ip_address(cleaned)
    except ValueError:
        return True

    if isinstance(ip_obj, ipaddress.IPv6Address) and ip_obj.ipv4_mapped:
        ip_obj = ip_obj.ipv4_mapped

    return (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    )


def validate_url_syntax(raw_url: str) -> UrlCheckResult:
    if not raw_url or not isinstance(raw_url, str):
        return UrlCheckResult(valid=False, reason="URL is required.")

    trimmed = raw_url.strip()
    if len(trimmed) > 2048:
        return UrlCheckResult(valid=False, reason="URL exceeds 2048 character limit.")

    parsed = urlparse(trimmed)
    if parsed.scheme not in ("http", "https"):
        return UrlCheckResult(valid=False, reason=f"Disallowed URL scheme '{parsed.scheme}'.")
    if parsed.username or parsed.password:
        return UrlCheckResult(valid=False, reason="Embedded credentials in URL are disallowed.")
    if not parsed.hostname:
        return UrlCheckResult(valid=False, reason="Missing hostname.")

    host = parsed.hostname.lower()
    if host in BLOCKED_HOSTS or any(host.endswith(suf) for suf in BLOCKED_SUFFIXES):
        return UrlCheckResult(valid=False, reason=f"Blocked internal or metadata host '{host}'.")

    try:
        ipaddress.ip_address(host)
        if is_restricted_ip(host):
            return UrlCheckResult(valid=False, reason=f"Blocked private/reserved IP '{host}'.")
    except ValueError:
        pass

    return UrlCheckResult(valid=True, normalized_url=parsed._replace(fragment="").geturl(), hostname=host)


def validate_outbound_url(raw_url: str) -> UrlCheckResult:
    syntax = validate_url_syntax(raw_url)
    if not syntax.valid or not syntax.hostname:
        return syntax

    try:
        infos = socket.getaddrinfo(syntax.hostname, None)
    except socket.gaierror as exc:
        return UrlCheckResult(valid=False, reason=f"DNS resolution failed: {exc}")

    if not infos:
        return UrlCheckResult(valid=False, reason="DNS returned no addresses.")

    for info in infos:
        ip_addr = info[4][0]
        if is_restricted_ip(ip_addr):
            return UrlCheckResult(
                valid=False,
                reason=f"DNS resolved '{syntax.hostname}' to restricted IP '{ip_addr}'.",
            )

    return syntax
