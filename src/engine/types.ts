import type { MomentumConfirmationResult } from './momentumConfirmationStrategy.ts';

export const ALL_TIMEFRAMES = [
  '1m',
  '3m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '4h',
  '6h',
  '12h',
  '1d',
] as const;

export type Timeframe = (typeof ALL_TIMEFRAMES)[number];

export type PaperScalpingTimeframe = '3m' | '5m' | '15m';

export type StrategyId =
  | 'scalpingExplosion'
  | 'earlyDetection'
  | 'explosion'
  | 'preBreakout'
  | 'momentum'
  | 'scalping'
  | 'breakout'
  | 'mtf'
  | 'trendPullbackScalper';

export type Language = 'ar' | 'en';

export interface Candle {
  openTime: number;
  closeTime: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
  quoteVol?: number;
  tradesCount?: number;
  takerBuyVol?: number;
}

export interface BookTickerSnapshot {
  symbol: string;
  bestBid: number;
  bidQty: number;
  bestAsk: number;
  askQty: number;
  spreadPct: number;
  orderbookBuyPct: number;
}

export interface BinanceTicker24h {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  lastPrice: number;
  priceChangePercent: number;
  quoteVolume: number;
  volume: number;
  highPrice: number;
  lowPrice: number;
  updatedAt: number;
}

export interface BollingerResult {
  mid: number;
  upper: number;
  lower: number;
  width: number;
  avgWidth: number;
  widthPercentile: number;
}

export interface MacdResult {
  line: number;
  signal: number;
  histogram: number;
  prevLine: number;
  prevSignal: number;
  prevHistogram: number;
  improving: boolean;
}

export interface IndicatorSnapshot {
  rsi: number;
  prevRsi: number;
  stochRsi: number;
  bollinger: BollingerResult;
  macd: MacdResult;
  ema9: number;
  ema21: number;
  ema50: number;
  ema200: number;
  ema9SlopePct: number;
  ema21SlopePct: number;
  vwap: number;
  atr: number;
  atrPct: number;
  volumeRatio20: number;
  volumeRatio50: number;
  volumeAccumulating: boolean;
  support: number;
  resistance: number;
  priorHigh: number;
  nearSupport: boolean;
  nearResistance: boolean;
  bullCandle: boolean;
  hammer: boolean;
  engulfing: boolean;
  upperWickRatio: number;
  convergingStructure: boolean;
  lastClose: number;
  lastHigh: number;
  lastLow: number;
  lastOpen: number;
  prevClose: number;
  lastCloseTime: number;
}

export interface ConditionItem {
  key: string;
  labelAr: string;
  labelEn: string;
  met: boolean;
  points: number;
  maxPoints: number;
  detail?: string;
}

export interface StrategyEvaluation {
  strategy: StrategyId;
  score: number;
  timeframe: Timeframe;
  phase: string;
  phaseAr: string;
  phaseEn: string;
  metConditions: ConditionItem[];
  unmetConditions: ConditionItem[];
  reasonsAr: string[];
  reasonsEn: string[];
  negativeFactorsAr: string[];
  negativeFactorsEn: string[];
}

export type PreBreakoutPhase =
  | 'compression_only'
  | 'compression_momentum'
  | 'near_breakout'
  | 'confirmed_breakout'
  | 'failed_breakout';

export type EarlyDetectionClass =
  | 'Early Watch'
  | 'Building Momentum'
  | 'Near Breakout'
  | 'Breakout Confirmed'
  | 'Failed Breakout'
  | 'High Volatility Risk';

export interface EarlyDetectionResult {
  score: number;
  classification: EarlyDetectionClass;
  classificationAr: string;
  timeframe: Timeframe;
  confirmTimeframe: Timeframe;
  mtfAligned: boolean;
  mtfConflictDetailAr: string | null;
  mtfConflictDetailEn: string | null;
  resistanceLevel: number;
  volumeRatio: number;
  volumeRatio50: number;
  bbWidthPercentile: number;
  rsi: number;
  macdHistogram: number;
  atr: number;
  atrPct: number;
  confirmationStatus: 'confirmed' | 'pending' | 'failed' | 'unconfirmed';
  confirmationStatusAr: string;
  reasonsAr: string[];
  reasonsEn: string[];
  negativeFactorsAr: string[];
  negativeFactorsEn: string[];
  metConditions: ConditionItem[];
  unmetConditions: ConditionItem[];
}

export interface TimeframeBiasRow {
  timeframe: Timeframe;
  trend: 'bullish' | 'bearish' | 'neutral';
  rsi: number;
  emaAligned: boolean;
  macdPositive: boolean;
  aboveVwap: boolean;
  bbCompressionPct: number;
}

export interface MultiTimeframeResult {
  score: number;
  primaryTimeframe: Timeframe;
  confirmTimeframe: Timeframe;
  aligned: boolean;
  conflictSummaryAr: string;
  conflictSummaryEn: string;
  rows: TimeframeBiasRow[];
}

export type RiskLevel = 'low' | 'medium' | 'high';

export type ReliabilityTier =
  | 'elite_dependable'
  | 'strong_verified'
  | 'moderate_watch'
  | 'high_risk';

export type TechnicalGrade =
  | 'very_high_alignment'
  | 'high_alignment'
  | 'strong_watch'
  | 'watch'
  | 'weak_signal';

export interface TechnicalReferenceLevels {
  closedCandlePrice: number;
  entryPrice: number;
  watchZoneLow: number;
  watchZoneHigh: number;
  stopLoss: number;
  invalidationLevel: number;
  tp1: number;
  tp2: number;
  tp3: number;
  riskRewardRatio: number;
  upperRef1: number;
  upperRef2: number;
  lowerRef1: number;
}

export interface ScorePenalty {
  key: string;
  deduction: number;
  reasonAr: string;
  reasonEn: string;
}

export type ScalpingExplosionPhase =
  | 'exploding_now'
  | 'ignition_starting'
  | 'overextended_exhaustion'
  | 'consolidating';

export interface ScalpingExplosionResult {
  score: number;
  phase: ScalpingExplosionPhase;
  phaseAr: string;
  phaseEn: string;
  timeframe: Timeframe;
  impulseAtrMultiple: number;
  volumeSurgeRatio: number;
  priceExpansionPct: number;
  vwapDistancePct: number;
  brokeMicroResistance: boolean;
  brokeUpperBand: boolean;
  rsi: number;
  macdHistogram: number;
  reasonsAr: string[];
  reasonsEn: string[];
  negativeFactorsAr: string[];
  negativeFactorsEn: string[];
  metConditions: ConditionItem[];
  unmetConditions: ConditionItem[];
}

export type IgnitionStage =
  | 'ignition_entry'
  | 'pre_ignition'
  | 'mid_explosion'
  | 'late_chasing'
  | 'neutral';

export type SignalLadderPhase =
  | 'tp3_hit'
  | 'tp2_hit'
  | 'tp1_hit'
  | 'in_entry_zone'
  | 'running_above_entry'
  | 'waiting_pullback'
  | 'invalidated_sl';

export interface IgnitionStrategyVote {
  id: StrategyId;
  labelAr: string;
  labelEn: string;
  score: number;
  aligned: boolean;
}

