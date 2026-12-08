import type { Timeframe } from './types.ts';

export type PlatformRole = 'admin' | 'member' | 'demo';

export type AccountStatus = 'pending' | 'active' | 'suspended' | 'expired';

export interface MemberGroup {
  id: string;
  name: string;
  description: string;
  settings: {
    badgeColor: string;
    maxSignalsVisible: number;
    allowedTimeframes: Timeframe[];
  };
  createdAt: number;
  updatedAt: number;
}

export interface PlatformUser {
  id: string;
  displayName: string;
  username: string;
  email: string;
  role: PlatformRole;
  status: AccountStatus;
  groupId: string | null;
  startsAt: number | null;
  expiresAt: number | null;
  lastLoginAt: number | null;
  adminNotes: string;
  createdAt: number;
  updatedAt: number;
}

export interface StoredPlatformUser extends PlatformUser {
  passwordHash: string;
}

export interface SessionRecord {
  id: string;
  userId: string;
  sessionHash: string;
  role: PlatformRole;
  expiresAt: number;
  createdAt: number;
}

export interface PlatformMarket {
  id: string;
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  binanceStatus: 'TRADING' | 'HALT' | 'UNKNOWN';
  isEnabled: boolean;
  isVisibleToMembers: boolean;
  displayOrder: number;
  allowedTimeframes: Timeframe[];
  categoryTags: string[];
  internalNotes: string;
  groupIds: string[];
  lastPrice: number | null;
  priceChangePercent: number | null;
  quoteVolume: number | null;
  lastUpdatedAt: number | null;
  sourceStatus: 'live' | 'cached' | 'manual';
  createdAt: number;
  updatedAt: number;
}

export type UnifiedStrategyLifecycleStatus = 'ACTIVE' | 'PAUSED' | 'TESTING' | 'DISABLED';

export interface StrategyVersionEntry {
  version: string;
  updatedAt: number;
  updatedBy: string;
  note: string;
  status: UnifiedStrategyLifecycleStatus;
  configSnapshot: Record<string, unknown>;
}

export interface PlatformStrategy {
  id: string;
  strategyKey: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  isEnabled: boolean;
  status?: UnifiedStrategyLifecycleStatus;
  version: string;
  versionHistory?: StrategyVersionEntry[];
  config: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
}

export type SignalLifecycleStatus =
  | 'detected'
  | 'review'
  | 'published'
  | 'active'
  | 'weakened'
  | 'expired'
  | 'invalidated'
  | 'archived';

export interface SignalSnapshot {
  schemaVersion: 1;
  rsi?: number;
  macdHistogram?: number;
  macdLine?: number;
  volumeRatio20?: number;
  takerBuyPct?: number;
  bbWidthPercentile?: number;
  entryPrice?: number;
  stopLoss?: number;
  tp1?: number;
  tp2?: number;
  tp3?: number;
  riskRewardRatio?: number;
  riskLevel?: string;
  reliabilityScore?: number;
  preExplosionScore?: number;
  preExplosionStage?: string;
  marketRegime?: string;
  reasonsAr?: string[];
  reasonsEn?: string[];
  warningsAr?: string[];
  warningsEn?: string[];
  binanceUrl?: string;
  quoteVolume?: number;
  priceChangePercent?: number;
  sparkline?: number[];
  telegramAlertType?: string;
  telegramAlertTypeAr?: string;
  telegramStatus?: string;
  telegramStatusAr?: string;
  indicatorsSummary?: string;
  reason?: string;
  reasonAr?: string;
  riskFactors?: string;
  riskFactorsAr?: string;
  reliabilityLabel?: string;
  strategySummary?: string;
  entryProximity?: string;
  tradesSurgeRatio?: number;
  spreadPct?: number | null;
  alignedStrategiesCount?: number;
  totalStrategies?: number;
  closedCandlePrice?: number;
  ladderLabelAr?: string;
  ladderLabelEn?: string;
  telegramDeliveryConfirmed?: boolean;
  telegramDeliveredAt?: number;
  candles?: Array<{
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
  }>;
  strategyVotes?: Array<{
    id: string;
    labelAr: string;
    labelEn: string;
    score: number;
    aligned: boolean;
  }>;
}

export interface PlatformSignal {
  id: string;
  dedupKey: string;
  symbol: string;
  baseAsset: string;
  strategyId: string;
  timeframe: Timeframe;
  detectedAt: number;
  publishedAt: number | null;
  entryPrice: number | null;
  currentPrice: number | null;
  score: number;
  status: SignalLifecycleStatus;
  source: 'scanner' | 'telegram' | 'manual' | 'demo';
  snapshot: SignalSnapshot;
  isDemo: boolean;
  visibility: {
    visibleGroupIds: string[];
    showFullDetails: boolean;
    customTitle?: string;
    adminNote?: string;
  };
  createdAt: number;
  updatedAt: number;
}

