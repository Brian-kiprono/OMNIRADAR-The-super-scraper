import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.ts';

let dbInstance: DatabaseSync | null = null;

export interface ModuleDefinition {
  slug: string;
  name: string;
  description: string;
  category: string;
  default_source_type: string;
  default_fields_json: string;
}

export const CORE_MODULES: ModuleDefinition[] = [
  {
    slug: 'price_tracker',
    name: 'Price Drops',
    description: 'Monitor public product pages for price drops, price increases, and stock availability.',
    category: 'Commerce',
    default_source_type: 'auto',
    default_fields_json: JSON.stringify(['title', 'price', 'availability', 'url', 'image']),
  },
  {
    slug: 'deals_coupons',
    name: 'Deals & Coupons',
    description: 'Watch clearance pages, discount hubs, and promo boards for limited-time price drops.',
    category: 'Commerce',
    default_source_type: 'html_list',
    default_fields_json: JSON.stringify(['title', 'price', 'summary', 'url', 'image']),
  },
  {
    slug: 'stock_availability',
    name: 'Back in Stock',
    description: 'Track sold-out product pages and get notified immediately when inventory returns.',
    category: 'Commerce',
    default_source_type: 'auto',
    default_fields_json: JSON.stringify(['title', 'availability', 'price', 'url', 'image']),
  },
  {
    slug: 'real_estate',
    name: 'Homes & Rentals',
    description: 'Monitor public property, apartment, and rental listings for new homes and price cuts.',
    category: 'Property',
    default_source_type: 'html_list',
    default_fields_json: JSON.stringify(['title', 'price', 'location', 'summary', 'url']),
  },
  {
    slug: 'crypto_stocks',
    name: 'Crypto & Markets',
    description: 'Follow public asset tickers, market tables, and financial rate pages.',
    category: 'Finance',
    default_source_type: 'auto',
    default_fields_json: JSON.stringify(['title', 'price', 'summary', 'url']),
  },
  {
    slug: 'travel_flights',
    name: 'Travel & Fares',
    description: 'Watch public flight deal pages, hotel promos, and package rate changes.',
    category: 'Travel',
    default_source_type: 'auto',
    default_fields_json: JSON.stringify(['title', 'price', 'location', 'summary', 'url']),
  },
  {
    slug: 'competitor_monitor',
    name: 'Competitors',
    description: 'Track public pricing tiers, feature pages, product launches, and announcements.',
    category: 'Strategy',
    default_source_type: 'auto',
    default_fields_json: JSON.stringify(['title', 'price', 'summary', 'content', 'url']),
  },
  {
    slug: 'job_monitor',
    name: 'Job Openings',
    description: 'Track public job boards and career feeds for roles matching your salary goals and skills.',
    category: 'Career',
    default_source_type: 'rss',
    default_fields_json: JSON.stringify(['title', 'employer', 'location', 'salary', 'published_at', 'url']),
  },
  {
    slug: 'freelance_gigs',
    name: 'Freelance & Gigs',
    description: 'Spot new contract projects, consulting boards, and remote freelance openings.',
    category: 'Career',
    default_source_type: 'rss',
    default_fields_json: JSON.stringify(['title', 'employer', 'salary', 'summary', 'published_at', 'url']),
  },
  {
    slug: 'news_aggregator',
    name: 'News & Blogs',
    description: 'Aggregate RSS, Atom, and public editorial feeds with keyword filtering and attribution.',
    category: 'Media',
    default_source_type: 'rss',
    default_fields_json: JSON.stringify(['title', 'summary', 'author', 'published_at', 'url']),
  },
  {
    slug: 'website_changes',
    name: 'Page Changes',
    description: 'Capture page snapshots and inspect readable before-and-after diffs on selected sections.',
    category: 'Monitoring',
    default_source_type: 'html',
    default_fields_json: JSON.stringify(['title', 'content', 'summary', 'url']),
  },
  {
    slug: 'software_releases',
    name: 'Software Updates',
    description: 'Track public release notes, GitHub Atom feeds, version tags, and product changelogs.',
    category: 'Tech',
    default_source_type: 'atom',
    default_fields_json: JSON.stringify(['title', 'summary', 'author', 'published_at', 'url']),
  },
  {
    slug: 'research_monitor',
    name: 'Research Papers',
    description: 'Monitor open-access preprint repositories like arXiv Atom feeds and public research indexes.',
    category: 'Research',
    default_source_type: 'atom',
    default_fields_json: JSON.stringify(['title', 'author', 'summary', 'published_at', 'url']),
  },
  {
    slug: 'social_monitor',
    name: 'Discussions',
    description: 'Follow official community RSS/JSON feeds and track trending topics and discussions.',
    category: 'Community',
    default_source_type: 'rss',
    default_fields_json: JSON.stringify(['title', 'author', 'summary', 'published_at', 'url']),
  },
  {
    slug: 'events_tickets',
    name: 'Events & Tickets',
    description: 'Watch public event calendars, conferences, workshops, and ticket availability pages.',
    category: 'Lifestyle',
    default_source_type: 'auto',
    default_fields_json: JSON.stringify(['title', 'location', 'published_at', 'summary', 'url']),
  },
  {
    slug: 'gov_legal',
    name: 'Grants & Public Notices',
    description: 'Track scholarships, research grants, government notices, policy updates, and public records.',
    category: 'Public',
    default_source_type: 'auto',
    default_fields_json: JSON.stringify(['title', 'summary', 'published_at', 'url']),
  },
  {
    slug: 'dataset_builder',
    name: 'Dataset Builder',
    description: 'Filter, deduplicate, normalize, and export structured CSV, JSON, and Excel datasets.',
    category: 'Data',
    default_source_type: 'json',
    default_fields_json: JSON.stringify(['title', 'url', 'published_at', 'summary']),
  },
  {
    slug: 'custom_monitor',
    name: 'Custom Watchers',
    description: 'Build reusable watchers for any permitted HTML, table, sitemap, RSS, Atom, or JSON link.',
    category: 'Custom',
    default_source_type: 'auto',
    default_fields_json: JSON.stringify(['title', 'summary', 'price', 'url']),
  },
];

