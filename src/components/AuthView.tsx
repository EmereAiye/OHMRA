import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, Shield, Lock, ShieldCheck, Eye, EyeOff, KeyRound } from 'lucide-react';
import { apiRequest, ApiError } from '../utils/api';

interface AuthViewProps {
  initialTab: 'login' | 'register' | 'admin';
  initialReferralCode?: string;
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
  initialReferralCode = '',
  onBackHome,
  onInvestorAuthenticated,
  onAdminAuthenticated,
}: AuthViewProps) {
  const [tab, setTab] = useState<'investor' | 'admin'>(initialTab === 'admin' ? 'admin' : 'investor');
  const [investorMode, setInvestorMode] = useState<'login' | 'register'>(
    initialTab === 'register' ? 'register' : 'login'
  );
  const [ownerSetupRequired, setOwnerSetupRequired] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Investor Sign In
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Investor Registration
  const [regFullName, setRegFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regReferralCode, setRegReferralCode] = useState(initialReferralCode);
  const [showRegPassword, setShowRegPassword] = useState(false);

  // One-time owner password claim (for pre-existing owner record without password)
  const [ownerPassword, setOwnerPassword] = useState('');
  const [ownerConfirmPassword, setOwnerConfirmPassword] = useState('');

  // Admin portal
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminConfirmPasscode, setAdminConfirmPasscode] = useState('');

  useEffect(() => {
    if (initialTab === 'admin') {
      setTab('admin');
    } else {
      setTab('investor');
      setInvestorMode(initialTab === 'register' ? 'register' : 'login');
      setOwnerSetupRequired(false);
    }
  }, [initialTab]);

  useEffect(() => {
    if (initialReferralCode) {
      setRegReferralCode(initialReferralCode);
    }
  }, [initialReferralCode]);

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

  async function handleInvestorLogin(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: { email: string } }>('/api/auth/login', {
        method: 'POST',
        body: {
          email: loginEmail,
          password: loginPassword,
        },
      });
      onInvestorAuthenticated(res.token, res.user.email);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'OWNER_PASSWORD_SETUP_REQUIRED') {
        setOwnerSetupRequired(true);
        setOwnerPassword('');
        setOwnerConfirmPassword('');
        setError('');
      } else {
        setError(err instanceof ApiError ? err.message : 'Sign-in failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleOwnerPasswordClaim(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (ownerPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (ownerPassword !== ownerConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: { email: string } }>(
        '/api/auth/claim-owner-password',
        {
          method: 'POST',
          body: {
            email: loginEmail,
            password: ownerPassword,
          },
        }
      );
      onInvestorAuthenticated(res.token, res.user.email);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save password.');
    } finally {
      setLoading(false);
    }
  }

  async function handleInvestorRegister(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (regPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: { email: string } }>('/api/auth/register', {
        method: 'POST',
        body: {
          fullName: regFullName,
          email: regEmail,
          phone: regPhone,
          password: regPassword,
          referralCode: regReferralCode,
        },
      });
      onInvestorAuthenticated(res.token, res.user.email);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create account. Please try again.');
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
              {!ownerSetupRequired && (
                <div className="grid grid-cols-2 border-b border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setInvestorMode('login');
                      setError('');
                    }}
                    className={`pb-2.5 text-sm font-semibold border-b-2 transition-colors ${
                      investorMode === 'login'
                        ? 'border-emerald-800 text-emerald-900'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInvestorMode('register');
                      setError('');
                    }}
                    className={`pb-2.5 text-sm font-semibold border-b-2 transition-colors ${
                      investorMode === 'register'
                        ? 'border-emerald-800 text-emerald-900'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Create Account
                  </button>
                </div>
              )}

              {ownerSetupRequired ? (
                <form onSubmit={handleOwnerPasswordClaim} className="space-y-4">
                  <div className="flex items-start gap-2.5">
                    <KeyRound className="w-5 h-5 text-emerald-800 mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                      <h1 className="text-lg font-display font-bold text-slate-900">
                        Set Account Password
                      </h1>
                      <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                        Create a password once for <span className="font-medium text-slate-800">{loginEmail}</span> to sign in directly with email and password.
                      </p>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="owner-pass" className="block text-xs font-medium text-slate-700 mb-1.5">
                      New Password (min. 8 characters)
                    </label>
                    <input
                      id="owner-pass"
                      type="password"
                      required
                      minLength={8}
                      value={ownerPassword}
                      onChange={(e) => setOwnerPassword(e.target.value)}
                      placeholder="Create password"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>

                  <div>
                    <label htmlFor="owner-pass-confirm" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Confirm Password
                    </label>
                    <input
                      id="owner-pass-confirm"
                      type="password"
                      required
                      minLength={8}
                      value={ownerConfirmPassword}
                      onChange={(e) => setOwnerConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 rounded-lg transition-colors"
                  >
                    {loading ? 'Saving Password...' : 'Save Password & Sign In'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOwnerSetupRequired(false);
                      setError('');
                    }}
                    className="w-full text-xs text-slate-500 hover:text-slate-800"
                  >
                    Use a different email
                  </button>
                </form>
              ) : investorMode === 'login' ? (
                <form onSubmit={handleInvestorLogin} className="space-y-4">
                  <div>
                    <h1 className="text-xl font-display font-bold text-slate-900">Sign In to OHMRA</h1>
                    <p className="text-xs text-slate-500 mt-1">
                      Enter your email address and password to access your generator dashboard.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Email Address
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>

                  <div>
                    <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="login-password"
                        type={showLoginPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full px-3.5 py-2.5 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword((v) => !v)}
                        className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-700"
                        aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                      >
                        {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 rounded-lg transition-colors"
                  >
                    {loading ? 'Signing In...' : 'Sign In'}
                  </button>

                  <p className="text-center text-xs text-slate-500 pt-1">
                    New to OHMRA?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setInvestorMode('register');
                        setError('');
                      }}
                      className="font-semibold text-emerald-800 hover:underline"
                    >
                      Create an account (₦1,500 bonus)
                    </button>
                  </p>
                </form>
              ) : (
                <form onSubmit={handleInvestorRegister} className="space-y-4">
                  <div>
                    <h1 className="text-xl font-display font-bold text-slate-900">Create Investor Account</h1>
                    <p className="text-xs text-slate-500 mt-1">
                      Buy your first generator and start your mining journey with a ₦1,500 registration bonus.
                    </p>
                  </div>

                  <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 flex items-center gap-2 text-xs text-emerald-900">
                    <ShieldCheck className="w-4 h-4 text-emerald-800 shrink-0" aria-hidden="true" />
                    <span>₦1,500 welcome bonus · Min. withdrawal ₦20,000</span>
                  </div>

                  <div>
                    <label htmlFor="reg-name" className="block text-xs font-medium text-slate-700 mb-1">
                      Full Name
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      required
                      minLength={2}
                      autoComplete="name"
                      value={regFullName}
                      onChange={(e) => setRegFullName(e.target.value)}
                      placeholder="Full legal name"
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700 mb-1">
                        Email Address
                      </label>
                      <input
                        id="reg-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>
                    <div>
                      <label htmlFor="reg-phone" className="block text-xs font-medium text-slate-700 mb-1">
                        Phone Number
                      </label>
                      <input
                        id="reg-phone"
                        type="tel"
                        required
                        autoComplete="tel"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="+234 803 000 0000"
                        className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-password" className="block text-xs font-medium text-slate-700 mb-1">
                      Password (min. 8 characters)
                    </label>
                    <div className="relative">
                      <input
                        id="reg-password"
                        type={showRegPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Create a strong password"
                        className="w-full px-3.5 py-2 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((v) => !v)}
                        className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-700"
                        aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                      >
                        {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-confirm" className="block text-xs font-medium text-slate-700 mb-1">
                      Confirm Password
                    </label>
                    <input
                      id="reg-confirm"
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-referral" className="block text-xs font-medium text-slate-700 mb-1">
                      Referral Code <span className="text-slate-400 font-normal">(optional)</span>
                    </label>
                    <input
                      id="reg-referral"
                      type="text"
                      value={regReferralCode}
                      onChange={(e) => setRegReferralCode(e.target.value.toUpperCase())}
                      placeholder="e.g. GEN-A1B2C3"
                      className="w-full px-3.5 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 rounded-lg transition-colors"
                  >
                    {loading ? 'Creating Account...' : 'Create Account & Claim ₦1,500 Bonus'}
                  </button>

                  <p className="text-center text-xs text-slate-500 pt-1">
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setInvestorMode('login');
                        setError('');
                      }}
                      className="font-semibold text-emerald-800 hover:underline"
                    >
                      Sign in
                    </button>
                  </p>
                </form>
              )}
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
                      ? 'Claim your administrator email and operations passcode.'
                      : 'Sign in with your administrator email and operations passcode.'}
                  </p>
                </div>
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