export interface IgnitionConfluenceResult {
  score: number;
  stage: IgnitionStage;
  stageAr: string;
  stageEn: string;
  alignedStrategiesCount: number;
  totalStrategies: number;
  strategyVotes: IgnitionStrategyVote[];
  takerBuyPct: number;
  prevTakerBuyPct: number;
  tradesSurgeRatio: number;
  spreadPct: number | null;
  orderbookBuyPct: number | null;
  bestBid?: number;
  bestAsk?: number;
  bbCompressionPct: number;
  distanceToEntryPct: number;
  entryProximityAr: string;
  entryProximityEn: string;
  ladderPhase: SignalLadderPhase;
  ladderLabelAr: string;
  ladderLabelEn: string;
  ladderProgressPct: number;
  reasonsAr: string[];
  reasonsEn: string[];
  warningsAr: string[];
  warningsEn: string[];
}

export type PumpCandidateStage =
  | 'imminent_pump_setup'
  | 'accumulation_coil'
  | 'early_surge'
  | 'already_pumped';

export interface PumpCandidateResult {
  score: number;
  stage: PumpCandidateStage;
  stageAr: string;
  stageEn: string;
  timeframe: Timeframe;
  compressionPercentile: number;
  volumeAccumulationRatio: number;
  takerBuyPct: number;
  tradesSurgeRatio: number;
  distanceToBreakoutPct: number;
  alreadyExtended: boolean;
  reasonsAr: string[];
  reasonsEn: string[];
  warningsAr: string[];
  warningsEn: string[];
}

export type InvestmentHorizonId = '1m' | '2m' | '1y';

export interface InvestmentHorizonEval {
  horizon: InvestmentHorizonId;
  score: number;
  suitabilityAr: string;
  suitabilityEn: string;
  emaStructureAligned: boolean;
  periodReturnPct: number;
  drawdownFromHighPct: number;
  volatilityStability: number;
  accumulationZonePrice: number;
  horizonRefTarget: number;
  horizonStopRef: number;
  reasonsAr: string[];
  reasonsEn: string[];
  risksAr: string[];
  risksEn: string[];
}

export interface InvestmentOutlookResult {
  bestHorizon: InvestmentHorizonId;
  overallInvestScore: number;
  liquidityTierAr: string;
  liquidityTierEn: string;
  dailyBarsAnalyzed: number;
  horizons: Record<InvestmentHorizonId, InvestmentHorizonEval>;
}

export interface PreExplosionWeights {
  accumulation: number;
  squeeze: number;
  orderFlow: number;
  structure: number;
  momentum: number;
  mtf: number;
  liquidity: number;
}

export type BreakoutLifecycleStage =
  | 'Accumulation'
  | 'Compression'
  | 'Building Momentum'
  | 'Pre-Breakout'
  | 'Breakout Confirmation'
  | 'Retest'
  | 'Expansion'
  | 'Exhaustion'
  | 'Failed Breakout';

export type OpportunityCategory =
  | 'BEST_PRE_EXPLOSION'
  | 'BREAKOUT_NOW'
  | 'BEST_SCALPING'
  | 'NONE';

export interface AccumulationAnalysis {
  volumeRatio20: number;
  volumeRatio50: number;
  volumeRatio100: number;
  takerBuyPct: number;
  takerBuyTrendDelta: number;
  priceStabilityScore: number;
  higherLowsCount: number;
  lowerHighsCount: number;
  rangeContractionPct: number;
  accumulationScore: number;
  distributionScore: number;
  regime: 'accumulation' | 'distribution' | 'neutral';
  reasonsAr: string[];
  reasonsEn: string[];
}

export interface VolatilitySqueezeAnalysis {
  bbWidthPercentile: number;
  kcUpper: number;
  kcMid: number;
  kcLower: number;
  kcWidthPct: number;
  atrPercentile: number;
  isSqueezeOn: boolean;
  squeezeBarsCount: number;
  expansionStarting: boolean;
  illiquidDeadMarket: boolean;
  squeezeScore: number;
  reasonsAr: string[];
  reasonsEn: string[];
}

export interface MultiLevelDepthBand {
  bidUsd: number;
  askUsd: number;
  imbalancePct: number;
}

export interface WallPersistenceTracking {
  snapshotsObserved: number;
  bidWallPersistencePct: number;
  askWallPersistencePct: number;
  spoofRiskDetected: boolean;
  singleSnapshotWarning: boolean;
}

export interface OrderFlowIntelligence {
  cvd20Usd: number;
  cvd50Usd: number;
  recentDeltaUsd: number;
  takerBuyPct: number;
  takerBuySellRatio: number;
  tradesSurgeRatio: number;
  avgTradeSizeChangeRatio: number;
  priceCvdDivergence: 'bullish_absorption' | 'bearish_exhaustion' | 'none';
  orderBookImbalancePct: number | null;
  multiLevelDepth?: {
    band05Pct: MultiLevelDepthBand;
    band1Pct: MultiLevelDepthBand;
    band2Pct: MultiLevelDepthBand;
    band5Pct: MultiLevelDepthBand;
  };
  wallTracking?: WallPersistenceTracking;
  orderFlowScore: number;
  reasonsAr: string[];
  reasonsEn: string[];
}

export interface LiquiditySweepAnalysis {
  sweptPriorLow: boolean;
  sweptPriorHigh: boolean;
  reclaimedInsideRange: boolean;
  falseBreakoutTrap: boolean;
  liquidityPoolSupport: number | null;
  liquidityPoolResistance: number | null;
  bounceStrengthPct: number;
  sweepType: 'bullish_low_sweep_reclaim' | 'bearish_high_sweep_trap' | 'none';
  sweepScore: number;
  reasonsAr: string[];
  reasonsEn: string[];
}

export type DivergenceDirection =
  | 'regular_bullish'
  | 'hidden_bullish'
  | 'regular_bearish'
  | 'hidden_bearish'
  | 'none';

export interface MomentumDivergenceDetail {
  rsiDivergence: DivergenceDirection;
  macdDivergence: DivergenceDirection;
  volumeDivergence: 'bullish_accumulation' | 'bearish_exhaustion' | 'none';
  confirmedOnClosedCandle: boolean;
  bullishCount: number;
  bearishCount: number;
  labelsAr: string[];
  labelsEn: string[];
}

export interface BreakoutLifecycleResult {
  stage: BreakoutLifecycleStage;
  stageAr: string;
  stageEn: string;
  stageOrder: number;
  confidence: number;
  nearestResistance: number;
  distanceToBreakoutPct: number;
  invalidationLevel: number;
  transitionReasonAr: string;
  transitionReasonEn: string;
}

export interface MtfRoleMatrix {
  primaryTf: Timeframe;
  timingTf: Timeframe;
  momentumTf: Timeframe;
  macroTf: Timeframe;
  timingBias: 'bullish' | 'bearish' | 'neutral';
  momentumBias: 'bullish' | 'bearish' | 'neutral';
  macroBias: 'bullish' | 'bearish' | 'neutral';
  alignmentScore: number;
  hasConflict: boolean;
  conflictDetailAr: string;
  conflictDetailEn: string;
}

