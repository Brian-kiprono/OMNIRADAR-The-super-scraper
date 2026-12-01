# Security Policy & Responsible Collection Guidelines

## Core Safeguards Built Into OMNIRADAR

1. **SSRF Protection**: Every outbound HTTP request (including every HTTP redirect hop) is validated against `http://`/`https://` schemes only and checked after DNS resolution to block loopback (`127.0.0.0/8`, `::1`), private networks (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local addresses (`169.254.0.0/16`), cloud metadata endpoints (`169.254.169.254`, `metadata.google.internal`), and IPv4-mapped IPv6 bypasses.
2. **Robots & Rate Limiting**: OMNIRADAR identifies itself honestly via a configurable `User-Agent`, enforces `robots.txt` rules by default, caps response sizes (`5 MB` default), enforces minimum monitoring intervals (`5 minutes`), and applies per-domain request throttling.
3. **No Circumvention**: OMNIRADAR never bypasses CAPTCHAs, login gates, paywalls, or anti-bot protections, and never executes user-supplied Python or JavaScript expressions.
4. **Parameterized Storage & Safe Exports**: All SQLite/SQLAlchemy queries are parameterized; CSV exports neutralize spreadsheet formula prefixes (`=`, `+`, `-`, `@`).
5. **Authentication Boundary**: Local-first mode defaults to `OMNIRADAR_AUTH_MODE=single_user`, which is intended strictly for single-operator local machines and is not equivalent to multi-tenant cloud authentication.

## Reporting Security Issues

If you discover a security flaw, please open a private security advisory on GitHub rather than posting exploit payloads in public issues. Never commit `.env` files, database files (`data/*.db`), or webhook tokens.
