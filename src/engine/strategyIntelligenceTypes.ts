import type {
  BtcRegimeSnapshot,
  Candle,
  ConditionItem,
  OrderBookWallsAnalysis,
  CvdMetricsSnapshot,
  Timeframe,
} from './types.ts';

export type { BtcRegimeSnapshot };

export type CenterLifecycleStage =
  | 'early_watch'
  | 'accumulation_compression'
  | 'momentum_building'
  | 'near_breakout'
  | 'confirmed_breakout'
  | 'failed_breakout'
  | 'expired_signal'
  | 'high_volatility_risk';

export type CandidateTier = 'A' | 'B' | 'C' | 'REJECT';

export type SpotEligibilityStatus =
  | 'eligible'
  | 'leveraged_token_excluded'
  | 'low_liquidity'
  | 'halted_or_restricted';

export type ConsistencySeverity = 'info' | 'warning' | 'critical';

export interface ConsistencyCheckItem {
  code:
    | 'INVALID_SL_ORDER'
    | 'INVALID_TP_ORDER'
    | 'MISSING_REFERENCE_LEVELS'
    | 'RR_MISMATCH'
    | 'LOW_RR_RATIO'
    | 'PENDING_ENTRY_ABOVE_PRICE'
    | 'PENDING_ENTRY_BELOW_PRICE'
    | 'STALE_SIGNAL'
    | 'EXPIRED_SIGNAL'
    | 'MTF_CONFLICT'
    | 'ENGINE_DISAGREEMENT'
    | 'UNUSUAL_VOLUME_WEAK_CONFIRMATION'
    | 'SUSPICIOUS_ORDERBOOK_IMBALANCE'
    | 'SINGLE_SNAPSHOT_WALL_WARNING'
    | 'SPOOF_RISK_DETECTED'
    | 'NON_SPOT_ELIGIBLE'
    | 'MISSING_CONFIDENCE_OR_SUBENGINE'
    | 'PRE_PUMP_HORIZON_CONFLICT';
  severity: ConsistencySeverity;
  titleAr: string;
  titleEn: string;
  detailAr: string;
  detailEn: string;
  sourceValue?: string | number | null;
  computedValue?: string | number | null;
}

export interface EngineSignalVote {
  engineId: string;
  labelAr: string;
  labelEn: string;
  timeframe: string | null;
  score: number | null;
  classification: string | null;
  stance: 'bullish' | 'neutral' | 'caution_or_bearish' | 'unavailable';
  available: boolean;
}

export interface IndependentLevelsAudit {
  hasEntry: boolean;
  hasStopLoss: boolean;
  hasTargets: boolean;
  entryRelationToPrice:
    | 'at_market'
    | 'conditional_breakout_above'
    | 'pullback_limit_below'
    | 'unavailable';
  distanceToPlannedEntryPct: number | null;
  distanceToResistancePct: number | null;
  computedRiskPct: number | null;
  computedRewardTp1Pct: number | null;
  computedRrTp1: number | null;
  computedRrTp2: number | null;
  sourceRr: number | null;
  slOrderValid: boolean;
  tpOrderValid: boolean;
  levelsAuditPassed: boolean;
}

export interface PrePumpHorizonSummary {
  horizon: '1m' | '2m' | '1y';
  score: number;
  suitabilityAr: string;
  suitabilityEn: string;
  periodReturnPct: number;
  drawdownFromHighPct: number;
  emaStructureAligned: boolean;
}

export interface ValidatedCandidateDto {
  symbol: string;
  baseAsset: string;
  price: number | null;
  priceChange24hPct: number | null;
  quoteVolume24hUsd: number | null;
  binanceUrl: string;
  discoveredAt: number | null;
  updatedAt: number | null;
  candleCloseTime: number | null;
  confirmationTimestamp: number | null;
  expirationTimestamp: number | null;
  freshnessStatus: 'fresh' | 'aging' | 'stale' | 'unknown';
  ageMinutes: number | null;
  spotEligibility: SpotEligibilityStatus;
  spotEligibilityReasonAr: string;
  spotEligibilityReasonEn: string;

  // Untouched original strategy outputs
  primaryEngineId: string;
  primaryEngineNameAr: string;
  primaryEngineNameEn: string;
  timeframe: Timeframe | string;
  confirmTimeframe: Timeframe | string | null;
  originalScore: number | null;
  originalReliabilityScore: number | null;
  originalClassification: string;
  originalClassificationAr: string;
  originalStageLabelAr: string;
  originalStageLabelEn: string;
  originalConfirmed: boolean;
  preExplosionConfidencePct: number | null; // Strictly null when unavailable — NEVER fabricated 0%
  preExplosionScore: number | null;
  earlyDetectionScore: number | null;
  pumpScore: number | null;
  scalpingScore: number | null;
  scalpingExplosionScore: number | null;
  breakoutScore: number | null;
  momentumScore: number | null;
  reboundScore: number | null;
  mtfScore: number | null;
  mtfAligned: boolean | null;

