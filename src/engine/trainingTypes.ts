import type {
  BacktestSummary,
  PaperPortfolioConfig,
  ScannerSettings,
  Timeframe,
} from './types.ts';

export const MIN_TRAINING_SAMPLE_SIZE = 30;

export const TRAINING_DISCLAIMER_AR =
  'الأداء السابق لا يضمن النتائج المستقبلية. جميع التحليلات والتوصيات لأغراض التقييم والقياس فقط ولا تُطبّق تلقائياً ولا تنفذ أي أوامر تداول.';

export const TRAINING_DISCLAIMER_EN =
  'Past performance does not guarantee future results. All analytics and recommendations are strictly advisory and never auto-apply settings or execute orders.';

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

export type TrainingEnvironment =
  | 'live_real'
  | 'live_testnet'
  | 'paper'
  | 'signal_tracking';

export type TrainingExitReason =
  | 'target'
  | 'stop_loss'
  | 'stagnant'
  | 'reversal'
  | 'manual';

export type TrainingLossCause =
  | 'late_entry'
  | 'tight_stop'
  | 'false_breakout'
  | 'weak_liquidity'
  | 'btc_reversal'
  | 'stagnant';

export type TrainingBtcRegimeTag =
  | 'bullish'
  | 'neutral'
  | 'caution'
  | 'bearish'
  | 'unknown';

export interface TrainingEntryContext {
  score: number | null;
  reliabilityScore: number | null;
  mtfAligned: boolean | null;
  btcRegime: TrainingBtcRegimeTag;
  btcChange1hPct: number | null;
  quoteVolume24h: number | null;
  spreadPct: number | null;
  hourUtc: number;
  dayOfWeek: number; // 0 (Sun) - 6 (Sat) UTC
  rsi: number | null;
  volumeRatio20: number | null;
  atrPct: number | null;
  takerBuyPct: number | null;
}

export interface TrainingRecord {
  id: string;
  dedupKey: string;
  source: TrainingSource;
  environment: TrainingEnvironment;
  symbol: string;
  strategyKey: string;
  strategyLabelAr: string;
  strategyLabelEn: string;
  timeframe: Timeframe;
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  netPnlPct: number;
  netPnlUsd: number | null;
  feesPct: number;
  exitReason: TrainingExitReason;
  durationMs: number;
  maxProfitPct: number;
  maxDrawdownPct: number;
  targetHit: boolean;
  entryContext: TrainingEntryContext;
  originTable:
    | 'paper_portfolio'
    | 'tracked_signals'
    | 'platform_signals'
    | 'audit_logs';
  originId: string;
  collectedAt: number;
}

export interface TrainingMetricsBucket {
  key: string;
  labelAr: string;
  labelEn: string;
  environment?: TrainingEnvironment;
  count: number;
  winsCount: number;
  lossesCount: number;
  winRatePct: number | null;
  ciLow95Pct: number | null;
  ciHigh95Pct: number | null;
  avgWinPct: number | null;
  avgLossPct: number | null;
  profitFactor: number | null;
  expectancyPct: number | null;
  maxDrawdownPct: number | null;
  avgDurationMs: number | null;
  targetHitRatePct: number | null;
  netPnlPct: number;
  netPnlUsd: number | null;
  sufficientSample: boolean;
  insufficientLabelAr: string;
  insufficientLabelEn: string;
}

export interface LossCauseStat {
  cause: TrainingLossCause;
  labelAr: string;
  labelEn: string;
  count: number;
  sharePct: number;
  avgLossPct: number;
  sampleConditionsAr: string[];
}

export interface LossConditionCorrelation {
  conditionKey: string;
  labelAr: string;
  labelEn: string;
  matchingTotal: number;
  matchingLosses: number;
  lossRateWhenPresentPct: number;
  baselineLossRatePct: number;
  liftPct: number;
}

export interface TrainingLossDiagnosis {
  totalLosses: number;
  causes: LossCauseStat[];
  topCorrelatedConditions: LossConditionCorrelation[];
}

export interface FeatureComparisonMetric {
  featureKey: string;
  labelAr: string;
  labelEn: string;
  winnersCount: number;
  losersCount: number;
  winnersMean: number | null;
  losersMean: number | null;
  winnersMedian: number | null;
  losersMedian: number | null;
  diffMean: number | null;
  effectStrength: 'high' | 'moderate' | 'low' | 'insufficient';
  insightAr: string;
  insightEn: string;
}

export interface DegradationAlert {
  strategyKey: string;
  labelAr: string;
  labelEn: string;
  recentCount: number;
  baselineCount: number;
  recentWinRatePct: number | null;
  baselineWinRatePct: number | null;
  recentExpectancyPct: number | null;
  baselineExpectancyPct: number | null;
  expectancyDeltaPct: number | null;
  winRateDeltaPct: number | null;
  severity: 'critical' | 'watch' | 'stable' | 'insufficient_data';
  messageAr: string;
  messageEn: string;
}

export interface HeatmapCell {
  dayOfWeek: number; // 0..6 UTC
  hourUtc: number; // 0..23 UTC
  count: number;
  wins: number;
  winRatePct: number | null;
  avgPnlPct: number | null;
}

export interface PnlHistogramBucket {
  rangeLabel: string;
  minPct: number;
  maxPct: number;
  count: number;
  isPositive: boolean;
}

