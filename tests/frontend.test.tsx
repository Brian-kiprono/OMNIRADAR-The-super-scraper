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
});