export interface PreExplosionEngineResult {
  preExplosionScore: number;
  rawComponentScores: PreExplosionWeights;
  weightedContributions: PreExplosionWeights;
  penalties: ScorePenalty[];
  penaltiesTotal: number;
  accumulation: AccumulationAnalysis;
  squeeze: VolatilitySqueezeAnalysis;
  orderFlow: OrderFlowIntelligence;
  liquiditySweep: LiquiditySweepAnalysis;
  divergence: MomentumDivergenceDetail;
  lifecycle: BreakoutLifecycleResult;
  categories: OpportunityCategory[];
  primaryCategory: OpportunityCategory;
  earlyOpportunityPriorityScore: number;
  mtfMatrix: MtfRoleMatrix;
  closedCandlesOnly: boolean;
  dataQuality: 'complete' | 'partial' | 'insufficient';
}

export interface UnifiedScanResult {
  /** Closed-candle scalping evaluations used only by the virtual auto-trader. */
  scalpingByTimeframe?: Partial<Record<PaperScalpingTimeframe, StrategyEvaluation>>;
  scalpingExplosionByTimeframe?: Partial<Record<PaperScalpingTimeframe, ScalpingExplosionResult>>;
  symbol: string;
  baseAsset: string;
  rank: number;
  price: number;
  entryPrice?: number;
  priceChangePercent: number;
  quoteVolume: number;
  volume24h: number;
  binanceUrl: string;
  updatedAt: number;
  sparkline: number[];
  primaryIndicators: IndicatorSnapshot;
  scalpingExplosion: ScalpingExplosionResult;
  ignition: IgnitionConfluenceResult;
  pumpCandidate?: PumpCandidateResult;
  investmentOutlook?: InvestmentOutlookResult;
  preExplosion?: PreExplosionEngineResult;
  earlyDetection: EarlyDetectionResult;
  explosion: StrategyEvaluation;
  preBreakout: StrategyEvaluation;
  momentum: StrategyEvaluation;
  scalping: StrategyEvaluation;
  breakout: StrategyEvaluation;
  mtf: MultiTimeframeResult;
  totalScore: number;
  grade: TechnicalGrade;
  gradeAr: string;
  gradeEn: string;
  riskLevel: RiskLevel;
  riskLevelAr: string;
  riskLevelEn: string;
  reliabilityScore?: number;
  reliabilityTier?: ReliabilityTier;
  reliabilityLabelAr?: string;
  reliabilityLabelEn?: string;
  scoreBreakdown: {
    baseStrategyComponent: number;
    mtfComponent: number;
    volumeMomentumComponent: number;
    volatilityComponent: number;
    penaltiesTotal: number;
  };
  penalties: ScorePenalty[];
  appearanceReasonsAr: string[];
  appearanceReasonsEn: string[];
  negativeFactorsAr: string[];
  negativeFactorsEn: string[];
  referenceLevels: TechnicalReferenceLevels;
  unusualVolume: boolean;
  trendPullbackScalper?: {
    ok: boolean;
    reasonAr: string;
    reasonEn: string;
    entryPrice: number;
    stopLoss: number;
    targetPrice: number;
    riskRewardRatio: number;
    score: number;
  };
  momentumConfirmation?: MomentumConfirmationResult;
}

export interface ExplosionConfig {
  timeframe: Timeframe;
  rsiThreshold: number;
  bbPeriod: number;
  bbStdDev: number;
  stochPeriod: number;
  relVolThreshold: number;
}

export type ProOperationsAlertCategory =
  | 'high_priority_opportunity'
  | 'early_activity'
  | 'momentum_building'
  | 'breakout_pending'
  | 'strategy_conflict'
  | 'signal_invalidated'
  | 'telegram_success'
  | 'telegram_failure'
  | 'system_warning';

export interface ProOperationsVisualConfig {
  enabledAlertCategories: Record<ProOperationsAlertCategory, boolean>;
  minAlertPriority: 'low' | 'medium' | 'high' | 'critical';
  soundEnabled: boolean;
  popupsEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: number; // 0-23 UTC/local hour
  quietHoursEnd: number;   // 0-23 UTC/local hour
  popupDurationMs: number;
  cardDensity: 'comfortable' | 'compact';
  layoutDensity: 'balanced' | 'dense';
  showLiveTicker: boolean;
  motionPreference: 'full' | 'reduced';
  visibleCardMetrics: {
    volume: boolean;
    spread: boolean;
    btcContext: boolean;
    strategyVotes: boolean;
    levelsLadder: boolean;
    educationalNote: boolean;
  };
}

export interface ScannerSettings {
  pairLimit: number; // 30, 50, 80, 120, 200, or 0 for all
  minQuoteVolume: number;
  refreshRateSec: number;
  language: Language;
  theme: 'dark' | 'light';
  excludedAssets: string[];
  minScoreFilter: number;
  primaryTimeframe?: Timeframe;
  earlyOpportunityPriority?: boolean;
  btcGuardEnabled?: boolean;
  enableUnusualVolumeTelegram?: boolean;
  preExplosionWeights?: PreExplosionWeights;
  proOperationsConfig?: ProOperationsVisualConfig;
  enabledStrategies: Record<StrategyId, boolean>;
  timeframes: {
    earlyDetection: Timeframe;
    earlyConfirm: Timeframe;
    explosion: Timeframe;
    preBreakout: Timeframe;
    momentum: Timeframe;
    scalping: Timeframe;
    breakout: Timeframe;
    mtfPrimary: Timeframe;
    mtfConfirm: Timeframe;
  };
  explosionConfig: ExplosionConfig;
  telegram: TelegramUserSettings;
}

export type TelegramDeliveryMode =
  | 'photo_and_caption'
  | 'text_only'
  | 'photo_then_full_text';

export type TelegramMessageLanguage = 'ar' | 'en' | 'bilingual';

export type TelegramCardTheme =
  | 'obsidian_gold'
  | 'emerald_pro'
  | 'terminal_slate';

export type TelegramTpDisplayMode = 'all_3' | 'tp1_tp2' | 'tp1_only';

export type TelegramTemplateStyle = 'compact' | 'detailed';

export interface TelegramRecipient {
  id: string;
  chatId: string;
  label: string;
  enabled: boolean;
  addedAt: number;
}

export interface TelegramMessageFormatSettings {
  deliveryMode: TelegramDeliveryMode;
  messageLanguage: TelegramMessageLanguage;
  cardTheme: TelegramCardTheme;
  templateStyle?: TelegramTemplateStyle;
  includeEntryExitMatrix: boolean;
  includeWatchZone?: boolean;
  includeRiskRewardRatio?: boolean;
  includeOutcomeReplies?: boolean;
  tpDisplayMode?: TelegramTpDisplayMode;
  includeIndicators: boolean;
  includeStrategyConfluence: boolean;
  includeRiskAndReasons: boolean;
  includeBinanceButton: boolean;
  customHeaderTag: string;
  customFooterNote: string;
}

