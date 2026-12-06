export function formatNaira(amount: number, showSign = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const absFormatted = `₦${Math.abs(safe).toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
  if (safe < 0) return `-${absFormatted}`;
  if (showSign && safe > 0) return `+${absFormatted}`;
  return absFormatted;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-NG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatCountdown(
  targetIso: string | null | undefined,
  nowMs: number,
  windowHours = 72
): {
  label: string;
  progressPct: number;
  isMatured: boolean;
} {
  if (!targetIso) {
    return { label: '00:00:00', progressPct: 100, isMatured: true };
  }
  const targetMs = new Date(targetIso).getTime();
  const totalMs = windowHours * 60 * 60 * 1000;
  const remainingMs = Math.max(0, targetMs - nowMs);
  const elapsedMs = Math.min(totalMs, Math.max(0, totalMs - remainingMs));
  const progressPct = Math.round((elapsedMs / totalMs) * 100);

  if (remainingMs <= 0) {
    return { label: '00:00:00', progressPct: 100, isMatured: true };
  }

  const totalSeconds = Math.floor(remainingMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    label: `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`,
    progressPct,
    isMatured: false,
  };
}

export const GENERATOR_TIER_IMAGES: Record<string, string> = {
  gen_5k: '/src/assets/images/gen_tier_5k_1796463578639.jpg',
  gen_10k: '/src/assets/images/gen_tier_10k_1796463580109.jpg',
  gen_20k: '/src/assets/images/gen_tier_20k_1796463579979.jpg',
  gen_40k: '/src/assets/images/gen_tier_40k_1796463580344.jpg',
  gen_80k: '/src/assets/images/gen_tier_80k_1796463580977.jpg',
  gen_150k: '/src/assets/images/gen_tier_150k_1796463581658.jpg',
};

export function getGeneratorImage(poolIdOrAmount: string | number): string {
  if (typeof poolIdOrAmount === 'string' && GENERATOR_TIER_IMAGES[poolIdOrAmount]) {
    return GENERATOR_TIER_IMAGES[poolIdOrAmount];
  }
  const amount = typeof poolIdOrAmount === 'number' ? poolIdOrAmount : 5000;
  if (amount >= 150000) return GENERATOR_TIER_IMAGES.gen_150k;
  if (amount >= 80000) return GENERATOR_TIER_IMAGES.gen_80k;
  if (amount >= 40000) return GENERATOR_TIER_IMAGES.gen_40k;
  if (amount >= 20000) return GENERATOR_TIER_IMAGES.gen_20k;
  if (amount >= 10000) return GENERATOR_TIER_IMAGES.gen_10k;
  return GENERATOR_TIER_IMAGES.gen_5k;
}

export const LOCKED_TIER_IDS = new Set(['gen_40k', 'gen_80k', 'gen_150k']);
export const MAX_UNLOCKED_MACHINE_NGN = 39999;

export function isTierLocked(tierIdOrAmount: string | number): boolean {
  if (typeof tierIdOrAmount === 'string') {
    return LOCKED_TIER_IDS.has(tierIdOrAmount);
  }
  return !Number.isFinite(tierIdOrAmount) || tierIdOrAmount >= 40000;
}

export function resolveGeneratorLabel(amount: number): {
  poolId: string;
  size: string;
  name: string;
  days: number;
  cycleHours: number;
  dailyOutput: number;
  totalOutput: number;
  imageUrl: string;
} {
  const safe = Number.isFinite(amount) && amount >= 5000 ? amount : 5000;
  let poolId = 'gen_5k';
  let size = '5kVA Micro Unit';
  let name = 'Starter 5kVA Micro-Generator';
  let days = 3;

  if (safe >= 150000) {
    poolId = 'gen_150k';
    size = '250kVA Power Plant';
    name = 'Mega 250kVA Power Plant Unit';
    days = 5;
  } else if (safe >= 80000) {
    poolId = 'gen_80k';
    size = '100kVA Industrial Unit';
    name = 'Industrial 100kVA Grid Generator';
    days = 5;
  } else if (safe >= 40000) {
    poolId = 'gen_40k';
    size = '50kVA Enterprise Unit';
    name = 'Heavy 50kVA Enterprise Generator';
    days = 3;
  } else if (safe >= 20000) {
    poolId = 'gen_20k';
    size = '25kVA Commercial Unit';
    name = 'Pro 25kVA Commercial Generator';
    days = 3;
  } else if (safe >= 10000) {
    poolId = 'gen_10k';
    size = '10kVA Standard Unit';
    name = 'Standard 10kVA Home Generator';
    days = 3;
  }

  const cycleHours = days * 24;
  const dailyOutput = Math.round(safe * 1 * 100) / 100;
  const totalOutput = Math.round(dailyOutput * days * 100) / 100;
  return {
    poolId,
    size,
    name,
    days,
    cycleHours,
    dailyOutput,
    totalOutput,
    imageUrl: GENERATOR_TIER_IMAGES[poolId],
  };
}

export const NIGERIAN_BANKS = [
  'Access Bank',
  'Fidelity Bank',
  'First Bank of Nigeria',
  'First City Monument Bank (FCMB)',
  'Guaranty Trust Bank (GTBank)',
  'Kuda Microfinance Bank',
  'Moniepoint Microfinance Bank',
  'OPay Digital Services',
  'Stanbic IBTC Bank',
  'Sterling Bank',
  'United Bank for Africa (UBA)',
  'Wema Bank',
  'Zenith Bank',
];

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
