export type TrainingSource =
  | 'pump'
  | 'scalping_auto'
  | 'scalping_pinned'
  | 'telegram_signal'
  | 'pre_explosion'
  | 'whale_wall'
  | 'manual'
  | 'paper'
  | 'live_testnet'
  | 'live_real';

export type EnvironmentType = 'testnet' | 'paper' | 'real';

export type ExitReason = 'target' | 'stop_loss' | 'stagnant' | 'reversal' | 'manual' | 'timeout';

export type LossCategory =
  | 'late_entry'
  | 'tight_stop'
  | 'false_breakout'
  | 'poor_liquidity'
  | 'btc_reversal'
  | 'stagnant_decay'
  | 'unknown';

export interface TrainingRecord {
  id: string;
  source: TrainingSource;
  environment: EnvironmentType;
  symbol: string;
  strategyName: string;
  timeframe: string;
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  netPnlPct: number;
  netPnlUsd?: number;
  exitReason: ExitReason;
  durationMinutes: number;
  maxDrawdownPct: number;
  maxProfitPct: number;
  lossCategory?: LossCategory;
  context: {
    score?: number;
    timeframeAlignmentPct?: number;
    btcRegime?: string;
    spreadPct?: number;
    hourOfDay: number;
    dayOfWeek: number;
    volumeUsd?: number;
    rsi?: number;
    atr?: number;
  };
}

export interface StrategyPerformanceMetrics {
  strategyName: string;
  source: TrainingSource;
  environment: EnvironmentType;
  timeframe: string;
  totalTrades: number;
  winCount: number;
  lossCount: number;
  winRatePct: number;
  netPnlPctSum: number;
  avgPnlPct: number;
  profitFactor: number;
  expectancyPct: number;
  maxDrawdownPct: number;
  avgDurationMinutes: number;
  targetHitRatePct: number;
  confidenceScore: number;
  insufficientData: boolean;
  confidenceInterval95: [number, number];
}

export interface LossDiagnosisSummary {
  category: LossCategory;
  count: number;
  percentage: number;
  avgLossPct: number;
  commonCondition: string;
}

export type RecommendationActionType = 'activate' | 'pause' | 'gather_more_data' | 'modify';

export interface StrategyRecommendation {
  id: string;
  strategyName: string;
  source: TrainingSource;
  action: RecommendationActionType;
  priority: 'high' | 'medium' | 'low';
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  currentParameter?: { name: string; value: string | number };
  proposedParameter?: { name: string; value: string | number };
  backtestBefore?: { winRatePct: number; profitFactor: number; netPnlPct: number };
  backtestAfter?: { winRatePct: number; profitFactor: number; netPnlPct: number };
  confidence: number;
  sampleSize: number;
  applied: boolean;
  appliedAt?: number;
}

export interface TrainingSummaryReport {
  totalRecords: number;
  testnetRecordsCount: number;
  paperRecordsCount: number;
  realRecordsCount: number;
  overallWinRatePct: number;
  overallProfitFactor: number;
  netPnlSumPct: number;
  metrics: StrategyPerformanceMetrics[];
  lossDiagnoses: LossDiagnosisSummary[];
  recommendations: StrategyRecommendation[];
  generatedAt: number;
}
