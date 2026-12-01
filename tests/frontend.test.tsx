// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';

describe('OMNIRADAR Dashboard UI', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/overview')) {
          return new Response(
            JSON.stringify({
              stats: {
                activeSources: 0,
                totalSources: 0,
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

  it('renders OMNIRADAR workspace, empty state, and opens the Visual Rule Builder modal', async () => {
    render(<App />);

    expect(screen.getAllByText('OMNIRADAR').length).toBeGreaterThanOrEqual(1);
    await waitFor(() => {
      expect(
        screen.getByText('Add your first public website, feed, or product monitor')
      ).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Auto-refresh 30s: Off' })).toBeInTheDocument();

    // Navigate to Sources
    fireEvent.click(screen.getByRole('button', { name: 'Sources' }));
    await waitFor(() => {
      expect(screen.getByText('Configured Sources')).toBeInTheDocument();
    });

    // Open Visual Source & Rule Builder
    fireEvent.click(screen.getByRole('button', { name: 'New Source' }));
    await waitFor(() => {
      expect(screen.getByText('Visual Source & Rule Builder')).toBeInTheDocument();
    });
  });
});
