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
  | 'stop'
  | 'stagnant'
  | 'reversal'
  | 'manual'
  | 'active';

export type TrainingLossCategory =
  | 'late_entry'
  | 'tight_stop'
  | 'false_breakout'
  | 'weak_liquidity'
  | 'btc_reversal'
  | 'stagnant'
  | 'unclassified';

export interface TrainingRecordContext {
  score: number | null;
  reliabilityScore: number | null;
  mtfAligned: boolean | null;
  btcRegime: 'risk_on' | 'caution' | 'risk_off' | 'unknown';
  quoteVolume24hUsd: number | null;
  spreadPct: number | null;
  volumeRatio: number | null;
  rsi: number | null;
  atrPct: number | null;
  takerBuyPct: number | null;
  orderbookImbalancePct: number | null;
  hourUtc: number;
  dayOfWeekUtc: number;
}

export interface TrainingRecord {
  id: string;
  source: TrainingSource;
  environment: TrainingEnvironment;
  symbol: string;
  strategy: string;
  strategyLabelAr: string;
  strategyLabelEn: string;
  timeframe: string;
  entryTime: number;
  exitTime: number | null;
  entryPrice: number;
  exitPrice: number | null;
  netPnlPct: number;
  netPnlUsd: number | null;
  exitReason: TrainingExitReason;
  durationMs: number;
  maxProfitPct: number;
  maxDrawdownPct: number;
  lossCategory: TrainingLossCategory | null;
  context: TrainingRecordContext;
  ingestedAt: number;
  originTable:
    | 'paper_positions'
    | 'tracked_signals'
    | 'platform_signals'
    | 'audit_logs';
}

export interface TrainingPerformanceMetrics {
  key: string;
  labelAr: string;
  labelEn: string;
  totalCount: number;
  closedCount: number;
  winsCount: number;
  lossesCount: number;
  winRatePct: number;
  winRateCiLow95Pct: number;
  winRateCiHigh95Pct: number;
  avgWinPct: number;
  avgLossPct: number;
  profitFactor: number;
  expectancyPct: number;
  netProfitPct: number;
  netProfitUsd: number;
  maxDrawdownPct: number;
  avgDurationMs: number;
  targetHitRatePct: number;
  sufficientSample: boolean;
  confidenceBadge: 'high' | 'medium' | 'insufficient';
  insufficientReasonAr?: string;
  insufficientReasonEn?: string;
}

export interface TrainingLossDiagnosticItem {
  category: TrainingLossCategory;
  labelAr: string;
  labelEn: string;
  count: number;
  shareOfLossesPct: number;
  avgLossPct: number;
  totalLossImpactPct: number;
}

export interface TrainingConditionCorrelation {
  conditionKey: string;
  labelAr: string;
  labelEn: string;
  presentCount: number;
  presentLossRatePct: number;
  absentCount: number;
  absentLossRatePct: number;
  lossRateLiftPct: number;
  sufficientSample: boolean;
}

export interface TrainingFeatureComparisonItem {
  featureKey: string;
  labelAr: string;
  labelEn: string;
  winnersAvg: number | null;
  losersAvg: number | null;
  delta: number | null;
  winnersSample: number;
  losersSample: number;
  noteAr: string;
  noteEn: string;
}

export interface TrainingDegradationItem {
  strategy: string;
  labelAr: string;
  labelEn: string;
  recent7dTrades: number;
  priorTrades: number;
  recent7dWinRatePct: number;
  priorWinRatePct: number;
  winRateDeltaPct: number;
  recent7dExpectancyPct: number;
  priorExpectancyPct: number;
  expectancyDeltaPct: number;
  degraded: boolean;
  insufficientData: boolean;
  summaryAr: string;
  summaryEn: string;
}

export interface TrainingHeatmapCell {
  dayOfWeekUtc: number; // 0 = Sun .. 6 = Sat
  hourUtc: number; // 0..23
  tradesCount: number;
  winRatePct: number;
  expectancyPct: number;
  netProfitPct: number;
}

export interface TrainingPnlBucket {
  label: string;
  minPct: number;
  maxPct: number;
  count: number;
  wins: number;
  losses: number;
}

export interface TrainingEquityPoint {
  ts: number;
  tradeIndex: number;
  symbol: string;
  netPnlPct: number;
  cumulativeReturnPct: number;
  cumulativePnlUsd: number;
}

