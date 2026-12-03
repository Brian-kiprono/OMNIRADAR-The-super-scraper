import type {
  AiRuntimeInfo,
  AiTextResponse,
  ChangeEvent,
  CollectedItem,
  CollectionRun,
  IntegrationStatus,
  MonitoringTask,
  NavSection,
  NotificationItem,
  SourceInspectionResponse,
  SourceRecord,
  SourceSpotlightResponse,
  StarterTemplate,
  SuggestedRulesResponse,
} from '../types/omniradar';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

const TRANSIENT_STATUSES = new Set([502, 503, 504]);
const RETRY_DELAYS_MS = [180, 500];
const GET_CACHE_TTL_MS = 15_000;
const MAX_GET_CACHE_ENTRIES = 80;
const PREFETCH_COOLDOWN_MS = 8_000;

const getCache = new Map<string, { data: unknown; ts: number }>();
const inFlightGets = new Map<string, Promise<unknown>>();
const prefetchCooldown = new Map<string, number>();
let lastFetchRef: typeof fetch | null = null;

function syncCacheEpoch(): void {
  const currentFetch = globalThis.fetch;
  if (lastFetchRef !== null && lastFetchRef !== currentFetch) {
    getCache.clear();
    inFlightGets.clear();
    prefetchCooldown.clear();
  }
  lastFetchRef = currentFetch;
}

export function invalidateApiCache(prefix?: string): void {
  if (!prefix) {
    getCache.clear();
    return;
  }
  for (const key of getCache.keys()) {
    if (key.startsWith(prefix)) {
      getCache.delete(key);
    }
  }
}

function setGetCache(path: string, data: unknown): void {
  if (getCache.size >= MAX_GET_CACHE_ENTRIES && !getCache.has(path)) {
    const oldest = getCache.keys().next().value;
    if (oldest) getCache.delete(oldest);
  }
  getCache.set(path, { data, ts: Date.now() });
}

function peekCached<T>(path: string): T | null {
  syncCacheEpoch();
  const entry = getCache.get(path);
  return entry ? (entry.data as T) : null;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isNetworkFailureMessage(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('network request failed') ||
    lower.includes('fetch failed') ||
    lower.includes('econnrefused') ||
    lower.includes('err_connection')
  );
}

export function toFriendlyErrorMessage(
  err: unknown,
  fallback = 'Something went wrong while loading this page. Please click Refresh or Try Again.'
): string {
  if (!err) return fallback;
  if (err instanceof DOMException && err.name === 'AbortError') {
    return 'This request took too long to respond. Please click Try Again.';
  }
  if (err instanceof Error) {
    if (err.name === 'AbortError' || err.message.toLowerCase().includes('timed out')) {
      return 'This request took too long to respond. Please click Try Again.';
    }
    if (isNetworkFailureMessage(err.message)) {
      return 'Could not reach the OMNIRADAR background service right now. Make sure the app is still running and click Try Again.';
    }
    if (err.message.trim()) {
      return err.message;
    }
  }
  return fallback;
}

function resolveTimeoutMs(path: string): number {
  if (
    path.includes('/test') ||
    path.includes('/collect') ||
    path.includes('/run') ||
    path.includes('/ai/') ||
    path.includes('/backups/') ||
    path.includes('/exports/')
  ) {
    return 45_000;
  }
  return 18_000;
}

