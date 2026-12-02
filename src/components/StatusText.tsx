import { AlertTriangle, CheckCircle2, Clock, PauseCircle, ShieldAlert, XCircle } from 'lucide-react';

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Not checked yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const FRIENDLY_LABELS: Record<string, string> = {
  healthy: 'Working well',
  active: 'Active',
  connected: 'Ready',
  completed: 'Finished',
  delivered: 'Delivered',
  configured: 'Connected',
  paused: 'Paused',
  partially_completed: 'Partial results',
  warning: 'Needs attention',
  disabled: 'Turned off',
  not_configured: 'Optional setup',
  blocked: 'Site restricted',
  ssrf_blocked: 'Link protected',
  robots_blocked: 'Site access rule',
  error: 'Could not reach',
  failed: 'Could not reach',
  unknown: 'Waiting first check',
};

export function friendlyStatusText(status: string | null | undefined): string {
  const s = (status || 'unknown').toLowerCase();
  if (FRIENDLY_LABELS[s]) return FRIENDLY_LABELS[s];
  return s.replace(/_/g, ' ');
}

export function StatusLabel({ status }: { status: string | null | undefined }) {
  const s = (status || 'unknown').toLowerCase();
  const label = friendlyStatusText(s);

  if (s === 'healthy' || s === 'completed' || s === 'active' || s === 'connected' || s === 'delivered') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  if (s === 'warning' || s === 'partially_completed' || s === 'paused' || s === 'configured' || s === 'disabled') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
        {s === 'paused' ? <PauseCircle className="w-3.5 h-3.5 shrink-0" /> : <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
        <span>{label}</span>
      </span>
    );
  }

  if (s === 'blocked' || s === 'ssrf_blocked' || s === 'robots_blocked') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 whitespace-nowrap">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  if (s === 'error' || s === 'failed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
}
