import { useEffect, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, ShieldCheck, Clock, Zap, Users } from 'lucide-react';
import type { GeneratorTier } from '../types';
import { formatNaira, getGeneratorImage } from '../utils/format';

interface LandingPageProps {
  tiers: GeneratorTier[];
  isAuthenticated: boolean;
  userRole: 'investor' | 'admin' | null;
  onOpenAuth: (tab: 'login' | 'register' | 'admin') => void;
  onOpenDashboard: () => void;
  onSelectPlan: (amount: number) => void;
}

const FAQS = [
  {
    q: 'How long do the generator plans run and how do 24-hour intervals work?',
    a: 'Plans from ₦5,000 to ₦40,000 run for 3 days (72 hours), while the ₦80,000 and ₦150,000 industrial plans run for 5 days (120 hours). After Paystack confirms your payment, the generator starts counting immediately and records target 3x output upon completing each 24-hour operating interval.',
  },
  {
    q: 'How does the ₦1,500 registration bonus work?',
    a: 'Every newly registered investor automatically receives a ₦1,500.00 welcome bonus in their Bonus Ledger. To protect platform integrity, the bonus remains locked until after you buy and activate your first generator machine, at which point it unlocks into your withdrawable balance.',
  },
  {
    q: 'How does the 10% referral commission work?',
    a: 'Share your personal referral link or code from your dashboard. Whenever an investor who registered under you has an active generator machine complete a 24-hour interval, you automatically receive 10% of what their machine generates daily.',
  },
  {
    q: 'Are Paystack payments confirmed before the machine starts?',
    a: 'Yes. Once your Paystack checkout succeeds and is verified on our server, your chosen generator unit activates immediately, begins its 3-day or 5-day countdown, and unlocks your ₦1,500 registration bonus if it is your first machine.',
  },
];

