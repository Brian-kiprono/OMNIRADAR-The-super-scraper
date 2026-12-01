import type {
  AiRuntimeInfo,
  AiTextResponse,
  ChangeEvent,
  CollectedItem,
  CollectionRun,
  IntegrationStatus,
  MonitoringTask,
  NotificationItem,
  SourceInspectionResponse,
  SourceRecord,
  StarterTemplate,
  SuggestedRulesResponse,
} from '../types/omniradar';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body instanceof ArrayBuffer || init?.body instanceof Uint8Array
        ? {}
        : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
  });

  if (!res.ok) {
    let msg = `Request failed (HTTP ${res.status})`;
    try {
      const data = await res.json();
      msg = data.error || data.detail || msg;
    } catch {
      // ignore non-json error
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export const api = {
  getOverview: () =>
    request<{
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
    }>('/api/overview'),

  getStarterTemplates: () => request<{ templates: StarterTemplate[] }>('/api/starter-templates'),

  getSources: (moduleSlug?: string) =>
    request<{ sources: SourceRecord[] }>(
      `/api/sources${moduleSlug ? `?module=${encodeURIComponent(moduleSlug)}` : ''}`
    ),

  getSourceDetails: (id: number) =>
    request<{ source: SourceRecord; runs: CollectionRun[]; tasks: MonitoringTask[] }>(`/api/sources/${id}`),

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

  getTasks: () => request<{ tasks: MonitoringTask[] }>('/api/tasks'),
  createTask: (payload: Record<string, unknown>) =>
    request<{ task: MonitoringTask }>('/api/tasks', { method: 'POST', body: JSON.stringify(payload) }),
  pauseTask: (id: number) => request(`/api/tasks/${id}/pause`, { method: 'POST' }),
  resumeTask: (id: number) => request(`/api/tasks/${id}/resume`, { method: 'POST' }),
  runTask: (id: number) => request<{ run: any }>(`/api/tasks/${id}/run`, { method: 'POST' }),
  deleteTask: (id: number) => request(`/api/tasks/${id}`, { method: 'DELETE' }),

  getRuns: (sourceId?: number) =>
    request<{ runs: CollectionRun[] }>(`/api/runs${sourceId ? `?source_id=${sourceId}` : ''}`),

  getItems: (params: Record<string, string | number | boolean | undefined>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '' && v !== false) {
        qs.set(k, String(v));
      }
    }
    return request<{
      items: CollectedItem[];
      pagination: { page: number; pageSize: number; total: number; totalPages: number };
    }>(`/api/items?${qs.toString()}`);
  },

  updateItem: (id: number, payload: { is_saved?: boolean; is_read?: boolean }) =>
    request(`/api/items/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  getItemHistory: (id: number) =>
    request<{ item: CollectedItem; observations: any[]; priceHistory: any[]; changes: ChangeEvent[] }>(
      `/api/items/${id}/history`
    ),

  getPriceTracker: () => request<{ products: CollectedItem[]; priceHistory: any[] }>('/api/price-tracker'),
  getChanges: (moduleSlug?: string) =>
    request<{ changes: ChangeEvent[] }>(
      `/api/changes${moduleSlug ? `?module=${encodeURIComponent(moduleSlug)}` : ''}`
    ),

  getNotifications: () => request<{ notifications: NotificationItem[] }>('/api/notifications'),
  markNotificationRead: (id: number) => request(`/api/notifications/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: () => request('/api/notifications/read-all', { method: 'POST' }),

  getIntegrations: () =>
    request<{
      integrations: IntegrationStatus[];
      preferences: {
        enabled_channels: Record<string, boolean>;
        ntfy_topic_url: string;
        dedup_window_minutes: number;
      };
    }>('/api/integrations'),

  testIntegration: (provider: string) =>
    request<{ provider: string; status: string; detail: string }>(`/api/integrations/test/${provider}`, {
      method: 'POST',
    }),

  saveNotificationSettings: (payload: Record<string, unknown>) =>
    request('/api/settings/notifications', { method: 'PUT', body: JSON.stringify(payload) }),

  getSettings: () =>
    request<{
      authMode: string;
      userAgent: string;
      minIntervalMinutes: number;
      maxConcurrentFetches: number;
      dataDir: string;
      dbPath: string;
      notificationPreferences: any;
      securityLogs: Array<{ id: number; event_type: string; target_url: string; detail: string; created_at: string }>;
    }>('/api/settings'),

  getAnalytics: () =>
    request<{
      dailyRuns: Array<{ day: string; success: number; failed: number; discovered: number }>;
      moduleDistribution: Array<{ module_name: string; module_slug: string; items_count: number; sources_count: number }>;
    }>('/api/analytics'),

  getReportSummary: (days = 7, moduleSlug = '') =>
    request<{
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
    }>(`/api/reports/summary?days=${days}${moduleSlug ? `&module=${encodeURIComponent(moduleSlug)}` : ''}`),

  getAiStatus: () => request<AiRuntimeInfo>('/api/ai/status'),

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

  getExportHistory: () =>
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
    }>('/api/exports/history'),

  generateExport: async (payload: { format: 'csv' | 'json' | 'excel_xml'; name: string; filters: Record<string, unknown> }) => {
    const res = await fetch(`${API_BASE}/api/exports/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Export failed' }));
      throw new Error(err.error || 'Export failed');
    }
    const blob = await res.blob();
    const disposition = res.headers.get('content-disposition') || '';
    const match = disposition.match(/filename="([^"]+)"/);
    const filename = match ? match[1] : `${payload.name}.${payload.format === 'excel_xml' ? 'xls' : payload.format}`;
    const totalRows = Number(res.headers.get('x-total-rows') || 0);
    const skippedRows = Number(res.headers.get('x-skipped-rows') || 0);
    return { blob, filename, totalRows, skippedRows };
  },

  downloadBackup: async () => {
    const res = await fetch(`${API_BASE}/api/backups/download`);
    if (!res.ok) throw new Error('Backup download failed');
    const blob = await res.blob();
    const disposition = res.headers.get('content-disposition') || '';
    const match = disposition.match(/filename="([^"]+)"/);
    return { blob, filename: match ? match[1] : 'omniradar-backup.db' };
  },

  restoreBackup: async (file: File) => {
    const buffer = await file.arrayBuffer();
    return request<{ restored: boolean; message: string }>('/api/backups/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: buffer,
    });
  },
};
