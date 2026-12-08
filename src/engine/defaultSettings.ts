import type {
  PreExplosionWeights,
  ProOperationsVisualConfig,
  ScannerSettings,
  StrategyId,
  TelegramMessageFormatSettings,
} from './types.ts';

export const DEFAULT_PRE_EXPLOSION_WEIGHTS: PreExplosionWeights = {
  accumulation: 20,
  squeeze: 15,
  orderFlow: 20,
  structure: 15,
  momentum: 10,
  mtf: 10,
  liquidity: 10,
};

export const DEFAULT_PRO_OPERATIONS_CONFIG: ProOperationsVisualConfig = {
  enabledAlertCategories: {
    high_priority_opportunity: true,
    early_activity: true,
    momentum_building: true,
    breakout_pending: true,
    strategy_conflict: true,
    signal_invalidated: true,
    telegram_success: true,
    telegram_failure: true,
    system_warning: true,
  },
  minAlertPriority: 'low',
  soundEnabled: true,
  popupsEnabled: true,
  quietHoursEnabled: false,
  quietHoursStart: 23,
  quietHoursEnd: 7,
  popupDurationMs: 7500,
  cardDensity: 'comfortable',
  layoutDensity: 'balanced',
  showLiveTicker: true,
  motionPreference: 'full',
  visibleCardMetrics: {
    volume: true,
    spread: true,
    btcContext: true,
    strategyVotes: true,
    levelsLadder: true,
    educationalNote: true,
  },
};

export const DEFAULT_EXCLUDED_ASSETS = [
  'USDT',
  'USDC',
  'FDUSD',
  'TUSD',
  'BUSD',
  'DAI',
  'USDP',
  'USDE',
  'XUSD',
  'USD1',
  'RWUSD',
  'RLUSD',
  'BFUSD',
  'USDD',
  'PYUSD',
  'USDJ',
  'GUSD',
  'CUSD',
  'SUSD',
  'ZUSD',
  'EUSD',
  'USDR',
  'EUR',
  'EURI',
  'AEUR',
  'TRY',
  'BRL',
  'BIDR',
  'AUD',
  'GBP',
  'PAXG',
];

export const DEFAULT_ENABLED_STRATEGIES: Record<StrategyId, boolean> = {
  scalpingExplosion: true,
  earlyDetection: true,
  explosion: true,
  preBreakout: true,
  momentum: true,
  scalping: true,
  breakout: true,
  mtf: true,
  trendPullbackScalper: false,
};

export const DEFAULT_TELEGRAM_FORMAT: TelegramMessageFormatSettings = {
  deliveryMode: 'photo_and_caption',
  messageLanguage: 'ar',
  cardTheme: 'obsidian_gold',
  templateStyle: 'detailed',
  includeEntryExitMatrix: true,
  includeWatchZone: true,
  includeRiskRewardRatio: true,
  includeOutcomeReplies: true,
  tpDisplayMode: 'all_3',
  includeIndicators: true,
  includeStrategyConfluence: true,
  includeRiskAndReasons: true,
  includeBinanceButton: true,
  customHeaderTag: '',
  customFooterNote: '',
};

export function createDefaultSettings(): ScannerSettings {
  return {
    pairLimit: 150,
    minQuoteVolume: 500_000,
    refreshRateSec: 90,
    language: 'ar',
    theme: 'dark',
    excludedAssets: [...DEFAULT_EXCLUDED_ASSETS],
    minScoreFilter: 0,
    primaryTimeframe: '1h',
    earlyOpportunityPriority: true,
    btcGuardEnabled: true,
    enableUnusualVolumeTelegram: true,
    preExplosionWeights: { ...DEFAULT_PRE_EXPLOSION_WEIGHTS },
    proOperationsConfig: {
      ...DEFAULT_PRO_OPERATIONS_CONFIG,
      enabledAlertCategories: { ...DEFAULT_PRO_OPERATIONS_CONFIG.enabledAlertCategories },
      visibleCardMetrics: { ...DEFAULT_PRO_OPERATIONS_CONFIG.visibleCardMetrics },
    },
    enabledStrategies: { ...DEFAULT_ENABLED_STRATEGIES },
    timeframes: {
      earlyDetection: '1h',
      earlyConfirm: '4h',
      explosion: '1h',
      preBreakout: '4h',
      momentum: '1h',
      scalping: '5m',
      breakout: '1h',
      mtfPrimary: '1h',
      mtfConfirm: '4h',
    },
    explosionConfig: {
      timeframe: '1h',
      rsiThreshold: 20,
      bbPeriod: 20,
      bbStdDev: 2,
      stochPeriod: 14,
      relVolThreshold: 1.5,
    },
    telegram: {
      enabled: false,
      chatId: '',
      recipients: [],
      minScore: 70,
      cooldownMinutes: 30,
      maxAlertsPerHour: 25,
      highReliabilityOnly: true,
      preBreakoutOnlyMode: false,
      alertOnPreBreakout: true,
      alertOnNewStrong: true,
      alertOnStateChange: true,
      alertOnFailure: false,
      enabledStrategies: { ...DEFAULT_ENABLED_STRATEGIES },
      format: { ...DEFAULT_TELEGRAM_FORMAT },
    },
  };
}

