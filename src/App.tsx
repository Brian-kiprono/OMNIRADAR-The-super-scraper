import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  Briefcase,
  Clock,
  Database,
  FileBarChart2,
  FileDiff,
  FlaskConical,
  Globe,
  Home,
  Menu,
  Moon,
  Newspaper,
  Plug,
  Plus,
  Radar,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sliders,
  Sun,
  Table,
  Tag,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { api } from './api/client';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ModuleWorkbenchView, PriceTrackerView, WebsiteChangesView } from './components/ModulesViews';
import {
  DataExplorerView,
  DatasetsView,
  IntegrationsView,
  NotificationsView,
  ReportsView,
  SettingsView,
} from './components/OperationsViews';
import { OverviewView } from './components/OverviewView';
import { SourcesView, TasksView } from './components/SourcesAndTasksViews';
import { SourceWizardModal } from './components/SourceWizardModal';
import type { NavSection, SourceRecord, StarterTemplate } from './types/omniradar';

interface NavItem {
  id: NavSection;
  label: string;
  icon: typeof Home;
  group: 'Start' | 'What to Track' | 'Tools & Alerts';
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Home', icon: Home, group: 'Start' },
  { id: 'sources', label: 'My Websites', icon: Globe, group: 'Start' },
  { id: 'tasks', label: 'Schedules', icon: Clock, group: 'Start' },
  { id: 'price_tracker', label: 'Price Drops', icon: Tag, group: 'What to Track' },
  { id: 'job_monitor', label: 'Job Openings', icon: Briefcase, group: 'What to Track' },
  { id: 'news_aggregator', label: 'News & Blogs', icon: Newspaper, group: 'What to Track' },
  { id: 'website_changes', label: 'Page Changes', icon: FileDiff, group: 'What to Track' },
  { id: 'competitor_monitor', label: 'Competitors', icon: TrendingUp, group: 'What to Track' },
  { id: 'research_monitor', label: 'Research Papers', icon: FlaskConical, group: 'What to Track' },
  { id: 'social_monitor', label: 'Discussions', icon: Users, group: 'What to Track' },
  { id: 'custom_monitor', label: 'Custom Watchers', icon: Sliders, group: 'What to Track' },
  { id: 'data_explorer', label: 'Saved Items', icon: Table, group: 'Tools & Alerts' },
  { id: 'datasets', label: 'Download Data', icon: Database, group: 'Tools & Alerts' },
  { id: 'notifications', label: 'Alerts', icon: Bell, group: 'Tools & Alerts' },
  { id: 'reports', label: 'Summaries', icon: FileBarChart2, group: 'Tools & Alerts' },
  { id: 'integrations', label: 'Connections', icon: Plug, group: 'Tools & Alerts' },
  { id: 'settings', label: 'Backups & Safety', icon: Settings, group: 'Tools & Alerts' },
];

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardModule, setWizardModule] = useState<string>('custom_monitor');
  const [editingSource, setEditingSource] = useState<SourceRecord | null>(null);
  const [starterTemplate, setStarterTemplate] = useState<StarterTemplate | null>(null);
  const [quickUrl, setQuickUrl] = useState<string>('');
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [isRefreshingTop, setIsRefreshingTop] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('omniradar-theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('omniradar-theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage unavailable
    }
  }, [isDark]);

  const triggerRefresh = () => {
    api.invalidate();
    setIsRefreshingTop(true);
    setRefreshTrigger((n) => n + 1);
    window.setTimeout(() => setIsRefreshingTop(false), 380);
  };

  const openWizardForModule = (moduleSlug = 'custom_monitor', tpl?: StarterTemplate, prefillUrl?: string) => {
    setEditingSource(null);
    setStarterTemplate(tpl || null);
    setWizardModule(moduleSlug);
    setQuickUrl(prefillUrl || '');
    setWizardOpen(true);
  };

  const openWizardForEdit = (source: SourceRecord) => {
    setStarterTemplate(null);
    setQuickUrl('');
    setEditingSource(source);
    setWizardModule(source.module_slug);
    setWizardOpen(true);
  };

  const currentNavMeta = NAV_ITEMS.find((n) => n.id === activeNav) || NAV_ITEMS[0];
  const groups: Array<NavItem['group']> = ['Start', 'What to Track', 'Tools & Alerts'];

  const renderContent = () => {
    switch (activeNav) {
      case 'overview':
        return (
          <OverviewView
            onNavigate={setActiveNav}
            onOpenWizard={(tpl, url) => openWizardForModule(tpl?.module_slug || 'custom_monitor', tpl, url)}
            refreshTrigger={refreshTrigger}
            isDark={isDark}
          />
        );
      case 'sources':
        return (
          <SourcesView
            onOpenWizard={(editing) => (editing ? openWizardForEdit(editing) : openWizardForModule())}
            refreshTrigger={refreshTrigger}
            onDataChanged={triggerRefresh}
          />
        );
      case 'tasks':
        return <TasksView refreshTrigger={refreshTrigger} onDataChanged={triggerRefresh} />;
      case 'price_tracker':
        return (
          <PriceTrackerView
            onOpenWizard={(mod) => openWizardForModule(mod)}
            refreshTrigger={refreshTrigger}
            isDark={isDark}
          />
        );
      case 'website_changes':
        return (
          <WebsiteChangesView
            moduleSlug="website_changes"
            title="Page Changes"
            description="See clear side-by-side differences whenever a page updates."
            onOpenWizard={(mod) => openWizardForModule(mod)}
            refreshTrigger={refreshTrigger}
          />
        );
      case 'competitor_monitor':
        return (
          <WebsiteChangesView
            moduleSlug="competitor_monitor"
            title="Competitors"
            description="Keep an eye on product launches, pricing updates, and announcements."
            onOpenWizard={(mod) => openWizardForModule(mod)}
            refreshTrigger={refreshTrigger}
          />
        );
      case 'job_monitor':
        return (
          <ModuleWorkbenchView
            moduleSlug="job_monitor"
            title="Job Openings"
            description="Collect new job posts from public career boards with zero duplicates."
            onOpenWizard={(mod) => openWizardForModule(mod)}
            refreshTrigger={refreshTrigger}
          />
        );
      case 'news_aggregator':
        return (
          <ModuleWorkbenchView
            moduleSlug="news_aggregator"
            title="News & Blogs"
            description="Read clean updates from your favorite news sites and blogs in one place."
            onOpenWizard={(mod) => openWizardForModule(mod)}
            refreshTrigger={refreshTrigger}
          />
        );
      case 'research_monitor':
        return (
          <ModuleWorkbenchView
            moduleSlug="research_monitor"
            title="Research Papers"
            description="Follow new open-access studies, summaries, and scientific articles."
            onOpenWizard={(mod) => openWizardForModule(mod)}
            refreshTrigger={refreshTrigger}
          />
        );
      case 'social_monitor':
        return (
          <ModuleWorkbenchView
            moduleSlug="social_monitor"
            title="Discussions"
            description="Keep up with public community boards and trending topic threads."
            onOpenWizard={(mod) => openWizardForModule(mod)}
            refreshTrigger={refreshTrigger}
          />
        );
      case 'custom_monitor':
        return (
          <ModuleWorkbenchView
            moduleSlug="custom_monitor"
            title="Custom Watchers"
            description="Watch any public store page, blog, feed, or data link your own way."
            onOpenWizard={(mod) => openWizardForModule(mod)}
            refreshTrigger={refreshTrigger}
          />
        );
      case 'data_explorer':
        return <DataExplorerView refreshTrigger={refreshTrigger} />;
      case 'datasets':
        return <DatasetsView refreshTrigger={refreshTrigger} />;
      case 'notifications':
        return <NotificationsView refreshTrigger={refreshTrigger} onDataChanged={triggerRefresh} />;
      case 'reports':
        return <ReportsView refreshTrigger={refreshTrigger} />;
      case 'integrations':
        return <IntegrationsView refreshTrigger={refreshTrigger} />;
      case 'settings':
        return <SettingsView refreshTrigger={refreshTrigger} onDataChanged={triggerRefresh} />;
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8FB] dark:bg-[#0B111B] text-slate-900 dark:text-slate-100 flex transition-colors duration-200">
      {/* Mobile Sidebar Backdrop */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[1px] lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Left Workspace Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white dark:bg-[#0E1522] border-r border-slate-200/90 dark:border-slate-800/90 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80 shrink-0">
          <button
            onClick={() => {
              setActiveNav('overview');
              setMobileMenuOpen(false);
            }}
            className="inline-flex items-center gap-2.5 text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap"
          >
            <span className="w-8 h-8 rounded-lg bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <Radar className="w-4 h-4" />
            </span>
            <span>OMNIRADAR</span>
          </button>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Primary navigation">
          {groups.map((group) => (
            <div key={group} className="space-y-1">
              <div className="px-3 pb-1 text-xs font-semibold text-slate-400 dark:text-slate-500">
                {group}
              </div>
              {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    onMouseEnter={() => api.prefetch(item.id)}
                    onFocus={() => api.prefetch(item.id)}
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-all duration-150 whitespace-nowrap ${
                      active
                        ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-sky-600 dark:text-sky-400' : ''}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="px-4 py-3.5 border-t border-slate-200/80 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span className="truncate">Saved privately on your device</span>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-6 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-[#0B111B]/95 backdrop-blur-sm flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline">OMNIRADAR</span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {currentNavMeta.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={triggerRefresh}
              aria-label="Refresh current page"
              title="Refresh current page"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshingTop ? 'animate-spin text-sky-600 dark:text-sky-400' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={() => setActiveNav('notifications')}
              aria-label="Open alerts"
              title="Open alerts"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Bell className="w-4 h-4" />
            </button>
            <button
              onClick={() => openWizardForModule()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 shadow-xs transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Watch a Website</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <motion.div
            key={activeNav}
            initial={{ opacity: 0.72, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.08, ease: 'easeOut' }}
          >
            <ErrorBoundary resetKey={activeNav} title="This screen ran into a hiccup" onRetry={triggerRefresh}>
              {renderContent()}
            </ErrorBoundary>
          </motion.div>
        </main>
      </div>

      <SourceWizardModal
        isOpen={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onSaved={triggerRefresh}
        defaultModule={wizardModule}
        editingSource={editingSource}
        initialTemplate={starterTemplate}
        initialUrl={quickUrl}
      />
    </div>
  );
}
