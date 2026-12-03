export type NavSection =
  | 'overview'
  | 'sources'
  | 'tasks'
  | 'price_tracker'
  | 'deals_coupons'
  | 'stock_availability'
  | 'real_estate'
  | 'crypto_stocks'
  | 'travel_flights'
  | 'job_monitor'
  | 'freelance_gigs'
  | 'news_aggregator'
  | 'website_changes'
  | 'competitor_monitor'
  | 'software_releases'
  | 'research_monitor'
  | 'social_monitor'
  | 'events_tickets'
  | 'gov_legal'
  | 'custom_monitor'
  | 'data_explorer'
  | 'datasets'
  | 'notifications'
  | 'reports'
  | 'integrations'
  | 'settings';

export type SourceType =
  | 'auto'
  | 'html'
  | 'html_list'
  | 'html_table'
  | 'browser'
  | 'rss'
  | 'atom'
  | 'sitemap'
  | 'json'
  | 'api';

export interface FieldRule {
  field: string;
  selector: string;
  attribute?: string;
  required?: boolean;
}

export interface ExtractionConfig {
  item_selector?: string;
  items_path?: string;
  fields?: FieldRule[];
  ignored_selectors?: string[];
  keyword_filter?: string;
}

export interface MediaVideo {
  url: string;
  kind: 'video' | 'embed';
  poster?: string;
  mime?: string;
  title?: string;
}

export interface SourceRecord {
  id: number;
  name: string;
  description: string;
  url: string;
  source_type: SourceType;
  module_slug: string;
  status: 'active' | 'paused' | 'error';
  health_status: 'unknown' | 'healthy' | 'warning' | 'error' | 'blocked';
  respect_robots: number;
  extraction_config: ExtractionConfig;
  ignored_selectors: string[];
  last_collected_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
  item_count?: number;
  active_task_count?: number;
  preview_image?: string | null;
  favicon_url?: string | null;
}

export interface MonitoringTask {
  id: number;
  source_id: number;
  source_name?: string;
  source_url?: string;
  source_health?: string;
  module_slug: string;
  name: string;
  description: string;
  interval_minutes: number;
  is_active: number;
  condition_config: {
    alert_on_new?: boolean;
    alert_on_change?: boolean;
    price_below?: number | null;
    min_salary?: number | null;
    min_drop_pct?: number | null;
    min_change_words?: number | null;
    min_change_pct?: number | null;
    keyword_match?: string;
  };
  notification_channels: string[];
  next_run_at: string | null;
  last_run_at: string | null;
  last_status: string | null;
  consecutive_failures: number;
}

export interface CollectionRun {
  id: number;
  task_id: number | null;
  source_id: number;
  source_name?: string;
  module_slug: string;
  status: string;
  trigger_type: string;
  started_at: string;
  completed_at: string | null;
  duration_ms: number;
  items_discovered: number;
  items_updated: number;
  items_unchanged: number;
  error_category: string | null;
  error_message: string | null;
}

export interface CollectedItem {
  id: number;
  source_id: number;
  source_name?: string;
  module_slug: string;
  canonical_url: string;
  title: string;
  summary: string;
  price_numeric: number | null;
  currency: string | null;
  availability: string | null;
  author: string | null;
  location: string | null;
  published_at: string | null;
  is_saved: number;
  is_read: number;
  first_seen_at: string;
  last_seen_at: string;
  observation_count: number;
  normalized_data: Record<string, any>;
  previous_price?: number | null;
  pct_change?: number | null;
}

export interface ChangeEvent {
  id: number;
  source_id: number;
  source_name?: string;
  item_id: number;
  item_title?: string;
  item_url?: string;
  module_slug: string;
  change_type: string;
  summary: string;
  previous_value: string | null;
  current_value: string | null;
  diff_details: Record<string, any>;
  detected_at: string;
}

export interface SourceSpotlightResponse {
  source: SourceRecord;
  tasks: MonitoringTask[];
  recentRuns: CollectionRun[];
  items: CollectedItem[];
  recentChanges: ChangeEvent[];
  media: {
    images: Array<{ url: string; itemTitle: string; itemUrl: string }>;
    videos: Array<{
      url: string;
      kind: 'video' | 'embed';
      poster?: string;
      title?: string;
      itemTitle: string;
      itemUrl: string;
    }>;
    audio: Array<{ url: string; itemTitle: string; itemUrl: string }>;
  };
}

export interface NotificationItem {
  id: number;
  source_id: number | null;
  source_name?: string;
  module_slug: string;
  severity: 'info' | 'warning' | 'alert';
  title: string;
  message: string;
  is_read: number;
  created_at: string;
  deliveries: Array<{
    id: number;
    provider: string;
    status: string;
    response_detail: string;
    attempted_at: string;
  }>;
}

export interface IntegrationStatus {
  id: string;
  name: string;
  category: 'notification' | 'storage' | 'ai' | 'api';
  status: 'connected' | 'configured' | 'not_configured' | 'error' | 'disabled';
  description: string;
  requiredEnvVars: string[];
  details: string;
}

export interface StarterTemplate {
  id: string;
  name: string;
  description: string;
  url: string;
  source_type: SourceType;
  module_slug: string;
  category_group?: string;
  scrapes_what?: string;
  tags?: string[];
  extraction_config: ExtractionConfig;
}

export interface SourceInspectionResponse {
  ok: boolean;
  finalUrl: string;
  httpStatus: number;
  contentType: string;
  elapsedMs: number;
  inspection: {
    pageTitle: string;
    metaDescription: string;
    detectedType: string;
    detectedFeeds: Array<{ title: string; url: string; type: string }>;
    suggestedItemSelectors: Array<{ selector: string; count: number; sampleTitle: string }>;
    detectedPriceCandidates: Array<{ selector: string; text: string; numeric: number | null }>;
    headings: string[];
    linksCount: number;
    tablesCount: number;
    mediaSummary?: { images: number; videos: number; audio: number };
    previewRecords: Array<{
      title: string;
      summary: string;
      url: string;
      price_numeric: number | null;
      currency: string | null;
      availability: string | null;
      author: string | null;
      location: string | null;
      image_url?: string | null;
      media_images?: string[];
      media_videos?: MediaVideo[];
      media_audio?: string[];
      full_content?: string;
      fields: Record<string, string>;
    }>;
    warnings: string[];
  };
}

export interface AiRuntimeInfo {
  configured: boolean;
  provider: 'gemini' | 'openai_compatible' | 'anthropic' | 'ollama' | 'none';
  model: string;
  description: string;
}

export interface AiTextResponse {
  ok: boolean;
  provider: string;
  model: string;
  text: string;
  error?: string;
}

export interface SuggestedRulesResponse {
  ok: boolean;
  provider: string;
  suggestion?: {
    item_selector?: string;
    fields: Array<{ field: string; selector: string; attribute: string }>;
    rationale: string;
  };
  error?: string;
}