async function fetchWithTimeout(url: string, init: RequestInit | undefined, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init?.signal;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      cache: 'no-store',
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

async function extractErrorMessage(res: Response): Promise<string> {
  const msg =
    res.status >= 500
      ? 'OMNIRADAR had a temporary server hiccup. Please try again in a moment.'
      : `Could not complete that request (HTTP ${res.status}).`;
  try {
    const text = await res.text();
    if (text) {
      const parsed = JSON.parse(text) as { error?: unknown; detail?: unknown; message?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) return parsed.error.trim();
      if (typeof parsed.detail === 'string' && parsed.detail.trim()) return parsed.detail.trim();
      if (typeof parsed.message === 'string' && parsed.message.trim()) return parsed.message.trim();
    }
  } catch {
    // Non-JSON error response (e.g., HTML proxy page); keep friendly default message.
  }
  return msg;
}

async function request<T>(path: string, init?: RequestInit, forceFresh = false): Promise<T> {
  syncCacheEpoch();
  const method = (init?.method || 'GET').toUpperCase();
  const isCacheableGet = method === 'GET' && !init?.signal;

  if (isCacheableGet && !forceFresh) {
    const cached = getCache.get(path);
    if (cached && Date.now() - cached.ts < GET_CACHE_TTL_MS) {
      return cached.data as T;
    }
    const existingFlight = inFlightGets.get(path);
    if (existingFlight) {
      return existingFlight as Promise<T>;
    }
  }

  const canRetry = method === 'GET';
  const maxAttempts = canRetry ? RETRY_DELAYS_MS.length + 1 : 1;
  const timeoutMs = resolveTimeoutMs(path);
  const url = `${API_BASE}${path}`;

  const runAttempt = async (): Promise<T> => {
    let lastError: unknown = null;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const res = await fetchWithTimeout(
          url,
          {
            ...init,
            headers: {
              ...(init?.body instanceof ArrayBuffer || init?.body instanceof Uint8Array
                ? {}
                : { 'Content-Type': 'application/json' }),
              ...(init?.headers || {}),
            },
          },
          timeoutMs
        );

        if (!res.ok) {
          if (canRetry && TRANSIENT_STATUSES.has(res.status) && attempt < maxAttempts - 1) {
            await wait(RETRY_DELAYS_MS[attempt]);
            continue;
          }
          throw new Error(await extractErrorMessage(res));
        }

        const raw = await res.text();
        const data = raw
          ? (() => {
              try {
                return JSON.parse(raw) as T;
              } catch {
                throw new Error('Received an unexpected response from the server. Please refresh the page.');
              }
            })()
          : ({} as T);

        if (isCacheableGet) {
          setGetCache(path, data);
        } else if (method !== 'GET') {
          invalidateApiCache();
        }
        return data;
      } catch (err) {
        lastError = err;
        const retryableError =
          err instanceof DOMException
            ? err.name === 'AbortError'
            : err instanceof Error && (err.name === 'AbortError' || isNetworkFailureMessage(err.message));

        if (canRetry && retryableError && attempt < maxAttempts - 1) {
          await wait(RETRY_DELAYS_MS[attempt]);
          continue;
        }
        throw new Error(toFriendlyErrorMessage(err));
      }
    }

    throw new Error(toFriendlyErrorMessage(lastError));
  };

  if (isCacheableGet && !forceFresh) {
    const flight = runAttempt().finally(() => {
      inFlightGets.delete(path);
    });
    inFlightGets.set(path, flight);
    return flight;
  }

  return runAttempt();
}

type OverviewData = {
  stats: {
    activeSources: number;
    totalSources: number;
    activeTasks: number;
    successfulRuns: number;
    failedRuns: number;
    successRate: number | null;
    totalItems: number;
    totalChanges: number;
    unreadNotifications: number;
  };
  scheduler: { running: boolean; activeWorkers: number; maxConcurrentWorkers: number };
  recentRuns: CollectionRun[];
  recentChanges: ChangeEvent[];
  recentPriceChanges: any[];
  recentJobs: CollectedItem[];
  recentArticles: CollectedItem[];
  sourcesHealth: SourceRecord[];
  upcomingTasks: MonitoringTask[];
};

type AnalyticsData = {
  dailyRuns: Array<{ day: string; success: number; failed: number; discovered: number }>;
  moduleDistribution: Array<{ module_name: string; module_slug: string; items_count: number; sources_count: number }>;
};

type ItemsResponse = {
  items: CollectedItem[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
};

type IntegrationsResponse = {
  integrations: IntegrationStatus[];
  preferences: {
    enabled_channels: Record<string, boolean>;
    ntfy_topic_url: string;
    dedup_window_minutes: number;
  };
};

type SettingsResponse = {
  authMode: string;
  userAgent: string;
  minIntervalMinutes: number;
  maxConcurrentFetches: number;
  dataDir: string;
  dbPath: string;
  notificationPreferences: any;
  securityLogs: Array<{ id: number; event_type: string; target_url: string; detail: string; created_at: string }>;
};

type ReportSummaryResponse = {
  periodDays: number;
  moduleSlug: string;
  generatedAt: string;
  aiSummaryConfigured: boolean;
  aiRuntime?: AiRuntimeInfo;
  deterministicSummary: string;
  runsBreakdown: any[];
  changesByType: any[];
  newDiscoveries: any[];
  failedRuns: CollectionRun[];
};

function buildItemsPath(params: Record<string, string | number | boolean | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '' && v !== false) {
      qs.set(k, String(v));
    }
  }
  return `/api/items?${qs.toString()}`;
}