export function initializeDatabase(customDbPath?: string): DatabaseSync {
  const targetPath = customDbPath || config.dbPath;
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA temp_store = MEMORY;');
  db.exec('PRAGMA cache_size = -16000;');
  if (targetPath !== ':memory:') {
    db.exec('PRAGMA mmap_size = 134217728;');
  }
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      email TEXT,
      role TEXT NOT NULL DEFAULT 'owner',
      auth_provider TEXT NOT NULL DEFAULT 'single_user_local',
      password_hash TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS modules (
      slug TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      default_source_type TEXT NOT NULL,
      default_fields_json TEXT NOT NULL,
      is_enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL DEFAULT 1,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL,
      source_type TEXT NOT NULL,
      module_slug TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      health_status TEXT NOT NULL DEFAULT 'unknown',
      respect_robots INTEGER NOT NULL DEFAULT 1,
      extraction_config TEXT NOT NULL DEFAULT '{}',
      ignored_selectors TEXT NOT NULL DEFAULT '[]',
      last_collected_at TEXT,
      last_success_at TEXT,
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (module_slug) REFERENCES modules(slug)
    );

    CREATE TABLE IF NOT EXISTS monitoring_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL DEFAULT 1,
      source_id INTEGER NOT NULL,
      module_slug TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      interval_minutes INTEGER NOT NULL DEFAULT 60,
      is_active INTEGER NOT NULL DEFAULT 1,
      condition_config TEXT NOT NULL DEFAULT '{}',
      notification_channels TEXT NOT NULL DEFAULT '["in_app"]',
      next_run_at TEXT,
      last_run_at TEXT,
      last_status TEXT,
      consecutive_failures INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE CASCADE,
      FOREIGN KEY (module_slug) REFERENCES modules(slug)
    );

    CREATE TABLE IF NOT EXISTS collection_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER,
      source_id INTEGER NOT NULL,
      module_slug TEXT NOT NULL,
      status TEXT NOT NULL,
      trigger_type TEXT NOT NULL DEFAULT 'manual',
      started_at TEXT NOT NULL,
      completed_at TEXT,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      items_discovered INTEGER NOT NULL DEFAULT 0,
      items_updated INTEGER NOT NULL DEFAULT 0,
      items_unchanged INTEGER NOT NULL DEFAULT 0,
      error_category TEXT,
      error_message TEXT,
      log_entries TEXT NOT NULL DEFAULT '[]',
      FOREIGN KEY (task_id) REFERENCES monitoring_tasks(id) ON DELETE SET NULL,
      FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS collected_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL DEFAULT 1,
      source_id INTEGER NOT NULL,
      task_id INTEGER,
      module_slug TEXT NOT NULL,
      stable_key TEXT NOT NULL,
      canonical_url TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      content_hash TEXT NOT NULL,
      normalized_data TEXT NOT NULL DEFAULT '{}',
      raw_excerpt TEXT NOT NULL DEFAULT '',
      price_numeric REAL,
      currency TEXT,
      availability TEXT,
      author TEXT,
      location TEXT,
      published_at TEXT,
      is_saved INTEGER NOT NULL DEFAULT 0,
      is_read INTEGER NOT NULL DEFAULT 0,
      is_removed INTEGER NOT NULL DEFAULT 0,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      observation_count INTEGER NOT NULL DEFAULT 1,
      UNIQUE(source_id, stable_key),
      FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE CASCADE,
      FOREIGN KEY (task_id) REFERENCES monitoring_tasks(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS item_observations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL,
      run_id INTEGER NOT NULL,
      content_hash TEXT NOT NULL,
      observed_data TEXT NOT NULL DEFAULT '{}',
      price_numeric REAL,
      availability TEXT,
      observed_at TEXT NOT NULL,
      FOREIGN KEY (item_id) REFERENCES collected_items(id) ON DELETE CASCADE,
      FOREIGN KEY (run_id) REFERENCES collection_runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS price_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL,
      source_id INTEGER NOT NULL,
      run_id INTEGER NOT NULL,
      price_numeric REAL NOT NULL,
      previous_price REAL,
      price_diff REAL,
      pct_change REAL,
      currency TEXT NOT NULL DEFAULT 'USD',
      availability TEXT,
      source_url TEXT NOT NULL DEFAULT '',
      observed_at TEXT NOT NULL,
      FOREIGN KEY (item_id) REFERENCES collected_items(id) ON DELETE CASCADE,
      FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE CASCADE,
      FOREIGN KEY (run_id) REFERENCES collection_runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS change_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id INTEGER NOT NULL,
      task_id INTEGER,
      item_id INTEGER,
      run_id INTEGER,
      module_slug TEXT NOT NULL,
      change_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      previous_value TEXT,
      current_value TEXT,
      diff_details TEXT NOT NULL DEFAULT '{}',
      detected_at TEXT NOT NULL,
      FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE CASCADE,
      FOREIGN KEY (task_id) REFERENCES monitoring_tasks(id) ON DELETE SET NULL,
      FOREIGN KEY (item_id) REFERENCES collected_items(id) ON DELETE CASCADE,
      FOREIGN KEY (run_id) REFERENCES collection_runs(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL DEFAULT 1,
      source_id INTEGER,
      task_id INTEGER,
      change_event_id INTEGER,
      module_slug TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info',
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      dedup_key TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE SET NULL,
      FOREIGN KEY (task_id) REFERENCES monitoring_tasks(id) ON DELETE SET NULL,
      FOREIGN KEY (change_event_id) REFERENCES change_events(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS notification_deliveries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      notification_id INTEGER NOT NULL,
      provider TEXT NOT NULL,
      status TEXT NOT NULL,
      response_detail TEXT NOT NULL DEFAULT '',
      attempted_at TEXT NOT NULL,
      FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dataset_exports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      format TEXT NOT NULL,
      filters_json TEXT NOT NULL DEFAULT '{}',
      total_rows INTEGER NOT NULL DEFAULT 0,
      skipped_rows INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'completed',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS security_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      target_url TEXT NOT NULL DEFAULT '',
      detail TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sources_module ON sources(module_slug);
    CREATE INDEX IF NOT EXISTS idx_sources_status ON sources(status);
    CREATE INDEX IF NOT EXISTS idx_sources_updated ON sources(updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_tasks_active_next ON monitoring_tasks(is_active, next_run_at);
    CREATE INDEX IF NOT EXISTS idx_tasks_source_active ON monitoring_tasks(source_id, is_active);
    CREATE INDEX IF NOT EXISTS idx_runs_source_started ON collection_runs(source_id, started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_runs_status_started ON collection_runs(status, started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_items_module_seen ON collected_items(module_slug, last_seen_at DESC);
    CREATE INDEX IF NOT EXISTS idx_items_source_seen ON collected_items(source_id, last_seen_at DESC);
    CREATE INDEX IF NOT EXISTS idx_items_hash ON collected_items(content_hash);
    CREATE INDEX IF NOT EXISTS idx_price_item_time ON price_history(item_id, observed_at ASC);
    CREATE INDEX IF NOT EXISTS idx_price_source_obs ON price_history(source_id, observed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_changes_detected ON change_events(detected_at DESC);
    CREATE INDEX IF NOT EXISTS idx_changes_module_detected ON change_events(module_slug, detected_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(is_read, created_at DESC);
  `);

  const now = new Date().toISOString();

  // Ensure local single-user owner exists
  db.prepare(
    `INSERT OR IGNORE INTO users (id, username, email, role, auth_provider, is_active, created_at)
     VALUES (1, 'local-owner', NULL, 'owner', 'single_user_local', 1, ?)`
  ).run(now);

  // Seed core module definitions
  const insertModule = db.prepare(
    `INSERT OR REPLACE INTO modules (slug, name, description, category, default_source_type, default_fields_json, is_enabled)
     VALUES (?, ?, ?, ?, ?, ?, 1)`
  );
  for (const mod of CORE_MODULES) {
    insertModule.run(
      mod.slug,
      mod.name,
      mod.description,
      mod.category,
      mod.default_source_type,
      mod.default_fields_json
    );
  }

  return db;
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    dbInstance = initializeDatabase();
  }
  return dbInstance;
}

export function setDbForTesting(db: DatabaseSync | null): void {
  dbInstance = db;
}

export function resetDbConnection(): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors
    }
    dbInstance = null;
  }
}