export interface TrainingEnvironmentSummary {
  environment: TrainingEnvironment;
  labelAr: string;
  labelEn: string;
  metrics: TrainingPerformanceMetrics;
}

export interface TrainingAnalysisReport {
  generatedAt: number;
  minRecommendedSample: number;
  totalRecords: number;
  closedRecords: number;
  overall: TrainingPerformanceMetrics;
  byEnvironment: TrainingEnvironmentSummary[];
  byStrategy: TrainingPerformanceMetrics[];
  bySource: TrainingPerformanceMetrics[];
  bySymbol: TrainingPerformanceMetrics[];
  byTimeframe: TrainingPerformanceMetrics[];
  byHourUtc: TrainingPerformanceMetrics[];
  byBtcRegime: TrainingPerformanceMetrics[];
  heatmap: TrainingHeatmapCell[];
  pnlDistribution: TrainingPnlBucket[];
  exitReasons: Array<{
    reason: TrainingExitReason;
    labelAr: string;
    labelEn: string;
    count: number;
    pct: number;
  }>;
  equityCurve: TrainingEquityPoint[];
  lossDiagnostics: TrainingLossDiagnosticItem[];
  lossConditionCorrelations: TrainingConditionCorrelation[];
  winnerVsLoserFeatures: TrainingFeatureComparisonItem[];
  degradationAlerts: TrainingDegradationItem[];
  bestTrades: TrainingRecord[];
  worstTrades: TrainingRecord[];
}

export type TrainingStrategyVerdict =
  | 'enable'
  | 'pause'
  | 'tune'
  | 'collect_more';

export interface TrainingStrategyRecommendation {
  strategy: string;
  labelAr: string;
  labelEn: string;
  verdict: TrainingStrategyVerdict;
  verdictLabelAr: string;
  verdictLabelEn: string;
  rank: number;
  closedTrades: number;
  expectancyPct: number;
  profitFactor: number;
  winRatePct: number;
  ciLow95Pct: number;
  ciHigh95Pct: number;
  confidence: 'high' | 'medium' | 'insufficient';
  rationaleAr: string;
  rationaleEn: string;
  disclaimerAr: string;
  disclaimerEn: string;
}

export interface TrainingOosComparisonMetrics {
  tradesCount: number;
  winRatePct: number;
  expectancyPct: number;
  profitFactor: number;
  netProfitPct: number;
}

export interface TrainingParameterSuggestion {
  id: string;
  strategy: string;
  priority: 'high' | 'medium' | 'low';
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  configScope: 'paperConfig' | 'scannerSettings';
  paramKey: string;
  paramLabelAr: string;
  paramLabelEn: string;
  currentValue: string | number | boolean;
  suggestedValue: string | number | boolean;
  trainSampleCount: number;
  oosSampleCount: number;
  beforeOos: TrainingOosComparisonMetrics;
  afterOos: TrainingOosComparisonMetrics;
  testedThresholdsCount: number;
  overfittingWarningAr: string | null;
  overfittingWarningEn: string | null;
  confidence: 'high' | 'medium' | 'low';
  evidenceAr: string;
  evidenceEn: string;
  simulationConfig: {
    strategy: string;
    symbol: string;
    timeframe: string;
    baselineMinScore: number;
    suggestedMinScore: number;
    baselineStopLossPct?: number;
    suggestedStopLossPct?: number;
  };
  disclaimerAr: string;
  disclaimerEn: string;
}

export interface TrainingAppliedLogEntry {
  id: string;
  suggestionId: string;
  strategy: string;
  paramKey: string;
  previousValue: string | number | boolean;
  appliedValue: string | number | boolean;
  appliedAt: number;
  note: string;
  baselineExpectancyPct: number;
  baselineWinRatePct: number;
  baselineClosedCount: number;
}

export interface TrainingRecommendationsBundle {
  generatedAt: number;
  minSampleRequired: number;
  strategyVerdicts: TrainingStrategyRecommendation[];
  parameterSuggestions: TrainingParameterSuggestion[];
  appliedHistory: Array<
    TrainingAppliedLogEntry & {
      postApplyClosedCount: number;
      postApplyWinRatePct: number | null;
      postApplyExpectancyPct: number | null;
    }
  >;
  disclaimerAr: string;
  disclaimerEn: string;
}
