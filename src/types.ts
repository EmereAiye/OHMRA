export type UserRole = 'investor' | 'admin';
export type AccountStatus = 'active' | 'suspended';

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  status: AccountStatus;
  availableBalance: number;
  lockedBalance: number;
  pendingWithdrawalBalance: number;
  bonusBalance: number;
  hasPurchasedMachine: boolean;
  referralCode: string;
  referredBy: string;
  totalReferralEarnings: number;
  totalDeposited: number;
  totalWithdrawn: number;
  totalRealizedPnl: number;
  createdAt: string;
}

export interface GeneratorTier {
  id: string;
  name: string;
  code: string;
  description: string;
  riskProfile: string;
  capacityKva: string;
  minAmount: number;
  maxAmount: number;
  cycleHours: number;
  intervalHours: number;
  dailyMultiplier: number;
  targetRangeMinPct: number;
  targetRangeMaxPct: number;
  isActive: boolean;
}

export type DepositStatus = 'pending' | 'approved' | 'rejected';

export interface DepositRecord {
  id: string;
  userId: string;
  userFullName?: string;
  userEmail?: string;
  amount: number;
  channel: string;
  reference: string;
  senderBank: string;
  status: DepositStatus;
  adminNote: string;
  reviewedBy: string;
  createdAt: string;
  reviewedAt: string | null;
}

export type MachineStatus = 'awaiting_payment' | 'active' | 'matured' | 'settled';

export interface GeneratorMachineRecord {
  id: string;
  userId: string;
  userFullName?: string;
  userEmail?: string;
  poolId: string;
  poolName: string;
  machineSize: string;
  principal: number;
  dailyYieldAmount: number;
  daysCredited: number;
  totalDays: number;
  paymentChannel: string;
  paymentReference: string;
  paystackUrl: string;
  startedAt: string;
  nextIntervalAt: string | null;
  maturesAt: string;
  settledAt: string | null;
  status: MachineStatus;
  realizedReturnPct: number;
  realizedPnl: number;
  payoutAmount: number;
  settledBy: string;
  settlementNote: string;
}

export interface ReferralCommissionRecord {
  id: string;
  referrerUid: string;
  referredUid: string;
  referredName?: string;
  cycleId: string;
  dayNumber: number;
  machineDailyGenerated: number;
  commissionAmount: number;
  createdAt: string;
}

export interface ReferredUserSummary {
  uid: string;
  fullName: string;
  email: string;
  hasPurchasedMachine: boolean;
  createdAt: string;
}

export type WithdrawalStatus = 'pending' | 'approved' | 'rejected';

export interface WithdrawalRecord {
  id: string;
  userId: string;
  userFullName?: string;
  userEmail?: string;
  amount: number;
  bankName: string;
  accountNumber: string;
  accountName: string;
  status: WithdrawalStatus;
  payoutReference: string;
  adminNote: string;
  reviewedBy: string;
  createdAt: string;
  reviewedAt: string | null;
}

export type TransactionType =
  | 'deposit'
  | 'machine_purchase'
  | 'machine_generation'
  | 'cycle_settlement'
  | 'bonus_unlock'
  | 'referral_bonus'
  | 'referral_commission'
  | 'withdrawal_request'
  | 'withdrawal_paid'
  | 'withdrawal_refund';

export interface TransactionRecord {
  id: string;
  userId: string;
  userFullName?: string;
  userEmail?: string;
  type: TransactionType;
  amount: number;
  direction: 'credit' | 'debit' | 'neutral';
  balanceAfter: number;
  referenceId: string;
  description: string;
  status: string;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  category: 'account' | 'deposit' | 'cycle' | 'withdrawal' | 'governance' | 'referral';
  isRead: boolean;
  createdAt: string;
}

export interface InvestorDashboardData {
  user: UserProfile;
  tiers: GeneratorTier[];
  machines: GeneratorMachineRecord[];
  deposits: DepositRecord[];
  withdrawals: WithdrawalRecord[];
  transactions: TransactionRecord[];
  notifications: NotificationRecord[];
  referralCommissions: ReferralCommissionRecord[];
  referredUsers: ReferredUserSummary[];
  unreadNotifications: number;
  paystackConfigured: boolean;
  isOwner?: boolean;
}

export interface AdminOverviewData {
  metrics: {
    totalInvestors: number;
    totalAvailableLiquidity: number;
    totalLockedInCycles: number;
    pendingWithdrawalsVolume: number;
    pendingDepositsCount: number;
    pendingDepositsVolume: number;
    pendingWithdrawalsCount: number;
    awaitingPaymentCount: number;
    activeCyclesCount: number;
    settledCyclesCount: number;
    totalReferralCommissions: number;
    netPlatformPnl: number;
  };
  users: UserProfile[];
  tiers: GeneratorTier[];
  deposits: DepositRecord[];
  withdrawals: WithdrawalRecord[];
  machines: GeneratorMachineRecord[];
  transactions: TransactionRecord[];
  referralCommissions: ReferralCommissionRecord[];
  paystackConfigured: boolean;
}