  // Derived display-only taxonomy & audit
  lifecycleStage: CenterLifecycleStage;
  tier: CandidateTier;
  tierReasonAr: string;
  tierReasonEn: string;
  tierIsNonGuaranteeNoteAr: string;
  tierIsNonGuaranteeNoteEn: string;

  // Market & orderflow snapshot
  indicators: {
    rsi: number | null;
    macdHistogram: number | null;
    bbWidthPercentile: number | null;
    atrPct: number | null;
    emaAligned: boolean | null;
    volumeRatio20: number | null;
    volumeRatio50: number | null;
    unusualVolume: boolean;
    takerBuyPct: number | null;
    tradesSurgeRatio: number | null;
    spreadPct: number | null;
    orderbookBuyPct: number | null;
    cvd20Usd: number | null;
    cvd50Usd: number | null;
    recentDeltaUsd: number | null;
    priceCvdDivergence: string | null;
    wallSnapshotsObserved: number | null;
    spoofRiskDetected: boolean | null;
    singleSnapshotWarning: boolean | null;
  };

  // Reference levels (exact source + independent audit)
  sourceLevels: {
    entryPrice: number | null;
    watchZoneLow: number | null;
    watchZoneHigh: number | null;
    stopLoss: number | null;
    invalidationLevel: number | null;
    tp1: number | null;
    tp2: number | null;
    tp3: number | null;
    riskRewardRatio: number | null;
    resistanceLevel: number | null;
    supportLevel: number | null;
  };
  levelsAudit: IndependentLevelsAudit;

  // Multi-engine agreement / disagreement
  engineVotes: EngineSignalVote[];
  agreeCount: number;
  disagreeCount: number;
  unavailableEnginesCount: number;

  // Conditions & beginner insights from source
  metConditions: ConditionItem[];
  unmetConditions: ConditionItem[];
  reasonsAr: string[];
  reasonsEn: string[];
  warningsAr: string[];
  warningsEn: string[];

  // Optional Investment / Pre-Pump Multi-Horizon (explicitly null when unavailable)
  prePumpHorizons: PrePumpHorizonSummary[] | null;

  // Display-only consistency report
  consistencyChecks: ConsistencyCheckItem[];
  hasCriticalDiscrepancy: boolean;
  hasWarningDiscrepancy: boolean;
}

export type StrategyCatalogGroupId =
  | 'A_EARLY_DISCOVERY'
  | 'B_PRE_BREAKOUT_EXPLOSION'
  | 'C_MOMENTUM_BREAKOUT'
  | 'D_SCALPING'
  | 'E_REBOUND'
  | 'F_LIQUIDITY_ORDERFLOW'
  | 'G_AGGREGATED_OPPORTUNITY';

export interface StrategyCatalogEntry {
  id: string;
  groupId: StrategyCatalogGroupId;
  groupNameAr: string;
  groupNameEn: string;
  name: string;
  nameAr: string;
  sourceFile: string;
  sourceSymbol: string;
  beginnerExplanationAr: string;
  beginnerExplanationEn: string;
  supportedMarketType: string;
  actualTimeframes: string[];
  status: 'active' | 'disabled_in_settings' | 'partial_data' | 'on_demand_only';
  latestAvgScore: number | null;
  activeCandidatesCount: number;
  lastUpdatedAt: number | null;
  dataAvailabilityStatus: 'available' | 'partial' | 'on_demand' | 'unavailable';
  availabilityNoteAr: string;
  availabilityNoteEn: string;
  historicalStats: {
    totalSignals: number;
    closedCount: number;
    winRatePct: number | null;
    sampleSufficient: boolean;
  } | null;
}

export type InternalAlertCategory =
  | 'new_early_candidate'
  | 'lifecycle_transition'
  | 'confirmed_breakout'
  | 'stale_signal'
  | 'expired_signal'
  | 'failed_breakout'
  | 'high_volatility'
  | 'strategy_disagreement'
  | 'unusual_volume_detected'
  | 'liquidity_deterioration'
  | 'unavailable_data_source'
  | 'inconsistent_levels'
  | 'historical_performance_update';

export interface InternalAlertItem {
  id: string;
  dedupKey: string;
  category: InternalAlertCategory;
  severity: ConsistencySeverity;
  symbol: string | null;
  strategyId: string | null;
  timestamp: number;
  titleAr: string;
  titleEn: string;
  messageAr: string;
  messageEn: string;
  contradictionFlag?: boolean;
}

export interface TimelineTransitionEntry {
  id: string;
  timestamp: number;
  symbol: string;
  strategy: string;
  timeframe: string;
  previousStatus: string | null;
  status: string;
  score: number | null;
  price: number | null;
  source: 'scanner_history' | 'platform_signal_event';
}

