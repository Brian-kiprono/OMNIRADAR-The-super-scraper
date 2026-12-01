import { AlertTriangle, CheckCircle2, Clock, PauseCircle, ShieldAlert, XCircle } from 'lucide-react';

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function StatusLabel({ status }: { status: string | null | undefined }) {
  const s = (status || 'unknown').toLowerCase();

  if (s === 'healthy' || s === 'completed' || s === 'active' || s === 'connected' || s === 'delivered') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span className="capitalize">{s.replace(/_/g, ' ')}</span>
      </span>
    );
  }

  if (s === 'warning' || s === 'partially_completed' || s === 'paused' || s === 'configured' || s === 'disabled') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 whitespace-nowrap">
        {s === 'paused' ? <PauseCircle className="w-3.5 h-3.5 shrink-0" /> : <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
        <span className="capitalize">{s.replace(/_/g, ' ')}</span>
      </span>
    );
  }

  if (s === 'blocked' || s === 'ssrf_blocked' || s === 'robots_blocked') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 whitespace-nowrap">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
        <span className="capitalize">{s.replace(/_/g, ' ')}</span>
      </span>
    );
  }

  if (s === 'error' || s === 'failed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        <span className="capitalize">{s.replace(/_/g, ' ')}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 whitespace-nowrap">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span className="capitalize">{s.replace(/_/g, ' ')}</span>
    </span>
  );
}