export function LandingPage({
  tiers,
  isAuthenticated,
  userRole,
  onOpenAuth,
  onOpenDashboard,
  onSelectPlan,
}: LandingPageProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [selectedTierId, setSelectedTierId] = useState<string>('gen_5k');
  const [heroImgError, setHeroImgError] = useState(false);
  const [genImgError, setGenImgError] = useState(false);

  useEffect(() => {
    if (tiers.length > 0 && !tiers.some((t) => t.id === selectedTierId)) {
      setSelectedTierId(tiers[0].id);
    }
  }, [tiers, selectedTierId]);

  const selectedTier = tiers.find((t) => t.id === selectedTierId) || tiers[0] || null;
  const selectedDays = selectedTier ? Math.max(1, Math.round(selectedTier.cycleHours / 24)) : 3;
  const selectedDailyTarget = selectedTier ? selectedTier.minAmount * selectedTier.dailyMultiplier : 15000;
  const selectedTotalTarget = selectedDailyTarget * selectedDays;
  const selectedGeneratorImg = selectedTier
    ? getGeneratorImage(selectedTier.id)
    : getGeneratorImage('gen_5k');

  function handleSelectTier(tier: GeneratorTier) {
    setSelectedTierId(tier.id);
    setGenImgError(false);
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 text-lg font-display font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <img
              src="/assets/aistudio/C5AFEF42-9ED5-41D3-90AB-69D084C6C425_4f0ae572.png"
              alt="OHMRA"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-md object-cover shrink-0"
            />
            <span>OHMRA</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#how-it-works" className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#machines" className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Plans
            </a>
            <a href="#referrals" className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Referrals
            </a>
            <a href="#faq" className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={onOpenDashboard}
                className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {userRole === 'admin' ? 'Open Admin Console' : 'Open Dashboard'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Access Account
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-12 lg:pt-14 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center py-2">
              <p className="text-xs font-medium tracking-wide text-emerald-800 mb-3">
                3-Day &amp; 5-Day Generator Plans · Paystack Verified · ₦1,500 Sign-Up Bonus
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-900 leading-[1.1]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                Choose your generator plan and track daily output.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                Pick a generator capacity from ₦5,000 to ₦150,000 matched to your investment size. Plans from ₦5k–₦40k run for 3 days (72h), while ₦80k and ₦150k plans run for 5 days (120h) with 24-hour generation intervals after Paystack confirmation.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => (isAuthenticated ? onOpenDashboard() : onOpenAuth('register'))}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{isAuthenticated ? 'Go to Dashboard' : 'Register & Claim ₦1,500 Bonus'}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <a
                  href="#machines"
                  className="px-4 py-3 text-sm font-medium text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                >
                  Browse All 6 Plans
                </a>
              </div>

              <p className="mt-6 text-xs text-slate-500 max-w-lg leading-relaxed">
                Operating notice: Actual trading, returns, fund management, and withdrawals must be supported by a legitimate operating model and appropriate regulatory approvals. Returns are not guaranteed.
              </p>
            </div>

            <div className="lg:col-span-6 min-h-[280px] lg:min-h-[440px]">
              <div className="w-full h-full rounded-2xl overflow-hidden border border-slate-200 bg-slate-200 relative">
                {!heroImgError ? (
                  <img
                    src="/src/assets/images/hero_financial_architecture_1795961278410.jpg"
                    alt="OHMRA digital power infrastructure and investment operations"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                    className="w-full h-full lg:h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full min-h-[320px] bg-gradient-to-br from-slate-800 to-slate-950 flex flex-col justify-end p-8 text-white">
                    <p className="text-xs text-emerald-300">Automated Power Leasing</p>
                    <p className="text-xl font-display font-semibold mt-1">OHMRA Power Desk</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4-Column Full-Width Metric Strip below Hero */}
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="p-5 sm:p-6">
              <div className="text-xs text-slate-500">Machine Range</div>
              <div className="mt-1.5 text-xl sm:text-2xl font-mono font-semibold text-slate-900 tabular-nums">
                ₦5k – ₦150k
              </div>
              <div className="mt-1 text-xs text-slate-500">6 clickable generator tiers</div>
            </div>
            <div className="p-5 sm:p-6">
              <div className="text-xs text-slate-500">Plan Runtimes</div>
              <div className="mt-1.5 text-xl sm:text-2xl font-mono font-semibold text-slate-900 tabular-nums">
                3 Days / 5 Days
              </div>
              <div className="mt-1 text-xs text-slate-500">5 Days on ₦80k &amp; ₦150k plans</div>
            </div>
            <div className="p-5 sm:p-6">
              <div className="text-xs text-slate-500">Registration Bonus</div>
              <div className="mt-1.5 text-xl sm:text-2xl font-mono font-semibold text-emerald-800 tabular-nums">
                ₦1,500.00
              </div>
              <div className="mt-1 text-xs text-slate-500">Unlocks on 1st machine purchase</div>
            </div>
            <div className="p-5 sm:p-6">
              <div className="text-xs text-slate-500">Referral Commission</div>
              <div className="mt-1.5 text-xl sm:text-2xl font-mono font-semibold text-slate-900 tabular-nums">
                10% Daily
              </div>
              <div className="mt-1 text-xs text-slate-500">Of invitees&apos; daily output</div>
            </div>
          </div>
        </section>

        {/* 01. Operating Model */}
        <section id="how-it-works" className="border-t border-slate-200 bg-white py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 tracking-tight" style={{ textWrap: 'balance' }}>
                01. How the generator investment plans operate
              </h2>
              <p className="mt-3 text-slate-600 text-base leading-relaxed">
                Every machine is activated upon Paystack confirmation and settles 24-hour generation intervals across 3 days (₦5k–₦40k) or 5 days (₦80k–₦150k).
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-8 border-t border-slate-200 pt-10">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Zap className="w-4 h-4 text-emerald-800 shrink-0" aria-hidden="true" />
                  <span>01. Click Your Plan &amp; Pay via Paystack</span>
                </div>
                <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                  Click any of the 6 plans from ₦5,000 up to ₦150,000 to inspect its matched generator unit. Paystack confirms your payment before activation and unlocks your ₦1,500 sign-up bonus.
                </p>
              </div>

              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Clock className="w-4 h-4 text-emerald-800 shrink-0" aria-hidden="true" />
                  <span>02. 24h Output Over 3 or 5 Days</span>
                </div>
                <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                  ₦5k, ₦10k, ₦20k, and ₦40k machines run for 3 days (72h). Industrial ₦80k and ₦150k machines run for 5 days (120h), generating 3x target output every 24 hours.
                </p>
              </div>

              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Users className="w-4 h-4 text-emerald-800 shrink-0" aria-hidden="true" />
                  <span>03. 10% Daily Referral &amp; Withdrawals</span>
                </div>
                <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                  Earn 10% of whatever your referred users&apos; machines generate daily. Settled balances and unlocked bonuses withdraw directly to any Nigerian NUBAN bank account.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 02. Clickable Plans & Individual Generator Showcase */}
        <section id="machines" className="border-t border-slate-200 bg-slate-50 py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 tracking-tight" style={{ textWrap: 'balance' }}>
                02. Click a plan to inspect its generator
              </h2>
              <p className="mt-3 text-slate-600 text-sm sm:text-base leading-relaxed">
                Select any capital plan below to view that tier&apos;s dedicated generator unit, daily 24-hour output, and 3-day or 5-day schedule.
              </p>
            </div>

            {/* Quick Plan Selector Bar */}
            {tiers.length > 0 && (
              <div className="mt-6 flex flex-wrap gap-2">
                {tiers.map((tier) => {
                  const days = Math.max(1, Math.round(tier.cycleHours / 24));
                  const isSelected = selectedTier?.id === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => handleSelectTier(tier)}
                      className={`px-4 py-2 text-xs sm:text-sm font-mono font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                        isSelected
                          ? 'bg-emerald-800 text-white border-emerald-800'
                          : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {formatNaira(tier.minAmount)} · {days} Days
                    </button>
                  );
                })}
              </div>
            )}

            <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left: Active Selected Plan & Generator Unit */}
              <div className="lg:col-span-5 border border-slate-200 bg-white rounded-xl overflow-hidden">
                <div className="aspect-[4/3] bg-slate-100 border-b border-slate-200 overflow-hidden">
                  {!genImgError ? (
                    <img
                      key={selectedGeneratorImg}
                      src={selectedGeneratorImg}
                      alt={selectedTier ? `${selectedTier.name} (${selectedTier.capacityKva})` : 'Generator unit'}
                      referrerPolicy="no-referrer"
                      onError={() => setGenImgError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-slate-100 flex flex-col items-center justify-center p-6 text-center">
                      <Zap className="w-8 h-8 text-emerald-800 mb-2" aria-hidden="true" />
                      <div className="text-sm font-semibold text-slate-900">{selectedTier?.name}</div>
                      <div className="text-xs text-slate-500 mt-1">{selectedTier?.capacityKva}</div>
                    </div>
                  )}
                </div>

                {selectedTier && (
                  <div className="p-6 space-y-4">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-emerald-800">{selectedTier.capacityKva}</span>
                        <span aria-hidden="true">·</span>
                        <span>{selectedDays} Days ({selectedTier.cycleHours} Hours)</span>
                      </div>
                      <h3 className="mt-1 text-lg font-display font-bold text-slate-900">
                        {selectedTier.name}
                      </h3>
                      <p className="mt-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {selectedTier.description}
                      </p>
                    </div>

                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-2">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Plan Capital</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatNaira(selectedTier.minAmount)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Duration</span>
                        <span className="font-mono font-medium text-slate-900">
                          {selectedDays} Days ({selectedTier.cycleHours}h)
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">24h Output Target (3x)</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatNaira(selectedDailyTarget)}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-slate-200 pt-2">
                        <span className="text-slate-500">Full {selectedDays}-Day Output</span>
                        <span className="font-mono font-semibold text-emerald-800 tabular-nums">
                          {formatNaira(selectedTotalTarget)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectPlan(selectedTier.minAmount)}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors"
                    >
                      <span>Select {formatNaira(selectedTier.minAmount)} Plan</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>

              {/* Right: All 6 Clickable Plan Rows */}
              <div className="lg:col-span-7 divide-y divide-slate-200 border border-slate-200 bg-white rounded-xl overflow-hidden">
                {tiers.map((tier) => {
                  const days = Math.max(1, Math.round(tier.cycleHours / 24));
                  const isSelected = selectedTier?.id === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => handleSelectTier(tier)}
                      className={`w-full text-left p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                        isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="max-w-lg">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-emerald-800">{tier.capacityKva}</span>
                          <span aria-hidden="true">·</span>
                          <span>{days} Days ({tier.cycleHours}h)</span>
                          <span aria-hidden="true">·</span>
                          <span>{tier.intervalHours}h Output Cycle</span>
                        </div>
                        <h3 className="mt-1 text-base font-semibold text-slate-900">{tier.name}</h3>
                        <p className="mt-1 text-xs sm:text-sm text-slate-600 leading-relaxed">{tier.description}</p>
                      </div>
                      <div className="sm:text-right shrink-0">
                        <div className="text-xs text-slate-500">Plan Capital</div>
                        <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                          {formatNaira(tier.minAmount)}
                        </div>
                        <div className="mt-1 text-xs font-mono text-emerald-800 tabular-nums">
                          24h Target: {formatNaira(tier.minAmount * tier.dailyMultiplier)} (3x)
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 03. Referrals & Bonus Rules */}
        <section id="referrals" className="border-t border-slate-200 bg-white py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
              <div className="lg:col-span-6">
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-800">
                  <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Referral Network &amp; Bonus Governance</span>
                </div>
                <h2 className="mt-2 text-2xl sm:text-3xl font-display font-bold text-slate-900 tracking-tight" style={{ textWrap: 'balance' }}>
                  03. ₦1,500 registration bonus &amp; 10% daily referral share
                </h2>
                <p className="mt-4 text-slate-600 text-base leading-relaxed">
                  New accounts start with a ₦1,500.00 bonus locked in the Bonus Ledger until their first generator machine is paid and activated. When investors register under your referral link, you earn 10% of what their machines generate every 24 hours.
                </p>
              </div>

              <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 border border-slate-200 bg-slate-50 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                <div className="p-6">
                  <div className="text-xs text-slate-500">Sign-Up Bonus</div>
                  <div className="mt-2 text-2xl font-mono font-bold text-emerald-800 tabular-nums">
                    ₦1,500.00
                  </div>
                  <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                    Credited automatically at registration and unlocked for NUBAN withdrawal once you purchase and activate your first generator plan.
                  </p>
                </div>
                <div className="p-6">
                  <div className="text-xs text-slate-500">Invite Commission</div>
                  <div className="mt-2 text-2xl font-mono font-bold text-slate-900 tabular-nums">
                    10% / 24h
                  </div>
                  <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                    Automatically credited to your Available Balance each time an invited user&apos;s active generator completes a 24-hour cycle.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 04. FAQ */}
        <section id="faq" className="border-t border-slate-200 bg-slate-50 py-16">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="text-2xl font-display font-bold text-slate-900 tracking-tight">
              04. Frequently asked questions
            </h2>
            <div className="mt-8 divide-y divide-slate-200 border border-slate-200 bg-white rounded-xl">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50 transition-colors"
                    >
                      <span className="text-sm sm:text-base font-medium text-slate-900">{item.q}</span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="px-6 pb-5 text-sm text-slate-600 leading-relaxed">{item.a}</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row justify-between gap-6">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 text-sm font-display font-bold text-slate-900">
              <img
                src="/assets/aistudio/C5AFEF42-9ED5-41D3-90AB-69D084C6C425_4f0ae572.png"
                alt="OHMRA"
                referrerPolicy="no-referrer"
                className="w-6 h-6 rounded object-cover shrink-0"
              />
              <span>OHMRA</span>
            </div>
            <p className="mt-2 text-xs text-slate-500 leading-relaxed">
              Risk &amp; Regulatory Disclosure: Actual trading, returns, fund management, and withdrawals must be supported by a legitimate operating model and appropriate regulatory approvals. Past cycle outcomes do not predict future performance. Returns are not guaranteed.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-600 shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="hover:text-slate-900 hover:underline whitespace-nowrap"
            >
              Investor Registration
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hover:text-slate-900 hover:underline whitespace-nowrap"
            >
              Investor Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('admin')}
              className="hover:text-slate-900 hover:underline whitespace-nowrap"
            >
              Admin Operations Portal
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
