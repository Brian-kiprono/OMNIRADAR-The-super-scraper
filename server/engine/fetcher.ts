import { config } from '../config.ts';
import { getDb } from '../db/database.ts';
import { checkRobotsTxt } from '../security/robots.ts';
import { validateOutboundUrl } from '../security/ssrf.ts';

export interface FetchResult {
  ok: boolean;
  status: number;
  finalUrl: string;
  contentType: string;
  body: string;
  elapsedMs: number;
  errorCategory?: string;
  errorMessage?: string;
  suggestion?: string;
}

const domainLastFetch = new Map<string, number>();
const MIN_DOMAIN_GAP_MS = 400;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function logSecurityEvent(eventType: string, targetUrl: string, detail: string): void {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO security_logs (event_type, target_url, detail, created_at) VALUES (?, ?, ?, ?)`
    ).run(eventType, targetUrl.slice(0, 512), detail.slice(0, 1000), new Date().toISOString());
  } catch {
    // Do not crash if security log table is unavailable in unit tests
  }
}

export interface SafeFetchOptions {
  respectRobots?: boolean;
  timeoutMs?: number;
  maxRetries?: number;
  skipDomainDelay?: boolean;
  customHeaders?: Record<string, string>;
  fetchImpl?: typeof fetch;
  lookupFn?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
}

export async function safeFetch(
  rawUrl: string,
  options: SafeFetchOptions = {}
): Promise<FetchResult> {
  const start = Date.now();
  const timeoutMs = options.timeoutMs ?? config.requestTimeoutMs;
  const maxRetries = options.maxRetries ?? 2;
  const fetchFn = options.fetchImpl ?? fetch;

  const initialValidation = await validateOutboundUrl(rawUrl, options.lookupFn);
  if (!initialValidation.valid || !initialValidation.normalizedUrl) {
    logSecurityEvent('ssrf_blocked', rawUrl, initialValidation.reason || 'Blocked URL');
    return {
      ok: false,
      status: 0,
      finalUrl: rawUrl,
      contentType: '',
      body: '',
      elapsedMs: Date.now() - start,
      errorCategory: 'ssrf_blocked',
      errorMessage: initialValidation.reason || 'URL blocked by security policy.',
      suggestion: 'Provide a valid public http:// or https:// website, feed, or API URL.',
    };
  }

  let currentUrl = initialValidation.normalizedUrl;

  if (options.respectRobots !== false) {
    const robots = await checkRobotsTxt(currentUrl);
    if (!robots.allowed) {
      logSecurityEvent('robots_blocked', currentUrl, robots.reason || 'Disallowed by robots.txt');
      return {
        ok: false,
        status: 403,
        finalUrl: currentUrl,
        contentType: '',
        body: '',
        elapsedMs: Date.now() - start,
        errorCategory: 'robots_blocked',
        errorMessage: 'This website asks automated tools not to read this specific page.',
        suggestion: 'Try copying a public RSS/news feed link from the site, or uncheck public access rules only if you have permission.',
      };
    }
  }

  // Polite per-domain throttling (bypassed on explicit interactive preview/test clicks)
  if (!options.skipDomainDelay) {
    try {
      const hostname = new URL(currentUrl).hostname;
      const lastTs = domainLastFetch.get(hostname) || 0;
      const wait = MIN_DOMAIN_GAP_MS - (Date.now() - lastTs);
      if (wait > 0 && !options.fetchImpl) {
        await sleep(wait);
      }
      domainLastFetch.set(hostname, Date.now());
    } catch {
      // ignore
    }
  }

  let attempt = 0;
  while (attempt <= maxRetries) {
    try {
      let redirects = 0;
      let target = currentUrl;
      let response: Response | null = null;

      while (redirects <= 5) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);

        try {
          response = await fetchFn(target, {
            method: 'GET',
            headers: {
              'User-Agent': config.userAgent,
              Accept:
                'text/html,application/xhtml+xml,application/xml,application/rss+xml,application/atom+xml,application/json;q=0.9,*/*;q=0.8',
              'Accept-Language': 'en-US,en;q=0.9',
              ...(options.customHeaders || {}),
            },
            redirect: 'manual',
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timer);
        }

        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get('location');
          if (!location) break;
          const nextUrl = new URL(location, target).toString();
          const hopCheck = await validateOutboundUrl(nextUrl, options.lookupFn);
          if (!hopCheck.valid || !hopCheck.normalizedUrl) {
            logSecurityEvent(
              'ssrf_redirect_blocked',
              nextUrl,
              hopCheck.reason || 'Redirect target blocked'
            );
            return {
              ok: false,
              status: response.status,
              finalUrl: target,
              contentType: '',
              body: '',
              elapsedMs: Date.now() - start,
              errorCategory: 'ssrf_blocked',
              errorMessage: `This link redirected to a private or restricted local address (${hopCheck.reason}).`,
              suggestion: 'Please enter a direct public website link.',
            };
          }
          target = hopCheck.normalizedUrl;
          redirects += 1;
          continue;
        }
        break;
      }

      if (!response) {
        throw new Error('No response received');
      }

      if (redirects > 5) {
        return {
          ok: false,
          status: 310,
          finalUrl: target,
          contentType: '',
          body: '',
          elapsedMs: Date.now() - start,
          errorCategory: 'too_many_redirects',
          errorMessage: 'This website redirected too many times before loading.',
          suggestion: 'Open the link in your browser first, then paste the final page address.',
        };
      }

      if (response.status === 403 || response.status === 401) {
        return {
          ok: false,
          status: response.status,
          finalUrl: target,
          contentType: response.headers.get('content-type') || '',
          body: '',
          elapsedMs: Date.now() - start,
          errorCategory: 'http_403_blocked',
          errorMessage: `This website declined automated access (HTTP ${response.status}).`,
          suggestion:
            'Sites with login walls or strict bot blockers may still offer a public RSS feed or shareable page link.',
        };
      }

      if (response.status === 429) {
        if (attempt < maxRetries) {
          await sleep(800 * Math.pow(2, attempt));
          attempt += 1;
          continue;
        }
        return {
          ok: false,
          status: 429,
          finalUrl: target,
          contentType: response.headers.get('content-type') || '',
          body: '',
          elapsedMs: Date.now() - start,
          errorCategory: 'http_429_rate_limited',
          errorMessage: 'Target returned HTTP 429 Too Many Requests.',
          suggestion: 'Increase the monitoring interval (e.g., to 60+ minutes).',
        };
      }

      if (response.status >= 500 && attempt < maxRetries) {
        await sleep(600 * Math.pow(2, attempt));
        attempt += 1;
        continue;
      }

      if (response.status >= 400) {
        return {
          ok: false,
          status: response.status,
          finalUrl: target,
          contentType: response.headers.get('content-type') || '',
          body: '',
          elapsedMs: Date.now() - start,
          errorCategory: 'http_error',
          errorMessage: `HTTP ${response.status} ${response.statusText || 'Error'} returned by target.`,
          suggestion: 'Verify the URL is publicly reachable in your browser.',
        };
      }

      const contentLengthHeader = response.headers.get('content-length');
      if (contentLengthHeader && Number(contentLengthHeader) > config.maxResponseBytes) {
        return {
          ok: false,
          status: response.status,
          finalUrl: target,
          contentType: response.headers.get('content-type') || '',
          body: '',
          elapsedMs: Date.now() - start,
          errorCategory: 'response_too_large',
          errorMessage: `Response exceeds maximum allowed size of ${Math.round(config.maxResponseBytes / 1024 / 1024)} MB.`,
          suggestion: 'Target a more specific page, feed, or filtered API endpoint.',
        };
      }

      const buffer = await response.arrayBuffer();
      if (buffer.byteLength > config.maxResponseBytes) {
        return {
          ok: false,
          status: response.status,
          finalUrl: target,
          contentType: response.headers.get('content-type') || '',
          body: '',
          elapsedMs: Date.now() - start,
          errorCategory: 'response_too_large',
          errorMessage: `Downloaded response (${buffer.byteLength} bytes) exceeded size limit.`,
          suggestion: 'Target a smaller endpoint or feed.',
        };
      }

      const body = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
      return {
        ok: true,
        status: response.status,
        finalUrl: target,
        contentType: (response.headers.get('content-type') || '').toLowerCase(),
        body,
        elapsedMs: Date.now() - start,
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unknown error';
      const causeCode = (err as { cause?: { code?: string }; code?: string })?.cause?.code || (err as { code?: string })?.code || '';
      const isNonTransient =
        causeCode === 'ENOTFOUND' ||
        causeCode === 'ECONNREFUSED' ||
        causeCode === 'ERR_INVALID_URL' ||
        errMsg.includes('ENOTFOUND') ||
        errMsg.includes('ECONNREFUSED');

      if (!isNonTransient && attempt < maxRetries) {
        await sleep(400 * Math.pow(2, attempt));
        attempt += 1;
        continue;
      }
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        status: 0,
        finalUrl: currentUrl,
        contentType: '',
        body: '',
        elapsedMs: Date.now() - start,
        errorCategory: isAbort ? 'timeout' : 'network_error',
        errorMessage: isAbort
          ? `Request timed out after ${timeoutMs}ms.`
          : `Network failure: ${errMsg}`,
        suggestion: 'Check network connectivity and confirm the target site is online.',
      };
    }
  }

  return {
    ok: false,
    status: 0,
    finalUrl: currentUrl,
    contentType: '',
    body: '',
    elapsedMs: Date.now() - start,
    errorCategory: 'network_error',
    errorMessage: 'Collection failed after retries.',
  };
}
