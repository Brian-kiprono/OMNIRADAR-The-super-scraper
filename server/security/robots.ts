import { config } from '../config.ts';
import { validateOutboundUrl } from './ssrf.ts';

interface RobotsCacheEntry {
  fetchedAt: number;
  ttlMs: number;
  disallowPaths: string[];
  allowPaths: string[];
}

const robotsCache = new Map<string, RobotsCacheEntry>();
const CACHE_TTL_MS = 15 * 60 * 1000;
const FAILED_CACHE_TTL_MS = 2 * 60 * 1000;
const MAX_ROBOTS_CACHE_ENTRIES = 500;

function setRobotsCache(origin: string, entry: RobotsCacheEntry): void {
  if (robotsCache.size >= MAX_ROBOTS_CACHE_ENTRIES && !robotsCache.has(origin)) {
    const oldestKey = robotsCache.keys().next().value;
    if (oldestKey) robotsCache.delete(oldestKey);
  }
  robotsCache.set(origin, entry);
}

export interface RobotsCheckResult {
  allowed: boolean;
  reason?: string;
}

export function parseRobotsTxt(content: string, userAgentToken = 'omniradar'): {
  disallowPaths: string[];
  allowPaths: string[];
} {
  const lines = content.split(/\r?\n/);
  let currentAgents: string[] = [];
  const agentRules = new Map<string, { disallow: string[]; allow: string[] }>();

  for (const rawLine of lines) {
    const commentIdx = rawLine.indexOf('#');
    const line = (commentIdx >= 0 ? rawLine.slice(0, commentIdx) : rawLine).trim();
    if (!line) {
      currentAgents = [];
      continue;
    }

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const directive = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (directive === 'user-agent') {
      const ua = value.toLowerCase();
      currentAgents.push(ua);
      if (!agentRules.has(ua)) {
        agentRules.set(ua, { disallow: [], allow: [] });
      }
    } else if (directive === 'disallow' && currentAgents.length > 0) {
      for (const ua of currentAgents) {
        if (value) agentRules.get(ua)?.disallow.push(value);
      }
    } else if (directive === 'allow' && currentAgents.length > 0) {
      for (const ua of currentAgents) {
        if (value) agentRules.get(ua)?.allow.push(value);
      }
    }
  }

  const matched =
    agentRules.get(userAgentToken.toLowerCase()) || agentRules.get('*') || { disallow: [], allow: [] };

  return {
    disallowPaths: matched.disallow,
    allowPaths: matched.allow,
  };
}

export function isPathAllowedByRules(
  pathname: string,
  disallowPaths: string[],
  allowPaths: string[]
): boolean {
  let longestAllow = -1;
  for (const rule of allowPaths) {
    if (pathname.startsWith(rule) && rule.length > longestAllow) {
      longestAllow = rule.length;
    }
  }

  let longestDisallow = -1;
  for (const rule of disallowPaths) {
    if (rule === '/') {
      if (rule.length > longestDisallow) longestDisallow = rule.length;
    } else if (pathname.startsWith(rule) && rule.length > longestDisallow) {
      longestDisallow = rule.length;
    }
  }

  if (longestDisallow === -1) return true;
  return longestAllow >= longestDisallow;
}

export async function checkRobotsTxt(targetUrl: string): Promise<RobotsCheckResult> {
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return { allowed: false, reason: 'Invalid target URL' };
  }

  const origin = parsed.origin;
  const cached = robotsCache.get(origin);
  if (cached && Date.now() - cached.fetchedAt < cached.ttlMs) {
    const allowed = isPathAllowedByRules(parsed.pathname || '/', cached.disallowPaths, cached.allowPaths);
    return allowed
      ? { allowed: true }
      : {
          allowed: false,
          reason: `Blocked by ${origin}/robots.txt policy for automated collection.`,
        };
  }

  const robotsUrl = `${origin}/robots.txt`;
  const ssrf = await validateOutboundUrl(robotsUrl);
  if (!ssrf.valid) {
    return { allowed: false, reason: ssrf.reason };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(robotsUrl, {
      method: 'GET',
      headers: { 'User-Agent': config.userAgent },
      redirect: 'manual',
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.status === 404 || res.status === 410 || res.status >= 500) {
      setRobotsCache(origin, {
        fetchedAt: Date.now(),
        ttlMs: CACHE_TTL_MS,
        disallowPaths: [],
        allowPaths: [],
      });
      return { allowed: true };
    }

    if (res.status >= 200 && res.status < 300) {
      const text = (await res.text()).slice(0, 100_000);
      const parsedRules = parseRobotsTxt(text);
      setRobotsCache(origin, {
        fetchedAt: Date.now(),
        ttlMs: CACHE_TTL_MS,
        disallowPaths: parsedRules.disallowPaths,
        allowPaths: parsedRules.allowPaths,
      });

      const allowed = isPathAllowedByRules(
        parsed.pathname || '/',
        parsedRules.disallowPaths,
        parsedRules.allowPaths
      );
      return allowed
        ? { allowed: true }
        : {
            allowed: false,
            reason: `Blocked by ${origin}/robots.txt policy for path "${parsed.pathname}".`,
          };
    }

    setRobotsCache(origin, {
      fetchedAt: Date.now(),
      ttlMs: CACHE_TTL_MS,
      disallowPaths: [],
      allowPaths: [],
    });
    return { allowed: true };
  } catch {
    // Cache transient failure briefly so slow domains don't re-stall for 2.5s on subsequent clicks
    setRobotsCache(origin, {
      fetchedAt: Date.now(),
      ttlMs: FAILED_CACHE_TTL_MS,
      disallowPaths: [],
      allowPaths: [],
    });
    return { allowed: true };
  }
}