export interface TelegramUserSettings {
  enabled: boolean;
  chatId: string;
  recipients?: TelegramRecipient[];
  minScore: number;
  cooldownMinutes: number;
  maxAlertsPerHour: number;
  highReliabilityOnly?: boolean;
  preBreakoutOnlyMode?: boolean;
  alertOnPreBreakout?: boolean;
  alertOnNewStrong: boolean;
  alertOnStateChange: boolean;
  alertOnFailure: boolean;
  enabledStrategies: Record<StrategyId, boolean>;
  format?: TelegramMessageFormatSettings;
}

export interface FibonacciLevelItem {
  ratio: number;
  label: string;
  price: number;
  distancePct: number;
}

export interface FibonacciAnalysis {
  swingHigh: number;
  swingLow: number;
  rangePct: number;
  positionInRangePct: number;
  zoneAr: string;
  zoneEn: string;
  retracements: FibonacciLevelItem[];
  extensions: FibonacciLevelItem[];
}

export interface MarketStructureAnalysis {
  regime: 'bullish_hh_hl' | 'bearish_lh_ll' | 'range_compression';
  regimeAr: string;
  regimeEn: string;
  adx: number;
  plusDi: number;
  minusDi: number;
  trendStrengthAr: string;
  trendStrengthEn: string;
  bosDetected: boolean;
  bosLabelAr: string;
  bosLabelEn: string;
  majorSupport: number;
  majorResistance: number;
  secondarySupport: number;
  secondaryResistance: number;
}

export interface VolumeProfileSummary {
  pocPrice: number;
  valueAreaHigh: number;
  valueAreaLow: number;
  vwap: number;
  vwapUpper1: number;
  vwapLower1: number;
  priceVsPocPct: number;
}

export interface RsiDivergenceInfo {
  type: 'bullish_regular' | 'bearish_regular' | 'none';
  labelAr: string;
  labelEn: string;
}

export interface AnalystEntryZonePlan {
  id: 'pullback_golden' | 'ignition_breakout' | 'scalp_vwap';
  titleAr: string;
  titleEn: string;
  entryLow: number;
  entryHigh: number;
  optimalEntry: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  tp3: number;
  riskRewardRatio: number;
  conditionAr: string;
  conditionEn: string;
}

export interface AnalystFullReport {
  symbol: string;
  baseAsset: string;
  focusTimeframe: Timeframe;
  analyzedAt: number;
  price: number;
  priceChangePercent: number;
  high24h: number;
  low24h: number;
  quoteVolume: number;
  volume24h: number;
  binanceUrl: string;
  totalScore: number;
  reliabilityScore: number;
  reliabilityTier: ReliabilityTier;
  reliabilityLabelAr: string;
  reliabilityLabelEn: string;
  gradeAr: string;
  gradeEn: string;
  riskLevel: RiskLevel;
  riskLevelAr: string;
  riskLevelEn: string;
  bias: 'bullish' | 'neutral' | 'bearish';
  biasLabelAr: string;
  biasLabelEn: string;
  verdictTitleAr: string;
  verdictTitleEn: string;
  verdictSummaryAr: string;
  verdictSummaryEn: string;
  focusIndicators: IndicatorSnapshot;
  structure: MarketStructureAnalysis;
  fibonacci: FibonacciAnalysis;
  volumeProfile: VolumeProfileSummary;
  divergence: RsiDivergenceInfo;
  entryPlans: AnalystEntryZonePlan[];
  ignition: IgnitionConfluenceResult;
  scalpingExplosion: ScalpingExplosionResult;
  earlyDetection: EarlyDetectionResult;
  explosion: StrategyEvaluation;
  preBreakout: StrategyEvaluation;
  momentum: StrategyEvaluation;
  scalping: StrategyEvaluation;
  breakout: StrategyEvaluation;
  mtf: MultiTimeframeResult;
  pumpCandidate: PumpCandidateResult;
  investmentOutlook: InvestmentOutlookResult;
  referenceLevels: TechnicalReferenceLevels;
  strengthsAr: string[];
  strengthsEn: string[];
  risksAr: string[];
  risksEn: string[];
}

export interface AlertLogEntry {
  id: string;
  timestamp: number;
  symbol: string;
  strategy: StrategyId;
  alertType: string;
  score: number;
  price: number;
  timeframe: Timeframe;
  statusAtAlert: string;
  currentStatus: string;
  telegramSent: boolean;
  telegramMessageId?: number;
  telegramMessageIdsByChat?: Record<string, number>;
  deduplicated: boolean;
  rateLimited: boolean;
  errorMessage?: string;
  reasonSummary: string;
}

export type TrackedSignalSource = 'telegram' | 'scanner';

export type TrackedSignalStatus =
  | 'active'
  | 'tp1_hit'
  | 'tp2_hit'
  | 'tp3_hit'
  | 'sl_hit';

export interface TrackedSignalRecord {
  id: string;
  symbol: string;
  baseAsset: string;
  strategy: StrategyId;
  timeframe: Timeframe;
  source: TrackedSignalSource;
  score: number;
  reliabilityScore: number;
  alertType: string;
  alertTypeAr: string;
  entryPrice: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  tp3: number;
  riskRewardRatio: number;
  currentPrice: number;
  highestPrice: number;
  lowestPrice: number;
  currentPnlPct: number;
  maxGainPct: number;
  status: TrackedSignalStatus;
  telegramMessageId?: number;
  telegramMessageIdsByChat?: Record<string, number>;
  createdAt: number;
  updatedAt: number;
  tp1HitAt?: number;
  tp2HitAt?: number;
  tp3HitAt?: number;
  slHitAt?: number;
  closedAt?: number;
}

export interface TrackedOutcomeStats {
  totalTracked: number;
  telegramCount: number;
  scannerCount: number;
  activeCount: number;
  resolvedCount: number;
  tp1ReachedCount: number;
  tp2ReachedCount: number;
  tp3ReachedCount: number;
  slHitCount: number;
  overallWinRatePct: number;
  telegramWinRatePct: number;
  avgMaxGainPct: number;
  avgCurrentPnlPct: number;
}

export interface OrderBookWallLevel {
  price: number;
  qty: number;
  usdValue: number;
  distancePct: number;
  sharePct: number;
}

export interface CvdBarPoint {
  openTime: number;
  deltaUsd: number;
  cumulativeUsd: number;
  takerBuyPct: number;
}

export interface CvdMetricsSnapshot {
  cvd20Usd: number;
  cvd50Usd: number;
  recentDeltaUsd: number;
  takerBuyPct: number;
  pressureScore: number;
  bias: 'accumulation' | 'distribution' | 'neutral';
  biasLabelAr: string;
  biasLabelEn: string;
  bars: CvdBarPoint[];
  /** Describes whether taker-buy inputs were exchange-measured or estimated from candle bodies. */
  provenance?: {
    classification: 'exchange_measured' | 'ohlcv_estimated' | 'mixed';
    measuredBarsCount: number;
    estimatedBarsCount: number;
    measuredVolumeCoveragePct: number;
  };
}