export interface EquityCurvePoint {
  ts: number;
  cumulativePct: number;
  tradePnlPct: number;
  symbol: string;
  source: TrainingSource;
}

export interface StrategyHealthVerdict {
  strategyKey: string;
  labelAr: string;
  labelEn: string;
  action: 'enable' | 'pause' | 'collect_more_data' | 'tune';
  actionLabelAr: string;
  actionLabelEn: string;
  rank: number;
  metrics: TrainingMetricsBucket;
  degradation: DegradationAlert | null;
  reasonAr: string;
  reasonEn: string;
}

export type RecommendationTargetArea = 'paper_config' | 'scanner_settings';

export interface RecommendationOosMetrics {
  sampleCount: number;
  winRatePct: number;
  ciLow95Pct: number;
  ciHigh95Pct: number;
  expectancyPct: number;
  profitFactor: number;
}

export interface TrainingRecommendation {
  id: string;
  strategyKey: string;
  strategyLabelAr: string;
  strategyLabelEn: string;
  environment: TrainingEnvironment;
  type:
    | 'raise_min_score'
    | 'adjust_stop_loss'
    | 'exclude_weak_hours'
    | 'exclude_weak_symbols'
    | 'enable_btc_guard'
    | 'collect_more_data';
  priority: 'high' | 'medium' | 'info';
  titleAr: string;
  titleEn: string;
  evidenceAr: string;
  evidenceEn: string;
  currentParamLabel: string;
  proposedParamLabel: string;
  paramKey: string;
  targetArea: RecommendationTargetArea;
  suggestedPaperPatch?: Partial<PaperPortfolioConfig>;
  suggestedScannerPatch?: Partial<ScannerSettings>;
  beforeOos: RecommendationOosMetrics | null;
  afterOos: RecommendationOosMetrics | null;
  confidencePct: number;
  confidenceLabelAr: string;
  confidenceLabelEn: string;
  sampleSize: number;
  thresholdsTestedCount: number;
  overfittingWarningAr: string | null;
  overfittingWarningEn: string | null;
  disclaimerAr: string;
  disclaimerEn: string;
  simulationConfig?: {
    symbol: string;
    timeframe: Timeframe;
    strategy:
      | 'earlyDetection'
      | 'scalpingExplosion'
      | 'preExplosion'
      | 'preBreakout'
      | 'scalping'
      | 'momentum'
      | 'breakout'
      | 'explosion';
    baselineMinScore: number;
    proposedMinScore: number;
    baselineSlPct?: number;
    proposedSlPct?: number;
    baselineTpPct?: number;
    proposedTpPct?: number;
  };
}

export interface AppliedRecommendationLog {
  id: string;
  recommendationId: string;
  strategyKey: string;
  titleAr: string;
  paramKey: string;
  previousValue: string;
  appliedValue: string;
  appliedAt: number;
  actorUsername: string;
  baselineSnapshot: {
    count: number;
    winRatePct: number | null;
    expectancyPct: number | null;
    profitFactor: number | null;
  };
}

export interface AppliedRecommendationImpact {
  log: AppliedRecommendationLog;
  postCount: number;
  postWinRatePct: number | null;
  postExpectancyPct: number | null;
  postProfitFactor: number | null;
  expectancyDeltaPct: number | null;
  winRateDeltaPct: number | null;
  sufficientPostSample: boolean;
  statusLabelAr: string;
}

export interface TrainingOverviewSummary {
  environment: TrainingEnvironment | 'all_isolated';
  isolatedLiveRealCount: number;
  isolatedTestnetPaperCount: number;
  totalClosedRecords: number;
  sufficientForJudgment: boolean;
  minRequiredSample: number;
  overall: TrainingMetricsBucket;
  bySource: TrainingMetricsBucket[];
  byStrategy: StrategyHealthVerdict[];
  bySymbol: TrainingMetricsBucket[];
  byTimeframe: TrainingMetricsBucket[];
  byHourUtc: TrainingMetricsBucket[];
  byBtcRegime: TrainingMetricsBucket[];
  equityCurve: EquityCurvePoint[];
  heatmap: HeatmapCell[];
  pnlHistogram: PnlHistogramBucket[];
  byExitReason: TrainingMetricsBucket[];
  lossDiagnosis: TrainingLossDiagnosis;
  featureComparison: FeatureComparisonMetric[];
  degradationAlerts: DegradationAlert[];
  bestTrades: TrainingRecord[];
  worstTrades: TrainingRecord[];
  lastCollectedAt: number | null;
  disclaimerAr: string;
  disclaimerEn: string;
}

export interface TrainingSimulationResult {
  recommendationId: string;
  symbol: string;
  timeframe: Timeframe;
  strategy: string;
  lookbackBars: number;
  baseline: BacktestSummary;
  proposed: BacktestSummary;
  delta: {
    winRatePct: number;
    netProfitPct: number;
    expectancyPct: number;
    profitFactor: number;
    maxDrawdownPct: number;
    oosWinRatePct: number;
    oosExpectancyPct: number;
  };
  disclaimerAr: string;
  disclaimerEn: string;
}

export interface SettingsPrefillDraft {
  sourceRecommendationId: string;
  titleAr: string;
  targetArea: RecommendationTargetArea;
  paperPatch?: Partial<PaperPortfolioConfig>;
  scannerPatch?: Partial<ScannerSettings>;
  reasonAr: string;
  createdAt: number;
}