export const api = {
  invalidate: invalidateApiCache,

  peekOverview: () => peekCached<OverviewData>('/api/overview'),
  getOverview: (forceFresh = false) => request<OverviewData>('/api/overview', undefined, forceFresh),

  peekStarterTemplates: () => peekCached<{ templates: StarterTemplate[] }>('/api/starter-templates'),
  getStarterTemplates: (forceFresh = false) =>
    request<{ templates: StarterTemplate[] }>('/api/starter-templates', undefined, forceFresh),

  peekSources: (moduleSlug?: string) =>
    peekCached<{ sources: SourceRecord[] }>(
      `/api/sources${moduleSlug ? `?module=${encodeURIComponent(moduleSlug)}` : ''}`
    ),
  getSources: (moduleSlug?: string, forceFresh = false) =>
    request<{ sources: SourceRecord[] }>(
      `/api/sources${moduleSlug ? `?module=${encodeURIComponent(moduleSlug)}` : ''}`,
      undefined,
      forceFresh
    ),

  getSourceDetails: (id: number) =>
    request<{ source: SourceRecord; runs: CollectionRun[]; tasks: MonitoringTask[] }>(`/api/sources/${id}`),

  peekSourceSpotlight: (id: number) => peekCached<SourceSpotlightResponse>(`/api/sources/${id}/spotlight`),
  getSourceSpotlight: (id: number, forceFresh = false) =>
    request<SourceSpotlightResponse>(`/api/sources/${id}/spotlight`, undefined, forceFresh),

  testSource: (payload: Record<string, unknown>) =>
    request<SourceInspectionResponse>('/api/sources/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createSource: (payload: Record<string, unknown>) =>
    request<{ source: SourceRecord; taskId: number | null; initialRun: any }>('/api/sources', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSource: (id: number, payload: Record<string, unknown>) =>
    request<{ source: SourceRecord }>(`/api/sources/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteSource: (id: number) => request<{ deleted: boolean }>(`/api/sources/${id}`, { method: 'DELETE' }),
  pauseSource: (id: number) => request<{ status: string }>(`/api/sources/${id}/pause`, { method: 'POST' }),
  resumeSource: (id: number) => request<{ status: string }>(`/api/sources/${id}/resume`, { method: 'POST' }),
  collectSource: (id: number) => request<{ run: any }>(`/api/sources/${id}/collect`, { method: 'POST' }),

  peekTasks: () => peekCached<{ tasks: MonitoringTask[] }>('/api/tasks'),
  getTasks: (forceFresh = false) => request<{ tasks: MonitoringTask[] }>('/api/tasks', undefined, forceFresh),
  createTask: (payload: Record<string, unknown>) =>
    request<{ task: MonitoringTask }>('/api/tasks', { method: 'POST', body: JSON.stringify(payload) }),
  updateTask: (id: number, payload: Record<string, unknown>) =>
    request<{ task: MonitoringTask }>(`/api/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  pauseTask: (id: number) => request(`/api/tasks/${id}/pause`, { method: 'POST' }),
  resumeTask: (id: number) => request(`/api/tasks/${id}/resume`, { method: 'POST' }),
  runTask: (id: number) => request<{ run: any }>(`/api/tasks/${id}/run`, { method: 'POST' }),
  deleteTask: (id: number) => request(`/api/tasks/${id}`, { method: 'DELETE' }),

  peekRuns: (sourceId?: number) =>
    peekCached<{ runs: CollectionRun[] }>(`/api/runs${sourceId ? `?source_id=${sourceId}` : ''}`),
  getRuns: (sourceId?: number, forceFresh = false) =>
    request<{ runs: CollectionRun[] }>(`/api/runs${sourceId ? `?source_id=${sourceId}` : ''}`, undefined, forceFresh),

  peekItems: (params: Record<string, string | number | boolean | undefined>) =>
    peekCached<ItemsResponse>(buildItemsPath(params)),
  getItems: (params: Record<string, string | number | boolean | undefined>, forceFresh = false) =>
    request<ItemsResponse>(buildItemsPath(params), undefined, forceFresh),

  updateItem: (id: number, payload: { is_saved?: boolean; is_read?: boolean }) =>
    request(`/api/items/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  getItemHistory: (id: number) =>
    request<{ item: CollectedItem; observations: any[]; priceHistory: any[]; changes: ChangeEvent[] }>(
      `/api/items/${id}/history`
    ),

  peekPriceTracker: () => peekCached<{ products: CollectedItem[]; priceHistory: any[] }>('/api/price-tracker'),
  getPriceTracker: (forceFresh = false) =>
    request<{ products: CollectedItem[]; priceHistory: any[] }>('/api/price-tracker', undefined, forceFresh),

  peekChanges: (moduleSlug?: string) =>
    peekCached<{ changes: ChangeEvent[] }>(
      `/api/changes${moduleSlug ? `?module=${encodeURIComponent(moduleSlug)}` : ''}`
    ),
  getChanges: (moduleSlug?: string, forceFresh = false) =>
    request<{ changes: ChangeEvent[] }>(
      `/api/changes${moduleSlug ? `?module=${encodeURIComponent(moduleSlug)}` : ''}`,
      undefined,
      forceFresh
    ),

  peekNotifications: () => peekCached<{ notifications: NotificationItem[] }>('/api/notifications'),
  getNotifications: (forceFresh = false) =>
    request<{ notifications: NotificationItem[] }>('/api/notifications', undefined, forceFresh),
  markNotificationRead: (id: number) => request(`/api/notifications/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: () => request('/api/notifications/read-all', { method: 'POST' }),

  peekIntegrations: () => peekCached<IntegrationsResponse>('/api/integrations'),
  getIntegrations: (forceFresh = false) => request<IntegrationsResponse>('/api/integrations', undefined, forceFresh),

  testIntegration: (provider: string) =>
    request<{ provider: string; status: string; detail: string }>(`/api/integrations/test/${provider}`, {
      method: 'POST',
    }),

  saveNotificationSettings: (payload: Record<string, unknown>) =>
    request('/api/settings/notifications', { method: 'PUT', body: JSON.stringify(payload) }),

  peekSettings: () => peekCached<SettingsResponse>('/api/settings'),
  getSettings: (forceFresh = false) => request<SettingsResponse>('/api/settings', undefined, forceFresh),

  peekAnalytics: () => peekCached<AnalyticsData>('/api/analytics'),
  getAnalytics: (forceFresh = false) => request<AnalyticsData>('/api/analytics', undefined, forceFresh),

  peekReportSummary: (days = 7, moduleSlug = '') =>
    peekCached<ReportSummaryResponse>(
      `/api/reports/summary?days=${days}${moduleSlug ? `&module=${encodeURIComponent(moduleSlug)}` : ''}`
    ),
  getReportSummary: (days = 7, moduleSlug = '', forceFresh = false) =>
    request<ReportSummaryResponse>(
      `/api/reports/summary?days=${days}${moduleSlug ? `&module=${encodeURIComponent(moduleSlug)}` : ''}`,
      undefined,
      forceFresh
    ),

  peekAiStatus: () => peekCached<AiRuntimeInfo>('/api/ai/status'),
  getAiStatus: (forceFresh = false) => request<AiRuntimeInfo>('/api/ai/status', undefined, forceFresh),

  suggestRulesWithAi: (payload: {
    url: string;
    module_slug: string;
    pageTitle: string;
    headings: string[];
    suggestedItemSelectors: Array<{ selector: string; count: number; sampleTitle: string }>;
    detectedPriceCandidates: Array<{ selector: string; text: string }>;
  }) =>
    request<SuggestedRulesResponse>('/api/ai/suggest-rules', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  analyzeItemsWithAi: (payload: { module_slug?: string; question?: string }) =>
    request<AiTextResponse>('/api/ai/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateAiDigest: (payload: { days?: number; moduleSlug?: string }) =>
    request<AiTextResponse>('/api/reports/ai-digest', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  peekExportHistory: () =>
    peekCached<{
      exports: Array<{
        id: number;
        name: string;
        format: string;
        total_rows: number;
        skipped_rows: number;
        status: string;
        created_at: string;
      }>;
    }>('/api/exports/history'),
  getExportHistory: (forceFresh = false) =>
    request<{
      exports: Array<{
        id: number;
        name: string;
        format: string;
        total_rows: number;
        skipped_rows: number;
        status: string;
        created_at: string;
      }>;
    }>('/api/exports/history', undefined, forceFresh),

  generateExport: async (payload: {
    format: 'readable_html' | 'txt' | 'csv' | 'json' | 'excel_xml';
    name: string;
    filters: Record<string, unknown>;
  }) => {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE}/api/exports/generate`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        45_000
      );
      if (!res.ok) {
        throw new Error(await extractErrorMessage(res));
      }
      invalidateApiCache('/api/exports/history');
      const blob = await res.blob();
      const disposition = res.headers.get('content-disposition') || '';
      const match = disposition.match(/filename="([^"]+)"/);
      const fallbackExt =
        payload.format === 'excel_xml'
          ? 'xls'
          : payload.format === 'readable_html'
            ? 'html'
            : payload.format;
      const filename = match ? match[1] : `${payload.name}.${fallbackExt}`;
      const totalRows = Number(res.headers.get('x-total-rows') || 0);
      const skippedRows = Number(res.headers.get('x-skipped-rows') || 0);
      return { blob, filename, totalRows, skippedRows };
    } catch (err) {
      throw new Error(toFriendlyErrorMessage(err, 'Could not create your download file right now. Please try again.'));
    }
  },

  downloadBackup: async () => {
    try {
      const res = await fetchWithTimeout(`${API_BASE}/api/backups/download`, undefined, 45_000);
      if (!res.ok) {
        throw new Error(await extractErrorMessage(res));
      }
      const blob = await res.blob();
      const disposition = res.headers.get('content-disposition') || '';
      const match = disposition.match(/filename="([^"]+)"/);
      return { blob, filename: match ? match[1] : 'omniradar-backup.db' };
    } catch (err) {
      throw new Error(toFriendlyErrorMessage(err, 'Could not download the backup file right now. Please try again.'));
    }
  },

  restoreBackup: async (file: File) => {
    const buffer = await file.arrayBuffer();
    return request<{ restored: boolean; message: string }>('/api/backups/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: buffer,
    });
  },

  prefetch: (section: NavSection) => {
    syncCacheEpoch();
    const last = prefetchCooldown.get(section) || 0;
    if (Date.now() - last < PREFETCH_COOLDOWN_MS) return;
    prefetchCooldown.set(section, Date.now());

    const quiet = (p: Promise<unknown>) => p.catch(() => {});

    switch (section) {
      case 'overview':
        quiet(api.getOverview());
        quiet(api.getAnalytics());
        break;
      case 'sources':
        quiet(api.getSources());
        break;
      case 'tasks':
        quiet(api.getTasks());
        quiet(api.getRuns());
        break;
      case 'price_tracker':
      case 'deals_coupons':
      case 'stock_availability':
      case 'crypto_stocks':
      case 'travel_flights':
        quiet(api.getPriceTracker());
        break;
      case 'website_changes':
      case 'competitor_monitor':
      case 'software_releases':
        quiet(api.getChanges(section));
        break;
      case 'real_estate':
      case 'job_monitor':
      case 'freelance_gigs':
      case 'news_aggregator':
      case 'research_monitor':
      case 'social_monitor':
      case 'events_tickets':
      case 'gov_legal':
      case 'custom_monitor':
        quiet(api.getItems({ module: section, page_size: 40 }));
        break;
      case 'data_explorer':
        quiet(api.getItems({ page: 1, page_size: 20, sort: 'last_seen_desc' }));
        break;
      case 'datasets':
        quiet(api.getExportHistory());
        break;
      case 'notifications':
        quiet(api.getNotifications());
        break;
      case 'reports':
        quiet(api.getReportSummary(7, ''));
        break;
      case 'integrations':
        quiet(api.getIntegrations());
        break;
      case 'settings':
        quiet(api.getSettings());
        break;
    }
  },
};