export interface OrderBookWallsAnalysis {
  symbol: string;
  spotPrice: number;
  totalBidDepth2PctUsd: number;
  totalAskDepth2PctUsd: number;
  imbalancePct: number;
  strongestBidWall: OrderBookWallLevel | null;
  strongestAskWall: OrderBookWallLevel | null;
  topBidWalls: OrderBookWallLevel[];
  topAskWalls: OrderBookWallLevel[];
  wallBias: 'bid_dominant' | 'ask_dominant' | 'balanced';
  wallBiasLabelAr: string;
  wallBiasLabelEn: string;
  multiLevelDepth?: {
    band05Pct: MultiLevelDepthBand;
    band1Pct: MultiLevelDepthBand;
    band2Pct: MultiLevelDepthBand;
    band5Pct: MultiLevelDepthBand;
  };
  wallTracking?: WallPersistenceTracking;
}

export interface WhaleOverviewItem {
  symbol: string;
  baseAsset: string;
  price: number;
  priceChangePercent: number;
  quoteVolume: number;
  cvd20Usd: number;
  cvd50Usd: number;
  recentDeltaUsd: number;
  takerBuyPct: number;
  orderbookBuyPct: number | null;
  spreadPct: number | null;
  pressureScore: number;
  bias: 'accumulation' | 'distribution' | 'neutral';
  biasLabelAr: string;
  biasLabelEn: string;
}

export interface WhaleInspectionReport {
  symbol: string;
  timeframe: Timeframe;
  analyzedAt: number;
  spotPrice: number;
  priceChangePercent: number;
  quoteVolume: number;
  cvd: CvdMetricsSnapshot;
  orderBook: OrderBookWallsAnalysis;
}

export interface SignalHistoryEntry {
  id: string;
  timestamp: number;
  symbol: string;
  strategy: StrategyId;
  status: string;
  previousStatus?: string;
  score: number;
  price: number;
  timeframe: Timeframe;
}

export type BacktestStrategyId = Exclude<StrategyId, 'mtf' | 'trendPullbackScalper'> | 'preExplosion';

export interface BacktestConfig {
  symbol: string;
  strategy: BacktestStrategyId;
  timeframe: Timeframe;
  /** Optional higher timeframe used only by the Advanced Early Detection historical confirmation. */
  confirmTimeframe?: Timeframe;
  lookbackBars: number;
  holdingBars: number;
  feePct: number;
  slippagePct: number;
  minScore: number;
  /** Historical data cutoff; candles closing after this timestamp are excluded. */
  asOfMs?: number;
  /** Optional exact phase allowlist; default safety gates still reject invalid/failure phases. */
  allowedPhases?: string[];
  /** Research-only Pre-Explosion pillar weights; omitted values use engine defaults. */
  preExplosionWeights?: Partial<PreExplosionWeights>;
  stopLossPct?: number;
  takeProfitPct?: number;
  useAtrStops?: boolean;
  slAtrMult?: number;
  tpAtrMult?: number;
}

export interface BacktestSignalTrade {
  index: number;
  /** Candle index at which this paper position was closed. */
  exitIndex?: number;
  time: number;
  entryPrice: number;
  exitPrice: number;
  stopLossPrice?: number;
  takeProfitPrice?: number;
  exitReason?: 'tp' | 'sl' | 'horizon';
  intrabarAmbiguousConservativeSl?: boolean;
  maxFavorablePct: number;
  maxAdversePct: number;
  maePct?: number;
  mfePct?: number;
  netReturnPct: number;
  score: number;
  classification: string;
  conditionMet: boolean;
  marketRegime?: 'bullish' | 'bearish' | 'ranging';
}

export interface BacktestSplitStats {
  label: string;
  barsCount: number;
  signalCount: number;
  winRatePct: number;
  netProfitPct: number;
  profitFactor: number;
  expectancyPct: number;
  maxDrawdownPct: number;
  /** Unannualized per-trade Sharpe-like ratio; not comparable across different trade horizons. */
  sharpeRatio: number | null;
}

export interface BacktestSensitivityCell {
  feePct: number;
  slippagePct: number;
  roundTripCostPct: number;
  winRatePct: number;
  netProfitPct: number;
  profitFactor: number;
  expectancyPct: number;
}

export interface BacktestRegimeStats {
  regime: 'bullish' | 'bearish' | 'ranging';
  trades: number;
  winRatePct: number;
  netProfitPct: number;
  profitFactor: number;
}

export interface ScoreBucketCalibration {
  bucket: '0-49' | '50-64' | '65-77' | '78-100';
  minScore: number;
  maxScore: number;
  tradesCount: number;
  winCount: number;
  empiricalWinRatePct: number;
  avgNetReturnPct: number;
  ciLow95Pct: number;
  ciHigh95Pct: number;
  smallSampleWarning: boolean;
  inSampleWinRatePct?: number | null;
  outOfSampleWinRatePct?: number | null;
}

export interface ReliabilityCalibrationReport {
  generatedAt: number;
  source: 'historical_backtest' | 'live_outcomes' | 'combined';
  periodLabel: string;
  totalTrades: number;
  outOfSampleTrades: number;
  inSampleWinRatePct: number;
  outOfSampleWinRatePct: number;
  buckets: ScoreBucketCalibration[];
  noteAr: string;
  noteEn: string;
}

export interface BacktestSummary {
  config: BacktestConfig;
  totalBars: number;
  signalCount: number;
  conditionMetCount: number;
  conditionMetRatePct: number;
  avgNetMovePct: number;
  avgMaxFavorablePct: number;
  maxDrawdownPct: number;
  winRateAfterFeesPct: number;
  netProfitPct?: number;
  profitFactor?: number;
  expectancyPct?: number;
  avgWinPct?: number;
  avgLossPct?: number;
  /** Unannualized per-trade Sharpe-like ratio; not annualized or frequency-normalized. */
  sharpeRatio?: number | null;
  avgMaePct?: number;
  avgMfePct?: number;
  slHitCount?: number;
  tpHitCount?: number;
  horizonExitCount?: number;
  conservativeTieBreakCount?: number;
  inSample?: BacktestSplitStats;
  outOfSample?: BacktestSplitStats;
  walkForwardFolds?: BacktestSplitStats[];
  regimeBreakdown?: BacktestRegimeStats[];
  sensitivityMatrix?: BacktestSensitivityCell[];
  calibration?: ReliabilityCalibrationReport;
  /** Higher-timeframe context actually used by Early Detection, when requested. */
  confirmationTimeframeUsed?: Timeframe;
  /** Primary-bar evaluations for which a causally closed confirmation snapshot was available. */
  confirmationEvaluations?: number;
  trades: BacktestSignalTrade[];
}

export interface ConnectionDiagnostics {
  binanceRestConnected: boolean;
  binanceEndpoint: string;
  binanceWsConnected: boolean;
  wsMode: 'websocket' | 'rest_fallback' | 'disconnected';
  lastTickerUpdateAt: number | null;
  lastScanCompletedAt: number | null;
  lastScanDurationMs: number | null;
  dataLatencyMs?: number | null;
  dataFresh?: boolean;
  staleWarning?: string | null;
  scannedPairsCount: number;
  rateLimitUsedWeight: number | null;
  lastApiError: string | null;
  schedulerRunning: boolean;
  schedulerPaused: boolean;
  nextScheduledScanAt: number | null;
  telegramTokenConfigured: boolean;
  telegramTokenSource?: 'custom' | 'env' | 'none';
  telegramTokenMasked?: string | null;
  telegramRecipientsCount?: number;
  telegramLastSuccessAt: number | null;
  telegramLastError: string | null;
  telegramTodayCount: number;
  telegramPendingQueue: number;
  alertPipeline?: {
    lastEvaluatedAt: number | null;
    scannedResults: number;
    passedReliabilityGate: number;
    rejectedReliabilityGate: number;
    failureWarningsEligible: number;
  };
  btcRegime?: BtcRegimeSnapshot | null;
}

