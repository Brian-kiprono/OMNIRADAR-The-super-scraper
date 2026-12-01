import { useState } from 'react';
import {
  Activity,
  Bell,
  Briefcase,
  Clock,
  Database,
  FileBarChart2,
  FileDiff,
  FlaskConical,
  Globe,
  LayoutDashboard,
  Menu,
  Newspaper,
  Plug,
  Plus,
  Radar,
  Settings,
  Sliders,
  Table,
  Tag,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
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
  icon: typeof LayoutDashboard;
  group: 'Workspace' | 'Monitoring Modules' | 'Data & Operations';
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, group: 'Workspace' },
  { id: 'sources', label: 'Sources', icon: Globe, group: 'Workspace' },
  { id: 'tasks', label: 'Monitoring Tasks', icon: Clock, group: 'Workspace' },
  { id: 'price_tracker', label: 'Price Tracker', icon: Tag, group: 'Monitoring Modules' },
  { id: 'job_monitor', label: 'Job Monitor', icon: Briefcase, group: 'Monitoring Modules' },
  { id: 'news_aggregator', label: 'News', icon: Newspaper, group: 'Monitoring Modules' },
  { id: 'website_changes', label: 'Website Changes', icon: FileDiff, group: 'Monitoring Modules' },
  { id: 'competitor_monitor', label: 'Competitors', icon: TrendingUp, group: 'Monitoring Modules' },
  { id: 'research_monitor', label: 'Research', icon: FlaskConical, group: 'Monitoring Modules' },
  { id: 'social_monitor', label: 'Social & Community', icon: Users, group: 'Monitoring Modules' },
  { id: 'custom_monitor', label: 'Custom Monitor', icon: Sliders, group: 'Monitoring Modules' },
  { id: 'data_explorer', label: 'Data Explorer', icon: Table, group: 'Data & Operations' },
  { id: 'datasets', label: 'Datasets', icon: Database, group: 'Data & Operations' },
  { id: 'notifications', label: 'Notifications', icon: Bell, group: 'Data & Operations' },
  { id: 'reports', label: 'Reports', icon: FileBarChart2, group: 'Data & Operations' },
  { id: 'integrations', label: 'Integrations', icon: Plug, group: 'Data & Operations' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'Data & Operations' },
];

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardModule, setWizardModule] = useState<string>('custom_monitor');
  const [editingSource, setEditingSource] = useState<SourceRecord | null>(null);
  const [starterTemplate, setStarterTemplate] = useState<StarterTemplate | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const triggerRefresh = () => setRefreshTrigger((n) => n + 1);

  const openWizardForModule = (moduleSlug = 'custom_monitor', tpl?: StarterTemplate) => {
    setEditingSource(null);
    setStarterTemplate(tpl || null);
    setWizardModule(moduleSlug);
    setWizardOpen(true);
  };

  const openWizardForEdit = (source: SourceRecord) => {
    setStarterTemplate(null);
    setEditingSource(source);
    setWizardModule(source.module_slug);
    setWizardOpen(true);
  };

  const currentNavMeta = NAV_ITEMS.find((n) => n.id === activeNav) || NAV_ITEMS[0];
  const groups: Array<NavItem['group']> = ['Workspace', 'Monitoring Modules', 'Data & Operations'];

  const renderContent = () => {
    switch (activeNav) {
      case 'overview':
        return (
          <OverviewView
            onNavigate={setActiveNav}
            onOpenWizard={(tpl) => openWizardForModule(tpl?.module_slug || 'custom_monitor', tpl)}
            refreshTrigger={refreshTrigger}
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
          />
        );
      case 'website_changes':
        return (
          <WebsiteChangesView
            moduleSlug="website_changes"
            title="Website Changes"
            description="Monitor public pages and inspect readable before-and-after content differences."
            onOpenWizard={(mod) => openWizardForModule(mod)}
            refreshTrigger={refreshTrigger}
          />
        );
      case 'competitor_monitor':
        return (
          <WebsiteChangesView
            moduleSlug="competitor_monitor"
            title="Competitor Monitor"
            description="Track public competitor pricing, product descriptions, and release announcements."
            onOpenWizard={(mod) => openWizardForModule(mod)}
            refreshTrigger={refreshTrigger}
          />
        );
      case 'job_monitor':
        return (
          <ModuleWorkbenchView
            moduleSlug="job_monitor"
            title="Job Monitor"
            description="Track permitted public job boards and career feeds with duplicate filtering."
            onOpenWizard={(mod) => openWizardForModule(mod)}
            refreshTrigger={refreshTrigger}
          />
        );
      case 'news_aggregator':
        return (
          <ModuleWorkbenchView
            moduleSlug="news_aggregator"
            title="News & Articles"
            description="Aggregate public RSS and Atom feeds with attribution and keyword search."
            onOpenWizard={(mod) => openWizardForModule(mod)}
            refreshTrigger={refreshTrigger}
          />
        );
      case 'research_monitor':
        return (
          <ModuleWorkbenchView
            moduleSlug="research_monitor"
            title="Research Monitor"
            description="Follow open-access research preprints, abstracts, and publication feeds."
            onOpenWizard={(mod) => openWizardForModule(mod)}
            refreshTrigger={refreshTrigger}
          />
        );
      case 'social_monitor':
        return (
          <ModuleWorkbenchView
            moduleSlug="social_monitor"
            title="Social & Community"
            description="Collect permitted public community feeds and track topic discussions."
            onOpenWizard={(mod) => openWizardForModule(mod)}
            refreshTrigger={refreshTrigger}
          />
        );
      case 'custom_monitor':
        return (
          <ModuleWorkbenchView
            moduleSlug="custom_monitor"
            title="Custom Monitor"
            description="Reusable configuration-driven monitoring for any permitted HTML, RSS, Atom, or JSON source."
            onOpenWizard={(mod) => openWizardForModule(mod)}
            refreshTrigger={refreshTrigger}
          />
        );
      case 'data_explorer':
        return <DataExplorerView refreshTrigger={refreshTrigger} />;
      case 'datasets':
        return <DatasetsView />;
      case 'notifications':
        return <NotificationsView onDataChanged={triggerRefresh} />;
      case 'reports':
        return <ReportsView />;
      case 'integrations':
        return <IntegrationsView />;
      case 'settings':
        return <SettingsView onDataChanged={triggerRefresh} />;
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0F17] text-[#E6EDF3] flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Workspace Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-60 bg-[#0E131D] border-r border-slate-800/90 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-5 flex items-center justify-between border-b border-slate-800/90 shrink-0">
          <button
            onClick={() => {
              setActiveNav('overview');
              setMobileMenuOpen(false);
            }}
            className="inline-flex items-center gap-2.5 text-base font-bold tracking-tight text-slate-100 whitespace-nowrap"
          >
            <Radar className="w-5 h-5 text-sky-400" />
            <span>OMNIRADAR</span>
          </button>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-white"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Primary navigation">
          {groups.map((group) => (
            <div key={group} className="space-y-1">
              <div className="px-2.5 pb-1 text-[11px] font-medium text-slate-500">{group}</div>
              {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-sky-500/15 text-sky-300'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="px-4 py-3 border-t border-slate-800/90 text-[11px] text-slate-500 flex items-center gap-2">
          <Activity className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span className="truncate">Local SQLite Engine</span>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 px-4 sm:px-6 border-b border-slate-800/90 bg-[#0B0F17]/95 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline">OMNIRADAR</span>
              <span className="text-slate-600 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-100 truncate">{currentNavMeta.label}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={() => setActiveNav('notifications')}
              aria-label="Open notifications"
              className="p-2 rounded-lg border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <Bell className="w-4 h-4" />
            </button>
            <button
              onClick={() => openWizardForModule()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>New Source</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{renderContent()}</main>
      </div>

      <SourceWizardModal
        isOpen={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onSaved={triggerRefresh}
        defaultModule={wizardModule}
        editingSource={editingSource}
        initialTemplate={starterTemplate}
      />
    </div>
  );
}