export interface SignalEventRecord {
  id: string;
  signalId: string;
  eventType:
    | 'detected'
    | 'published'
    | 'status_changed'
    | 'hidden'
    | 'archived'
    | 'edited'
    | 'outcome_updated';
  previousStatus: SignalLifecycleStatus | null;
  newStatus: SignalLifecycleStatus;
  eventData: Record<string, unknown>;
  actorUserId: string | null;
  createdAt: number;
}

export type MarketRegimeTag =
  | 'uptrend'
  | 'downtrend'
  | 'sideways'
  | 'high_volatility'
  | 'low_volatility'
  | 'unknown';

export interface SignalOutcomeRecord {
  id: string;
  signalId: string;
  symbol: string;
  strategyId: string;
  timeframe: Timeframe;
  isDemo: boolean;
  evaluationStatus: 'pending' | 'evaluating' | 'completed' | 'insufficient_data';
  evaluatedAt: number | null;
  referencePrice: number | null;
  stopLossPrice: number | null;
  tp1Price: number | null;
  tp2Price: number | null;
  tp3Price: number | null;
  maxFavorableMovePct: number | null;
  maxAdverseMovePct: number | null;
  finalReturnPct: number | null;
  success: boolean | null;
  milestoneHit: 'tp3' | 'tp2' | 'tp1' | 'sl' | 'expired' | null;
  durationSeconds: number | null;
  marketRegime: MarketRegimeTag;
  feePctIncluded: number;
  slippagePctIncluded: number;
  metrics: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
}

export type MemberPageSectionId =
  | 'hero_header'
  | 'stats_bar'
  | 'early_opportunities'
  | 'breakout_signals'
  | 'filters_bar'
  | 'markets_strip'
  | 'signal_cards'
  | 'past_signals';

export type MemberPageCardFieldId =
  | 'price'
  | 'entry_zone'
  | 'targets_sl'
  | 'indicators_summary'
  | 'rsi'
  | 'macd'
  | 'volume'
  | 'signal_status'
  | 'last_update'
  | 'binance_link'
  | 'sparkline'
  | 'strategy_name'
  | 'score';

export interface MemberPageSectionConfig {
  id: MemberPageSectionId;
  visible: boolean;
  order: number;
  mobileVisible: boolean;
  labelAr: string;
  labelEn: string;
}

export interface MemberPageCardFieldConfig {
  id: MemberPageCardFieldId;
  visible: boolean;
  order: number;
  mobileVisible: boolean;
}

export interface MemberPageConfig {
  schemaVersion: number;
  general: {
    platformNameAr: string;
    platformNameEn: string;
    logoText: string;
    shortDescriptionAr: string;
    shortDescriptionEn: string;
    accentColor: '#F0B90B' | '#10B981' | '#3B82F6' | '#06B6D4';
    density: 'comfortable' | 'compact';
  };
  sections: MemberPageSectionConfig[];
  elements: {
    showHeaderLogo: boolean;
    showStatsBar: boolean;
    showActiveSignalsCount: boolean;
    showEarlyDetection: boolean;
    showBreakoutSignals: boolean;
    showStrategyFilters: boolean;
    showTimeframeFilters: boolean;
    showCoinsList: boolean;
    showSignalCards: boolean;
    showMiniCharts: boolean;
    showIndicatorDetails: boolean;
    showRsi: boolean;
    showMacd: boolean;
    showVolume: boolean;
    showSignalPrice: boolean;
    showEntryZone: boolean;
    showTargetsAndSl: boolean;
    showSignalStatus: boolean;
    showLastUpdate: boolean;
    showBinanceLink: boolean;
    showPastSignals: boolean;
  };
  cards: {
    fields: MemberPageCardFieldConfig[];
    template: 'institutional' | 'compact' | 'detailed';
    perPage: number;
    defaultSort: 'score_desc' | 'newest' | 'symbol_asc';
    detailMode: 'compact' | 'expanded';
  };
  filters: {
    enableStrategyFilter: boolean;
    enableTimeframeFilter: boolean;
    enableStatusFilter: boolean;
    enableSearch: boolean;
    hideEmptyOptions: boolean;
    defaultSort: 'score_desc' | 'newest' | 'symbol_asc';
    maxResults: number;
  };
}

