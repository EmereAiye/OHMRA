import { CheckCircle2, Clock, XCircle, Activity, AlertTriangle, CreditCard } from 'lucide-react';

interface StatusTextProps {
  status: string;
}

export function StatusText({ status }: StatusTextProps) {
  const normalized = status.toLowerCase();

  if (normalized === 'approved' || normalized === 'settled' || normalized === 'completed' || normalized === 'active_ok') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="capitalize">{status === 'active_ok' ? 'Active' : status}</span>
      </span>
    );
  }

  if (normalized === 'active') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 whitespace-nowrap">
        <Activity className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Active · Running</span>
      </span>
    );
  }

  if (normalized === 'awaiting_payment') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <CreditCard className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Pending Activation</span>
      </span>
    );
  }

  if (normalized === 'matured') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Matured · Ready</span>
      </span>
    );
  }

  if (normalized === 'pending') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Pending Review</span>
      </span>
    );
  }

  if (normalized === 'rejected' || normalized === 'suspended') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="capitalize">{status}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span className="capitalize">{status}</span>
    </span>
  );
}