export function normalizeScannerSettings(
  raw?: Partial<ScannerSettings> | null,
  base: ScannerSettings = createDefaultSettings()
): ScannerSettings {
  if (!raw || typeof raw !== 'object') {
    return base;
  }
  const rawTg = raw.telegram;
  const rawPro = raw.proOperationsConfig;
  return {
    ...base,
    ...raw,
    excludedAssets: Array.isArray(raw.excludedAssets)
      ? raw.excludedAssets
      : [...base.excludedAssets],
    btcGuardEnabled: raw.btcGuardEnabled ?? base.btcGuardEnabled,
    enableUnusualVolumeTelegram:
      typeof raw.enableUnusualVolumeTelegram === 'boolean'
        ? raw.enableUnusualVolumeTelegram
        : base.enableUnusualVolumeTelegram,
    preExplosionWeights: {
      ...DEFAULT_PRE_EXPLOSION_WEIGHTS,
      ...(base.preExplosionWeights || {}),
      ...(raw.preExplosionWeights || {}),
    },
    proOperationsConfig: {
      ...DEFAULT_PRO_OPERATIONS_CONFIG,
      ...(base.proOperationsConfig || {}),
      ...(rawPro || {}),
      enabledAlertCategories: {
        ...DEFAULT_PRO_OPERATIONS_CONFIG.enabledAlertCategories,
        ...(base.proOperationsConfig?.enabledAlertCategories || {}),
        ...(rawPro?.enabledAlertCategories || {}),
      },
      visibleCardMetrics: {
        ...DEFAULT_PRO_OPERATIONS_CONFIG.visibleCardMetrics,
        ...(base.proOperationsConfig?.visibleCardMetrics || {}),
        ...(rawPro?.visibleCardMetrics || {}),
      },
    },
    enabledStrategies: {
      ...DEFAULT_ENABLED_STRATEGIES,
      ...(base.enabledStrategies || {}),
      ...(raw.enabledStrategies || {}),
    },
    timeframes: {
      ...base.timeframes,
      ...(raw.timeframes || {}),
    },
    explosionConfig: {
      ...base.explosionConfig,
      ...(raw.explosionConfig || {}),
    },
    telegram: {
      ...base.telegram,
      ...(rawTg || {}),
      recipients: Array.isArray(rawTg?.recipients)
        ? rawTg.recipients
        : base.telegram.recipients,
      highReliabilityOnly:
        rawTg?.highReliabilityOnly ?? base.telegram.highReliabilityOnly,
      preBreakoutOnlyMode:
        rawTg?.preBreakoutOnlyMode ?? base.telegram.preBreakoutOnlyMode,
      alertOnPreBreakout:
        rawTg?.alertOnPreBreakout ?? base.telegram.alertOnPreBreakout,
      enabledStrategies: {
        ...DEFAULT_ENABLED_STRATEGIES,
        ...(base.telegram.enabledStrategies || {}),
        ...(rawTg?.enabledStrategies || {}),
      },
      format: {
        ...DEFAULT_TELEGRAM_FORMAT,
        ...(base.telegram.format || {}),
        ...(rawTg?.format || {}),
      },
    },
  };
}