export interface MemberPageConfigVersion {
  versionId: string;
  savedAt: number;
  savedBy: string;
  note: string;
  config: MemberPageConfig;
}

export interface MemberPageConfigRecord {
  id: string;
  schemaVersion: number;
  draftConfig: MemberPageConfig;
  publishedConfig: MemberPageConfig;
  versions: MemberPageConfigVersion[];
  updatedAt: number;
  updatedBy: string;
}

export interface AuditLogEntry {
  id: string;
  actorUserId: string | null;
  actorUsername: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  details: Record<string, unknown>;
  ipHash: string;
  createdAt: number;
}

export interface DemoConfig {
  enabled: boolean;
  demoUsername: string;
  demoDisplayName: string;
  bannerTextAr: string;
  bannerTextEn: string;
  allowLivePriceOverlay: boolean;
  lastResetAt: number;
}

export interface PlatformSettings {
  authMode: 'private_admin_managed';
  publishMode: 'auto_qualified' | 'manual_review';
  autoPublishMinScore: number;
  streamRefreshRateMs: number;
  dedupWindowMinutes: number;
  successDefinition: {
    minFavorablePct: number;
    requireTp1BeforeSl: boolean;
    maxEvaluationHours: number;
    defaultFeePct: number;
    defaultSlippagePct: number;
  };
  minSampleSizeForComparison: number;
}

export interface PlatformBacktestRun {
  id: string;
  symbol: string;
  strategyId: string;
  timeframe: Timeframe;
  lookbackBars: number;
  feePct: number;
  slippagePct: number;
  strategyVersion: string;
  note: string;
  createdBy: string;
  createdAt: number;
  summary: {
    signalCount: number;
    winRateAfterFeesPct: number;
    netProfitPct: number;
    profitFactor: number;
    expectancyPct: number;
    maxDrawdownPct: number;
    outOfSampleWinRatePct: number | null;
  };
}

export interface StrategyRecommendation {
  id: string;
  strategyId: string;
  severity: 'info' | 'warn';
  titleAr: string;
  titleEn: string;
  summaryAr: string;
  summaryEn: string;
  sampleSize: number;
  requiresAdminApproval: true;
  status: 'pending' | 'approved' | 'dismissed';
  reviewedBy?: string;
  reviewedAt?: number;
}

export interface MemberSignalDTO {
  id: string;
  symbol: string;
  baseAsset: string;
  strategyId: string;
  strategyLabelAr: string;
  strategyLabelEn: string;
  timeframe: Timeframe;
  detectedAt: number;
  publishedAt: number | null;
  updatedAt: number;
  status: SignalLifecycleStatus;
  score: number;
  entryPrice: number | null;
  currentPrice: number | null;
  priceChangePercent: number | null;
  isDemo: boolean;
  customTitle?: string;
  showFullDetails: boolean;
  binanceUrl: string;
  snapshot: SignalSnapshot;
  outcomeSummary?: {
    evaluationStatus: SignalOutcomeRecord['evaluationStatus'];
    milestoneHit: SignalOutcomeRecord['milestoneHit'];
    maxFavorableMovePct: number | null;
    finalReturnPct: number | null;
    success: boolean | null;
  };
}

export interface MemberMarketDTO {
  id: string;
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  displayOrder: number;
  allowedTimeframes: Timeframe[];
  categoryTags: string[];
  lastPrice: number | null;
  priceChangePercent: number | null;
  quoteVolume: number | null;
  lastUpdatedAt: number | null;
}

export interface StrategyIntelligenceRow {
  strategyId: string;
  nameAr: string;
  nameEn: string;
  version: string;
  isEnabled: boolean;
  discoveredCount: number;
  publishedCount: number;
  completedCount: number;
  incompleteCount: number;
  insufficientDataCount: number;
  successCount: number;
  winRatePct: number | null;
  sampleSufficient: boolean;
  periodStart: number | null;
  periodEnd: number | null;
  avgFinalReturnPct: number | null;
  avgMaxFavorablePct: number | null;
  avgMaxAdversePct: number | null;
  avgDurationSeconds: number | null;
  byTimeframe: Array<{
    timeframe: Timeframe;
    total: number;
    completed: number;
    winRatePct: number | null;
    avgMfePct: number | null;
  }>;
  byRegime: Array<{
    regime: MarketRegimeTag;
    total: number;
    completed: number;
    winRatePct: number | null;
  }>;
  bySymbol: Array<{
    symbol: string;
    total: number;
    completed: number;
    winRatePct: number | null;
  }>;
}
