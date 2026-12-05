import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  LayoutDashboard,
  ArrowDownToLine,
  ArrowUpFromLine,
  Zap,
  Users,
  ListOrdered,
  LogOut,
  Menu,
  X,
  RefreshCw,
  Download,
  Search,
} from 'lucide-react';
import type {
  AdminOverviewData,
  DepositRecord,
  GeneratorMachineRecord,
  WithdrawalRecord,
} from '../types';
import { apiRequest, ApiError } from '../utils/api';
import {
  downloadCsv,
  formatCountdown,
  formatDateTime,
  formatNaira,
} from '../utils/format';
import { StatusText } from './StatusText';

interface AdminDashboardProps {
  token: string;
  adminEmail: string;
  onSwitchToInvestor?: () => void;
  onLogout: () => void;
  onBackHome: () => void;
}

type AdminTab = 'overview' | 'machines' | 'deposits' | 'withdrawals' | 'users' | 'ledger';

export function AdminDashboard({
  token,
  adminEmail,
  onSwitchToInvestor,
  onLogout,
  onBackHome,
}: AdminDashboardProps) {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Filters & search
  const [depositFilter, setDepositFilter] = useState<string>('pending');
  const [withdrawalFilter, setWithdrawalFilter] = useState<string>('pending');
  const [machineFilter, setMachineFilter] = useState<string>('all');
  const [userSearch, setUserSearch] = useState('');

  // Inline action drawers
  const [reviewDeposit, setReviewDeposit] = useState<DepositRecord | null>(null);
  const [depositNote, setDepositNote] = useState('');

  const [reviewWithdrawal, setReviewWithdrawal] = useState<WithdrawalRecord | null>(null);
  const [payoutRef, setPayoutRef] = useState('');
  const [withdrawalNote, setWithdrawalNote] = useState('');

  const [settleMachine, setSettleMachine] = useState<GeneratorMachineRecord | null>(null);
  const [returnPct, setReturnPct] = useState('300');
  const [settlementNote, setSettlementNote] = useState('');

  const fetchOverview = useCallback(async () => {
    try {
      const res = await apiRequest<AdminOverviewData>('/api/admin/overview', { token });
      setData(res);
      setLoadError('');
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        onLogout();
        return;
      }
      setLoadError(err instanceof ApiError ? err.message : 'Unable to load admin operations data.');
    } finally {
      setLoading(false);
    }
  }, [token, onLogout]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function handleConfirmMachine(machine: GeneratorMachineRecord) {
    setSubmitting(true);
    setBanner(null);
    try {
      await apiRequest(`/api/admin/machines/${machine.id}/confirm`, {
        method: 'POST',
        token,
        body: { note: `Paystack / payment confirmed (${machine.paymentReference})` },
      });
      setBanner({
        type: 'success',
        text: `${machine.machineSize} (${machine.paymentReference}) confirmed & started ${machine.totalDays}-day run.`,
      });
      await fetchOverview();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to confirm machine payment.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDepositAction(action: 'approve' | 'reject') {
    if (!reviewDeposit) return;
    setSubmitting(true);
    setBanner(null);
    try {
      await apiRequest(`/api/admin/deposits/${reviewDeposit.id}/review`, {
        method: 'POST',
        token,
        body: { action, adminNote: depositNote },
      });
      setBanner({
        type: 'success',
        text: `Deposit ${reviewDeposit.reference} ${action === 'approve' ? 'approved and credited' : 'declined'}.`,
      });
      setReviewDeposit(null);
      setDepositNote('');
      await fetchOverview();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Deposit review failed.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleWithdrawalAction(action: 'approve' | 'reject') {
    if (!reviewWithdrawal) return;
    setSubmitting(true);
    setBanner(null);
    try {
      await apiRequest(`/api/admin/withdrawals/${reviewWithdrawal.id}/review`, {
        method: 'POST',
        token,
        body: { action, payoutReference: payoutRef, adminNote: withdrawalNote },
      });
      setBanner({
        type: 'success',
        text:
          action === 'approve'
            ? `Withdrawal of ${formatNaira(reviewWithdrawal.amount)} marked as disbursed.`
            : `Withdrawal declined and refunded to investor available balance.`,
      });
      setReviewWithdrawal(null);
      setPayoutRef('');
      setWithdrawalNote('');
      await fetchOverview();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Withdrawal processing failed.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSettleMachineSubmit(e: FormEvent) {
    e.preventDefault();
    if (!settleMachine) return;
    setSubmitting(true);
    setBanner(null);
    try {
      await apiRequest(`/api/admin/cycles/${settleMachine.id}/settle`, {
        method: 'POST',
        token,
        body: { returnPct: Number(returnPct), settlementNote },
      });
      setBanner({
        type: 'success',
        text: `Generator ${settleMachine.id} settled at ${Number(returnPct) >= 0 ? '+' : ''}${returnPct}%.`,
      });
      setSettleMachine(null);
      setSettlementNote('');
      await fetchOverview();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to settle generator machine.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleUserStatus(userUid: string, nextStatus: 'active' | 'suspended') {
    setBanner(null);
    try {
      await apiRequest(`/api/admin/users/${userUid}/status`, {
        method: 'POST',
        token,
        body: { status: nextStatus },
      });
      setBanner({
        type: 'success',
        text: `Investor standing updated to ${nextStatus}.`,
      });
      await fetchOverview();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to update user status.',
      });
    }
  }

  const filteredDeposits = useMemo(() => {
    if (!data) return [];
    if (depositFilter === 'all') return data.deposits;
    return data.deposits.filter((d) => d.status === depositFilter);
  }, [data, depositFilter]);

  const filteredWithdrawals = useMemo(() => {
    if (!data) return [];
    if (withdrawalFilter === 'all') return data.withdrawals;
    return data.withdrawals.filter((w) => w.status === withdrawalFilter);
  }, [data, withdrawalFilter]);

  const filteredMachines = useMemo(() => {
    if (!data) return [];
    if (machineFilter === 'all') return data.machines;
    return data.machines.filter((m) => m.status === machineFilter);
  }, [data, machineFilter]);

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const q = userSearch.trim().toLowerCase();
    return data.users.filter(
      (u) => !q || u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.phone.includes(q)
    );
  }, [data, userSearch]);

  function handleExportLedger() {
    if (!data?.transactions.length) return;
    downloadCsv(
      'ohmra-platform-ledger.csv',
      ['Timestamp', 'Tx ID', 'Investor', 'Email', 'Type', 'Amount (NGN)', 'Description', 'Status'],
      data.transactions.map((t) => [
        t.createdAt,
        t.id,
        t.userFullName || '',
        t.userEmail || '',
        t.type,
        t.amount.toFixed(2),
        t.description,
        t.status,
      ])
    );
  }

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md border border-slate-200 bg-white rounded-xl p-6 space-y-3">
          <div className="h-5 w-48 bg-slate-200 rounded animate-pulse" />
          <div className="h-24 w-full bg-slate-100 rounded animate-pulse" />
        </div>
      </div>
    );
  }

  if (loadError && !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full border border-red-200 bg-white rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900">Unable to load admin console</h2>
          <p className="text-sm text-red-700 mt-2">{loadError}</p>
          <div className="mt-4 flex gap-3">
            <button type="button" onClick={fetchOverview} className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg">
              Retry
            </button>
            <button type="button" onClick={onLogout} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg">
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const m = data!.metrics;

  const navItems: { id: AdminTab; label: string; icon: typeof LayoutDashboard; count?: number }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    {
      id: 'machines',
      label: 'Generators',
      icon: Zap,
      count: m.awaitingPaymentCount + m.activeCyclesCount || undefined,
    },
    { id: 'deposits', label: 'Deposits Queue', icon: ArrowDownToLine, count: m.pendingDepositsCount || undefined },
    { id: 'withdrawals', label: 'Withdrawals', icon: ArrowUpFromLine, count: m.pendingWithdrawalsCount || undefined },
    { id: 'users', label: 'Investors', icon: Users, count: m.totalInvestors || undefined },
    { id: 'ledger', label: 'Platform Ledger', icon: ListOrdered },
  ];

  const switchTab = (tab: AdminTab) => {
    setActiveTab(tab);
    setMobileNavOpen(false);
    setBanner(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-slate-900 text-slate-100">
        <div className="h-16 px-6 flex items-center border-b border-slate-800">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2.5 text-base font-display font-bold text-white tracking-tight whitespace-nowrap"
          >
            <img
              src="/assets/aistudio/C5AFEF42-9ED5-41D3-90AB-69D084C6C425_4f0ae572.png"
              alt="OHMRA"
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-md object-cover shrink-0"
            />
            <span>OHMRA Admin</span>
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active ? 'bg-slate-800 text-white' : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span className="font-mono text-xs text-emerald-400 tabular-nums">{item.count}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="px-2">
            <div className="text-xs text-slate-400">Operations Administrator</div>
            <div className="text-xs font-medium text-white truncate mt-0.5">{adminEmail}</div>
          </div>
          {onSwitchToInvestor && (
            <button
              type="button"
              onClick={onSwitchToInvestor}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-emerald-300 bg-emerald-950/70 hover:bg-emerald-900/70 border border-emerald-800/60 rounded-lg transition-colors"
            >
              <Zap className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Get Free Machines (Owner)</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-slate-900 text-white px-4 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setMobileNavOpen((v) => !v)}
          className="p-2 -ml-2 min-w-[44px] min-h-[44px] flex items-center justify-center"
          aria-label="Toggle admin menu"
        >
          {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
        <div className="inline-flex items-center gap-2">
          <img
            src="/assets/aistudio/C5AFEF42-9ED5-41D3-90AB-69D084C6C425_4f0ae572.png"
            alt="OHMRA"
            referrerPolicy="no-referrer"
            className="w-6 h-6 rounded object-cover shrink-0"
          />
          <span className="text-sm font-display font-bold">OHMRA Admin</span>
        </div>
        <button
          type="button"
          onClick={fetchOverview}
          className="p-2 -mr-2 min-w-[44px] min-h-[44px] flex items-center justify-center"
          aria-label="Refresh admin overview"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </header>

      {mobileNavOpen && (
        <div className="lg:hidden bg-slate-900 text-slate-100 border-b border-slate-800 px-4 py-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-3 text-sm font-medium rounded-lg ${
                  active ? 'bg-slate-800 text-white' : 'text-slate-300'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </span>
                {item.count !== undefined && <span className="font-mono text-xs text-emerald-400">{item.count}</span>}
              </button>
            );
          })}
          {onSwitchToInvestor && (
            <button
              type="button"
              onClick={onSwitchToInvestor}
              className="w-full flex items-center gap-2.5 px-3 py-3 text-sm font-medium text-emerald-300 bg-emerald-950/70 rounded-lg"
            >
              <Zap className="w-4 h-4" />
              <span>Get Free Machines (Owner)</span>
            </button>
          )}
          <button type="button" onClick={onLogout} className="w-full flex items-center gap-2.5 px-3 py-3 text-sm text-red-400">
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <div className="hidden lg:flex h-16 bg-white border-b border-slate-200 px-8 items-center justify-between">
          <div className="text-sm text-slate-500">
            Treasury Governance <span aria-hidden="true">/</span>{' '}
            <span className="font-medium text-slate-900 capitalize">{activeTab}</span>
          </div>
          <div className="flex items-center gap-3">
            {onSwitchToInvestor && (
              <button
                type="button"
                onClick={onSwitchToInvestor}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Get Free Machines (Owner)</span>
              </button>
            )}
            <button
              type="button"
              onClick={fetchOverview}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Refresh Data</span>
            </button>
          </div>
        </div>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {banner && (
            <div
              role="status"
              className={`px-4 py-3 rounded-lg border text-xs sm:text-sm font-medium flex items-center justify-between gap-4 ${
                banner.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              <span>{banner.text}</span>
              <button type="button" onClick={() => setBanner(null)} className="text-xs underline shrink-0">
                Dismiss
              </button>
            </div>
          )}

          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                <div className="p-5">
                  <div className="text-xs text-slate-500">Investor Wallet Liquidity</div>
                  <div className="mt-1.5 text-2xl font-mono font-semibold text-slate-900 tabular-nums">
                    {formatNaira(m.totalAvailableLiquidity)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">{m.totalInvestors} registered investors</div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-slate-500">Active Generators</div>
                  <div className="mt-1.5 text-2xl font-mono font-semibold text-slate-900 tabular-nums">
                    {formatNaira(m.totalLockedInCycles)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {m.activeCyclesCount} mining · {m.awaitingPaymentCount} pending activation
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-slate-500">Referral Commissions (10%)</div>
                  <div className="mt-1.5 text-2xl font-mono font-semibold text-emerald-800 tabular-nums">
                    {formatNaira(m.totalReferralCommissions)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">Paid on full cycle completion</div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-slate-500">Pending Withdrawals</div>
                  <div className="mt-1.5 text-2xl font-mono font-semibold text-slate-900 tabular-nums">
                    {formatNaira(m.pendingWithdrawalsVolume)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">{m.pendingWithdrawalsCount} awaiting payout</div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="border border-slate-200 bg-white rounded-xl p-6 flex flex-col justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">Generator Machine Queue</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Activate pending 3-day &amp; 5-day generator machines &amp; unlock ₦1,500 bonuses.
                    </p>
                  </div>
                  <div className="mt-5 flex items-baseline justify-between">
                    <span className="text-2xl font-mono font-semibold text-slate-900 tabular-nums">
                      {m.awaitingPaymentCount} awaiting
                    </span>
                    <button
                      type="button"
                      onClick={() => switchTab('machines')}
                      className="text-xs font-medium text-emerald-800 hover:underline"
                    >
                      Manage Fleet
                    </button>
                  </div>
                </div>

                <div className="border border-slate-200 bg-white rounded-xl p-6 flex flex-col justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">Deposits Reconciliation</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Verify incoming bank transfers and credit investor wallets.
                    </p>
                  </div>
                  <div className="mt-5 flex items-baseline justify-between">
                    <span className="text-2xl font-mono font-semibold text-slate-900 tabular-nums">
                      {m.pendingDepositsCount} pending
                    </span>
                    <button
                      type="button"
                      onClick={() => switchTab('deposits')}
                      className="text-xs font-medium text-emerald-800 hover:underline"
                    >
                      Open Queue
                    </button>
                  </div>
                </div>

                <div className="border border-slate-200 bg-white rounded-xl p-6 flex flex-col justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">Withdrawal Disbursement</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Approve NUBAN bank payouts or refund rejected requests.
                    </p>
                  </div>
                  <div className="mt-5 flex items-baseline justify-between">
                    <span className="text-2xl font-mono font-semibold text-slate-900 tabular-nums">
                      {m.pendingWithdrawalsCount} pending
                    </span>
                    <button
                      type="button"
                      onClick={() => switchTab('withdrawals')}
                      className="text-xs font-medium text-emerald-800 hover:underline"
                    >
                      Process Payouts
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* 72H GENERATORS DESK */}
          {activeTab === 'machines' && (
            <div className="space-y-6">
              {settleMachine && (
                <form onSubmit={handleSettleMachineSubmit} className="border border-slate-300 bg-white rounded-xl p-6 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">
                        Manual Settlement · {settleMachine.machineSize}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Investor: {settleMachine.userFullName} · Principal: {formatNaira(settleMachine.principal)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSettleMachine(null)}
                      className="text-xs text-slate-500 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="settle-pct" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Realized Return Percentage (-50% to +900%)
                      </label>
                      <input
                        id="settle-pct"
                        type="number"
                        step="1"
                        min={-50}
                        max={900}
                        required
                        value={returnPct}
                        onChange={(e) => setReturnPct(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                      />
                      <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                        Projected Payout:{' '}
                        {formatNaira(
                          Math.max(0, settleMachine.principal + settleMachine.principal * ((Number(returnPct) || 0) / 100))
                        )}
                      </p>
                    </div>
                    <div>
                      <label htmlFor="settle-note" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Settlement Note
                      </label>
                      <input
                        id="settle-note"
                        type="text"
                        value={settlementNote}
                        onChange={(e) => setSettlementNote(e.target.value)}
                        placeholder="e.g. Manual generator closeout"
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg disabled:opacity-50"
                  >
                    {submitting ? 'Settling...' : 'Confirm Settlement'}
                  </button>
                </form>
              )}

              <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                  <h2 className="text-base font-semibold text-slate-900">Generator Fleet (3-Day &amp; 5-Day)</h2>
                  <div className="flex gap-1 p-1 bg-slate-100 rounded-lg">
                    {[
                      { id: 'all', label: 'All' },
                      { id: 'awaiting_payment', label: 'Pending Activation' },
                      { id: 'active', label: 'Running' },
                      { id: 'settled', label: 'Completed' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setMachineFilter(f.id)}
                        className={`px-3 py-1 text-xs font-medium rounded-md ${
                          machineFilter === f.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredMachines.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">No generator machines matching filter.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/70">
                          <th className="py-3 px-6 font-medium">Investor / Unit</th>
                          <th className="py-3 px-4 font-medium text-right">Capital</th>
                          <th className="py-3 px-4 font-medium">Status / Timer</th>
                          <th className="py-3 px-4 font-medium text-right">Full Cycle Payout</th>
                          <th className="py-3 px-6 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {filteredMachines.map((mach) => {
                          const totalHours = Math.max(24, (mach.totalDays || 3) * 24);
                          const timerFull = formatCountdown(mach.maturesAt, nowMs, totalHours);
                          const fullCycleTarget = Math.round(mach.dailyYieldAmount * (mach.totalDays || 3) * 100) / 100;
                          return (
                            <tr key={mach.id} className="hover:bg-slate-50/70">
                              <td className="py-3.5 px-6">
                                <div className="font-medium text-slate-900">{mach.userFullName}</div>
                                <div className="text-xs text-slate-500">
                                  {mach.machineSize} · <span className="font-mono">{mach.paymentReference}</span>
                                </div>
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                {formatNaira(mach.principal)}
                              </td>
                              <td className="py-3.5 px-4">
                                <StatusText status={mach.status} />
                                {mach.status === 'active' && (
                                  <div className="text-xs font-mono text-slate-500 tabular-nums mt-0.5">
                                    {mach.totalDays}d ({totalHours}h) End: {timerFull.label}
                                  </div>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                <div className="text-slate-900">{formatNaira(fullCycleTarget)} ({mach.totalDays}d)</div>
                                <div className="text-xs text-emerald-700">Paid: {formatNaira(mach.realizedPnl)}</div>
                              </td>
                              <td className="py-3.5 px-6 text-right">
                                {mach.status === 'awaiting_payment' ? (
                                  <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={() => handleConfirmMachine(mach)}
                                    className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg whitespace-nowrap"
                                  >
                                    Confirm &amp; Start
                                  </button>
                                ) : mach.status === 'active' ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSettleMachine(mach);
                                      setReturnPct('300');
                                      setSettlementNote('');
                                    }}
                                    className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                                  >
                                    Manual Settle
                                  </button>
                                ) : (
                                  <span className="text-xs text-slate-500">{formatDateTime(mach.settledAt)}</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* DEPOSITS QUEUE */}
          {activeTab === 'deposits' && (
            <div className="space-y-6">
              {reviewDeposit && (
                <div className="border border-slate-300 bg-white rounded-xl p-6 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">
                        Review Deposit · {reviewDeposit.reference}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {reviewDeposit.userFullName} ({reviewDeposit.userEmail}) · {formatNaira(reviewDeposit.amount)} via{' '}
                        {reviewDeposit.channel} ({reviewDeposit.senderBank})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReviewDeposit(null)}
                      className="text-xs text-slate-500 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                  </div>
                  <div>
                    <label htmlFor="dep-admin-note" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Treasury Verification Note (optional)
                    </label>
                    <input
                      id="dep-admin-note"
                      type="text"
                      value={depositNote}
                      onChange={(e) => setDepositNote(e.target.value)}
                      placeholder="e.g. Matched in Providus inflow statement"
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleDepositAction('approve')}
                      className="px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg disabled:opacity-50"
                    >
                      Approve &amp; Credit {formatNaira(reviewDeposit.amount)}
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleDepositAction('reject')}
                      className="px-4 py-2 text-xs font-medium text-red-700 border border-red-200 bg-red-50 hover:bg-red-100 rounded-lg disabled:opacity-50"
                    >
                      Decline Deposit
                    </button>
                  </div>
                </div>
              )}

              <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                  <h2 className="text-base font-semibold text-slate-900">Deposits Queue</h2>
                  <div className="flex gap-1 p-1 bg-slate-100 rounded-lg">
                    {['pending', 'approved', 'rejected', 'all'].map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setDepositFilter(f)}
                        className={`px-3 py-1 text-xs font-medium rounded-md capitalize ${
                          depositFilter === f ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredDeposits.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">No deposits in this queue.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/70">
                          <th className="py-3 px-6 font-medium">Investor</th>
                          <th className="py-3 px-4 font-medium">Reference / Channel</th>
                          <th className="py-3 px-4 font-medium text-right">Amount</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-6 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {filteredDeposits.map((dep) => (
                          <tr key={dep.id} className="hover:bg-slate-50/70">
                            <td className="py-3.5 px-6">
                              <div className="font-medium text-slate-900">{dep.userFullName}</div>
                              <div className="text-xs text-slate-500">{dep.userEmail}</div>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-mono text-xs text-slate-900">{dep.reference}</div>
                              <div className="text-xs text-slate-500">
                                {dep.channel} · {dep.senderBank}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono font-medium tabular-nums whitespace-nowrap">
                              {formatNaira(dep.amount)}
                            </td>
                            <td className="py-3.5 px-4">
                              <StatusText status={dep.status} />
                            </td>
                            <td className="py-3.5 px-6 text-right">
                              {dep.status === 'pending' ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReviewDeposit(dep);
                                    setDepositNote('');
                                  }}
                                  className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                                >
                                  Review
                                </button>
                              ) : (
                                <span className="text-xs text-slate-500">{dep.reviewedBy || 'Reviewed'}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* WITHDRAWALS QUEUE */}
          {activeTab === 'withdrawals' && (
            <div className="space-y-6">
              {reviewWithdrawal && (
                <div className="border border-slate-300 bg-white rounded-xl p-6 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">
                        Process Withdrawal · {formatNaira(reviewWithdrawal.amount)}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {reviewWithdrawal.userFullName} → {reviewWithdrawal.bankName} ·{' '}
                        <span className="font-mono">{reviewWithdrawal.accountNumber}</span> ({reviewWithdrawal.accountName})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReviewWithdrawal(null)}
                      className="text-xs text-slate-500 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="wdr-payout-ref" className="block text-xs font-medium text-slate-700 mb-1.5">
                        NIBSS / Settlement Payout Reference
                      </label>
                      <input
                        id="wdr-payout-ref"
                        type="text"
                        value={payoutRef}
                        onChange={(e) => setPayoutRef(e.target.value)}
                        placeholder="Auto-generated if left blank"
                        className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="wdr-admin-note" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Compliance / Rejection Note
                      </label>
                      <input
                        id="wdr-admin-note"
                        type="text"
                        value={withdrawalNote}
                        onChange={(e) => setWithdrawalNote(e.target.value)}
                        placeholder="Optional payout or reversal note"
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleWithdrawalAction('approve')}
                      className="px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg disabled:opacity-50"
                    >
                      Approve &amp; Mark Disbursed
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleWithdrawalAction('reject')}
                      className="px-4 py-2 text-xs font-medium text-red-700 border border-red-200 bg-red-50 hover:bg-red-100 rounded-lg disabled:opacity-50"
                    >
                      Reject &amp; Refund Wallet
                    </button>
                  </div>
                </div>
              )}

              <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                  <h2 className="text-base font-semibold text-slate-900">Withdrawal Requests</h2>
                  <div className="flex gap-1 p-1 bg-slate-100 rounded-lg">
                    {['pending', 'approved', 'rejected', 'all'].map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setWithdrawalFilter(f)}
                        className={`px-3 py-1 text-xs font-medium rounded-md capitalize ${
                          withdrawalFilter === f ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredWithdrawals.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">No withdrawal requests in this queue.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/70">
                          <th className="py-3 px-6 font-medium">Investor</th>
                          <th className="py-3 px-4 font-medium">Bank Account</th>
                          <th className="py-3 px-4 font-medium text-right">Amount</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-6 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {filteredWithdrawals.map((wdr) => (
                          <tr key={wdr.id} className="hover:bg-slate-50/70">
                            <td className="py-3.5 px-6">
                              <div className="font-medium text-slate-900">{wdr.userFullName}</div>
                              <div className="text-xs text-slate-500">{wdr.userEmail}</div>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="text-slate-900">{wdr.bankName}</div>
                              <div className="text-xs font-mono text-slate-500">
                                {wdr.accountNumber} · {wdr.accountName}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono font-medium tabular-nums whitespace-nowrap">
                              {formatNaira(wdr.amount)}
                            </td>
                            <td className="py-3.5 px-4">
                              <StatusText status={wdr.status} />
                            </td>
                            <td className="py-3.5 px-6 text-right">
                              {wdr.status === 'pending' ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReviewWithdrawal(wdr);
                                    setPayoutRef('');
                                    setWithdrawalNote('');
                                  }}
                                  className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                                >
                                  Process
                                </button>
                              ) : (
                                <span className="text-xs font-mono text-slate-500">
                                  {wdr.payoutReference || wdr.reviewedBy}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* INVESTORS DIRECTORY */}
          {activeTab === 'users' && (
            <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-base font-semibold text-slate-900">Registered Investors</h2>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Filter by name or email..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {filteredUsers.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">No registered investors found.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/70">
                        <th className="py-3 px-6 font-medium">Investor</th>
                        <th className="py-3 px-4 font-medium text-right">Available</th>
                        <th className="py-3 px-4 font-medium text-right">Locked Bonus</th>
                        <th className="py-3 px-4 font-medium text-right">Referral 10%</th>
                        <th className="py-3 px-4 font-medium">Standing</th>
                        <th className="py-3 px-6 font-medium text-right">Governance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredUsers.map((u) => (
                        <tr key={u.uid} className="hover:bg-slate-50/70">
                          <td className="py-3.5 px-6">
                            <div className="font-medium text-slate-900">{u.fullName}</div>
                            <div className="text-xs text-slate-500">
                              {u.email} · {u.referralCode}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                            {formatNaira(u.availableBalance)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                            {u.hasPurchasedMachine ? 'Unlocked' : formatNaira(u.bonusBalance)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap text-emerald-700">
                            {formatNaira(u.totalReferralEarnings)}
                          </td>
                          <td className="py-3.5 px-4">
                            <StatusText status={u.status === 'active' ? 'active_ok' : 'suspended'} />
                          </td>
                          <td className="py-3.5 px-6 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleUserStatus(u.uid, u.status === 'active' ? 'suspended' : 'active')
                              }
                              className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                            >
                              {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* PLATFORM LEDGER */}
          {activeTab === 'ledger' && (
            <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Platform Transaction Ledger</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Immutable audit log across all investor accounts</p>
                </div>
                <button
                  type="button"
                  onClick={handleExportLedger}
                  disabled={data!.transactions.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>
              {data!.transactions.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">No platform transactions recorded yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/70">
                        <th className="py-3 px-6 font-medium">Timestamp</th>
                        <th className="py-3 px-4 font-medium">Investor</th>
                        <th className="py-3 px-4 font-medium">Description</th>
                        <th className="py-3 px-4 font-medium text-right">Amount</th>
                        <th className="py-3 px-6 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {data!.transactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-6 text-xs font-mono text-slate-500 whitespace-nowrap tabular-nums">
                            {formatDateTime(tx.createdAt)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900">{tx.userFullName}</div>
                            <div className="text-xs text-slate-500">{tx.userEmail}</div>
                          </td>
                          <td className="py-3 px-4 text-slate-800">{tx.description}</td>
                          <td className="py-3 px-4 text-right font-mono font-medium tabular-nums whitespace-nowrap">
                            {formatNaira(tx.amount)}
                          </td>
                          <td className="py-3 px-6">
                            <StatusText status={tx.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
