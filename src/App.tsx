import { useEffect, useState } from 'react';
import type { GeneratorTier } from './types';
import { apiRequest } from './utils/api';
import { isTierLocked } from './utils/format';
import { LandingPage } from './components/LandingPage';
import { AuthView } from './components/AuthView';
import { InvestorDashboard } from './components/InvestorDashboard';
import { AdminDashboard } from './components/AdminDashboard';

type AppView = 'landing' | 'auth' | 'dashboard';

interface SessionState {
  token: string;
  role: 'investor' | 'admin';
  email: string;
}

const OWNER_EMAIL = 'emmymasterwise@gmail.com';

export default function App() {
  const [view, setView] = useState<AppView>('landing');
  const [authTab, setAuthTab] = useState<'login' | 'register' | 'admin'>('login');
  const [session, setSession] = useState<SessionState | null>(null);
  const [tiers, setTiers] = useState<GeneratorTier[]>([]);
  const [pendingReferralCode, setPendingReferralCode] = useState<string>('');
  const [pendingPaystackRef, setPendingPaystackRef] = useState<string>('');
  const [selectedPlanAmount, setSelectedPlanAmount] = useState<number | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    const paystackRef = params.get('paystack_ref') || params.get('reference') || params.get('trxref');
    if (ref) {
      setPendingReferralCode(ref.trim().toUpperCase());
    }
    if (paystackRef) {
      setPendingPaystackRef(paystackRef.trim());
    }
    if (ref || paystackRef) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  useEffect(() => {
    apiRequest<{ tiers?: GeneratorTier[]; pools?: GeneratorTier[] }>('/api/pools')
      .then((res) => setTiers(res.tiers || res.pools || []))
      .catch(() => {
        // Tiers remain empty on transient fetch issue
      });
  }, []);

  function handleOpenAuth(tab: 'login' | 'register' | 'admin') {
    setAuthTab(tab);
    setView('auth');
  }

  function handleSelectPlan(amount: number) {
    if (isTierLocked(amount)) return;
    setSelectedPlanAmount(amount);
    if (session && session.role === 'investor') {
      setView('dashboard');
    } else {
      setAuthTab('register');
      setView('auth');
    }
  }

  function handleInvestorAuthenticated(token: string, email: string) {
    setSession({ token, role: 'investor', email });
    setView('dashboard');
  }

  function handleAdminAuthenticated(token: string, email: string) {
    setSession({ token, role: 'admin', email });
    setView('dashboard');
  }

  function handleLogout() {
    setSession(null);
    setView('landing');
  }

  const isOwnerSession =
    Boolean(session) && session!.email.toLowerCase().trim() === OWNER_EMAIL;

  function handleSwitchRole(targetRole: 'investor' | 'admin') {
    if (!session?.token) return;
    if (targetRole === 'admin' && !isOwnerSession) return;
    setSession({ token: session.token, role: targetRole, email: session.email });
    setView('dashboard');
  }

  if (view === 'auth') {
    return (
      <AuthView
        initialTab={authTab}
        initialReferralCode={pendingReferralCode}
        onBackHome={() => setView('landing')}
        onInvestorAuthenticated={handleInvestorAuthenticated}
        onAdminAuthenticated={handleAdminAuthenticated}
      />
    );
  }

  if (view === 'dashboard' && session) {
    if (session.role === 'admin') {
      return (
        <AdminDashboard
          token={session.token}
          adminEmail={session.email}
          onSwitchToInvestor={isOwnerSession ? () => handleSwitchRole('investor') : undefined}
          onLogout={handleLogout}
          onBackHome={() => setView('landing')}
        />
      );
    }

    return (
      <InvestorDashboard
        token={session.token}
        pendingReferralCode={pendingReferralCode}
        pendingPaystackRef={pendingPaystackRef}
        initialPlanAmount={selectedPlanAmount}
        onConsumeInitialPlan={() => setSelectedPlanAmount(null)}
        onClearPaystackRef={() => setPendingPaystackRef('')}
        onSwitchToAdmin={isOwnerSession ? () => handleSwitchRole('admin') : undefined}
        onLogout={handleLogout}
        onBackHome={() => setView('landing')}
      />
    );
  }

  return (
    <LandingPage
      tiers={tiers}
      isAuthenticated={session !== null}
      userRole={session?.role || null}
      onOpenAuth={handleOpenAuth}
      onOpenDashboard={() => {
        if (session) setView('dashboard');
      }}
      onSelectPlan={handleSelectPlan}
    />
  );
}
