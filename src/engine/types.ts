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

export type StrategyId =
  | 'scalpingExplosion'
  | 'earlyDetection'
  | 'explosion'
  | 'preBreakout'
  | 'momentum'
  | 'scalping'
  | 'breakout'
  | 'mtf';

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

export interface UnifiedScanResult {
  symbol: string;
  baseAsset: string;
  rank: number;
  price: number;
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
}

export interface ExplosionConfig {
  timeframe: Timeframe;
  rsiThreshold: number;
  bbPeriod: number;
  bbStdDev: number;
  stochPeriod: number;
  relVolThreshold: number;
}

export interface ScannerSettings {
  pairLimit: number; // 30, 50, 80, 120, 200, or 0 for all
  minQuoteVolume: number;
  refreshRateSec: number;
  language: Language;
  theme: 'dark' | 'light';
  excludedAssets: string[];
  minScoreFilter: number;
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

export interface TelegramMessageFormatSettings {
  deliveryMode: TelegramDeliveryMode;
  messageLanguage: TelegramMessageLanguage;
  cardTheme: TelegramCardTheme;
  includeEntryExitMatrix: boolean;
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
  minScore: number;
  cooldownMinutes: number;
  maxAlertsPerHour: number;
  highReliabilityOnly?: boolean;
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

export interface BacktestConfig {
  symbol: string;
  strategy: Exclude<StrategyId, 'mtf'>;
  timeframe: Timeframe;
  lookbackBars: number;
  holdingBars: number;
  feePct: number;
  slippagePct: number;
  minScore: number;
}

export interface BacktestSignalTrade {
  index: number;
  time: number;
  entryPrice: number;
  exitPrice: number;
  maxFavorablePct: number;
  maxAdversePct: number;
  netReturnPct: number;
  score: number;
  classification: string;
  conditionMet: boolean;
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
  scannedPairsCount: number;
  rateLimitUsedWeight: number | null;
  lastApiError: string | null;
  schedulerRunning: boolean;
  schedulerPaused: boolean;
  nextScheduledScanAt: number | null;
  telegramTokenConfigured: boolean;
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
}