export type BtcRegimeState = 'risk_on' | 'caution' | 'risk_off';

export interface BtcRegimeSnapshot {
  regime: BtcRegimeState;
  labelAr: string;
  labelEn: string;
  reasonAr: string;
  reasonEn: string;
  btcPrice: number;
  change1hPct: number;
  change4hPct: number;
  change24hPct: number;
  atrPct: number;
  rsi: number;
  aboveEma21: boolean;
  aboveEma50: boolean;
  altcoinScoreAdjustment: number;
  blockNewAltcoinAlerts: boolean;
  updatedAt: number;
  change5mPct?: number;
  change15mPct?: number;
  trend5m?: 'bullish' | 'bearish' | 'neutral';
  trend15m?: 'bullish' | 'bearish' | 'neutral';
  trend1h?: 'bullish' | 'bearish' | 'neutral';
}

export type PaperPositionStatus =
  | 'open'
  | 'tp1_partial'
  | 'tp2_partial'
  | 'closed_tp3'
  | 'closed_sl'
  | 'closed_breakeven'
  | 'closed_manual';

export interface PaperTradePosition {
  id: string;
  symbol: string;
  baseAsset: string;
  timeframe: Timeframe;
  stageAtEntry: string;
  scoreAtEntry: number;
  entryPrice: number;
  initialQty: number;
  remainingQty: number;
  initialNotionalUsd: number;
  stopLoss: number;
  currentStopLoss: number;
  tp1: number;
  tp2: number;
  tp3: number;
  tp1Hit: boolean;
  tp2Hit: boolean;
  tp3Hit: boolean;
  currentPrice: number;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number;
  netPnlUsd: number;
  netPnlPct: number;
  feesPaidUsd: number;
  status: PaperPositionStatus;
  executionMode?: PaperExecutionMode;
  orderType?: 'MARKET' | 'LIMIT';
  binanceOrderId?: string;
  binanceSellOrderId?: string;
  binanceExitOrderId?: string;
  binanceExitOrderPrice?: number;
  binanceExitOrderStatus?: 'NEW' | 'PARTIALLY_FILLED' | 'FILLED' | 'CANCELED' | 'EXPIRED' | 'FAILED';
  binanceSlOrderId?: string;
  binanceOrderListId?: string;
  ladderEnabled?: boolean;
  timeStopMinutes?: number;
  clientOrderId?: string;
  dcaCount?: number;
  dcaHistory?: Array<{
    ts: number;
    price: number;
    qty: number;
    notionalUsd: number;
    commissionUsd: number;
    binanceOrderId?: string;
  }>;
  trailingTpArmed?: boolean;
  peakProfitPrice?: number;
  openedAt: number;
  updatedAt: number;
  closedAt?: number;
}

export interface QueuedAutoOpportunity {
  symbol: string;
  baseAsset: string;
  timeframe: Timeframe;
  strategyLabelAr: string;
  strategyLabelEn: string;
  signalOrigin?: 'telegram_verified' | 'intelligence_center' | 'smart_algorithm';
  compositeScore: number;
  pillarsPassed: number;
  pillarsTotal: number;
  livePrice: number;
  entryPrice: number;
  distancePct: number;
  targetExitPrice: number;
  expectedGrossPct: number;
  expectedNetPct: number;
  expectedNetUsd: number;
  orderUsd: number;
  readyToEnter: boolean;
  blockerAr: string;
  blockerEn: string;
}

export type MonitoredAutoCoinState =
  | 'ready'
  | 'waiting_pullback'
  | 'btc_guard'
  | 'orderflow_guard'
  | 'below_score';

export interface MonitoredAutoCoin {
  symbol: string;
  baseAsset: string;
  timeframe: Timeframe;
  price: number;
  priceChangePercent: number;
  score: number;
  reliabilityScore: number;
  quoteVolume: number;
  state: MonitoredAutoCoinState;
  statusLabelAr: string;
  statusLabelEn: string;
  reasonAr: string;
  reasonEn: string;
  expectedNetPct: number;
  entryPrice: number;
}

export type AutoInspectionVerdict =
  | 'enter_now'
  | 'momentum_pre_entry'
  | 'waiting_pullback'
  | 'waiting_flow'
  | 'blocked_btc'
  | 'blocked_score'
  | 'blocked_room'
  | 'blocked_guard';

export interface AutoInspectedCoin {
  symbol: string;
  baseAsset: string;
  timeframe: Timeframe;
  signalOrigin: 'telegram_verified' | 'intelligence_center' | 'smart_algorithm';
  isFamousScalpPair?: boolean;
  livePrice: number;
  entryAnchorPrice: number;
  autoExitTargetPrice?: number;
  distancePct: number;
  score: number;
  minThreshold: number;
  importanceScore?: number;
  importanceTier?: 'elite' | 'high' | 'standard' | 'watch';
  importanceLabelAr?: string;
  importanceLabelEn?: string;
  strengthGrade?: 'A' | 'B' | 'C';
  alignedStrategiesCount?: number;
  totalStrategies?: number;
  strategySignalsAr?: string[];
  strategySignalsEn?: string[];
  projectedMovePct: number;
  targetProfitPct: number;
  expectedNetProfitPct?: number;
  expectedNetProfitUsd?: number;
  priceChange24hPct?: number;
  quoteVolumeUsd?: number;
  spreadPct?: number | null;
  mtfAligned?: boolean;
  macdImproving?: boolean;
  rsi: number;
  takerBuyPct: number;
  volumeRatio: number;
  verdict: AutoInspectionVerdict;
  verdictLabelAr: string;
  verdictLabelEn: string;
  reasonAr: string;
  reasonEn: string;
}

export type PaperExecutionMode = 'paper' | 'live_binance';

export type PaperAutoStrategyMode =
  | 'smart_confluence'
  | 'scalping_strict'
  | 'pre_explosion'
  | 'breakout_momentum';

export interface PaperStrategyPillar {
  key: string;
  labelAr: string;
  labelEn: string;
  passed: boolean;
  detail: string;
}

