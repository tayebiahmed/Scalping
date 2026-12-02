import type {
  ScannerSettings,
  StrategyId,
  TelegramMessageFormatSettings,
} from './types.ts';

export const DEFAULT_EXCLUDED_ASSETS = [
  'USDT',
  'USDC',
  'FDUSD',
  'TUSD',
  'BUSD',
  'DAI',
  'USDP',
  'USDE',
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
};

export const DEFAULT_TELEGRAM_FORMAT: TelegramMessageFormatSettings = {
  deliveryMode: 'photo_and_caption',
  messageLanguage: 'ar',
  cardTheme: 'obsidian_gold',
  includeEntryExitMatrix: true,
  includeIndicators: true,
  includeStrategyConfluence: true,
  includeRiskAndReasons: true,
  includeBinanceButton: true,
  customHeaderTag: '',
  customFooterNote: '',
};

export function createDefaultSettings(): ScannerSettings {
  return {
    pairLimit: 50,
    minQuoteVolume: 1_500_000,
    refreshRateSec: 120,
    language: 'ar',
    theme: 'dark',
    excludedAssets: [...DEFAULT_EXCLUDED_ASSETS],
    minScoreFilter: 0,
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
      minScore: 75,
      cooldownMinutes: 60,
      maxAlertsPerHour: 15,
      highReliabilityOnly: true,
      alertOnNewStrong: true,
      alertOnStateChange: true,
      alertOnFailure: true,
      enabledStrategies: { ...DEFAULT_ENABLED_STRATEGIES },
      format: { ...DEFAULT_TELEGRAM_FORMAT },
    },
  };
}