export interface SanitizedDeliveryAuditEntry {
  id: string;
  timestamp: number;
  symbol: string;
  strategy: string;
  timeframe: string;
  alertType: string;
  score: number;
  price: number;
  deliveryOutcome: 'delivered' | 'failed' | 'suppressed_rate_limit' | 'deduplicated' | 'created_pending';
  errorReason: string | null;
  reasonSummary: string;
}

export interface PerformanceBreakdownRow {
  key: string;
  labelAr: string;
  labelEn: string;
  totalSignals: number;
  closedCount: number;
  openOrUnresolvedCount: number;
  winsCount: number;
  lossesCount: number;
  winRatePct: number | null;
  profitFactor: number | null;
  avgOutcomePct: number | null;
  falseBreakoutRatePct: number | null;
  avgTimeToOutcomeMinutes: number | null;
  avgMfePct: number | null;
  avgMaePct: number | null;
  sampleSufficient: boolean;
}

export interface HistoricalPerformanceSummaryBlock {
  sourceName: 'tracked_signals' | 'paper_spot_trades' | 'platform_outcomes' | 'combined_resolved';
  labelAr: string;
  labelEn: string;
  totalHistoricalSignals: number;
  closedOutcomesCount: number;
  openUnresolvedCount: number;
  insufficientOrExpiredCount: number;
  winRatePct: number | null;
  profitFactor: number | null;
  avgOutcomePct: number | null;
  falseBreakoutRatePct: number | null;
  avgTimeToOutcomeMinutes: number | null;
  avgMfePct: number | null;
  avgMaePct: number | null;
  sampleSufficient: boolean;
  minRequiredSample: number;
}

export interface HistoricalPerformanceReport {
  minSampleSize: number;
  selectedPeriod: 'all' | '24h' | '7d' | '30d';
  excludedDemoCount: number;
  methodologyNoteAr: string;
  methodologyNoteEn: string;
  bySource: HistoricalPerformanceSummaryBlock[];
  byStrategy: PerformanceBreakdownRow[];
  byTimeframe: PerformanceBreakdownRow[];
  byTierOrClass: PerformanceBreakdownRow[];
  bySignalAge: PerformanceBreakdownRow[];
  discoveryComparisonLeaderboard: PerformanceBreakdownRow[];
}

export interface DataSourceAuditItem {
  id: string;
  nameAr: string;
  nameEn: string;
  sourcePath: string;
  status: 'connected' | 'degraded' | 'unavailable' | 'on_demand';
  lastUpdatedAt: number | null;
  latencyOrAgeMs: number | null;
  recordCount: number;
  availableFields: string[];
  unavailableOrMissingFields: string[];
  noteAr: string;
  noteEn: string;
}

export interface OverviewFunnelMetrics {
  monitoredUniverseCount: number;
  activeScanPairLimit: number;
  discoveredCandidatesCount: number;
  qualifiedCandidatesCount: number;
  displayedNonRejectCount: number;
  tierCounts: Record<CandidateTier, number>;
  lifecycleCounts: Record<CenterLifecycleStage, number>;
  earlyStageCount: number;
  awaitingConfirmationCount: number;
  confirmedCount: number;
  failedOrExpiredCount: number;
  highRiskOrConflictingCount: number;
  activeStrategiesCount: number;
  totalCatalogStrategiesCount: number;
  dataFreshnessStatus: 'fresh' | 'aging' | 'stale' | 'empty';
  lastSyncAt: number | null;
  lastScanCompletedAt: number | null;
  lastTickerUpdateAt: number | null;
  wsMode: 'websocket' | 'rest_fallback' | 'disconnected';
  definitions: Array<{
    key: string;
    labelAr: string;
    labelEn: string;
    meaningAr: string;
    meaningEn: string;
  }>;
}

export interface CenterSnapshotDto {
  generatedAt: number;
  readOnlyEnforced: true;
  btcRegime: BtcRegimeSnapshot | null;
  overview: OverviewFunnelMetrics;
  candidates: ValidatedCandidateDto[];
  strategyCatalog: StrategyCatalogEntry[];
  timelineTransitions: TimelineTransitionEntry[];
  deliveryAudit: SanitizedDeliveryAuditEntry[];
  alerts: InternalAlertItem[];
  historicalPerformance: HistoricalPerformanceReport;
  dataSources: DataSourceAuditItem[];
  unavailableSourcesSummary: string[];
}

export interface SymbolDeepAnalysisDto {
  generatedAt: number;
  readOnlyEnforced: true;
  candidate: ValidatedCandidateDto;
  btcRegime: BtcRegimeSnapshot | null;
  recentCandles: Candle[];
  candlesSource: 'scanner_cache' | 'binance_rest_readonly' | 'unavailable';
  candlesTimeframe: string;
  cvdSnapshot: CvdMetricsSnapshot | null;
  orderBookWalls: OrderBookWallsAnalysis | null;
  orderBookSource: 'binance_depth_readonly' | 'unavailable';
  symbolTransitions: TimelineTransitionEntry[];
  symbolDeliveries: SanitizedDeliveryAuditEntry[];
  symbolAlerts: InternalAlertItem[];
}
