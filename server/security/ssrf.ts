import dns from 'dns/promises';
import net from 'net';

export interface UrlValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  hostname?: string;
  resolvedIps?: string[];
  reason?: string;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
  '169.254.169.254',
  '100.100.100.200',
  '0.0.0.0',
  '::',
  '::1',
]);

const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home', '.arpa'];

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return -1;
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function inCidr4(ip: string, base: string, maskBits: number): boolean {
  const ipInt = ipv4ToInt(ip);
  const baseInt = ipv4ToInt(base);
  if (ipInt < 0 || baseInt < 0) return false;
  const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

export function isRestrictedIp(rawIp: string): boolean {
  let ip = rawIp.trim().toLowerCase();
  if (ip.startsWith('[') && ip.endsWith(']')) {
    ip = ip.slice(1, -1);
  }
  // Strip IPv6 zone ID if present
  const zoneIdx = ip.indexOf('%');
  if (zoneIdx !== -1) {
    ip = ip.slice(0, zoneIdx);
  }

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isRestrictedIp(mapped);
    }
    const hexParts = mapped.split(':');
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isRestrictedIp(ipv4);
      }
    }
  }

  if (net.isIPv4(ip)) {
    return (
      inCidr4(ip, '0.0.0.0', 8) || // Current network
      inCidr4(ip, '10.0.0.0', 8) || // Private RFC 1918
      inCidr4(ip, '100.64.0.0', 10) || // Carrier-grade NAT RFC 6598
      inCidr4(ip, '127.0.0.0', 8) || // Loopback
      inCidr4(ip, '169.254.0.0', 16) || // Link-local & Cloud metadata
      inCidr4(ip, '172.16.0.0', 12) || // Private RFC 1918
      inCidr4(ip, '192.0.0.0', 24) || // IETF Protocol Assignments
      inCidr4(ip, '192.0.2.0', 24) || // TEST-NET-1
      inCidr4(ip, '192.168.0.0', 16) || // Private RFC 1918
      inCidr4(ip, '198.18.0.0', 15) || // Benchmarking
      inCidr4(ip, '198.51.100.0', 24) || // TEST-NET-2
      inCidr4(ip, '203.0.113.0', 24) || // TEST-NET-3
      inCidr4(ip, '224.0.0.0', 4) || // Multicast
      inCidr4(ip, '240.0.0.0', 4) // Reserved / Broadcast
    );
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    // fc00::/7 Unique local addresses
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true;
    // fe80::/10 Link-local
    if (
      ip.startsWith('fe8') ||
      ip.startsWith('fe9') ||
      ip.startsWith('fea') ||
      ip.startsWith('feb')
    ) {
      return true;
    }
    // ff00::/8 Multicast
    if (ip.startsWith('ff')) return true;
    return false;
  }

  return true; // Unknown format -> reject fail-closed
}

export function validateUrlSyntax(rawUrl: string): UrlValidationResult {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, reason: 'URL is required.' };
  }

  const trimmed = rawUrl.trim();
  if (trimmed.length > 2048) {
    return { valid: false, reason: 'URL exceeds maximum length of 2048 characters.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Invalid URL format. Include http:// or https://.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      reason: `Disallowed URL scheme "${parsed.protocol}". Only http:// and https:// are permitted.`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      reason: 'Embedded credentials in URLs are not permitted.',
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname) {
    return { valid: false, reason: 'URL must contain a valid hostname.' };
  }

  if (BLOCKED_HOSTNAMES.has(hostname)) {
    return {
      valid: false,
      reason: `Blocked destination host "${hostname}" (loopback or internal metadata endpoint).`,
    };
  }

  if (BLOCKED_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    return {
      valid: false,
      reason: `Blocked internal hostname suffix on "${hostname}".`,
    };
  }

  const bareHost = hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
  if (net.isIP(bareHost) !== 0 && isRestrictedIp(bareHost)) {
    return {
      valid: false,
      reason: `Blocked private, loopback, or reserved IP address "${bareHost}".`,
    };
  }

  parsed.hash = '';
  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    hostname,
  };
}

export async function validateOutboundUrl(
  rawUrl: string,
  lookupFn: (hostname: string) => Promise<Array<{ address: string; family: number }>> = (h) =>
    dns.lookup(h, { all: true })
): Promise<UrlValidationResult> {
  const syntax = validateUrlSyntax(rawUrl);
  if (!syntax.valid || !syntax.hostname) {
    return syntax;
  }

  const bareHost =
    syntax.hostname.startsWith('[') && syntax.hostname.endsWith(']')
      ? syntax.hostname.slice(1, -1)
      : syntax.hostname;

  if (net.isIP(bareHost) !== 0) {
    if (isRestrictedIp(bareHost)) {
      return { valid: false, reason: `Restricted IP address "${bareHost}" is blocked.` };
    }
    return { ...syntax, resolvedIps: [bareHost] };
  }

  try {
    const records = await lookupFn(bareHost);
    if (!records || records.length === 0) {
      return { valid: false, reason: `DNS lookup returned no addresses for "${bareHost}".` };
    }
    const resolvedIps = records.map((r) => r.address);
    for (const ip of resolvedIps) {
      if (isRestrictedIp(ip)) {
        return {
          valid: false,
          reason: `DNS resolved "${bareHost}" to restricted address "${ip}", blocked by SSRF protection.`,
        };
      }
    }
    return { ...syntax, resolvedIps };
  } catch (err) {
    return {
      valid: false,
      reason: `DNS resolution failed for "${bareHost}": ${err instanceof Error ? err.message : 'unknown error'}`,
    };
  }
}
