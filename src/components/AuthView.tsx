import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ArrowLeft, Shield, Lock, ShieldCheck } from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiRequest, ApiError } from '../utils/api';

interface AuthViewProps {
  initialTab: 'login' | 'register' | 'admin';
  onBackHome: () => void;
  onInvestorAuthenticated: (token: string, email: string) => void;
  onAdminAuthenticated: (token: string, email: string) => void;
}

interface AdminStatusResponse {
  configuredViaEnv: boolean;
  claimRequired: boolean;
  adminEmail: string | null;
}

export function AuthView({
  initialTab,
  onBackHome,
  onInvestorAuthenticated,
  onAdminAuthenticated,
}: AuthViewProps) {
  const [tab, setTab] = useState<'investor' | 'admin'>(initialTab === 'admin' ? 'admin' : 'investor');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Admin portal
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminConfirmPasscode, setAdminConfirmPasscode] = useState('');

  useEffect(() => {
    setTab(initialTab === 'admin' ? 'admin' : 'investor');
  }, [initialTab]);

  useEffect(() => {
    if (tab !== 'admin') return;
    let active = true;
    apiRequest<AdminStatusResponse>('/api/admin/status')
      .then((res) => {
        if (!active) return;
        setAdminStatus(res);
        if (res.adminEmail) {
          setAdminEmail(res.adminEmail);
        }
      })
      .catch(() => {
        if (active) setAdminStatus({ configuredViaEnv: false, claimRequired: false, adminEmail: null });
      });
    return () => {
      active = false;
    };
  }, [tab]);

  async function handleGoogleInvestorSignIn() {
    setError('');
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      onInvestorAuthenticated(idToken, cred.user.email || '');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleAdminSignIn() {
    setError('');
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      await apiRequest('/api/admin/overview', { token: idToken });
      onAdminAuthenticated(idToken, cred.user.email || 'admin');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'This Google account is not authorized as administrator.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleAdminSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (adminStatus?.claimRequired) {
        if (adminPasscode !== adminConfirmPasscode) {
          setError('Passcodes do not match.');
          setLoading(false);
          return;
        }
        const res = await apiRequest<{ token: string; admin: { email: string } }>('/api/admin/claim', {
          method: 'POST',
          body: { email: adminEmail, passcode: adminPasscode },
        });
        onAdminAuthenticated(res.token, res.admin.email);
      } else {
        const res = await apiRequest<{ token: string; admin: { email: string } }>('/api/admin/login', {
          method: 'POST',
          body: { email: adminEmail, passcode: adminPasscode },
        });
        onAdminAuthenticated(res.token, res.admin.email);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Administrator authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-4 sm:px-8 h-16 flex items-center justify-between">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to OHMRA</span>
        </button>
        <div className="inline-flex items-center gap-2 whitespace-nowrap">
          <img
            src="/assets/aistudio/C5AFEF42-9ED5-41D3-90AB-69D084C6C425_4f0ae572.png"
            alt="OHMRA"
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-md object-cover shrink-0"
          />
          <span className="text-sm font-display font-bold text-slate-900">OHMRA</span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-6">
            <button
              type="button"
              onClick={() => {
                setTab('investor');
                setError('');
              }}
              className={`py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'investor' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Investor Access
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('admin');
                setError('');
              }}
              className={`py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'admin' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Admin Portal
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 px-4 py-3 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg"
            >
              {error}
            </div>
          )}

          {tab === 'investor' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-xl font-display font-bold text-slate-900">
                  Investor Sign In &amp; Registration
                </h1>
                <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                  Authenticate securely with your Google account to open or access your OHMRA Naira investment ledger.
                </p>
              </div>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs text-slate-600">
                <div className="flex items-center gap-2 font-medium text-slate-800">
                  <ShieldCheck className="w-4 h-4 text-emerald-800 shrink-0" aria-hidden="true" />
                  <span>₦1,500 Welcome Bonus &amp; Protected Access</span>
                </div>
                <p className="leading-relaxed">
                  New accounts receive a ₦1,500 registration bonus (withdrawable after purchasing your first generator machine). Plans run 3 days (₦5,000–₦40,000) or 5 days (₦80,000–₦150,000) via Paystack.
                </p>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleInvestorSignIn}
                className="w-full py-3 px-4 flex items-center justify-center gap-3 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 rounded-lg transition-colors"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                <span>{loading ? 'Connecting Google Account...' : 'Continue with Google'}</span>
              </button>
            </div>
          )}

          {tab === 'admin' && (
            <div className="space-y-5">
              <div className="flex items-start gap-2.5">
                <Shield className="w-5 h-5 text-slate-800 mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <h1 className="text-xl font-display font-bold text-slate-900">
                    {adminStatus?.claimRequired ? 'Admin Operations Setup' : 'Admin Operations Login'}
                  </h1>
                  <p className="text-xs text-slate-500 mt-1">
                    {adminStatus?.claimRequired
                      ? 'Sign in with the primary administrator Google account or claim an operations passcode.'
                      : 'Sign in with your administrator Google account or operations passcode.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleAdminSignIn}
                className="w-full py-2.5 px-4 flex items-center justify-center gap-2.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-60 rounded-lg transition-colors"
              >
                <span>Verify with Primary Admin Google Account</span>
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200" />
                <span className="shrink mx-3 text-xs text-slate-400">or operations passcode</span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <form onSubmit={handleAdminSubmit} className="space-y-4">
                <div>
                  <label htmlFor="admin-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Administrator Email
                  </label>
                  <input
                    id="admin-email"
                    type="email"
                    required={!adminStatus?.configuredViaEnv}
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="admin@ohmra.ng"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
                  />
                </div>

                <div>
                  <label htmlFor="admin-passcode" className="block text-xs font-medium text-slate-700 mb-1.5">
                    {adminStatus?.claimRequired ? 'Choose Admin Passcode (min. 8 chars)' : 'Administrator Passcode'}
                  </label>
                  <input
                    id="admin-passcode"
                    type="password"
                    required
                    minLength={adminStatus?.claimRequired ? 8 : 1}
                    value={adminPasscode}
                    onChange={(e) => setAdminPasscode(e.target.value)}
                    placeholder="Enter passcode"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
                  />
                </div>

                {adminStatus?.claimRequired && (
                  <div>
                    <label htmlFor="admin-confirm" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Confirm Admin Passcode
                    </label>
                    <input
                      id="admin-confirm"
                      type="password"
                      required
                      minLength={8}
                      value={adminConfirmPasscode}
                      onChange={(e) => setAdminConfirmPasscode(e.target.value)}
                      placeholder="Re-enter passcode"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || adminStatus === null}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors"
                >
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {loading
                      ? 'Verifying...'
                      : adminStatus?.claimRequired
                      ? 'Claim Admin Access & Enter Console'
                      : 'Enter Admin Console'}
                  </span>
                </button>
              </form>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
