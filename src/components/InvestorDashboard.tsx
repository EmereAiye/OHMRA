import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  LayoutDashboard,
  Zap,
  Users,
  ArrowDownToLine,
  ArrowUpFromLine,
  ListOrdered,
  Bell,
  LogOut,
  Menu,
  X,
  Download,
  RefreshCw,
  CheckCheck,
  Search,
  Copy,
  Check,
  ExternalLink,
  Lock,
  UserCircle,
  Shield,
} from 'lucide-react';
import type { InvestorDashboardData } from '../types';
import { apiRequest, ApiError } from '../utils/api';
import {
  downloadCsv,
  formatCountdown,
  formatDateTime,
  formatNaira,
  isTierLocked,
  NIGERIAN_BANKS,
  resolveGeneratorLabel,
} from '../utils/format';
import { PerformanceChart } from './PerformanceChart';
import { StatusText } from './StatusText';

interface InvestorDashboardProps {
  token: string;
  pendingReferralCode?: string;
  pendingPaystackRef?: string;
  initialPlanAmount?: number | null;
  onConsumeInitialPlan?: () => void;
  onClearPaystackRef?: () => void;
  onSwitchToAdmin?: () => void;
  onLogout: () => void;
  onBackHome: () => void;
}

type InvestorTab =
  | 'overview'
  | 'machines'
  | 'referrals'
  | 'deposits'
  | 'withdrawals'
  | 'transactions'
  | 'notifications'
  | 'profile';

const PRESET_AMOUNTS = [5000, 10000, 20000, 40000, 80000, 150000];