export interface PaperStrategyOpportunity {
  symbol: string;
  baseAsset: string;
  timeframe: Timeframe;
  strategyKey: string;
  strategyLabelAr: string;
  strategyLabelEn: string;
  signalOrigin?: 'telegram_verified' | 'intelligence_center' | 'smart_algorithm';
  score: number;
  compositeScore: number;
  reliabilityScore: number;
  alignedStrategiesCount: number;
  totalStrategies: number;
  price: number;
  priceChangePercent: number;
  quoteVolume: number;
  volumeSurgeRatio: number;
  takerBuyPct: number;
  rsi: number;
  entryPrice: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  tp3: number;
  expectedTp1Pct: number;
  expectedTp3Pct: number;
  netExpectedTp1Pct?: number;
  estimatedRoundTripCostPct?: number;
  riskPct: number;
  riskRewardRatio: number;
  reasonAr: string;
  reasonEn: string;
  spotOnly?: boolean;
  pillars?: PaperStrategyPillar[];
  eligibleForAuto: boolean;
  eligibilityReasonAr: string;
  eligibilityReasonEn: string;
  eligibilityState: 'ready' | 'open' | 'cooldown' | 'filtered';
  filterCategory?:
    | 'btc_guard'
    | 'liquidity'
    | 'risk'
    | 'chasing'
    | 'divergence_trap'
    | 'confluence'
    | 'mtf'
    | 'chop'
    | 'net_rr'
    | 'score'
    | 'spread'
    | 'cooldown'
    | 'open';
}

export interface SuggestedScalpCoin {
  symbol: string;
  baseAsset: string;
  timeframe: Timeframe;
  price: number;
  entryPrice?: number;
  priceChangePercent: number;
  quoteVolume: number;
  scalpScore: number;
  takerBuyPct: number;
  volumeSurgeRatio: number;
  rsi: number;
  atrPct: number;
  spreadPct: number | null;
  suggestedProfitPct: number;
  readinessAr: string;
  readinessEn: string;
}

export interface PaperPortfolioConfig {
  startingBalanceUsd: number;
  positionSizePct: number;
  positionSizeUsd: number;
  targetProfitPct: number;
  stopLossEnabled?: boolean;
  stopLossPct: number;
  autoTradingEnabled: boolean;
  executionMode?: PaperExecutionMode;
  maxSingleOrderUsd?: number;
  dailyLossLimitUsd?: number;
  dailyProfitTargetUsd?: number;
  maxConsecutiveLosses?: number;
  stagnantExitMinutes?: number;
  makerEntryChaseEnabled?: boolean;
  dynamicSizingEnabled?: boolean;
  prioritizeVerifiedSignals?: boolean;
  enforceTargetProfitForSignals?: boolean;
  earlyMomentumEntryEnabled?: boolean;
  autoStrategyMode?: PaperAutoStrategyMode;
  minEntryScore?: number;
  feePct: number;
  maxOpenPositions: number;
  autoEnterPreBreakout: boolean;
  trailingStopEnabled?: boolean;
  respectBtcGuard?: boolean;
  useAdaptiveTargets?: boolean;
  lossCooldownMinutes?: number;
  pinnedScalpEnabled?: boolean;
  pinnedScalpSymbol?: string;
  pinnedScalpProfitPct?: number;
  pinnedScalpAutoRotate?: boolean;
  intelligentRotationEnabled?: boolean;
  targetMode?: 'technical' | 'percentage';
  useMakerLimitExit?: boolean;
  trailingTakeProfitEnabled?: boolean;
  trailingTakeProfitPullbackPct?: number;
  smartDcaEnabled?: boolean;
  smartDcaTriggerPct?: number;
  smartDcaMaxAdds?: number;
  preExecOrderbookGuardEnabled?: boolean;
  trendPullbackScalperEnabled?: boolean;
  trendPullbackTargetPct?: 1 | 2;
  ladderEnabled?: boolean;
}

export interface IntelligentRotationLog {
  id: string;
  timestamp: number;
  previousAsset: string;
  newAsset: string | null;
  profitTargetPct: number;
  realizedPnlUsd?: number;
  candidateScore: number | null;
  selectionReason: string;
  status: 'rotated' | 'waiting_valid_opportunity';
}

export interface PaperPortfolioState {
  config: PaperPortfolioConfig;
  cashBalanceUsd: number;
  positions: PaperTradePosition[];
  equityHistory: Array<{ ts: number; equityUsd: number }>;
  updatedAt: number;
  rotationLogs?: IntelligentRotationLog[];
}

export interface PaperStrategyBreakdownItem {
  strategyKey: string;
  labelAr: string;
  labelEn: string;
  tradesCount: number;
  winsCount: number;
  lossesCount: number;
  winRatePct: number;
  grossProfitUsd: number;
  grossLossUsd: number;
  netPnlUsd: number;
  profitFactor: number;
  totalFeesUsd: number;
  meetsTargets: boolean;
}

export interface PaperValidationProgress {
  closedTradesCount: number;
  targetTradesCount: number;
  winRatePct: number;
  targetWinRatePct: number;
  profitFactor: number;
  targetProfitFactor: number;
  sampleReady: boolean;
  winRateTargetMet: boolean;
  profitFactorTargetMet: boolean;
}

export interface PaperPortfolioStats {
  startingBalanceUsd: number;
  cashBalanceUsd: number;
  openExposureUsd: number;
  totalEquityUsd: number;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number;
  totalPnlUsd: number;
  totalPnlPct: number;
  openPositionsCount: number;
  closedTradesCount: number;
  winsCount: number;
  lossesCount: number;
  winRatePct: number;
  profitFactor: number;
  maxDrawdownPct: number;
  totalFeesPaidUsd: number;
  strategyBreakdown?: PaperStrategyBreakdownItem[];
  validationProgress?: PaperValidationProgress;
}

// ============================================================
// SCALPINGDZ — QUANT INTELLIGENCE (The Intelligence Behind Every Trade)
// ============================================================

export interface QuantLedgerEntry {
  id: string;
  symbol: string;
  strategyKey: string;
  strategyLabelAr: string;
  strategyLabelEn: string;
  source: 'tracked_signal' | 'paper_spot' | 'live_spot';
  timeframe: Timeframe;
  status: 'win' | 'loss' | 'active';
  pnlPct: number;
  maxGainPct: number;
  scoreAtEntry: number;
  reliabilityAtEntry: number;
  entryPrice: number;
  stopLoss: number;
  tp1: number;
  holdDurationMs: number;
  failureReasonAr?: string;
  failureReasonEn?: string;
  createdAt: number;
  closedAt?: number;
}

export interface QuantStrategyMetrics {
  strategyKey: string;
  labelAr: string;
  labelEn: string;
  totalSignals: number;
  resolvedCount: number;
  winsCount: number;
  lossesCount: number;
  activeCount: number;
  winRatePct: number;
  ciLow95Pct: number;
  ciHigh95Pct: number;
  profitFactor: number;
  expectancyPct: number;
  avgMaxGainPct: number;
  avgHoldMinutes: number;
  netPnlPct: number;
  bestTimeframe: Timeframe | 'mixed';
  healthStatus: 'strong' | 'balanced' | 'underperforming' | 'insufficient_data';
  lessonAr: string;
  lessonEn: string;
}

export interface QuantFailurePattern {
  key: string;
  labelAr: string;
  labelEn: string;
  count: number;
  sharePct: number;
  mitigationAr: string;
  mitigationEn: string;
}

