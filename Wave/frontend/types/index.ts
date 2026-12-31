export interface User {
  name: string;
  email: string;
  id: number;
  initials: string;
  firstName?: string | null;
  lastName?: string | null;
  emailVerified?: boolean;
  phoneVerified?: boolean | number;
  phone?: string;
  country?: string;
  date_of_birth?: string;
  avatarUrl?: string;
  role?: string;
  kycStatus?: "unverified" | "pending_review" | "verified" | "rejected" | string;
  kycIdStatus?: string;
  kycAddrStatus?: string;
  kycSubmittedAt?: string | null;
  kycReviewedAt?: string | null;
  kycRejectionReason?: string | null;
  telegramId?: string | null;
  telegramUsername?: string | null;
  permissions?: Record<string, boolean>;
  totpEnabled?: boolean;
}
export interface Price { price: number; change24h: number; assetType?: string; }
export interface Holding { symbol: string; amount: number; price: number; change24h: number; value: number; }
export interface Portfolio { cashBalance: number; totalPortfolioValue: number; totalValue: number; holdings: Holding[]; }
export interface Tx { id: number; type: string; symbol: string; amount: number; price: number; fee?: number; total: number; created_at: string; status: string; reference_id?: string; release_eligible_at?: string | null; source?: string | null; }
export interface Strategy {
  id: number;
  name: string;
  description: string;
  fee: number;
  status: string;
  riskLevel?: string;
  assetFocus?: string;
  avatarUrl?: string | null;
  traderHandle?: string | null;
  roi30d?: number | null;
  winRate?: number | null;
  maxDrawdownPct?: number | null;
  followerCount?: number | null;
  socialFollowerCount?: number | null;
  likeCount?: number | null;
  isFollowing?: boolean;
  isLiked?: boolean;
  tradeCount?: number | null;
  totalAumUsd?: number | null;
  autoTradeEnabled?: boolean;
  autoIntervalMinutes?: number;
  lastAutoTradeAt?: string | null;
  equityCurve?: Array<{ t: string; v: number }>;
  recentTrades?: Array<{
    id?: number;
    symbol: string;
    side: string;
    amount?: number;
    price?: number;
    value?: number;
    createdAt?: string;
    created_at?: string;
  }>;
}
export interface CopierHolding { symbol: string; amount: number; price: number; value: number; }
export interface CopierTrade { symbol: string; side: string; amount: number; price: number; value: number; createdAt: string; }
export interface CopierPortfolio {
  portfolioId: number;
  strategyId: number;
  strategyName: string;
  fee: number;
  cashBalance: number;
  holdingsValue: number;
  totalValue: number;
  holdings: CopierHolding[];
  contributed: number;
  unrealizedPnl: number;
  trades: CopierTrade[];
  mirrorPaused?: boolean;
  mirrorRatio?: number;
  stopLossPct?: number | null;
  takeProfitPct?: number | null;
  strategyDescription?: string;
}
export interface ManagedAllocation { symbol: string; value: number; pct: number; }
export interface ManagedPortfolio { portfolioId: number; createdAt: string; cashBalance: number; holdingsValue: number; totalValue: number; allocation: ManagedAllocation[]; }
export interface TierInfo { lifetimeDeposits: number; tier: string | null; tierName: string; next: { tier: string; tierName: string; min: number; remaining: number } | null; lockedBonus: number; bonusGrants: { amount: number; unlock_at: string }[]; }
export interface BalancePoint { date: string; balance: number; }
export interface WalletAnalytics { totalDeposited: number; depositCount: number; largestDeposit: number; averageDeposit: number; totalWithdrawn: number; withdrawalCount: number; failedWithdrawalAttempts: number; totalBonusEarned: number; netFlow: number; }
export type CryptoWalletChannel = { key: string; symbol: string; name: string; network: string; address: string; addresses?: string[]; source?: string };
export type PoolAddressSlot = { index: number; address: string; coinKey?: string; label?: string };
export type InvestmentPlanRecord = { id: number; planName: string; tier: string; amount: number; frequency: string; status: string; nextRunAt?: string; createdAt: string };