export function InvestorDashboard({
  token,
  pendingReferralCode,
  pendingPaystackRef,
  initialPlanAmount,
  onConsumeInitialPlan,
  onClearPaystackRef,
  onSwitchToAdmin,
  onLogout,
  onBackHome,
}: InvestorDashboardProps) {
  const [data, setData] = useState<InvestorDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeTab, setActiveTab] = useState<InvestorTab>(() => (initialPlanAmount ? 'machines' : 'overview'));
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Machine Purchase
  const [machineAmount, setMachineAmount] = useState(() =>
    initialPlanAmount && initialPlanAmount >= 5000 && !isTierLocked(initialPlanAmount)
      ? String(initialPlanAmount)
      : '10000'
  );
  const [genPreviewImgError, setGenPreviewImgError] = useState(false);
  const [ackRisk, setAckRisk] = useState(false);
  const [lastPaystackOrder, setLastPaystackOrder] = useState<{
    reference: string;
    authorizationUrl?: string;
    mode: string;
  } | null>(null);

  // Referral
  const [copiedRef, setCopiedRef] = useState(false);
  const [manualRefCode, setManualRefCode] = useState('');

  // Deposit form
  const [depAmount, setDepAmount] = useState('10000');
  const [depChannel, setDepChannel] = useState('Paystack');
  const [depBank, setDepBank] = useState('Guaranty Trust Bank (GTBank)');
  const [depRef, setDepRef] = useState('');

  // Withdrawal form
  const [wdrAmount, setWdrAmount] = useState('');
  const [wdrBank, setWdrBank] = useState('Guaranty Trust Bank (GTBank)');
  const [wdrAccountNumber, setWdrAccountNumber] = useState('');
  const [wdrAccountName, setWdrAccountName] = useState('');

  // Transactions filter
  const [txFilter, setTxFilter] = useState<string>('all');
  const [txSearch, setTxSearch] = useState('');

  // Profile completion
  const [profileName, setProfileName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');

  const getFreshToken = useCallback(async () => token, [token]);

  const fetchDashboard = useCallback(async () => {
    try {
      const freshToken = await getFreshToken();
      const qs = pendingReferralCode ? `?ref=${encodeURIComponent(pendingReferralCode)}` : '';
      const res = await apiRequest<InvestorDashboardData>(`/api/investor/dashboard${qs}`, {
        token: freshToken,
      });
      setData(res);
      setLoadError('');
      setProfileName((prev) => prev || res.user.fullName || '');
      setProfilePhone((prev) => prev || res.user.phone || '');
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        onLogout();
        return;
      }
      setLoadError(err instanceof ApiError ? err.message : 'Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [getFreshToken, onLogout, pendingReferralCode]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  useEffect(() => {
    if (initialPlanAmount && initialPlanAmount >= 5000 && !isTierLocked(initialPlanAmount)) {
      setActiveTab('machines');
      setMachineAmount(String(initialPlanAmount));
      setGenPreviewImgError(false);
      onConsumeInitialPlan?.();
    }
  }, [initialPlanAmount, onConsumeInitialPlan]);

  // Handle automatic Paystack return callback verification
  useEffect(() => {
    if (!pendingPaystackRef) return;
    let active = true;
    (async () => {
      try {
        const freshToken = await getFreshToken();
        await apiRequest('/api/investor/machines/paystack/verify', {
          method: 'POST',
          token: freshToken,
          body: { reference: pendingPaystackRef },
        });
        if (active) {
          setActiveTab('machines');
          setBanner({
            type: 'success',
            text: `Generator order (${pendingPaystackRef}) is active and your mining journey has started!`,
          });
          onClearPaystackRef?.();
          await fetchDashboard();
        }
      } catch (err) {
        if (active) {
          setBanner({
            type: 'error',
            text: err instanceof ApiError ? err.message : 'Unable to complete generator checkout.',
          });
          onClearPaystackRef?.();
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [pendingPaystackRef, getFreshToken, fetchDashboard, onClearPaystackRef]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const activeMachines = useMemo(
    () => (data ? data.machines.filter((m) => m.status === 'active') : []),
    [data]
  );

  const awaitingMachines = useMemo(
    () => (data ? data.machines.filter((m) => m.status === 'awaiting_payment') : []),
    [data]
  );

  const filteredTransactions = useMemo(() => {
    if (!data) return [];
    return data.transactions.filter((tx) => {
      const matchesType =
        txFilter === 'all' ||
        (txFilter === 'deposits' && tx.type === 'deposit') ||
        (txFilter === 'machines' &&
          (tx.type === 'machine_purchase' || tx.type === 'machine_generation' || tx.type === 'cycle_settlement')) ||
        (txFilter === 'referrals' &&
          (tx.type === 'referral_bonus' || tx.type === 'referral_commission' || tx.type === 'bonus_unlock')) ||
        (txFilter === 'withdrawals' &&
          (tx.type === 'withdrawal_request' || tx.type === 'withdrawal_paid' || tx.type === 'withdrawal_refund'));

      const q = txSearch.trim().toLowerCase();
      const matchesQuery =
        !q ||
        tx.description.toLowerCase().includes(q) ||
        tx.referenceId.toLowerCase().includes(q) ||
        tx.id.toLowerCase().includes(q);

      return matchesType && matchesQuery;
    });
  }, [data, txFilter, txSearch]);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    setSubmitting(true);
    try {
      const freshToken = await getFreshToken();
      await apiRequest('/api/investor/profile', {
        method: 'POST',
        token: freshToken,
        body: { fullName: profileName, phone: profilePhone },
      });
      setBanner({ type: 'success', text: 'Investor contact profile saved.' });
      await fetchDashboard();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to save profile details.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePaystackBuy(e: FormEvent) {
    e.preventDefault();
    if (isTierLocked(Number(machineAmount))) {
      setBanner({
        type: 'error',
        text: '₦40,000, ₦80,000, and ₦150,000 generator plans are locked (Coming Soon). Please select ₦5,000, ₦10,000, or ₦20,000.',
      });
      return;
    }
    setBanner(null);
    setSubmitting(true);
    try {
      const freshToken = await getFreshToken();
      const res = await apiRequest<{
        mode: string;
        authorizationUrl?: string;
        reference: string;
      }>('/api/investor/machines/paystack/init', {
        method: 'POST',
        token: freshToken,
        body: {
          amount: Number(machineAmount),
          acknowledgedRisk: ackRisk,
        },
      });
      setAckRisk(false);
      setLastPaystackOrder({
        reference: res.reference,
        authorizationUrl: res.authorizationUrl,
        mode: res.mode,
      });
      if (res.mode === 'paystack_checkout' && res.authorizationUrl) {
        setBanner({
          type: 'success',
          text: `Order initialized (${res.reference}). Click "Proceed to Checkout" below to buy your generator and start your mining journey.`,
        });
      } else {
        setBanner({
          type: 'success',
          text: `Generator order ${res.reference} created and ready for activation.`,
        });
      }
      await fetchDashboard();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to initialize generator purchase.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleWalletBuy() {
    if (isTierLocked(Number(machineAmount))) {
      setBanner({
        type: 'error',
        text: '₦40,000, ₦80,000, and ₦150,000 generator plans are locked (Coming Soon). Please select ₦5,000, ₦10,000, or ₦20,000.',
      });
      return;
    }
    setBanner(null);
    setSubmitting(true);
    try {
      const freshToken = await getFreshToken();
      await apiRequest('/api/investor/machines/wallet', {
        method: 'POST',
        token: freshToken,
        body: {
          amount: Number(machineAmount),
          acknowledgedRisk: ackRisk,
        },
      });
      setAckRisk(false);
      setLastPaystackOrder(null);
      setBanner({
        type: 'success',
        text: 'Generator machine activated from Available Balance! Mining is running and full payout credits upon completing the full cycle.',
      });
      await fetchDashboard();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to activate generator from wallet.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOwnerFreeBuy() {
    if (isTierLocked(Number(machineAmount))) {
      setBanner({
        type: 'error',
        text: '₦40,000, ₦80,000, and ₦150,000 generator plans are locked (Coming Soon). Please start with ₦5,000, ₦10,000, or ₦20,000.',
      });
      return;
    }
    setBanner(null);
    setSubmitting(true);
    try {
      const freshToken = await getFreshToken();
      await apiRequest('/api/investor/machines/owner-free', {
        method: 'POST',
        token: freshToken,
        body: {
          amount: Number(machineAmount),
        },
      });
      setAckRisk(false);
      setLastPaystackOrder(null);
      setBanner({
        type: 'success',
        text: 'Owner Full Access: Generator machine activated for FREE (₦0.00)! Mining is running and full payout credits upon cycle completion.',
      });
      await fetchDashboard();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to activate complimentary owner machine.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyPaystackRef(reference: string) {
    setBanner(null);
    setSubmitting(true);
    try {
      const freshToken = await getFreshToken();
      await apiRequest('/api/investor/machines/paystack/verify', {
        method: 'POST',
        token: freshToken,
        body: { reference },
      });
      setLastPaystackOrder(null);
      setBanner({
        type: 'success',
        text: `Generator (${reference}) activated! Your mining journey is now running.`,
      });
      await fetchDashboard();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Payment verification failed.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApplyReferral(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    setSubmitting(true);
    try {
      const freshToken = await getFreshToken();
      await apiRequest('/api/investor/referral', {
        method: 'POST',
        token: freshToken,
        body: { referralCode: manualRefCode },
      });
      setManualRefCode('');
      setBanner({ type: 'success', text: 'Referrer code linked to your account.' });
      await fetchDashboard();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to link referral code.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitDeposit(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    setSubmitting(true);
    try {
      const freshToken = await getFreshToken();
      await apiRequest('/api/investor/deposits', {
        method: 'POST',
        token: freshToken,
        body: {
          amount: Number(depAmount),
          channel: depChannel,
          senderBank: depBank,
          reference: depRef,
        },
      });
      setDepRef('');
      setBanner({
        type: 'success',
        text: 'Deposit submitted for treasury verification. Once approved, funds post to your Available Balance.',
      });
      await fetchDashboard();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to submit deposit.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRequestWithdrawal(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    setSubmitting(true);
    try {
      const freshToken = await getFreshToken();
      await apiRequest('/api/investor/withdrawals', {
        method: 'POST',
        token: freshToken,
        body: {
          amount: Number(wdrAmount),
          bankName: wdrBank,
          accountNumber: wdrAccountNumber,
          accountName: wdrAccountName,
        },
      });
      setWdrAmount('');
      setBanner({
        type: 'success',
        text: 'Withdrawal request queued. Funds are reserved pending payout disbursement.',
      });
      await fetchDashboard();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to submit withdrawal request.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMarkNotificationsRead(notificationId?: string) {
    try {
      const freshToken = await getFreshToken();
      await apiRequest('/api/investor/notifications/read', {
        method: 'POST',
        token: freshToken,
        body: notificationId ? { notificationId } : {},
      });
      await fetchDashboard();
    } catch {
      // silent refresh retry
    }
  }

  function handleExportTransactions() {
    if (!filteredTransactions.length) return;
    downloadCsv(
      'ohmra-transactions.csv',
      ['Date', 'Transaction ID', 'Type', 'Direction', 'Amount (NGN)', 'Balance After (NGN)', 'Description', 'Status'],
      filteredTransactions.map((t) => [
        t.createdAt,
        t.id,
        t.type,
        t.direction,
        t.amount.toFixed(2),
        t.balanceAfter.toFixed(2),
        t.description,
        t.status,
      ])
    );
  }

  const navItems: { id: InvestorTab; label: string; icon: typeof LayoutDashboard; count?: number }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    {
      id: 'machines',
      label: 'Generators',
      icon: Zap,
      count: activeMachines.length + awaitingMachines.length || undefined,
    },
    { id: 'referrals', label: 'Referrals (₦1.5k + 5%)', icon: Users, count: data?.referredUsers.length || undefined },
    { id: 'deposits', label: 'Deposits', icon: ArrowDownToLine },
    { id: 'withdrawals', label: 'Withdrawals', icon: ArrowUpFromLine },
    { id: 'transactions', label: 'Transactions', icon: ListOrdered },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      count: data?.unreadNotifications || undefined,
    },
    { id: 'profile', label: 'Profile', icon: UserCircle },
  ];

  const switchTab = (tab: InvestorTab) => {
    setActiveTab(tab);
    setMobileNavOpen(false);
    setBanner(null);
  };

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md border border-slate-200 bg-white rounded-xl p-6 space-y-3">
          <div className="h-5 w-40 bg-slate-200 rounded animate-pulse" />
          <div className="h-4 w-64 bg-slate-100 rounded animate-pulse" />
          <div className="h-24 w-full bg-slate-100 rounded animate-pulse" />
        </div>
      </div>
    );
  }

  if (loadError && !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full border border-red-200 bg-white rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900">Unable to load investor account</h2>
          <p className="text-sm text-red-700 mt-2">{loadError}</p>
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              onClick={fetchDashboard}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const user = data!.user;
  const isOwner = Boolean(data?.isOwner);
  const hasCompletedMining = data!.machines.some((m) => m.status === 'settled');
  const selectedAmountNum = Number(machineAmount);
  const selectedTierLocked = isTierLocked(selectedAmountNum);
  const resolvedGen = resolveGeneratorLabel(selectedAmountNum);
  const referralShareLink =
    typeof window !== 'undefined' ? `${window.location.origin}/?ref=${user.referralCode}` : '';

  const copyReferralLink = async () => {
    if (!referralShareLink) return;
    try {
      await navigator.clipboard.writeText(referralShareLink);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      // clipboard blocked
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2.5 text-base font-display font-bold text-slate-900 tracking-tight whitespace-nowrap"
          >
            <img
              src="/assets/aistudio/C5AFEF42-9ED5-41D3-90AB-69D084C6C425_4f0ae572.png"
              alt="OHMRA"
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-md object-cover shrink-0"
            />
            <span>OHMRA</span>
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
                  active
                    ? 'bg-emerald-50 text-emerald-900'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span className="font-mono text-xs text-emerald-800 tabular-nums">{item.count}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2">
          <button
            type="button"
            onClick={() => switchTab('profile')}
            className={`w-full text-left px-2.5 py-2 rounded-lg transition-colors flex items-center gap-2.5 ${
              activeTab === 'profile' ? 'bg-emerald-50 text-emerald-900' : 'hover:bg-slate-100'
            }`}
          >
            <UserCircle className="w-8 h-8 text-slate-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-sm font-medium text-slate-900 truncate">{user.fullName}</div>
              <div className="text-xs text-slate-500 truncate">{user.email}</div>
            </div>
          </button>
          {isOwner && onSwitchToAdmin && (
            <button
              type="button"
              onClick={onSwitchToAdmin}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
            >
              <Shield className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Admin Console (Full Access)</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setMobileNavOpen((v) => !v)}
          className="p-2 -ml-2 text-slate-700 min-w-[44px] min-h-[44px] flex items-center justify-center"
          aria-label="Toggle navigation menu"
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
          <span className="text-sm font-display font-bold text-slate-900">OHMRA</span>
        </div>
        <div className="flex items-center -mr-2">
          <button
            type="button"
            onClick={() => switchTab('profile')}
            className={`p-2 min-w-[44px] min-h-[44px] flex items-center justify-center ${
              activeTab === 'profile' ? 'text-emerald-800' : 'text-slate-700'
            }`}
            aria-label="Open profile"
          >
            <UserCircle className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => switchTab('notifications')}
            className="p-2 text-slate-700 min-w-[44px] min-h-[44px] flex items-center justify-center relative"
            aria-label="Open notifications"
          >
            <Bell className="w-5 h-5" />
            {data!.unreadNotifications > 0 && (
              <span className="absolute top-2 right-2 text-[10px] font-mono font-bold text-emerald-800">
                {data!.unreadNotifications}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Mobile Nav Drawer */}
      {mobileNavOpen && (
        <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-3 text-sm font-medium rounded-lg ${
                  active ? 'bg-emerald-50 text-emerald-900' : 'text-slate-700'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span className="font-mono text-xs text-emerald-800 tabular-nums">{item.count}</span>
                )}
              </button>
            );
          })}
          {isOwner && onSwitchToAdmin && (
            <button
              type="button"
              onClick={onSwitchToAdmin}
              className="w-full flex items-center gap-2.5 px-3 py-3 text-sm font-medium text-emerald-900 bg-emerald-50 rounded-lg"
            >
              <Shield className="w-4 h-4" />
              <span>Admin Console (Full Access)</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-3 text-sm font-medium text-red-700"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <div className="hidden lg:flex h-16 bg-white border-b border-slate-200 px-8 items-center justify-between">
          <div className="text-sm text-slate-500">
            Investor Workspace <span aria-hidden="true">/</span>{' '}
            <span className="font-medium text-slate-900 capitalize">
              {activeTab === 'machines' ? 'Generator Plans' : activeTab}
            </span>
          </div>
          <div className="flex items-center gap-3">
            {isOwner && onSwitchToAdmin && (
              <button
                type="button"
                onClick={onSwitchToAdmin}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap"
              >
                <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Admin Console</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => switchTab('profile')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap ${
                activeTab === 'profile'
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                  : 'text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <UserCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Profile</span>
            </button>
            <button
              type="button"
              onClick={fetchDashboard}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => switchTab('machines')}
              className="px-4 py-1.5 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap"
            >
              Buy Generator Machine
            </button>
          </div>
        </div>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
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

          {!user.phone && (
            <form
              onSubmit={handleSaveProfile}
              className="border border-slate-200 bg-white rounded-xl p-5 flex flex-col md:flex-row md:items-end justify-between gap-4"
            >
              <div className="space-y-1 max-w-sm">
                <div className="text-sm font-semibold text-slate-900">Complete Investor Profile</div>
                <p className="text-xs text-slate-500">
                  Add your legal name and contact phone number for payout &amp; compliance verification.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 flex-1">
                <input
                  type="text"
                  required
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder="Full Legal Name"
                  className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  type="tel"
                  required
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  placeholder="+234 803 000 0000"
                  className="flex-1 px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
                >
                  Save Profile
                </button>
              </div>
            </form>
          )}

          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                <div className="p-5">
                  <div className="text-xs text-slate-500">Available Balance</div>
                  <div className="mt-1.5 text-2xl font-mono font-semibold text-slate-900 tabular-nums">
                    {formatNaira(user.availableBalance)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {!user.hasPurchasedMachine
                      ? 'Buy 1st generator to unlock'
                      : !hasCompletedMining
                      ? 'Locked until mining completes'
                      : user.availableBalance >= 20000
                      ? 'Eligible for withdrawal (min ₦20,000)'
                      : 'Min withdrawal ₦20,000'}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-slate-500">Registration Bonus</div>
                  <div className="mt-1.5 text-2xl font-mono font-semibold text-emerald-800 tabular-nums">
                    {user.hasPurchasedMachine ? 'Unlocked' : formatNaira(user.bonusBalance)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {user.hasPurchasedMachine
                      ? '₦1,500 moved to Available Balance'
                      : 'Locked until 1st machine purchase'}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-slate-500">Active Generators</div>
                  <div className="mt-1.5 text-2xl font-mono font-semibold text-slate-900 tabular-nums">
                    {formatNaira(user.lockedBalance)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {activeMachines.length} mining · {awaitingMachines.length} pending activation
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-slate-500">Referral Bonus (₦1.5k + 5%)</div>
                  <div className="mt-1.5 text-2xl font-mono font-semibold text-slate-900 tabular-nums">
                    {formatNaira(user.totalReferralEarnings)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {data!.referredUsers.length} referred {data!.referredUsers.length === 1 ? 'investor' : 'investors'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7">
                  <PerformanceChart machines={data!.machines} onBuyMachine={() => switchTab('machines')} />
                </div>

                {/* Running Generators Panel */}
                <div className="lg:col-span-5 border border-slate-200 bg-white rounded-xl p-6 flex flex-col">
                  <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">Active Generator Units</h3>
                      <p className="text-xs text-slate-500 mt-0.5">₦5k–₦20k open now (3 days) · ₦40k–₦150k Coming Soon</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => switchTab('machines')}
                      className="text-xs font-medium text-emerald-800 hover:underline whitespace-nowrap"
                    >
                      Buy Unit
                    </button>
                  </div>

                  {activeMachines.length === 0 && awaitingMachines.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-center py-10">
                      <p className="text-sm font-medium text-slate-800">No generator units active</p>
                      <p className="text-xs text-slate-500 mt-1 max-w-xs">
                        Buy your first generator starting from ₦5,000 up to ₦20,000 and start your mining journey to unlock your ₦1,500 bonus.
                      </p>
                      <button
                        type="button"
                        onClick={() => switchTab('machines')}
                        className="mt-4 px-4 py-2 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900"
                      >
                        Buy First Generator
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 mt-2">
                      {[...activeMachines, ...awaitingMachines].slice(0, 4).map((m) => {
                        const totalHours = Math.max(24, (m.totalDays || 3) * 24);
                        const timerFull = formatCountdown(m.maturesAt, nowMs, totalHours);
                        return (
                          <div key={m.id} className="py-4 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-medium text-slate-900 truncate">
                                {m.machineSize} · {formatNaira(m.principal)}
                              </span>
                              <span className="font-mono text-xs font-semibold text-emerald-800 tabular-nums shrink-0">
                                {m.totalDays}-Day Cycle ({timerFull.progressPct}%)
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-xs text-slate-500">
                              <StatusText status={m.status} />
                              <span className="font-mono tabular-nums text-slate-700">
                                {m.status === 'active'
                                  ? `Full ${m.totalDays}d Payout in: ${timerFull.label}`
                                  : m.paymentReference}
                              </span>
                            </div>
                            {m.status === 'active' && (
                              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-emerald-700 transition-all"
                                  style={{ width: `${timerFull.progressPct}%` }}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Recent Transactions */}
              <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-base font-semibold text-slate-900">Recent Ledger Activity</h3>
                  <button
                    type="button"
                    onClick={() => switchTab('transactions')}
                    className="text-xs font-medium text-emerald-800 hover:underline whitespace-nowrap"
                  >
                    View All Records
                  </button>
                </div>
                {data!.transactions.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No ledger entries yet. Buy your first generator machine starting from ₦5,000.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/70">
                          <th className="py-3 px-6 font-medium">Date</th>
                          <th className="py-3 px-4 font-medium">Description</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-6 font-medium text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {data!.transactions.slice(0, 6).map((tx) => (
                          <tr key={tx.id} className="hover:bg-slate-50/70">
                            <td className="py-3 px-6 text-xs text-slate-500 whitespace-nowrap font-mono tabular-nums">
                              {formatDateTime(tx.createdAt)}
                            </td>
                            <td className="py-3 px-4 text-slate-800">{tx.description}</td>
                            <td className="py-3 px-4">
                              <StatusText status={tx.status} />
                            </td>
                            <td
                              className={`py-3 px-6 text-right font-mono font-medium tabular-nums whitespace-nowrap ${
                                tx.direction === 'credit'
                                  ? 'text-emerald-700'
                                  : tx.direction === 'debit'
                                  ? 'text-slate-900'
                                  : 'text-slate-600'
                              }`}
                            >
                              {tx.direction === 'credit' ? '+' : tx.direction === 'debit' ? '-' : ''}
                              {formatNaira(tx.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {/* BUY & TRACK GENERATOR PLANS */}
          {activeTab === 'machines' && (
            <div className="space-y-6">
              {lastPaystackOrder && (
                <div className="border border-emerald-200 bg-emerald-50/60 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-slate-900">
                      Generator Order Created · <span className="font-mono">{lastPaystackOrder.reference}</span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {lastPaystackOrder.authorizationUrl
                        ? 'Complete your checkout to start your generator mining journey.'
                        : 'Your generator order is queued and ready to start mining.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {lastPaystackOrder.authorizationUrl && (
                      <a
                        href={lastPaystackOrder.authorizationUrl}
                        target="_top"
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg whitespace-nowrap"
                      >
                        <span>Proceed to Checkout</span>
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    )}
                    {data!.paystackConfigured && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleVerifyPaystackRef(lastPaystackOrder.reference)}
                        className="px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                      >
                        Start Mining Now
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 border border-slate-200 bg-white rounded-xl p-6">
                  <h2 className="text-lg font-display font-bold text-slate-900">Select Generator Plan</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Start with ₦5,000, ₦10,000, or ₦20,000 (3 days / 72h, x3). ₦40,000, ₦80,000 &amp; ₦150,000 are Coming Soon.
                  </p>

                  <div className="mt-4">
                    <div className="text-xs font-medium text-slate-700 mb-2">Click a Plan Tier</div>
                    <div className="grid grid-cols-3 gap-2">
                      {PRESET_AMOUNTS.map((amt) => {
                        const selected = Number(machineAmount) === amt;
                        const locked = isTierLocked(amt);
                        const planInfo = resolveGeneratorLabel(amt);
                        return (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => {
                              setMachineAmount(String(amt));
                              setGenPreviewImgError(false);
                            }}
                            className={`py-2 px-2 text-left rounded-lg border transition-colors ${
                              selected
                                ? locked
                                  ? 'bg-slate-800 text-white border-slate-800'
                                  : 'bg-emerald-800 text-white border-emerald-800'
                                : locked
                                ? 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                                : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 text-xs font-mono font-semibold tabular-nums">
                              <span>₦{amt.toLocaleString('en-NG')}</span>
                              {locked && <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />}
                            </div>
                            <div
                              className={`text-[11px] font-mono ${
                                selected
                                  ? locked
                                    ? 'text-amber-300'
                                    : 'text-emerald-100'
                                  : locked
                                  ? 'text-amber-800'
                                  : 'text-slate-500'
                              }`}
                            >
                              {locked ? 'Coming Soon' : `${planInfo.size.split(' ')[0]} · ${planInfo.days}d`}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Individual Generator Preview for the Selected Plan */}
                  <div className="mt-4 rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
                    <div className="aspect-[4/3] bg-slate-100 border-b border-slate-200 overflow-hidden">
                      {!genPreviewImgError ? (
                        <img
                          key={resolvedGen.imageUrl}
                          src={resolvedGen.imageUrl}
                          alt={`${resolvedGen.name} (${resolvedGen.size})`}
                          referrerPolicy="no-referrer"
                          onError={() => setGenPreviewImgError(true)}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center">
                          <Zap className="w-7 h-7 text-emerald-800 mb-1" aria-hidden="true" />
                          <div className="text-xs font-semibold text-slate-900">{resolvedGen.name}</div>
                        </div>
                      )}
                    </div>
                    <div className="px-4 py-3 bg-white flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">{resolvedGen.name}</div>
                        <div className="text-[11px] text-slate-500">{resolvedGen.size}</div>
                      </div>
                      {selectedTierLocked ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 whitespace-nowrap">
                          <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Coming Soon</span>
                        </span>
                      ) : (
                        <span className="text-xs font-mono font-semibold text-emerald-800 whitespace-nowrap">
                          {resolvedGen.days} Days ({resolvedGen.cycleHours}h)
                        </span>
                      )}
                    </div>
                  </div>

                  <form onSubmit={handlePaystackBuy} className="mt-4 space-y-4">
                    <div>
                      <label htmlFor="machine-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Investment Amount (₦5,000 – ₦20,000 open now)
                      </label>
                      <input
                        id="machine-amount"
                        type="number"
                        min={5000}
                        max={39999}
                        step="500"
                        required
                        value={machineAmount}
                        onChange={(e) => {
                          setMachineAmount(e.target.value);
                          setGenPreviewImgError(false);
                        }}
                        className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>

                    {selectedTierLocked && (
                      <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Locked · Coming Soon</span>
                        </div>
                        <p className="leading-relaxed">
                          The ₦40,000, ₦80,000, and ₦150,000 plans are locked for now. Let&apos;s start with ₦5,000, ₦10,000, or ₦20,000.
                        </p>
                      </div>
                    )}

                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-2">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Matched Generator Size</span>
                        <span className="font-semibold text-emerald-800">{resolvedGen.size}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Runtime Duration</span>
                        <span className="font-mono font-medium text-slate-900">
                          {resolvedGen.days} Days ({resolvedGen.cycleHours} Hours)
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Every 24h Progress (100%)</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatNaira(resolvedGen.dailyOutput)}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-slate-200 pt-2">
                        <span className="text-slate-500">Full {resolvedGen.days}-Day Payout (x{resolvedGen.days} at End)</span>
                        <span className="font-mono font-semibold text-emerald-800 tabular-nums">
                          {formatNaira(resolvedGen.totalOutput)}
                        </span>
                      </div>
                      {!user.hasPurchasedMachine && (
                        <div className="text-emerald-800 font-medium pt-1">
                          Unlocks your ₦1,500.00 registration bonus on activation.
                        </div>
                      )}
                    </div>

                    {isOwner && !selectedTierLocked && (
                      <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 space-y-1">
                        <div className="font-semibold">Owner Full Access Active ({user.email})</div>
                        <p className="text-emerald-900 leading-relaxed">
                          As platform owner, you can select any open generator tier (₦5,000 – ₦20,000) and activate it instantly for free (₦0.00).
                        </p>
                      </div>
                    )}

                    <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ackRisk}
                        onChange={(e) => setAckRisk(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-emerald-800 focus:ring-emerald-700"
                      />
                      <span>
                        I confirm this {resolvedGen.days}-day generator allocation and understand operating returns depend on legitimate platform performance and are not guaranteed.
                      </span>
                    </label>

                    <div className="space-y-2">
                      {isOwner && (
                        <button
                          type="button"
                          disabled={submitting || selectedTierLocked}
                          onClick={handleOwnerFreeBuy}
                          className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
                        >
                          {selectedTierLocked
                            ? 'Locked · Coming Soon'
                            : submitting
                            ? 'Activating Free Generator...'
                            : `Get ${resolvedGen.size.split(' ')[0]} Machine Free (Owner · ₦0)`}
                        </button>
                      )}

                      <button
                        type="submit"
                        disabled={submitting || selectedTierLocked}
                        className={`w-full py-2.5 px-4 font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                          isOwner
                            ? 'text-xs text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300'
                            : 'text-sm text-white bg-emerald-800 hover:bg-emerald-900'
                        }`}
                      >
                        {selectedTierLocked
                          ? 'Coming Soon (Locked)'
                          : submitting
                          ? 'Starting Generator...'
                          : 'Buy Generator & Start Mining'}
                      </button>

                      {user.availableBalance >= Number(machineAmount || 0) && !selectedTierLocked && (
                        <button
                          type="button"
                          disabled={submitting || !ackRisk}
                          onClick={handleWalletBuy}
                          className="w-full py-2.5 px-4 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-50 rounded-lg transition-colors"
                        >
                          Activate Instantly from Wallet ({formatNaira(user.availableBalance)})
                        </button>
                      )}
                    </div>
                  </form>
                </div>

                <div className="lg:col-span-7 border border-slate-200 bg-white rounded-xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-200">
                    <h3 className="text-base font-semibold text-slate-900">Your Generator Fleet</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Buy your first generator (₦5,000 – ₦20,000 open now) and start your mining journey across 3-day (72h) cycles.
                    </p>
                  </div>
                  {data!.machines.length === 0 ? (
                    <div className="p-10 text-center text-sm text-slate-500">
                      Buy your first generator starting from ₦5,000 and start your mining journey.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/70">
                            <th className="py-3 px-6 font-medium">Machine / Capital</th>
                            <th className="py-3 px-4 font-medium">Full Cycle Timer</th>
                            <th className="py-3 px-4 font-medium text-right">Payout</th>
                            <th className="py-3 px-6 font-medium text-right">Status / Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {data!.machines.map((m) => {
                            const totalHours = Math.max(24, (m.totalDays || 3) * 24);
                            const timerFull = formatCountdown(m.maturesAt, nowMs, totalHours);
                            const fullTargetPayout = Math.round(m.dailyYieldAmount * (m.totalDays || 3) * 100) / 100;
                            return (
                              <tr key={m.id} className="hover:bg-slate-50/70">
                                <td className="py-3.5 px-6">
                                  <div className="font-medium text-slate-900">{m.machineSize}</div>
                                  <div className="text-xs font-mono text-slate-500 tabular-nums">
                                    {formatNaira(m.principal)} · {m.paymentReference}
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 text-xs font-mono text-slate-600 tabular-nums">
                                  {m.status === 'active' ? (
                                    <div>
                                      <div>Full {m.totalDays}d ({totalHours}h): {timerFull.label}</div>
                                      <div className="text-slate-400">
                                        Day {m.daysCredited}/{m.totalDays} · Paid on completion
                                      </div>
                                    </div>
                                  ) : m.status === 'settled' ? (
                                    <span>
                                      Completed {m.totalDays}/{m.totalDays} days
                                    </span>
                                  ) : (
                                    <span>Ready to start mining</span>
                                  )}
                                </td>
                                <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                  <div className="font-semibold text-emerald-700">
                                    {m.status === 'settled' ? formatNaira(m.realizedPnl) : formatNaira(fullTargetPayout)}
                                  </div>
                                  <div className="text-xs text-slate-500">
                                    {m.status === 'settled' ? 'Paid out' : `Unlocks at ${m.totalDays}d end`}
                                  </div>
                                </td>
                                <td className="py-3.5 px-6 text-right">
                                  {m.status === 'awaiting_payment' ? (
                                    <div className="flex flex-col items-end gap-1.5">
                                      <StatusText status={m.status} />
                                      <div className="flex gap-2">
                                        {m.paystackUrl && (
                                          <a
                                            href={m.paystackUrl}
                                            target="_top"
                                            className="text-xs font-medium text-emerald-800 hover:underline"
                                          >
                                            Pay
                                          </a>
                                        )}
                                        {data!.paystackConfigured && (
                                          <button
                                            type="button"
                                            onClick={() => handleVerifyPaystackRef(m.paymentReference)}
                                            className="text-xs font-medium text-slate-800 hover:underline"
                                          >
                                            Verify
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  ) : (
                                    <StatusText status={m.status} />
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
            </div>
          )}

          {/* REFERRALS (5% MINING) */}
          {activeTab === 'referrals' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 border border-slate-200 bg-white rounded-xl p-6 space-y-4">
                  <h2 className="text-lg font-display font-bold text-slate-900">
                    Your Referral Link (₦1,500 + 5% Mining)
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Every user who registers under your referral link earns you{' '}
                    <span className="font-semibold text-slate-900">₦1,500.00 per referral</span> plus{' '}
                    <span className="font-semibold text-slate-900">5% mining of what they buy</span> when their 3-day or 5-day cycle completes.
                  </p>

                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                    <div className="text-xs text-slate-500">Your Referral Code</div>
                    <div className="font-mono text-lg font-bold text-emerald-800">{user.referralCode}</div>
                    <div className="text-xs text-slate-500 pt-1">Shareable Invite URL</div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={referralShareLink}
                        className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-700"
                      />
                      <button
                        type="button"
                        onClick={copyReferralLink}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
                      >
                        {copiedRef ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedRef ? 'Copied' : 'Copy Link'}</span>
                      </button>
                    </div>
                  </div>

                  {!user.referredBy && !user.hasPurchasedMachine && (
                    <form onSubmit={handleApplyReferral} className="pt-2 border-t border-slate-100 space-y-2">
                      <label htmlFor="apply-ref-code" className="block text-xs font-medium text-slate-700">
                        Were you invited by someone? Link their code before your first machine purchase:
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="apply-ref-code"
                          type="text"
                          value={manualRefCode}
                          onChange={(e) => setManualRefCode(e.target.value)}
                          placeholder="e.g. GEN-A1B2C3"
                          className="flex-1 px-3 py-2 text-xs font-mono uppercase border border-slate-300 rounded-lg"
                        />
                        <button
                          type="submit"
                          disabled={submitting || !manualRefCode.trim()}
                          className="px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg disabled:opacity-50 whitespace-nowrap"
                        >
                          Apply Code
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                <div className="lg:col-span-6 border border-slate-200 bg-white rounded-xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                    <h3 className="text-base font-semibold text-slate-900">Referred Investors</h3>
                    <span className="font-mono text-xs text-slate-600 tabular-nums">
                      Total Earned: {formatNaira(user.totalReferralEarnings)}
                    </span>
                  </div>
                  {data!.referredUsers.length === 0 ? (
                    <div className="p-10 text-center text-sm text-slate-500">
                      No users have registered under your referral link yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/70">
                            <th className="py-3 px-6 font-medium">Investor</th>
                            <th className="py-3 px-4 font-medium">Machine Status</th>
                            <th className="py-3 px-6 font-medium text-right">Joined</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {data!.referredUsers.map((ru) => (
                            <tr key={ru.uid}>
                              <td className="py-3 px-6">
                                <div className="font-medium text-slate-900">{ru.fullName}</div>
                                <div className="text-xs text-slate-500">{ru.email}</div>
                              </td>
                              <td className="py-3 px-4 text-xs">
                                {ru.hasPurchasedMachine ? (
                                  <span className="text-emerald-700 font-medium">Active Buyer</span>
                                ) : (
                                  <span className="text-slate-500">Registered</span>
                                )}
                              </td>
                              <td className="py-3 px-6 text-right text-xs font-mono text-slate-500">
                                {formatDateTime(ru.createdAt)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200">
                  <h3 className="text-base font-semibold text-slate-900">5% Referral Mining Commission Log</h3>
                </div>
                {data!.referralCommissions.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    5% mining commissions appear here when your invitees&apos; generators complete their full generation cycle.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/70">
                          <th className="py-3 px-6 font-medium">Date</th>
                          <th className="py-3 px-4 font-medium">Referred Investor</th>
                          <th className="py-3 px-4 font-medium">Interval</th>
                          <th className="py-3 px-4 font-medium text-right">Machine Generated</th>
                          <th className="py-3 px-6 font-medium text-right">Your 5% Share</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {data!.referralCommissions.map((rc) => (
                          <tr key={rc.id}>
                            <td className="py-3 px-6 text-xs font-mono text-slate-500">
                              {formatDateTime(rc.createdAt)}
                            </td>
                            <td className="py-3 px-4 font-medium text-slate-900">{rc.referredName}</td>
                            <td className="py-3 px-4 font-mono text-xs text-slate-600">Day {rc.dayNumber}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                              {formatNaira(rc.machineDailyGenerated)}
                            </td>
                            <td className="py-3 px-6 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                              +{formatNaira(rc.commissionAmount)}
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

          {/* DEPOSITS TAB */}
          {activeTab === 'deposits' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 border border-slate-200 bg-white rounded-xl p-6 space-y-5">
                <div>
                  <h2 className="text-lg font-display font-bold text-slate-900">Fund Your Wallet</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Minimum wallet funding is ₦5,000.00. To purchase and auto-start a generator directly, use the Generators tab.
                  </p>
                </div>

                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                  <div className="font-semibold text-slate-900">Treasury Collection Account</div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Bank</span>
                    <span className="font-medium text-slate-900">Providus Bank PLC</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Account Number</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">5401298841</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Beneficiary</span>
                    <span className="font-medium text-slate-900">OHMRA Escrow Ltd</span>
                  </div>
                </div>

                <form onSubmit={handleSubmitDeposit} className="space-y-4">
                  <div>
                    <label htmlFor="dep-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Deposit Amount (₦, min. 5,000)
                    </label>
                    <input
                      id="dep-amount"
                      type="number"
                      min={5000}
                      step="100"
                      required
                      value={depAmount}
                      onChange={(e) => setDepAmount(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>
                  <div>
                    <label htmlFor="dep-channel" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Funding Channel
                    </label>
                    <select
                      id="dep-channel"
                      value={depChannel}
                      onChange={(e) => setDepChannel(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    >
                      <option value="Paystack">Paystack</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Virtual Account">Virtual Account</option>
                      <option value="USSD / Instant Pay">USSD / Instant Pay</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="dep-bank" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Originating Bank
                    </label>
                    <select
                      id="dep-bank"
                      value={depBank}
                      onChange={(e) => setDepBank(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    >
                      {NIGERIAN_BANKS.map((bank) => (
                        <option key={bank} value={bank}>
                          {bank}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="dep-ref" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Payment / Session Reference
                    </label>
                    <input
                      id="dep-ref"
                      type="text"
                      required
                      minLength={4}
                      value={depRef}
                      onChange={(e) => setDepRef(e.target.value)}
                      placeholder="e.g. PSK-20261205-88412"
                      className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 rounded-lg transition-colors"
                  >
                    {submitting ? 'Submitting...' : 'Submit Deposit Notification'}
                  </button>
                </form>
              </div>

              <div className="lg:col-span-7 border border-slate-200 bg-white rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200">
                  <h3 className="text-base font-semibold text-slate-900">Deposit Verification History</h3>
                </div>
                {data!.deposits.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">
                    No deposit submissions yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/70">
                          <th className="py-3 px-6 font-medium">Reference / Channel</th>
                          <th className="py-3 px-4 font-medium text-right">Amount</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-6 font-medium">Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {data!.deposits.map((dep) => (
                          <tr key={dep.id} className="hover:bg-slate-50/70">
                            <td className="py-3.5 px-6">
                              <div className="font-mono text-xs font-medium text-slate-900">{dep.reference}</div>
                              <div className="text-xs text-slate-500">
                                {dep.channel} · {dep.senderBank}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                              {formatNaira(dep.amount)}
                            </td>
                            <td className="py-3.5 px-4">
                              <StatusText status={dep.status} />
                            </td>
                            <td className="py-3.5 px-6 text-xs text-slate-600">
                              {dep.adminNote || formatDateTime(dep.createdAt)}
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

          {/* WITHDRAWALS TAB */}
          {activeTab === 'withdrawals' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 border border-slate-200 bg-white rounded-xl p-6 space-y-4">
                <div>
                  <h2 className="text-lg font-display font-bold text-slate-900">Request Withdrawal</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Eligible Withdrawable Balance:{' '}
                    <span className="font-mono font-semibold text-emerald-800 tabular-nums">
                      {formatNaira(user.availableBalance)}
                    </span>
                  </p>
                </div>

                {!user.hasPurchasedMachine ? (
                  <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Withdrawals Locked Until Mining Completes</span>
                    </div>
                    <p className="leading-relaxed">
                      Your ₦1,500.00 registration bonus unlocks upon your first generator purchase, and withdrawals (min. ₦20,000.00) unlock once your generator completes its full mining cycle.
                    </p>
                    <button
                      type="button"
                      onClick={() => switchTab('machines')}
                      className="text-xs font-semibold underline"
                    >
                      Buy First Generator Machine
                    </button>
                  </div>
                ) : !hasCompletedMining ? (
                  <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1.5">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Withdrawals Locked Until Mining Completes</span>
                    </div>
                    <p className="leading-relaxed">
                      You cannot withdraw until your active generator completes its full 3-day (72h) or 5-day (120h) mining cycle. Minimum withdrawal is ₦20,000.00.
                    </p>
                  </div>
                ) : (
                  user.availableBalance < 20000 && (
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                      <div className="font-semibold text-slate-900">
                        Minimum Withdrawal Eligibility: ₦20,000.00
                      </div>
                      <p className="leading-relaxed">
                        You need at least {formatNaira(20000)} in Available Balance to submit a withdrawal request ({formatNaira(Math.max(0, 20000 - user.availableBalance))} remaining).
                      </p>
                    </div>
                  )
                )}

                <form onSubmit={handleRequestWithdrawal} className="space-y-4">
                  <div>
                    <label htmlFor="wdr-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Amount (₦, min. 20,000)
                    </label>
                    <input
                      id="wdr-amount"
                      type="number"
                      min={20000}
                      max={Math.max(20000, user.availableBalance)}
                      step="100"
                      required
                      disabled={!user.hasPurchasedMachine || !hasCompletedMining || user.availableBalance < 20000}
                      value={wdrAmount}
                      onChange={(e) => setWdrAmount(e.target.value)}
                      placeholder="20000"
                      className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="wdr-bank" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Destination Nigerian Bank
                    </label>
                    <select
                      id="wdr-bank"
                      value={wdrBank}
                      disabled={!user.hasPurchasedMachine || !hasCompletedMining}
                      onChange={(e) => setWdrBank(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700 disabled:bg-slate-100"
                    >
                      {NIGERIAN_BANKS.map((bank) => (
                        <option key={bank} value={bank}>
                          {bank}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="wdr-acct-num" className="block text-xs font-medium text-slate-700 mb-1.5">
                      10-Digit NUBAN Account Number
                    </label>
                    <input
                      id="wdr-acct-num"
                      type="text"
                      required
                      pattern="\d{10}"
                      maxLength={10}
                      disabled={!user.hasPurchasedMachine || !hasCompletedMining}
                      value={wdrAccountNumber}
                      onChange={(e) => setWdrAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="0123456789"
                      className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="wdr-acct-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Account Beneficiary Name
                    </label>
                    <input
                      id="wdr-acct-name"
                      type="text"
                      required
                      disabled={!user.hasPurchasedMachine || !hasCompletedMining}
                      value={wdrAccountName}
                      onChange={(e) => setWdrAccountName(e.target.value)}
                      placeholder={user.fullName}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 disabled:bg-slate-100"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={
                      submitting ||
                      !user.hasPurchasedMachine ||
                      !hasCompletedMining ||
                      user.availableBalance < 20000
                    }
                    className="w-full py-2.5 px-4 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors"
                  >
                    {submitting ? 'Submitting...' : 'Submit Withdrawal Request'}
                  </button>
                </form>
              </div>

              <div className="lg:col-span-7 border border-slate-200 bg-white rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200">
                  <h3 className="text-base font-semibold text-slate-900">Withdrawal Requests</h3>
                </div>
                {data!.withdrawals.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">
                    No withdrawal requests submitted yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/70">
                          <th className="py-3 px-6 font-medium">Destination Bank</th>
                          <th className="py-3 px-4 font-medium text-right">Amount</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-6 font-medium">Reference / Note</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {data!.withdrawals.map((wdr) => (
                          <tr key={wdr.id} className="hover:bg-slate-50/70">
                            <td className="py-3.5 px-6">
                              <div className="font-medium text-slate-900">{wdr.bankName}</div>
                              <div className="text-xs font-mono text-slate-500">
                                {wdr.accountNumber} · {wdr.accountName}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                              {formatNaira(wdr.amount)}
                            </td>
                            <td className="py-3.5 px-4">
                              <StatusText status={wdr.status} />
                            </td>
                            <td className="py-3.5 px-6 text-xs text-slate-600">
                              {wdr.payoutReference ? (
                                <span className="font-mono">{wdr.payoutReference}</span>
                              ) : (
                                wdr.adminNote || formatDateTime(wdr.createdAt)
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

          {/* TRANSACTIONS TAB */}
          {activeTab === 'transactions' && (
            <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
              <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-display font-bold text-slate-900">Transaction Records</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Complete ledger of machines, daily generation, bonuses, referrals, and payouts</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={txSearch}
                      onChange={(e) => setTxSearch(e.target.value)}
                      placeholder="Search reference..."
                      className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleExportTransactions}
                    disabled={filteredTransactions.length === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>

              <div className="px-6 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-wrap gap-1.5">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'machines', label: 'Generators & Output' },
                  { id: 'referrals', label: 'Bonus & Referrals' },
                  { id: 'deposits', label: 'Deposits' },
                  { id: 'withdrawals', label: 'Withdrawals' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTxFilter(f.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      txFilter === f.id
                        ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {filteredTransactions.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">No matching transaction records found.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/50">
                        <th className="py-3 px-6 font-medium">Timestamp</th>
                        <th className="py-3 px-4 font-medium">Ref ID</th>
                        <th className="py-3 px-4 font-medium">Description</th>
                        <th className="py-3 px-4 font-medium text-right">Amount</th>
                        <th className="py-3 px-6 font-medium text-right">Balance After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredTransactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-6 text-xs font-mono text-slate-500 whitespace-nowrap tabular-nums">
                            {formatDateTime(tx.createdAt)}
                          </td>
                          <td className="py-3 px-4 text-xs font-mono text-slate-600 whitespace-nowrap">{tx.id}</td>
                          <td className="py-3 px-4 text-slate-800">{tx.description}</td>
                          <td
                            className={`py-3 px-4 text-right font-mono font-medium tabular-nums whitespace-nowrap ${
                              tx.direction === 'credit'
                                ? 'text-emerald-700'
                                : tx.direction === 'debit'
                                ? 'text-slate-900'
                                : 'text-slate-600'
                            }`}
                          >
                            {tx.direction === 'credit' ? '+' : tx.direction === 'debit' ? '-' : ''}
                            {formatNaira(tx.amount)}
                          </td>
                          <td className="py-3 px-6 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                            {formatNaira(tx.balanceAfter)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* NOTIFICATIONS TAB */}
          {activeTab === 'notifications' && (
            <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-display font-bold text-slate-900">Account Notifications</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {data!.unreadNotifications} unread notifications
                  </p>
                </div>
                {data!.unreadNotifications > 0 && (
                  <button
                    type="button"
                    onClick={() => handleMarkNotificationsRead()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 border border-emerald-200 rounded-lg hover:bg-emerald-50"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Mark All Read</span>
                  </button>
                )}
              </div>

              {data!.notifications.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">No notifications yet.</div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data!.notifications.map((ntf) => (
                    <div
                      key={ntf.id}
                      className={`px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        !ntf.isRead ? 'bg-emerald-50/30' : 'bg-white'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="capitalize font-medium text-slate-700">{ntf.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{formatDateTime(ntf.createdAt)}</span>
                          {!ntf.isRead && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-emerald-800">Unread</span>
                            </>
                          )}
                        </div>
                        <div className="mt-1 text-sm font-semibold text-slate-900">{ntf.title}</div>
                        <p className="mt-0.5 text-sm text-slate-600">{ntf.message}</p>
                      </div>
                      {!ntf.isRead && (
                        <button
                          type="button"
                          onClick={() => handleMarkNotificationsRead(ntf.id)}
                          className="text-xs font-medium text-emerald-800 hover:underline shrink-0 self-start sm:self-center"
                        >
                          Mark Read
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* PROFILE TAB */}
          {activeTab === 'profile' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form
                  onSubmit={handleSaveProfile}
                  className="lg:col-span-6 border border-slate-200 bg-white rounded-xl p-6 space-y-4"
                >
                  <div>
                    <h2 className="text-lg font-display font-bold text-slate-900">Investor Profile</h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Manage your verified contact details used for account security and bank payout matching.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="prof-fullname" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Full Legal Name
                    </label>
                    <input
                      id="prof-fullname"
                      type="text"
                      required
                      minLength={2}
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>

                  <div>
                    <label htmlFor="prof-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Account Email
                    </label>
                    <input
                      id="prof-email"
                      type="email"
                      readOnly
                      value={user.email}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 text-slate-600 border border-slate-200 rounded-lg"
                    />
                  </div>

                  <div>
                    <label htmlFor="prof-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Phone Number
                    </label>
                    <input
                      id="prof-phone"
                      type="tel"
                      required
                      value={profilePhone}
                      onChange={(e) => setProfilePhone(e.target.value)}
                      placeholder="+234 803 000 0000"
                      className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>

                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-2">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Account Standing</span>
                      <StatusText status={user.status === 'active' ? 'active_ok' : user.status} />
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Member Since</span>
                      <span className="font-mono text-slate-800">{formatDateTime(user.createdAt)}</span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 rounded-lg transition-colors"
                  >
                    {submitting ? 'Saving Changes...' : 'Save Profile'}
                  </button>
                </form>

                <div className="lg:col-span-6 space-y-6">
                  <div className="border border-slate-200 bg-white rounded-xl p-6 space-y-4">
                    <h3 className="text-base font-semibold text-slate-900">Bonus &amp; Withdrawal Eligibility</h3>
                    <div className="divide-y divide-slate-100 text-xs">
                      <div className="py-3 flex items-center justify-between gap-4">
                        <span className="text-slate-500">₦1,500 Sign-Up Bonus</span>
                        <span className="font-mono font-semibold text-emerald-800">
                          {user.hasPurchasedMachine
                            ? 'Unlocked in Available Balance'
                            : `${formatNaira(user.bonusBalance)} (Locked until 1st machine)`}
                        </span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-4">
                        <span className="text-slate-500">Withdrawal Access</span>
                        <span className="font-medium text-slate-900">
                          {user.hasPurchasedMachine ? 'Eligible for NUBAN Payouts' : 'Locked until 1st machine'}
                        </span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-4">
                        <span className="text-slate-500">Personal Referral Code</span>
                        <span className="font-mono font-semibold text-slate-900">{user.referralCode}</span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-4">
                        <span className="text-slate-500">Referred By</span>
                        <span className="font-mono text-slate-800">
                          {user.referredBy ? 'Linked Referrer' : 'None linked'}
                        </span>
                      </div>
                    </div>

                    <div className="pt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={copyReferralLink}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                      >
                        {copiedRef ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedRef ? 'Referral Link Copied' : 'Copy Referral Link'}</span>
                      </button>
                      {!user.hasPurchasedMachine && (
                        <button
                          type="button"
                          onClick={() => switchTab('machines')}
                          className="px-3.5 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg"
                        >
                          Buy 1st Generator Machine
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="border border-slate-200 bg-white rounded-xl p-6 space-y-3">
                    <h3 className="text-base font-semibold text-slate-900">Account Totals</h3>
                    <div className="grid grid-cols-2 gap-4 text-xs">
                      <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-slate-500">Available Balance</div>
                        <div className="mt-1 text-base font-mono font-semibold text-slate-900 tabular-nums">
                          {formatNaira(user.availableBalance)}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-slate-500">Total Deposited</div>
                        <div className="mt-1 text-base font-mono font-semibold text-slate-900 tabular-nums">
                          {formatNaira(user.totalDeposited)}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-slate-500">Total Machine Output</div>
                        <div className="mt-1 text-base font-mono font-semibold text-emerald-800 tabular-nums">
                          {formatNaira(user.totalRealizedPnl)}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-slate-500">Total Withdrawn</div>
                        <div className="mt-1 text-base font-mono font-semibold text-slate-900 tabular-nums">
                          {formatNaira(user.totalWithdrawn)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