export interface QuantPerformanceLedger {
  generatedAt: number;
  totalRecords: number;
  resolvedRecords: number;
  activeRecords: number;
  overallWinRatePct: number;
  overallProfitFactor: number;
  overallExpectancyPct: number;
  overallNetPnlPct: number;
  strategies: QuantStrategyMetrics[];
  failurePatterns: QuantFailurePattern[];
  recentEntries: QuantLedgerEntry[];
  dataCoverageNoteAr: string;
  dataCoverageNoteEn: string;
}

export interface QuantFiveQuestionsAnswer {
  symbol: string;
  timeframe: Timeframe;
  price: number;
  score: number;
  reliabilityScore: number;
  importanceTier: 'elite' | 'verified' | 'standard' | 'warning';
  verdictAction: 'enter_now' | 'wait_pullback' | 'watch_early' | 'avoid';
  q1WhyCoin: {
    headlineAr: string;
    headlineEn: string;
    pointsAr: string[];
    pointsEn: string[];
    alignedStrategiesCount: number;
    totalStrategies: number;
    topDrivers: string[];
  };
  q2WhyTiming: {
    headlineAr: string;
    headlineEn: string;
    pointsAr: string[];
    pointsEn: string[];
    remainingCandleTextAr: string;
    remainingCandleTextEn: string;
    entryProximityAr: string;
    entryProximityEn: string;
    btcRegimeLabelAr: string;
    btcRegimeLabelEn: string;
  };
  q3FailureRisks: {
    headlineAr: string;
    headlineEn: string;
    invalidationPrice: number;
    invalidationDistPct: number;
    riskLevel: RiskLevel;
    risksAr: string[];
    risksEn: string[];
  };
  q4BetterAlternative: {
    hasBetter: boolean;
    betterSymbol?: string;
    betterScore?: number;
    betterReliability?: number;
    currentRank: number;
    totalCandidates: number;
    headlineAr: string;
    headlineEn: string;
    comparisonPointsAr: string[];
    comparisonPointsEn: string[];
  };
  q5LearnedFromPast: {
    strategyKey: string;
    strategySampleCount: number;
    strategyWinRatePct: number;
    headlineAr: string;
    headlineEn: string;
    lessonsAr: string[];
    lessonsEn: string[];
    adaptiveAdjustmentAr: string;
    adaptiveAdjustmentEn: string;
  };
}

export type QuantStrategyArchetypeId =
  | 'pre_explosion_squeeze'
  | 'instant_ignition'
  | 'smart_pullback'
  | 'momentum_breakout';

export interface QuantEntryPlan {
  optimalEntry: number;
  entryZoneLow: number;
  entryZoneHigh: number;
  invalidation: number;
  tp1: number;
  tp2: number;
  tp3: number;
  tp1Pct: number;
  tp2Pct: number;
  tp3Pct: number;
  riskPct: number;
  riskRewardRatio: number;
  distanceToEntryPct: number;
}

export interface QuantStrategyPlaybook {
  id: QuantStrategyArchetypeId;
  nameAr: string;
  nameEn: string;
  taglineAr: string;
  taglineEn: string;
  whyItWorksAr: string;
  whyItWorksEn: string;
  idealTimeframe: Timeframe;
  entryRuleAr: string;
  entryRuleEn: string;
  avoidRuleAr: string;
  avoidRuleEn: string;
  matchingCount: number;
  winRatePct: number;
  profitFactor: number;
  expectancyPct: number;
  resolvedCount: number;
}

export interface EarlyOpportunityCandidate {
  symbol: string;
  baseAsset: string;
  price: number;
  priceChangePercent: number;
  timeframe: Timeframe;
  earlyScore: number;
  preExplosionScore: number;
  totalScore: number;
  reliabilityScore: number;
  alignedStrategiesCount: number;
  totalStrategies: number;
  compressionPct: number;
  distanceToBreakoutPct: number;
  takerBuyPct: number;
  volumeRatio20: number;
  quoteVolume: number;
  strategyArchetype: QuantStrategyArchetypeId;
  strategyNameAr: string;
  strategyNameEn: string;
  stageAr: string;
  stageEn: string;
  estimatedSecondsRemaining: number;
  triggerDeadlineMs: number;
  candleCloseAtMs: number;
  readinessPct: number;
  remainingWindowAr: string;
  remainingWindowEn: string;
  triggerReasonAr: string;
  triggerReasonEn: string;
  convincingProofAr: string[];
  convincingProofEn: string[];
  verdictAction: QuantFiveQuestionsAnswer['verdictAction'];
  entryPlan: QuantEntryPlan;
  fiveQuestions: QuantFiveQuestionsAnswer;
}

export interface StrategyLabMetricSnapshot {
  signalCount: number;
  winRateAfterFeesPct: number;
  netProfitPct: number;
  profitFactor: number;
  expectancyPct: number;
  maxDrawdownPct: number;
  inSampleWinRatePct: number;
  outOfSampleWinRatePct: number;
}

export interface StrategyLabExperiment {
  id: string;
  createdAt: number;
  symbol: string;
  timeframe: Timeframe;
  strategy: BacktestStrategyId;
  hypothesisName: string;
  lookbackBars: number;
  baselineMinScore: number;
  candidateMinScore: number;
  candidateHoldingBars: number;
  candidateSlPct?: number;
  candidateTpPct?: number;
  baselineSummary: StrategyLabMetricSnapshot;
  candidateSummary: StrategyLabMetricSnapshot;
  winRateDeltaPct: number;
  profitFactorDelta: number;
  expectancyDeltaPct: number;
  maxDrawdownDeltaPct: number;
  approvedForDeploy: boolean;
  gateReasonAr: string;
  gateReasonEn: string;
}

export type AdaptiveParamKey =
  | 'accumulation'
  | 'squeeze'
  | 'orderFlow'
  | 'structure'
  | 'momentum'
  | 'mtf'
  | 'liquidity'
  | 'minEntryScore';

export interface AdaptivePolicyAdjustment {
  id: string;
  paramKey: AdaptiveParamKey;
  labelAr: string;
  labelEn: string;
  baselineValue: number;
  recommendedValue: number;
  appliedValue: number;
  delta: number;
  minBound: number;
  maxBound: number;
  evidenceCount: number;
  reasonAr: string;
  reasonEn: string;
  status: 'recommended' | 'applied' | 'locked_insufficient_data';
}

export interface AdaptiveLessonItem {
  id: string;
  severity: 'positive' | 'caution' | 'guard';
  titleAr: string;
  titleEn: string;
  detailAr: string;
  detailEn: string;
  sampleCount: number;
}

export interface AdaptiveAuditEntry {
  id: string;
  timestamp: number;
  action: 'evaluate' | 'apply' | 'reset';
  summaryAr: string;
  summaryEn: string;
  actor: string;
}

export interface AdaptiveIntelligenceState {
  version: number;
  lastEvaluatedAt: number;
  lastAppliedAt: number | null;
  mode: 'bounded_supervised' | 'baseline_locked';
  adjustments: AdaptivePolicyAdjustment[];
  learnedLessons: AdaptiveLessonItem[];
  auditTrail: AdaptiveAuditEntry[];
}

export interface QuantIntelligencePersistedState {
  experiments: StrategyLabExperiment[];
  adaptiveState: AdaptiveIntelligenceState;
}


