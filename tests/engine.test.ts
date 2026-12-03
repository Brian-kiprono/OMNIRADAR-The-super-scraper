import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initializeDatabase, setDbForTesting } from '../server/db/database.ts';
import { resolveAiRuntime } from '../server/engine/ai.ts';
import { executeCollectionRun } from '../server/engine/collector.ts';
import { detectChanges } from '../server/engine/changeDetector.ts';
import { buildDatasetExport, validateAndRestoreDatabase } from '../server/engine/exporter.ts';
import { inspectPageStructure, runExtraction } from '../server/engine/extractor.ts';
import { safeFetch } from '../server/engine/fetcher.ts';
import {
  computeContentHash,
  computeStableKey,
  normalizeUrl,
  parsePriceValue,
  parseSalaryValue,
} from '../server/engine/normalizer.ts';
import { dispatchNotification } from '../server/engine/notifications.ts';
import { createApiRouter } from '../server/routes/api.ts';
import { isPathAllowedByRules, parseRobotsTxt } from '../server/security/robots.ts';
import { isRestrictedIp, validateOutboundUrl, validateUrlSyntax } from '../server/security/ssrf.ts';

describe('OMNIRADAR Security & SSRF Protection', () => {
  it('blocks private IPv4, IPv6, loopback, and cloud metadata endpoints', async () => {
    expect(validateUrlSyntax('http://localhost:3000').valid).toBe(false);
    expect(validateUrlSyntax('http://127.0.0.1/admin').valid).toBe(false);
    expect(validateUrlSyntax('http://169.254.169.254/latest/meta-data/').valid).toBe(false);
    expect(validateUrlSyntax('file:///etc/passwd').valid).toBe(false);
    expect(validateUrlSyntax('https://user:pass@example.com').valid).toBe(false);

    expect(isRestrictedIp('10.10.1.5')).toBe(true);
    expect(isRestrictedIp('172.16.5.4')).toBe(true);
    expect(isRestrictedIp('192.168.0.1')).toBe(true);
    expect(isRestrictedIp('::1')).toBe(true);
    expect(isRestrictedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isRestrictedIp('93.184.216.34')).toBe(false);

    // DNS rebinding / internal resolution check
    const rebindCheck = await validateOutboundUrl('https://rebind.example.com', async () => [
      { address: '127.0.0.1', family: 4 },
    ]);
    expect(rebindCheck.valid).toBe(false);
    expect(rebindCheck.reason).toContain('SSRF');
  });

  it('blocks HTTP redirects targeting internal addresses', async () => {
    const mockFetch = async () =>
      new Response(null, {
        status: 302,
        headers: { location: 'http://169.254.169.254/latest/meta-data/' },
      });

    const result = await safeFetch('https://public.example.com/start', {
      respectRobots: false,
      fetchImpl: mockFetch as typeof fetch,
      lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
    });
    expect(result.ok).toBe(false);
    expect(result.errorCategory).toBe('ssrf_blocked');
  });

  it('parses and enforces robots.txt disallow rules', () => {
    const rules = parseRobotsTxt(
      'User-agent: *\nDisallow: /private/\nAllow: /private/public-feed\n'
    );
    expect(isPathAllowedByRules('/private/secret', rules.disallowPaths, rules.allowPaths)).toBe(false);
    expect(isPathAllowedByRules('/private/public-feed', rules.disallowPaths, rules.allowPaths)).toBe(true);
    expect(isPathAllowedByRules('/products', rules.disallowPaths, rules.allowPaths)).toBe(true);
  });
});

