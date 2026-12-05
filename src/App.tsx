import { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import type { GeneratorTier } from './types';
import { auth } from './lib/firebase';
import { apiRequest } from './utils/api';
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

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setSession((prev) => (prev?.role === 'admin' ? prev : null));
        return;
      }
      try {
        const token = await firebaseUser.getIdToken();
        setSession((prev) => {
          if (prev?.role === 'admin') return prev;
          return {
            token,
            role: 'investor',
            email: firebaseUser.email || '',
          };
        });
        if (pendingPaystackRef) {
          setView('dashboard');
        }
      } catch {
        // Keep current session state
      }
    });
    return () => unsubscribe();
  }, [pendingPaystackRef]);

  function handleOpenAuth(tab: 'login' | 'register' | 'admin') {
    setAuthTab(tab);
    setView('auth');
  }

  function handleSelectPlan(amount: number) {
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

  async function handleLogout() {
    try {
      await signOut(auth);
    } catch {
      // ignore if passcode admin session only
    }
    setSession(null);
    setView('landing');
  }

  if (view === 'auth') {
    return (
      <AuthView
        initialTab={authTab}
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
