import { describe, expect, it } from 'vitest';
import {
  createDefaultSettings,
  normalizeScannerSettings,
} from '../src/engine/defaultSettings.ts';
import {
  DEFAULT_PAPER_CONFIG,
  normalizePaperPortfolioState,
} from '../src/engine/paperTrading.ts';
import type { PaperPortfolioState, ScannerSettings } from '../src/engine/types.ts';

describe('State Hydration & Normalization', () => {
  it('fills missing nested ScannerSettings objects such as timeframes.earlyDetection', () => {
    const legacyCached = {
      pairLimit: 80,
      language: 'en',
      telegram: {
        enabled: true,
        chatId: '12345',
      },
    } as unknown as Partial<ScannerSettings>;

    const normalized = normalizeScannerSettings(legacyCached);
    expect(normalized.pairLimit).toBe(80);
    expect(normalized.language).toBe('en');
    expect(normalized.timeframes.earlyDetection).toBe('1h');
    expect(normalized.timeframes.scalping).toBe('5m');
    expect(normalized.enabledStrategies.earlyDetection).toBe(true);
    expect(normalized.explosionConfig.bbPeriod).toBe(20);
    expect(normalized.preExplosionWeights?.accumulation).toBe(20);
    expect(normalized.telegram.enabled).toBe(true);
    expect(normalized.telegram.chatId).toBe('12345');
    expect(normalized.telegram.format?.messageLanguage).toBe('ar');
    expect(normalized.telegram.enabledStrategies.preBreakout).toBe(true);
  });

  it('preserves sibling nested fields when merging a partial settings patch onto current settings', () => {
    const current = createDefaultSettings();
    current.timeframes.scalping = '15m';
    current.telegram.chatId = '999';

    const updated = normalizeScannerSettings(
      {
        timeframes: {
          ...current.timeframes,
          earlyDetection: '4h',
        },
      },
      current
    );

    expect(updated.timeframes.earlyDetection).toBe('4h');
    expect(updated.timeframes.scalping).toBe('15m');
    expect(updated.telegram.chatId).toBe('999');
  });

  it('fills missing PaperPortfolioState config keys such as minEntryScore', () => {
    const partialPortfolio = {
      cashBalanceUsd: 500,
      config: {
        autoTradingEnabled: true,
      },
    } as unknown as Partial<PaperPortfolioState>;

    const normalized = normalizePaperPortfolioState(partialPortfolio);
    expect(normalized.cashBalanceUsd).toBe(500);
    expect(normalized.config.autoTradingEnabled).toBe(true);
    expect(normalized.config.minEntryScore).toBe(DEFAULT_PAPER_CONFIG.minEntryScore);
    expect(Array.isArray(normalized.positions)).toBe(true);
    expect(normalized.equityHistory.length).toBeGreaterThan(0);
    expect(Array.isArray(normalized.rotationLogs)).toBe(true);
  });
});