describe('OMNIRADAR Extraction, Normalization, Deduplication & Change Detection', () => {
  beforeEach(() => {
    const memDb = initializeDatabase(':memory:');
    setDbForTesting(memDb);
  });

  afterEach(() => {
    setDbForTesting(null);
  });

  it('normalizes URLs, strips tracking params, and parses prices accurately', () => {
    const u1 = normalizeUrl('https://Example.COM/item/?utm_source=x&fbclid=y&id=7');
    const u2 = normalizeUrl('https://example.com/item?id=7');
    expect(u1).toBe(u2);

    const p1 = parsePriceValue('$1,249.99');
    expect(p1.numeric).toBe(1249.99);
    expect(p1.currency).toBe('USD');

    const k1 = computeStableKey(1, u1, undefined, 'Item');
    const k2 = computeStableKey(1, u2, undefined, 'Item');
    expect(k1).toBe(k2);
  });

  it('extracts HTML, RSS, Atom, and JSON cleanly and inspects page structure', () => {
    const html = `
      <html><head><title>Studio Mic</title><link rel="alternate" type="application/rss+xml" title="Updates" href="/feed.xml" /></head>
      <body>
        <div class="product_main"><h1>Studio Mic Pro</h1><p class="price_color">$499.00</p><p class="instock">In stock</p></div>
      </body></html>
    `;
    const inspection = inspectPageStructure(html, 'text/html', 'https://shop.example.com/mic', 'html', 'price_tracker', {
      fields: [
        { field: 'title', selector: '.product_main h1', attribute: 'text' },
        { field: 'price', selector: '.price_color', attribute: 'text' },
        { field: 'availability', selector: '.instock', attribute: 'text' },
      ],
    });
    expect(inspection.detectedFeeds.length).toBe(1);
    expect(inspection.detectedPriceCandidates[0].numeric).toBe(499);
    expect(inspection.previewRecords[0].title).toBe('Studio Mic Pro');

    const rss = `<?xml version="1.0"?><rss version="2.0"><channel><title>Jobs</title><item><title>Python Engineer</title><link>https://jobs.example.com/1</link><description>Remote FastAPI role</description></item></channel></rss>`;
    const rssRes = runExtraction(rss, 'application/rss+xml', 'https://jobs.example.com/rss', 'rss', 'job_monitor');
    expect(rssRes.records).toHaveLength(1);
    expect(rssRes.records[0].title).toBe('Python Engineer');

    const jsonPayload = JSON.stringify({ items: [{ id: 'a1', title: 'Release v2', price: 29.5 }] });
    const jsonRes = runExtraction(jsonPayload, 'application/json', 'https://api.example.com/releases', 'json', 'custom_monitor');
    expect(jsonRes.records[0].price_numeric).toBe(29.5);

    const jsonLdHtml = `
      <html>
        <head>
          <meta property="og:image" content="https://cdn.example.com/headphones.jpg" />
          <script type="application/ld+json">
            {"@context":"https://schema.org","@type":"Product","name":"Wireless ANC Headphones","offers":{"@type":"Offer","price":"199.95","priceCurrency":"USD","availability":"https://schema.org/InStock"}}
          </script>
        </head>
        <body><div>Store Page</div></body>
      </html>
    `;
    const ldRes = runExtraction(jsonLdHtml, 'text/html', 'https://shop.example.com/anc', 'auto', 'price_tracker');
    expect(ldRes.records).toHaveLength(1);
    expect(ldRes.records[0].title).toBe('Wireless ANC Headphones');
    expect(ldRes.records[0].price_numeric).toBe(199.95);
    expect(ldRes.records[0].currency).toBe('USD');
    expect(ldRes.records[0].availability).toBe('In Stock');
    expect(ldRes.records[0].image_url).toBe('https://cdn.example.com/headphones.jpg');

    const gridHtml = `
      <html><body>
        <article><h2><a href="/p/1">Item One</a></h2><span>$19.00</span></article>
        <article><h2><a href="/p/2">Item Two</a></h2><span>$29.00</span></article>
        <article><h2><a href="/p/3">Item Three</a></h2><span>$39.00</span></article>
      </body></html>
    `;
    const autoGrid = runExtraction(gridHtml, 'text/html', 'https://shop.example.com/', 'auto', 'price_tracker');
    expect(autoGrid.records).toHaveLength(3);
    expect(autoGrid.records[1].price_numeric).toBe(29);
  });

  it('runs end-to-end collection, deduplicates identical runs, detects price drops, notifies, and exports CSV safely', async () => {
    const db = initializeDatabase(':memory:');
    setDbForTesting(db);

    const now = new Date().toISOString();
    const srcIns = db
      .prepare(
        `INSERT INTO sources (user_id, name, description, url, source_type, module_slug, status, health_status, respect_robots, extraction_config, created_at, updated_at)
         VALUES (1, 'Monitor', '', 'https://shop.example.com/p1', 'html', 'price_tracker', 'active', 'unknown', 0, ?, ?, ?)`
      )
      .run(
        JSON.stringify({
          fields: [
            { field: 'title', selector: 'h1', attribute: 'text' },
            { field: 'price', selector: '.price', attribute: 'text' },
            { field: 'availability', selector: '.stock', attribute: 'text' },
          ],
        }),
        now,
        now
      );
    const sourceId = Number(srcIns.lastInsertRowid);

    const taskIns = db
      .prepare(
        `INSERT INTO monitoring_tasks (user_id, source_id, module_slug, name, interval_minutes, is_active, condition_config, notification_channels, created_at, updated_at)
         VALUES (1, ?, 'price_tracker', 'Price Drop Watch', 15, 1, ?, '["in_app"]', ?, ?)`
      )
      .run(sourceId, JSON.stringify({ price_below: 450 }), now, now);
    const taskId = Number(taskIns.lastInsertRowid);

    let currentPrice = '$500.00';
    const mockFetch = async () =>
      new Response(
        `<html><body><h1>=Formula Injection Guard Product</h1><span class="price">${currentPrice}</span><span class="stock">In Stock</span></body></html>`,
        { status: 200, headers: { 'content-type': 'text/html' } }
      );
    const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];

    // Run 1: discovers 1 new item
    const run1 = await executeCollectionRun({
      sourceId,
      taskId,
      fetchOptions: { respectRobots: false, fetchImpl: mockFetch as typeof fetch, lookupFn: publicLookup },
    });
    expect(run1.status).toBe('completed');
    expect(run1.itemsDiscovered).toBe(1);

    // Run 2 (same content): 0 new, 0 updated, 1 unchanged (deduplicated!)
    const run2 = await executeCollectionRun({
      sourceId,
      taskId,
      fetchOptions: { respectRobots: false, fetchImpl: mockFetch as typeof fetch, lookupFn: publicLookup },
    });
    expect(run2.itemsDiscovered).toBe(0);
    expect(run2.itemsUnchanged).toBe(1);

    // Run 3 (price drops below $450): detects price_drop + creates in-app notification
    currentPrice = '$420.00';
    const run3 = await executeCollectionRun({
      sourceId,
      taskId,
      fetchOptions: { respectRobots: false, fetchImpl: mockFetch as typeof fetch, lookupFn: publicLookup },
    });
    expect(run3.itemsUpdated).toBe(1);
    expect(run3.changesDetected).toBe(1);

    const prices = db.prepare(`SELECT * FROM price_history ORDER BY id ASC`).all() as any[];
    expect(prices).toHaveLength(2);
    expect(prices[1].previous_price).toBe(500);
    expect(prices[1].price_numeric).toBe(420);
    expect(prices[1].pct_change).toBe(-16);

    const notifs = db.prepare(`SELECT * FROM notifications`).all() as any[];
    expect(notifs.length).toBeGreaterThanOrEqual(1);

    // Notification deduplication check
    const dupNotif = await dispatchNotification({
      sourceId,
      moduleSlug: 'price_tracker',
      title: 'Duplicate Test',
      message: 'Body',
      dedupBasis: 'same-alert',
    });
    const dupNotif2 = await dispatchNotification({
      sourceId,
      moduleSlug: 'price_tracker',
      title: 'Duplicate Test',
      message: 'Body',
      dedupBasis: 'same-alert',
    });
    expect(dupNotif.created).toBe(true);
    expect(dupNotif2.deduplicated).toBe(true);

    // CSV Export with UTF-8 BOM, friendly headers, and formula injection neutralization
    const csvExport = buildDatasetExport('csv', 'test-export', { moduleSlug: 'price_tracker' });
    expect(csvExport.totalRows).toBe(1);
    expect(csvExport.content.startsWith('\uFEFFWebsite,Category,Title,Price')).toBe(true);
    expect(csvExport.content).toContain("'=Formula Injection Guard Product");

    // Kid-friendly Easy-Read HTML & Plain Text exports with zero raw snake_case headers
    const htmlExport = buildDatasetExport('readable_html', 'kids-story', { moduleSlug: 'price_tracker' });
    expect(htmlExport.mimeType).toContain('text/html');
    expect(htmlExport.filename).toBe('kids-story.html');
    expect(htmlExport.content).toContain('What OMNIRADAR Found for You');
    expect(htmlExport.content).toContain('Price Drops');
    expect(htmlExport.content).toContain('Print or Save as PDF');
    expect(htmlExport.content).not.toContain('price_tracker');

    const txtExport = buildDatasetExport('txt', 'kids-note', { moduleSlug: 'price_tracker' });
    expect(txtExport.mimeType).toContain('text/plain');
    expect(txtExport.filename).toBe('kids-note.txt');
    expect(txtExport.content).toContain('WHAT OMNIRADAR FOUND FOR YOU');
    expect(txtExport.content).toContain('From: Monitor (Price Drops)');
    expect(txtExport.content).toContain('Price: USD 420.00');
    expect(txtExport.content).not.toContain('module_slug');

    // Reject invalid restore payload
    const badRestore = validateAndRestoreDatabase(Buffer.from('not-a-sqlite-file'));
    expect(badRestore.restored).toBe(false);
  });

  it('detects meaningful change thresholds correctly', () => {
    const hash1 = computeContentHash({ title: 'Phone', price: 500 });
    const changes = detectChanges(
      {
        id: 1,
        title: 'Phone',
        summary: '',
        content_hash: hash1,
        price_numeric: 500,
        currency: 'USD',
        availability: 'In Stock',
        raw_excerpt: 'Phone $500',
        normalized_data: '{}',
      },
      {
        title: 'Phone',
        summary: '',
        content_hash: computeContentHash({ title: 'Phone', price: 475 }),
        price_numeric: 475,
        currency: 'USD',
        availability: 'In Stock',
        raw_excerpt: 'Phone $475',
        fields: {},
      },
      'price_tracker',
      { min_drop_pct: 10 }
    );
    expect(changes[0].changeType).toBe('price_drop');
    expect(changes[0].shouldNotify).toBe(false); // 5% drop < 10% threshold
  });

  it('extracts HTML tables and XML sitemaps and parses salary & content thresholds', () => {
    // 1. Salary parsing ($120k, ranges, hourly)
    expect(parseSalaryValue('Senior Engineer ($95k - $130k remote)').maxAnnual).toBe(130000);
    expect(parseSalaryValue('$55/hr contract').maxAnnual).toBe(55 * 2080);

    // 2. html_table extraction
    const tableHtml = `
      <html><body><table>
        <thead><tr><th>Role</th><th>Salary</th></tr></thead>
        <tbody>
          <tr><td><a href="/jobs/1">Backend Engineer</a></td><td>$140,000</td></tr>
          <tr><td><a href="/jobs/2">Support Specialist</a></td><td>$55,000</td></tr>
        </tbody>
      </table></body></html>
    `;
    const tblRes = runExtraction(tableHtml, 'text/html', 'https://careers.example.com', 'html_table', 'job_monitor');
    expect(tblRes.records).toHaveLength(2);
    expect(tblRes.records[0].title).toBe('Backend Engineer');
    expect(tblRes.records[0].fields.salary_max_annual).toBe('140000');

    // 3. sitemap extraction
    const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc>https://blog.example.com/posts/new-release-guide</loc><lastmod>2026-12-01</lastmod></url>
      </urlset>`;
    const smRes = runExtraction(sitemapXml, 'application/xml', 'https://blog.example.com/sitemap.xml', 'sitemap', 'news_aggregator');
    expect(smRes.detectedType).toBe('sitemap');
    expect(smRes.records).toHaveLength(1);
    expect(smRes.records[0].title).toBe('new release guide');

    // 4. Job salary alert filter
    const highPayJob = detectChanges(
      null,
      {
        title: 'Staff Python Engineer ($150,000)',
        summary: 'Remote',
        content_hash: 'h1',
        price_numeric: null,
        currency: null,
        availability: null,
        raw_excerpt: 'Staff Python Engineer $150,000',
        fields: {},
      },
      'job_monitor',
      { min_salary: 120000 }
    );
    expect(highPayJob[0].shouldNotify).toBe(true);

    const lowPayJob = detectChanges(
      null,
      {
        title: 'Junior Intern ($45,000)',
        summary: 'Remote',
        content_hash: 'h2',
        price_numeric: null,
        currency: null,
        availability: null,
        raw_excerpt: 'Junior Intern $45,000',
        fields: {},
      },
      'job_monitor',
      { min_salary: 120000 }
    );
    expect(lowPayJob[0].shouldNotify).toBe(false);

    // 5. Content word + percentage threshold ignores tiny edits
    const tinyEdit = detectChanges(
      {
        id: 5,
        title: 'Policy Page',
        summary: 'Terms and conditions for annual membership renewal across all regions',
        content_hash: 'old-hash',
        price_numeric: null,
        currency: null,
        availability: null,
        raw_excerpt: 'Terms and conditions for annual membership renewal across all regions and departments today',
        normalized_data: '{}',
      },
      {
        title: 'Policy Page',
        summary: 'Terms and conditions for annual membership renewal across all regions',
        content_hash: 'new-hash',
        price_numeric: null,
        currency: null,
        availability: null,
        raw_excerpt: 'Terms and conditions for annual membership renewal across all regions and departments updated',
        fields: {},
      },
      'website_changes',
      { min_change_words: 10, min_change_pct: 25 }
    );
    expect(tinyEdit[0].shouldNotify).toBe(false);
  });
});

describe('OMNIRADAR Universal AI Runtime & API Routes', () => {
  const savedEnv: Record<string, string | undefined> = {};
  const keys = ['GEMINI_API_KEY', 'AI_PROVIDER', 'AI_API_KEY', 'AI_BASE_URL', 'AI_MODEL'];

  beforeEach(() => {
    for (const k of keys) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
    const memDb = initializeDatabase(':memory:');
    setDbForTesting(memDb);
  });

  afterEach(() => {
    for (const k of keys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
    setDbForTesting(null);
  });

  it('resolves Gemini, Ollama, Anthropic, OpenAI-compatible, and local unconfigured states', () => {
    expect(resolveAiRuntime().configured).toBe(false);
    expect(resolveAiRuntime().provider).toBe('none');

    process.env.GEMINI_API_KEY = 'test-gemini-key';
    expect(resolveAiRuntime().configured).toBe(true);
    expect(resolveAiRuntime().provider).toBe('gemini');
    expect(resolveAiRuntime().model).toBe('gemini-4-hydrogen');

    delete process.env.GEMINI_API_KEY;
    process.env.AI_PROVIDER = 'ollama';
    process.env.AI_BASE_URL = 'http://127.0.0.1:11434/v1';
    process.env.AI_MODEL = 'llama3.2';
    expect(resolveAiRuntime().configured).toBe(true);
    expect(resolveAiRuntime().provider).toBe('ollama');
    expect(resolveAiRuntime().model).toBe('llama3.2');

    process.env.AI_PROVIDER = 'anthropic';
    process.env.AI_API_KEY = 'test-ant';
    delete process.env.AI_MODEL;
    expect(resolveAiRuntime().provider).toBe('anthropic');

    process.env.AI_PROVIDER = 'openai_compatible';
    process.env.AI_BASE_URL = 'https://api.openai.com/v1';
    expect(resolveAiRuntime().provider).toBe('openai_compatible');
  });

  it('enforces SSRF checks and honest 503 AI status on Express API routes', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api', createApiRouter());

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      const base = `http://127.0.0.1:${port}`;

      const healthRes = await fetch(`${base}/api/health`);
      expect(healthRes.status).toBe(200);
      const healthJson = (await healthRes.json()) as { modules_loaded: number };
      expect(healthJson.modules_loaded).toBeGreaterThanOrEqual(18);

      const aiStatusRes = await fetch(`${base}/api/ai/status`);
      expect(aiStatusRes.status).toBe(200);
      const aiJson = (await aiStatusRes.json()) as { configured: boolean; provider: string };
      expect(aiJson.configured).toBe(false);

      const ssrfRes = await fetch(`${base}/api/sources/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'http://127.0.0.1:3000/secret' }),
      });
      expect(ssrfRes.status).toBe(400);

      const aiSuggestRes = await fetch(`${base}/api/ai/suggest-rules`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://example.com' }),
      });
      expect(aiSuggestRes.status).toBe(503);

      const createAutoRes = await fetch(`${base}/api/sources`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Auto Watch Test',
          url: 'https://example.com/deals',
          source_type: 'auto',
          module_slug: 'price_tracker',
          create_task: false,
          run_immediately: false,
        }),
      });
      expect(createAutoRes.status).toBe(201);
      const createdJson = (await createAutoRes.json()) as { source: { source_type: string } };
      expect(createdJson.source.source_type).toBe('auto');

      const badIdRes = await fetch(`${base}/api/sources/not-a-number`);
      expect(badIdRes.status).toBe(400);

      const badTaskIdRes = await fetch(`${base}/api/tasks/abc/run`, { method: 'POST' });
      expect(badTaskIdRes.status).toBe(400);

      const notFoundRes = await fetch(`${base}/api/does-not-exist`);
      expect(notFoundRes.status).toBe(404);
      const notFoundJson = (await notFoundRes.json()) as { error: string };
      expect(notFoundJson.error).toBeTruthy();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('handles malformed JSON cleanly via server createApp() error boundary', async () => {
    const { createApp } = await import('../server.ts');
    const app = await createApp();
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      const badJsonRes = await fetch(`http://127.0.0.1:${port}/api/sources`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"broken_json": ',
      });
      expect(badJsonRes.status).toBe(400);
      const errBody = (await badJsonRes.json()) as { error: string };
      expect(errBody.error).toContain('Invalid JSON');

      // Verify gzip compression and consolidated overview/analytics responses
      const ovRes = await fetch(`http://127.0.0.1:${port}/api/overview`, {
        headers: { 'Accept-Encoding': 'gzip' },
      });
      expect(ovRes.status).toBe(200);
      const ovJson = (await ovRes.json()) as { stats: { totalSources: number } };
      expect(ovJson.stats.totalSources).toBe(0);

      const tplRes = await fetch(`http://127.0.0.1:${port}/api/starter-templates`, {
        headers: { 'Accept-Encoding': 'gzip' },
      });
      expect(tplRes.status).toBe(200);
      expect(tplRes.headers.get('content-encoding')).toBe('gzip');
      const tplJson = (await tplRes.json()) as { templates: unknown[] };
      expect(tplJson.templates.length).toBeGreaterThanOrEqual(5);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('extracts images, videos, embeds, audio, and full content universally and serves /api/sources/:id/spotlight', async () => {
    const htmlWithMedia = `
      <html>
        <head>
          <title>Creator Studio Launch</title>
          <link rel="icon" href="/favicon.ico" />
          <meta property="og:image" content="https://cdn.example.com/hero.jpg" />
          <meta property="og:video" content="https://cdn.example.com/launch.mp4" />
        </head>
        <body>
          <main>
            <h1>Creator Studio Launch</h1>
            <p>Full product walkthrough with gallery images, embedded demo video, and podcast clip.</p>
            <img src="https://cdn.example.com/gallery-1.jpg" alt="Gallery 1" />
            <img srcset="https://cdn.example.com/small.jpg 400w, https://cdn.example.com/large.jpg 1200w" alt="Large" />
            <video poster="https://cdn.example.com/poster.jpg"><source src="https://cdn.example.com/demo.webm" type="video/webm" /></video>
            <iframe src="https://www.youtube.com/watch?v=dQw4w9WgXcQ"></iframe>
            <audio src="https://cdn.example.com/episode-1.mp3"></audio>
          </main>
        </body>
      </html>
    `;
    const htmlMediaRes = runExtraction(htmlWithMedia, 'text/html', 'https://creator.example.com/post', 'auto', 'custom_monitor');
    expect(htmlMediaRes.records).toHaveLength(1);
    const rec = htmlMediaRes.records[0];
    expect(rec.media_images).toContain('https://cdn.example.com/hero.jpg');
    expect(rec.media_images).toContain('https://cdn.example.com/gallery-1.jpg');
    expect(rec.media_images).toContain('https://cdn.example.com/large.jpg');
    expect(rec.media_videos.some((v) => v.url === 'https://cdn.example.com/launch.mp4' && v.kind === 'video')).toBe(true);
    expect(rec.media_videos.some((v) => v.url === 'https://cdn.example.com/demo.webm' && v.kind === 'video')).toBe(true);
    expect(rec.media_videos.some((v) => v.url === 'https://www.youtube.com/embed/dQw4w9WgXcQ' && v.kind === 'embed')).toBe(true);
    expect(rec.media_audio).toContain('https://cdn.example.com/episode-1.mp3');
    expect(rec.favicon_url).toBe('https://creator.example.com/favicon.ico');
    expect(rec.full_content).toContain('Full product walkthrough');

    // YouTube Atom feed extraction
    const ytAtom = `<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
        <title>Science Channel</title>
        <entry>
          <yt:videoId>abc123XYZ99</yt:videoId>
          <title>Deep Ocean Discovery</title>
          <link rel="alternate" href="https://www.youtube.com/watch?v=abc123XYZ99"/>
          <media:group>
            <media:thumbnail url="https://i.ytimg.com/vi/abc123XYZ99/hqdefault.jpg"/>
            <media:description>Exploring thermal vents.</media:description>
          </media:group>
        </entry>
      </feed>`;
    const ytRes = runExtraction(ytAtom, 'application/atom+xml', 'https://www.youtube.com/feeds/videos.xml?channel_id=1', 'atom', 'news_aggregator');
    expect(ytRes.records).toHaveLength(1);
    expect(ytRes.records[0].media_images).toContain('https://i.ytimg.com/vi/abc123XYZ99/hqdefault.jpg');
    expect(ytRes.records[0].media_videos.some((v) => v.url === 'https://www.youtube.com/embed/abc123XYZ99' && v.kind === 'embed')).toBe(true);

    // End-to-end collection deduplication + spotlight endpoint
    const db = initializeDatabase(':memory:');
    setDbForTesting(db);
    const now = new Date().toISOString();
    const sRes = db
      .prepare(
        `INSERT INTO sources (user_id, name, description, url, source_type, module_slug, status, health_status, respect_robots, extraction_config, created_at, updated_at)
         VALUES (1, 'Studio Site', '', 'https://creator.example.com/post', 'auto', 'custom_monitor', 'active', 'unknown', 0, '{}', ?, ?)`
      )
      .run(now, now);
    const sourceId = Number(sRes.lastInsertRowid);
    const mockFetch = async () =>
      new Response(htmlWithMedia, { status: 200, headers: { 'content-type': 'text/html' } });
    const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];

    const r1 = await executeCollectionRun({
      sourceId,
      fetchOptions: { respectRobots: false, fetchImpl: mockFetch as typeof fetch, lookupFn: publicLookup },
    });
    expect(r1.itemsDiscovered).toBe(1);

    // Identical re-scrape stays deduplicated with 0 false change_events
    const r2 = await executeCollectionRun({
      sourceId,
      fetchOptions: { respectRobots: false, fetchImpl: mockFetch as typeof fetch, lookupFn: publicLookup },
    });
    expect(r2.itemsUnchanged).toBe(1);
    expect(r2.changesDetected).toBe(0);

    const app = express();
    app.use(express.json());
    app.use('/api', createApiRouter());
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      const spotRes = await fetch(`http://127.0.0.1:${port}/api/sources/${sourceId}/spotlight`);
      expect(spotRes.status).toBe(200);
      const spotJson = (await spotRes.json()) as {
        source: { name: string };
        items: Array<{ title: string }>;
        media: { images: unknown[]; videos: unknown[]; audio: unknown[] };
      };
      expect(spotJson.source.name).toBe('Studio Site');
      expect(spotJson.items).toHaveLength(1);
      expect(spotJson.media.images.length).toBeGreaterThanOrEqual(3);
      expect(spotJson.media.videos.length).toBeGreaterThanOrEqual(3);
      expect(spotJson.media.audio.length).toBe(1);

      const exportHtmlRes = await fetch(`http://127.0.0.1:${port}/api/exports/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: 'readable_html', name: 'my-easy-page', filters: { sourceId } }),
      });
      expect(exportHtmlRes.status).toBe(200);
      expect(exportHtmlRes.headers.get('content-disposition')).toContain('filename="my-easy-page.html"');
      const exportHtmlText = await exportHtmlRes.text();
      expect(exportHtmlText).toContain('What OMNIRADAR Found for You');
      expect(exportHtmlText).toContain('Creator Studio Launch');

      // Expanded Website Directory contains 40+ sites including 15+ job boards
      const tplRes = await fetch(`http://127.0.0.1:${port}/api/starter-templates`);
      expect(tplRes.status).toBe(200);
      const tplJson = (await tplRes.json()) as {
        templates: Array<{ id: string; module_slug: string; category_group?: string }>;
      };
      expect(tplJson.templates.length).toBeGreaterThanOrEqual(40);
      const jobSites = tplJson.templates.filter(
        (t) => t.module_slug === 'job_monitor' || t.module_slug === 'freelance_gigs'
      );
      expect(jobSites.length).toBeGreaterThanOrEqual(15);

      // Remote job JSON API extraction strips HTML, skips legal header, and formats salary range
      const remoteJobJson = JSON.stringify([
        { legal: 'Attribution notice object' },
        {
          id: 'job-99',
          position: 'Senior TypeScript Engineer',
          company: 'Acme Cloud',
          company_logo: 'https://cdn.example.com/acme.png',
          location: 'Worldwide',
          salary_min: 120000,
          salary_max: 160000,
          url: 'https://remoteok.com/remote-jobs/99',
          description: '<p>Build fast web tools. <strong>Fully remote</strong> anywhere.</p>',
        },
      ]);
      const jsonJobRes = runExtraction(remoteJobJson, 'application/json', 'https://remoteok.com/api', 'json', 'job_monitor');
      expect(jsonJobRes.records).toHaveLength(1);
      expect(jsonJobRes.records[0].title).toBe('Senior TypeScript Engineer — Acme Cloud');
      expect(jsonJobRes.records[0].author).toBe('Acme Cloud');
      expect(jsonJobRes.records[0].location).toBe('Worldwide');
      expect(jsonJobRes.records[0].fields.salary).toContain('120,000');
      expect(jsonJobRes.records[0].summary).not.toContain('<p>');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});



