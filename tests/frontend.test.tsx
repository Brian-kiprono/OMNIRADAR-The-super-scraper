// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { api } from '../src/api/client';
import { ErrorBoundary } from '../src/components/ErrorBoundary';

function createOverviewResponse(totalSources = 0) {
  return new Response(
    JSON.stringify({
      stats: {
        activeSources: totalSources,
        totalSources,
        activeTasks: 0,
        successfulRuns: 0,
        failedRuns: 0,
        successRate: null,
        totalItems: 0,
        totalChanges: 0,
        unreadNotifications: 0,
      },
      scheduler: { running: true, activeWorkers: 0, maxConcurrentWorkers: 3 },
      recentRuns: [],
      recentChanges: [],
      recentPriceChanges: [],
      recentJobs: [],
      recentArticles: [],
      sourcesHealth: [],
      upcomingTasks: [],
    }),
    { status: 200 }
  );
}

describe('OMNIRADAR Friendly UX, Error Resilience & Dual-Theme UI', () => {
  beforeEach(() => {
    document.documentElement.classList.remove('dark');
    localStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/overview')) return createOverviewResponse(0);
        if (url.includes('/api/analytics')) {
          return new Response(JSON.stringify({ dailyRuns: [], moduleDistribution: [] }), { status: 200 });
        }
        if (url.includes('/api/starter-templates')) {
          return new Response(JSON.stringify({ templates: [] }), { status: 200 });
        }
        if (url.includes('/api/sources')) {
          return new Response(JSON.stringify({ sources: [] }), { status: 200 });
        }
        if (url.includes('/api/ai/status')) {
          return new Response(
            JSON.stringify({
              configured: false,
              provider: 'none',
              model: '',
              description: 'No external AI API configured.',
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/notifications')) {
          return new Response(JSON.stringify({ notifications: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('renders friendly Home quick-start, toggles dark theme, navigates My Websites, and opens Watch a Website modal', async () => {
    render(<App />);

    expect(screen.getAllByText('OMNIRADAR').length).toBeGreaterThanOrEqual(1);
    await waitFor(() => {
      expect(
        screen.getByText('Welcome! Paste any website to start watching it automatically')
      ).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Auto-refresh: Off' })).toBeInTheDocument();

    // Theme switch toggles dark class
    const themeBtn = screen.getByRole('button', { name: 'Switch to dark theme' });
    fireEvent.click(themeBtn);
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    // Navigate to My Websites
    fireEvent.click(screen.getByRole('button', { name: 'My Websites' }));
    await waitFor(() => {
      expect(screen.getByText('No websites watched yet')).toBeInTheDocument();
    });

    // Open Watch a Website modal
    fireEvent.click(screen.getByRole('button', { name: 'Add First Website' }));
    await waitFor(() => {
      expect(screen.getByText('What do you want to call this?')).toBeInTheDocument();
    });

    // Advanced CSS selector section stays hidden until expanded
    expect(screen.queryByText('Repeating Item Selector (optional)')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Advanced options/i }));
    await waitFor(() => {
      expect(screen.getByText('Repeating Item Selector (optional)')).toBeInTheDocument();
    });

    // Context-aware alert rules change dynamically with Category
    const categorySelect = screen.getByLabelText('Category') as HTMLSelectElement;
    const readerSelect = screen.getByLabelText('How should we read it?') as HTMLSelectElement;

    // Verify expanded categories & reading modes exist
    expect(Array.from(categorySelect.options).length).toBeGreaterThanOrEqual(16);
    expect(Array.from(readerSelect.options).length).toBeGreaterThanOrEqual(9);

    // Switch to Price Drops -> price alert rule
    fireEvent.change(categorySelect, { target: { value: 'price_tracker' } });
    expect(screen.getByText('Alert if price drops below ($)')).toBeInTheDocument();
    expect(screen.getByText('Or drops by at least (%)')).toBeInTheDocument();

    // Switch to Job Openings -> salary alert rule (no price drop wording!)
    fireEvent.change(categorySelect, { target: { value: 'job_monitor' } });
    expect(screen.queryByText('Alert if price drops below ($)')).not.toBeInTheDocument();
    expect(screen.getByText('Alert if salary is at least ($/yr)')).toBeInTheDocument();
    expect(screen.getByText('Or salary rises by at least (%)')).toBeInTheDocument();

    // Switch to News & Blogs -> content edit threshold + % change rule
    fireEvent.change(categorySelect, { target: { value: 'news_aggregator' } });
    expect(screen.queryByText('Alert if salary is at least ($/yr)')).not.toBeInTheDocument();
    expect(screen.queryByText('Alert if price drops below ($)')).not.toBeInTheDocument();
    expect(screen.getByText('Ignore tiny edits under (words)')).toBeInTheDocument();
    expect(screen.getByText('Or page changes by at least (%)')).toBeInTheDocument();
  });

  it('recovers automatically from a transient Failed to fetch blip and refreshes cleanly on click', async () => {
    let overviewCalls = 0;
    let recoveredCount = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/overview')) {
          overviewCalls += 1;
          if (overviewCalls === 1) {
            throw new TypeError('Failed to fetch');
          }
          return createOverviewResponse(recoveredCount);
        }
        if (url.includes('/api/analytics')) {
          return new Response(JSON.stringify({ dailyRuns: [], moduleDistribution: [] }), { status: 200 });
        }
        if (url.includes('/api/starter-templates')) {
          return new Response(JSON.stringify({ templates: [] }), { status: 200 });
        }
        if (url.includes('/api/ai/status')) {
          return new Response(JSON.stringify({ configured: false, provider: 'none', model: '', description: '' }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    render(<App />);

    await waitFor(
      () => {
        expect(
          screen.getByText('Welcome! Paste any website to start watching it automatically')
        ).toBeInTheDocument();
      },
      { timeout: 4000 }
    );
    expect(overviewCalls).toBe(2);

    // Click top-bar Refresh and verify fresh update loads without wiping screen
    recoveredCount = 3;
    fireEvent.click(screen.getByRole('button', { name: 'Refresh current page' }));
    await waitFor(() => {
      expect(screen.getByText('Track any new website, product, or news feed in seconds')).toBeInTheDocument();
    });
  });

  it('never leaks raw Failed to fetch text when backend is offline and recovers on Try Again', async () => {
    let serverOnline = false;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (!serverOnline) {
          throw new TypeError('Failed to fetch');
        }
        if (url.includes('/api/overview')) return createOverviewResponse(0);
        if (url.includes('/api/analytics')) {
          return new Response(JSON.stringify({ dailyRuns: [], moduleDistribution: [] }), { status: 200 });
        }
        if (url.includes('/api/starter-templates')) {
          return new Response(JSON.stringify({ templates: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ configured: false, provider: 'none', model: '', description: '' }), {
          status: 200,
        });
      })
    );

    render(<App />);

    await waitFor(
      () => {
        expect(screen.getByText('Temporarily reconnecting to your workspace')).toBeInTheDocument();
      },
      { timeout: 4000 }
    );
    expect(screen.queryByText(/^Failed to fetch$/i)).not.toBeInTheDocument();

    serverOnline = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    await waitFor(() => {
      expect(
        screen.getByText('Welcome! Paste any website to start watching it automatically')
      ).toBeInTheDocument();
    });
  });

  it('renders ErrorBoundary fallback UI cleanly on unexpected render errors and recovers on Try Again', () => {
    const consoleErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let shouldCrash = true;
    function UnstableChild() {
      if (shouldCrash) throw new Error('boom');
      return <div>Recovered smoothly</div>;
    }

    render(
      <ErrorBoundary title="Screen hiccup">
        <UnstableChild />
      </ErrorBoundary>
    );

    expect(screen.getByText('Screen hiccup')).toBeInTheDocument();
    shouldCrash = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(screen.getByText('Recovered smoothly')).toBeInTheDocument();
    consoleErrSpy.mockRestore();
  });

  it('coalesces concurrent GET requests, hits instant cache within TTL, and bypasses cache on Refresh', async () => {
    let overviewHits = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/overview')) {
          overviewHits += 1;
          return createOverviewResponse(overviewHits);
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    const [first, second] = await Promise.all([api.getOverview(), api.getOverview()]);
    expect(overviewHits).toBe(1);
    expect(first.stats.totalSources).toBe(1);
    expect(second.stats.totalSources).toBe(1);
    expect(api.peekOverview()?.stats.totalSources).toBe(1);

    const cached = await api.getOverview();
    expect(overviewHits).toBe(1);
    expect(cached.stats.totalSources).toBe(1);

    const fresh = await api.getOverview(true);
    expect(overviewHits).toBe(2);
    expect(fresh.stats.totalSources).toBe(2);
  });

  it('promotes any clicked watched website on Homepage to First Priority Spotlight and renders its media tabs', async () => {
    const sources = [
      {
        id: 101,
        name: 'Shop Deals',
        description: '',
        url: 'https://shop.example.com/deals',
        source_type: 'html',
        module_slug: 'price_tracker',
        status: 'active',
        health_status: 'healthy',
        respect_robots: 1,
        extraction_config: {},
        ignored_selectors: [],
        last_collected_at: new Date().toISOString(),
        last_success_at: new Date().toISOString(),
        last_error: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        item_count: 1,
        active_task_count: 1,
        preview_image: 'https://cdn.example.com/shop.jpg',
        favicon_url: null,
      },
      {
        id: 202,
        name: 'Creator Video News',
        description: '',
        url: 'https://news.example.com/studio',
        source_type: 'auto',
        module_slug: 'news_aggregator',
        status: 'active',
        health_status: 'healthy',
        respect_robots: 1,
        extraction_config: {},
        ignored_selectors: [],
        last_collected_at: new Date().toISOString(),
        last_success_at: new Date().toISOString(),
        last_error: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        item_count: 1,
        active_task_count: 1,
        preview_image: 'https://cdn.example.com/studio-thumb.jpg',
        favicon_url: null,
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/overview')) {
          return new Response(
            JSON.stringify({
              stats: {
                activeSources: 2,
                totalSources: 2,
                activeTasks: 2,
                successfulRuns: 2,
                failedRuns: 0,
                successRate: 100,
                totalItems: 2,
                totalChanges: 0,
                unreadNotifications: 0,
              },
              scheduler: { running: true, activeWorkers: 0, maxConcurrentWorkers: 3 },
              recentRuns: [],
              recentChanges: [],
              recentPriceChanges: [],
              recentJobs: [],
              recentArticles: [],
              sourcesHealth: sources,
              upcomingTasks: [],
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/sources/101/spotlight')) {
          return new Response(
            JSON.stringify({
              source: sources[0],
              tasks: [],
              recentRuns: [],
              items: [
                {
                  id: 1,
                  source_id: 101,
                  source_name: 'Shop Deals',
                  module_slug: 'price_tracker',
                  canonical_url: 'https://shop.example.com/deals/1',
                  title: 'Studio Microphone Kit',
                  summary: 'Great discount',
                  price_numeric: 149,
                  currency: 'USD',
                  availability: 'In Stock',
                  author: null,
                  location: null,
                  published_at: null,
                  is_saved: 0,
                  is_read: 0,
                  first_seen_at: new Date().toISOString(),
                  last_seen_at: new Date().toISOString(),
                  observation_count: 1,
                  normalized_data: { image_url: 'https://cdn.example.com/shop.jpg' },
                },
              ],
              recentChanges: [],
              media: {
                images: [{ url: 'https://cdn.example.com/shop.jpg', itemTitle: 'Studio Microphone Kit', itemUrl: 'https://shop.example.com/deals/1' }],
                videos: [],
                audio: [],
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/sources/202/spotlight')) {
          return new Response(
            JSON.stringify({
              source: sources[1],
              tasks: [],
              recentRuns: [],
              items: [
                {
                  id: 2,
                  source_id: 202,
                  source_name: 'Creator Video News',
                  module_slug: 'news_aggregator',
                  canonical_url: 'https://news.example.com/studio/launch',
                  title: 'Camera Firmware Breakdown',
                  summary: 'Detailed review with demo clips',
                  price_numeric: null,
                  currency: null,
                  availability: null,
                  author: 'Alex',
                  location: null,
                  published_at: null,
                  is_saved: 0,
                  is_read: 0,
                  first_seen_at: new Date().toISOString(),
                  last_seen_at: new Date().toISOString(),
                  observation_count: 1,
                  normalized_data: {
                    image_url: 'https://cdn.example.com/studio-thumb.jpg',
                    media_images: ['https://cdn.example.com/studio-thumb.jpg', 'https://cdn.example.com/studio-2.jpg'],
                    media_videos: [{ url: 'https://cdn.example.com/review.mp4', kind: 'video', title: 'Review Clip' }],
                  },
                },
              ],
              recentChanges: [],
              media: {
                images: [
                  { url: 'https://cdn.example.com/studio-thumb.jpg', itemTitle: 'Camera Firmware Breakdown', itemUrl: 'https://news.example.com/studio/launch' },
                  { url: 'https://cdn.example.com/studio-2.jpg', itemTitle: 'Camera Firmware Breakdown', itemUrl: 'https://news.example.com/studio/launch' },
                ],
                videos: [
                  { url: 'https://cdn.example.com/review.mp4', kind: 'video', title: 'Review Clip', itemTitle: 'Camera Firmware Breakdown', itemUrl: 'https://news.example.com/studio/launch' },
                ],
                audio: [],
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/analytics')) {
          return new Response(JSON.stringify({ dailyRuns: [], moduleDistribution: [] }), { status: 200 });
        }
        if (url.includes('/api/starter-templates')) {
          return new Response(JSON.stringify({ templates: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ configured: false, provider: 'none', model: '', description: '' }), {
          status: 200,
        });
      })
    );

    render(<App />);

    // First website defaults to priority spotlight
    await waitFor(() => {
      expect(screen.getByText('Studio Microphone Kit')).toBeInTheDocument();
    });

    // Click the second watched website to promote it to First Priority
    const secondSiteCard = screen.getByTestId('watched-site-card-202');
    fireEvent.click(secondSiteCard);

    await waitFor(() => {
      expect(screen.getByText('Camera Firmware Breakdown')).toBeInTheDocument();
    });

    // Promoted card moves to first slot in watched websites grid
    const renderedCards = screen.getAllByTestId(/^watched-site-card-/);
    expect(renderedCards[0]).toHaveAttribute('data-testid', 'watched-site-card-202');
    expect(secondSiteCard).toHaveAttribute('aria-pressed', 'true');

    // Switch to Images tab and Videos tab inside Priority Spotlight
    fireEvent.click(screen.getByRole('tab', { name: /Images \(2\)/i }));
    expect(screen.getAllByAltText('Camera Firmware Breakdown').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('tab', { name: /Videos & Audio \(1\)/i }));
    expect(screen.getByText('Review Clip')).toBeInTheDocument();

    // Open Easy Read Summary modal from Spotlight header
    fireEvent.click(screen.getByTestId('spotlight-easy-summary-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('easy-summary-modal')).toBeInTheDocument();
    });
    expect(screen.getByText(/Easy-to-Read Summary/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done Reading' }));
  });

  it('allows searching the expanded Website Directory, selecting a job site, and clicking Watch This Website', async () => {
    const mockTemplates = [
      {
        id: 'remoteok_jobs',
        name: 'Remote OK — Global Remote Jobs',
        description: 'Worldwide remote engineering, product, marketing, and support jobs.',
        url: 'https://remoteok.com/api',
        source_type: 'json',
        module_slug: 'job_monitor',
        category_group: 'Jobs & Career',
        scrapes_what: 'Remote job titles, companies & salaries',
        tags: ['jobs', 'remote', 'worldwide'],
        extraction_config: {},
      },
      {
        id: 'python_jobs_rss',
        name: 'Python.org Official Job Board',
        description: 'Official Python Software Foundation job listings.',
        url: 'https://www.python.org/jobs/feed/rss/',
        source_type: 'rss',
        module_slug: 'job_monitor',
        category_group: 'Jobs & Career',
        scrapes_what: 'Python developer openings & locations',
        tags: ['jobs', 'python', 'django'],
        extraction_config: {},
      },
      {
        id: 'bbc_world_news',
        name: 'BBC News — World Headlines',
        description: 'Trusted international headlines.',
        url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
        source_type: 'rss',
        module_slug: 'news_aggregator',
        category_group: 'News & World',
        scrapes_what: 'World headlines & photos',
        tags: ['news', 'world'],
        extraction_config: {},
      },
    ];

    let createdPayload: any = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/api/sources') && init?.method === 'POST') {
          createdPayload = JSON.parse(String(init.body || '{}'));
          return new Response(
            JSON.stringify({
              source: {
                id: 501,
                name: createdPayload.name,
                url: createdPayload.url,
                source_type: createdPayload.source_type,
                module_slug: createdPayload.module_slug,
                health_status: 'healthy',
                status: 'active',
              },
            }),
            { status: 201 }
          );
        }
        if (url.includes('/api/overview')) return createOverviewResponse(createdPayload ? 1 : 0);
        if (url.includes('/api/analytics')) {
          return new Response(JSON.stringify({ dailyRuns: [], moduleDistribution: [] }), { status: 200 });
        }
        if (url.includes('/api/starter-templates')) {
          return new Response(JSON.stringify({ templates: mockTemplates }), { status: 200 });
        }
        if (url.includes('/api/ai/status')) {
          return new Response(JSON.stringify({ configured: false, provider: 'none', model: '', description: '' }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('website-directory')).toBeInTheDocument();
    });

    // Search for "python" in the directory search bar
    const searchInput = screen.getByLabelText('Search websites directory');
    fireEvent.change(searchInput, { target: { value: 'python' } });

    expect(screen.getByTestId('directory-site-python_jobs_rss')).toBeInTheDocument();
    expect(screen.queryByTestId('directory-site-bbc_world_news')).not.toBeInTheDocument();

    // Select the website card, then click "Watch This Website"
    fireEvent.click(screen.getByTestId('directory-site-python_jobs_rss'));
    fireEvent.click(screen.getByTestId('watch-selected-website-btn'));

    await waitFor(() => {
      expect(createdPayload).not.toBeNull();
    });
    expect(createdPayload.name).toBe('Python.org Official Job Board');
    expect(createdPayload.url).toBe('https://www.python.org/jobs/feed/rss/');
    expect(createdPayload.module_slug).toBe('job_monitor');
  });
});

