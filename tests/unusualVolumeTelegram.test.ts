import fs from 'fs';
import os from 'os';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AlertsAndTelegramView,
  UnusualVolumeTelegramToggle,
} from '../src/components/AlertsAndTelegramView.tsx';
import { createDefaultSettings } from '../src/engine/defaultSettings.ts';
import type { ScannerSettings, UnifiedScanResult } from '../src/engine/types.ts';
import { binanceService } from '../server/binanceService.ts';
import { scannerRunner } from '../server/scannerRunner.ts';
import { StateStorage, storage } from '../server/storage.ts';
import { telegramService, type TelegramAlertPayload } from '../server/telegramService.ts';

function buildMockScanResult(
  symbol: string,
  overrides: {
    unusualVolume?: boolean;
    volumeRatio20?: number;
    volumeRatio50?: number;
    earlyClass?: UnifiedScanResult['earlyDetection']['classification'];
    earlyScore?: number;
    totalScore?: number;
    reliabilityScore?: number;
    mtfAligned?: boolean;
    riskLevel?: 'low' | 'medium' | 'high';
  } = {}
): UnifiedScanResult {
  const price = 125.5;
  const vol20 = overrides.volumeRatio20 ?? (overrides.unusualVolume ? 2.45 : 1.1);
  const vol50 = overrides.volumeRatio50 ?? (overrides.unusualVolume ? 1.85 : 1.05);
  const earlyClass = overrides.earlyClass ?? 'Early Watch';
  const earlyScore = overrides.earlyScore ?? 60;
  const totalScore = overrides.totalScore ?? 78;
  const reliabilityScore = overrides.reliabilityScore ?? 82;
  const mtfAligned = overrides.mtfAligned ?? true;
  const riskLevel = overrides.riskLevel ?? 'low';

  return {
    symbol,
    baseAsset: symbol.replace(/USDT$/, ''),
    rank: 1,
    price,
    priceChangePercent: 4.25,
    quoteVolume: 42_000_000,
    volume24h: 335_000,
    binanceUrl: `https://www.binance.com/en/trade/${symbol.replace(/USDT$/, '')}_USDT?type=spot`,
    updatedAt: Date.now(),
    sparkline: [120, 121, 122, 124, 125.5],
    unusualVolume: Boolean(overrides.unusualVolume),
    primaryIndicators: {
      rsi: 61.5,
      prevRsi: 57,
      stochRsi: 68,
      bollinger: {
        mid: 123,
        upper: 127,
        lower: 119,
        width: 0.065,
        avgWidth: 0.08,
        widthPercentile: 22,
      },
      macd: {
        line: 0.8,
        signal: 0.5,
        histogram: 0.3,
        prevLine: 0.6,
        prevSignal: 0.45,
        prevHistogram: 0.15,
        improving: true,
      },
      ema9: 124.8,
      ema21: 123.5,
      ema50: 121.2,
      ema200: 118.0,
      ema9SlopePct: 0.45,
      ema21SlopePct: 0.25,
      vwap: 124.2,
      atr: 1.8,
      atrPct: 1.43,
      volumeRatio20: vol20,
      volumeRatio50: vol50,
      volumeAccumulating: true,
      support: 121.5,
      resistance: 126.0,
      priorHigh: 125.8,
      nearSupport: false,
      nearResistance: true,
      bullCandle: true,
      hammer: false,
      engulfing: false,
      upperWickRatio: 0.12,
      convergingStructure: true,
      lastClose: 125.5,
      lastHigh: 125.9,
      lastLow: 124.0,
      lastOpen: 124.1,
      prevClose: 124.1,
      lastCloseTime: Date.now(),
    },
    scalpingExplosion: {
      timeframe: '5m',
      score: 76,
      phase: 'consolidating',
      phaseAr: 'تجميع',
      phaseEn: 'Consolidating',
      volumeSurgeRatio: vol20,
      priceExpansionPct: 1.4,
      vwapDistancePct: 0.4,
      impulseAtrMultiple: 0.8,
      rsi: 61.5,
      macdHistogram: 0.2,
      brokeMicroResistance: false,
      brokeUpperBand: false,
      reasonsAr: ['تراكم'],
      reasonsEn: ['Accumulation'],
      negativeFactorsAr: [],
      negativeFactorsEn: [],
      metConditions: [],
      unmetConditions: [],
    },
    ignition: {
      stage: 'pre_ignition',
      stageAr: 'قبل الشرارة',
      stageEn: 'Pre-Ignition',
      score: 74,
      alignedStrategiesCount: 4,
      totalStrategies: 8,
      takerBuyPct: 62,
      prevTakerBuyPct: 55,
      tradesSurgeRatio: 1.8,
      spreadPct: 0.04,
      orderbookBuyPct: 59,
      bestBid: 125.48,
      bestAsk: 125.52,
      bbCompressionPct: 22,
      distanceToEntryPct: 0.2,
      entryProximityAr: 'جاهز',
      entryProximityEn: 'Ready',
      ladderPhase: 'in_entry_zone',
      ladderLabelAr: 'مراقبة',
      ladderLabelEn: 'Watch',
      ladderProgressPct: 20,
      reasonsAr: ['تدفق سيولة'],
      reasonsEn: ['Order-flow alignment'],
      warningsAr: [],
      warningsEn: [],
      strategyVotes: [],
    },
    earlyDetection: {
      score: earlyScore,
      classification: earlyClass,
      classificationAr: earlyClass,
      timeframe: '1h',
      confirmTimeframe: '4h',
      mtfAligned,
      mtfConflictDetailAr: null,
      mtfConflictDetailEn: null,
      resistanceLevel: 126,
      volumeRatio: vol20,
      volumeRatio50: vol50,
      bbWidthPercentile: 22,
      rsi: 61.5,
      macdHistogram: 0.3,
      atr: 1.8,
      atrPct: 1.43,
      confirmationStatus: earlyClass === 'Breakout Confirmed' ? 'confirmed' : 'pending',
      confirmationStatusAr: earlyClass,
      reasonsAr: ['اختراق مقاومة مع حجم'],
      reasonsEn: ['Resistance break with volume'],
      negativeFactorsAr: [],
      negativeFactorsEn: [],
      metConditions: [],
      unmetConditions: [],
    },
    explosion: {
      strategy: 'explosion',
      score: 55,
      timeframe: '1h',
      phase: 'neutral',
      phaseAr: 'محايد',
      phaseEn: 'Neutral',
      metConditions: [],
      unmetConditions: [],
      reasonsAr: [],
      reasonsEn: [],
      negativeFactorsAr: [],
      negativeFactorsEn: [],
    },
    preBreakout: {
      strategy: 'preBreakout',
      score: 62,
      timeframe: '4h',
      phase: 'compression_momentum',
      phaseAr: 'انضغاط',
      phaseEn: 'Compression',
      metConditions: [],
      unmetConditions: [],
      reasonsAr: [],
      reasonsEn: [],
      negativeFactorsAr: [],
      negativeFactorsEn: [],
    },
    momentum: {
      strategy: 'momentum',
      score: 64,
      timeframe: '1h',
      phase: 'rising',
      phaseAr: 'زخم',
      phaseEn: 'Rising',
      metConditions: [],
      unmetConditions: [],
      reasonsAr: ['زخم إيجابي'],
      reasonsEn: ['Positive momentum'],
      negativeFactorsAr: [],
      negativeFactorsEn: [],
    },
    scalping: {
      strategy: 'scalping',
      score: 64,
      timeframe: '5m',
      phase: 'active',
      phaseAr: 'نشط',
      phaseEn: 'Active',
      metConditions: [],
      unmetConditions: [],
      reasonsAr: [],
      reasonsEn: [],
      negativeFactorsAr: [],
      negativeFactorsEn: [],
    },
    breakout: {
      strategy: 'breakout',
      score: 62,
      timeframe: '1h',
      phase: 'near_resistance',
      phaseAr: 'قرب مقاومة',
      phaseEn: 'Near resistance',
      metConditions: [],
      unmetConditions: [],
      reasonsAr: [],
      reasonsEn: [],
      negativeFactorsAr: [],
      negativeFactorsEn: [],
    },
    mtf: {
      score: mtfAligned ? 80 : 45,
      primaryTimeframe: '1h',
      confirmTimeframe: '4h',
      aligned: mtfAligned,
      conflictSummaryAr: '',
      conflictSummaryEn: '',
      rows: [],
    },
    totalScore,
    grade: 'strong_watch',
    gradeAr: 'مراقبة قوية',
    gradeEn: 'Strong Watch',
    reliabilityScore,
    reliabilityTier: 'strong_verified',
    reliabilityLabelAr: 'موثوق',
    reliabilityLabelEn: 'Verified',
    riskLevel,
    riskLevelAr: 'منخفض',
    riskLevelEn: 'Low',
    scoreBreakdown: {
      baseStrategyComponent: 40,
      mtfComponent: 15,
      volumeMomentumComponent: 15,
      volatilityComponent: 10,
      penaltiesTotal: 0,
    },
    penalties: [],
    appearanceReasonsAr: ['حجم تداول مرتفع'],
    appearanceReasonsEn: ['Elevated volume'],
    negativeFactorsAr: [],
    negativeFactorsEn: [],
    referenceLevels: {
      closedCandlePrice: price,
      entryPrice: price,
      watchZoneLow: 124.8,
      watchZoneHigh: 125.9,
      stopLoss: 122.0,
      invalidationLevel: 121.5,
      tp1: 129.0,
      tp2: 132.0,
      tp3: 136.0,
      riskRewardRatio: 1.9,
      upperRef1: 129.0,
      upperRef2: 132.0,
      lowerRef1: 122.0,
    },
  };
}

describe('Unusual Volume Telegram Notifications setting, UI toggle & alert gating', () => {
  const dataFileExistedBefore = fs.existsSync(
    path.resolve(process.cwd(), 'data', 'scanner-state.json')
  );
  const originalSettings = storage.getSettings();
  const originalToken = storage.getCustomTelegramToken() ?? null;
  const originalTickerAt = binanceService.lastTickerUpdateAt;

  beforeEach(() => {
    vi.restoreAllMocks();
    storage.clearDedupMap();
    storage.clearAlertLogs();
    telegramService.clearLocalDedup();
    binanceService.lastTickerUpdateAt = Date.now();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    storage.updateSettings(originalSettings);
    storage.setCustomTelegramToken(originalToken);
    storage.clearDedupMap();
    storage.clearAlertLogs();
    telegramService.clearLocalDedup();
    binanceService.lastTickerUpdateAt = originalTickerAt;

    if (!dataFileExistedBefore) {
      const dataFile = path.resolve(process.cwd(), 'data', 'scanner-state.json');
      if (fs.existsSync(dataFile)) {
        fs.rmSync(dataFile, { force: true });
      }
    }
  });

  it('provides a safe default, persists updates across reloads, and migrates legacy saved settings', () => {
    const defaults = createDefaultSettings();
    expect(defaults.enableUnusualVolumeTelegram).toBe(true);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unusual-vol-tg-'));
    const dbPath = path.join(tmpDir, 'scanner-state.json');

    try {
      // Simulate legacy saved state missing enableUnusualVolumeTelegram
      fs.writeFileSync(
        dbPath,
        JSON.stringify({
          settings: {
            language: 'en',
            telegram: {
              enabled: true,
              chatId: '123456789',
            },
          },
        }),
        'utf-8'
      );

      const store = new StateStorage(dbPath);
      const migrated = store.getSettings();
      expect(migrated.enableUnusualVolumeTelegram).toBe(true);

      // Persist toggle off and reload from disk
      const updated = store.updateSettings({ enableUnusualVolumeTelegram: false });
      expect(updated.enableUnusualVolumeTelegram).toBe(false);

      const reloaded = new StateStorage(dbPath);
      expect(reloaded.getSettings().enableUnusualVolumeTelegram).toBe(false);

      // Unrelated telegram setting updates preserve enableUnusualVolumeTelegram
      const afterTgPatch = reloaded.updateSettings({
        telegram: {
          ...reloaded.getSettings().telegram,
          minScore: 75,
        },
      });
      expect(afterTgPatch.enableUnusualVolumeTelegram).toBe(false);

      // Reset restores default
      const afterReset = reloaded.resetSettings({ preserveTelegramConnection: true });
      expect(afterReset.enableUnusualVolumeTelegram).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('renders Unusual Volume Telegram Notifications toggle in AlertsAndTelegramView and persists changes immediately', () => {
    const baseSettings = createDefaultSettings();
    const noopAsync = async () => {};
    const noopReset = async () => baseSettings;

    // 1. Loaded enabled state
    const htmlEnabled = renderToStaticMarkup(
      React.createElement(AlertsAndTelegramView, {
        settings: { ...baseSettings, enableUnusualVolumeTelegram: true },
        diagnostics: null,
        alerts: [],
        signalHistory: [],
        lang: 'en',
        onUpdateSettings: noopAsync,
        onResetSettings: noopReset,
        onRefreshAlerts: noopAsync,
        onClearAlerts: noopAsync,
      })
    );
    expect(htmlEnabled).toContain('Unusual Volume Telegram Notifications');
    expect(htmlEnabled).toContain(
      'Receive a Telegram notification when the scanner detects unusual trading volume.'
    );
    expect(htmlEnabled).toMatch(
      /<input[^>]*id="toggle-unusual-volume-telegram"[^>]*checked=""/
    );

    // 2. Loaded disabled state
    const htmlDisabled = renderToStaticMarkup(
      React.createElement(AlertsAndTelegramView, {
        settings: { ...baseSettings, enableUnusualVolumeTelegram: false },
        diagnostics: null,
        alerts: [],
        signalHistory: [],
        lang: 'en',
        onUpdateSettings: noopAsync,
        onResetSettings: noopReset,
        onRefreshAlerts: noopAsync,
        onClearAlerts: noopAsync,
      })
    );
    const inputMatch = htmlDisabled.match(
      /<input[^>]*id="toggle-unusual-volume-telegram"[^>]*>/
    );
    expect(inputMatch?.[0]).toBeTruthy();
    expect(inputMatch?.[0]).not.toContain('checked=');

    // 3. Immediate update callback via toggle onChange
    const onUpdateSettings = vi.fn(async (_patch: Partial<ScannerSettings>) => {});
    const toggleEl = UnusualVolumeTelegramToggle({
      enabled: true,
      isAr: false,
      onChange: (checked) => {
        void onUpdateSettings({ enableUnusualVolumeTelegram: checked });
      },
    }) as React.ReactElement<{ children: React.ReactElement<{ children: React.ReactElement[] }> }>;

    const labelEl = toggleEl.props.children;
    const inputEl = labelEl.props.children[0] as React.ReactElement<{
      checked: boolean;
      onChange: (e: { target: { checked: boolean } }) => void;
    }>;

    expect(inputEl.props.checked).toBe(true);
    inputEl.props.onChange({ target: { checked: false } });
    expect(onUpdateSettings).toHaveBeenCalledWith({
      enableUnusualVolumeTelegram: false,
    });

    inputEl.props.onChange({ target: { checked: true } });
    expect(onUpdateSettings).toHaveBeenCalledWith({
      enableUnusualVolumeTelegram: true,
    });
  });

  it('sends Unusual Volume Telegram alerts when enabled and enforces cooldown/deduplication', async () => {
    storage.setCustomTelegramToken('123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ12345');
    const settings: ScannerSettings = {
      ...createDefaultSettings(),
      enableUnusualVolumeTelegram: true,
      telegram: {
        ...createDefaultSettings().telegram,
        enabled: true,
        chatId: '987654321',
        cooldownMinutes: 30,
        minScore: 70,
        highReliabilityOnly: false,
        alertOnNewStrong: false,
        alertOnStateChange: false,
        alertOnFailure: false,
        alertOnPreBreakout: false,
      },
    };
    storage.updateSettings(settings);

    const deliveredPayloads: TelegramAlertPayload[] = [];
    vi.spyOn(
      telegramService as unknown as {
        deliverToTargets: (
          token: string | undefined,
          targets: unknown[],
          payload: TelegramAlertPayload
        ) => Promise<{ ok: boolean; messageId: number; messageIdsByChat: Record<string, number> }>;
      },
      'deliverToTargets'
    ).mockImplementation(async (_token, _targets, payload) => {
      deliveredPayloads.push(payload);
      return {
        ok: true,
        messageId: deliveredPayloads.length,
        messageIdsByChat: { '987654321': deliveredPayloads.length },
      };
    });

    const scanResult = buildMockScanResult('SOLUSDT', {
      unusualVolume: true,
      volumeRatio20: 2.75,
      volumeRatio50: 1.95,
    });

    const firstPass = await scannerRunner.processSignalsAndAlerts([scanResult], settings, {
      recordTransitions: false,
    });
    expect(firstPass.sent).toBe(1);
    expect(deliveredPayloads).toHaveLength(1);
    expect(deliveredPayloads[0].symbol).toBe('SOLUSDT');
    expect(deliveredPayloads[0].alertType).toBe('UNUSUAL VOLUME');
    expect(deliveredPayloads[0].dedupKey).toBe('SOLUSDT:unusualVolume:1h');

    // Second pass immediately within cooldown must be deduplicated
    const secondPass = await scannerRunner.processSignalsAndAlerts(
      [
        buildMockScanResult('SOLUSDT', {
          unusualVolume: true,
          volumeRatio20: 3.1,
          volumeRatio50: 2.05,
        }),
      ],
      settings,
      { recordTransitions: false }
    );
    expect(secondPass.sent).toBe(0);
    expect(secondPass.deduplicated).toBe(1);
    expect(deliveredPayloads).toHaveLength(1);
  });

  it('suppresses only Unusual Volume Telegram notifications when disabled while keeping volume detection and other Telegram alerts intact', async () => {
    storage.setCustomTelegramToken('123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ12345');
    const settings: ScannerSettings = {
      ...createDefaultSettings(),
      enableUnusualVolumeTelegram: false,
      telegram: {
        ...createDefaultSettings().telegram,
        enabled: true,
        chatId: '987654321',
        cooldownMinutes: 30,
        minScore: 70,
        highReliabilityOnly: true,
        alertOnNewStrong: true,
        alertOnStateChange: true,
        alertOnFailure: false,
        alertOnPreBreakout: false,
      },
    };
    storage.updateSettings(settings);

    const deliveredPayloads: TelegramAlertPayload[] = [];
    vi.spyOn(
      telegramService as unknown as {
        deliverToTargets: (
          token: string | undefined,
          targets: unknown[],
          payload: TelegramAlertPayload
        ) => Promise<{ ok: boolean; messageId: number; messageIdsByChat: Record<string, number> }>;
      },
      'deliverToTargets'
    ).mockImplementation(async (_token, _targets, payload) => {
      deliveredPayloads.push(payload);
      return {
        ok: true,
        messageId: deliveredPayloads.length,
        messageIdsByChat: { '987654321': deliveredPayloads.length },
      };
    });

    // Coin has BOTH unusualVolume = true AND Breakout Confirmed strategy signal
    const coinWithBoth = buildMockScanResult('AVAXUSDT', {
      unusualVolume: true,
      volumeRatio20: 2.9,
      earlyClass: 'Breakout Confirmed',
      earlyScore: 86,
      totalScore: 88,
      reliabilityScore: 89,
      mtfAligned: true,
    });

    // Coin with ONLY unusualVolume (below minScore for strategy alerts)
    const volumeOnlyCoin = buildMockScanResult('DOGEUSDT', {
      unusualVolume: true,
      volumeRatio20: 2.3,
      earlyClass: 'Early Watch',
      earlyScore: 55,
      totalScore: 58,
      reliabilityScore: 55,
      mtfAligned: false,
    });

    const summary = await scannerRunner.processSignalsAndAlerts(
      [coinWithBoth, volumeOnlyCoin],
      settings,
      { recordTransitions: false }
    );

    // Volume detection properties on scan results are untouched
    expect(coinWithBoth.unusualVolume).toBe(true);
    expect(volumeOnlyCoin.unusualVolume).toBe(true);

    // Strategy Telegram alert for AVAXUSDT is unaffected; Unusual Volume alerts are suppressed
    expect(summary.sent).toBe(1);
    expect(deliveredPayloads).toHaveLength(1);
    expect(deliveredPayloads[0].symbol).toBe('AVAXUSDT');
    expect(deliveredPayloads[0].alertType).toBe('BREAKOUT CONFIRMED');
    expect(
      deliveredPayloads.some((p) => p.alertType === 'UNUSUAL VOLUME')
    ).toBe(false);

    // Direct dispatchAlert defense-in-depth check also blocks Unusual Volume payloads when disabled
    const directBlocked = await telegramService.dispatchAlert({
      symbol: 'DOGEUSDT',
      strategy: 'momentum',
      dedupKey: 'DOGEUSDT:unusualVolume:1h',
      isUnusualVolume: true,
      alertType: 'UNUSUAL VOLUME',
      score: 65,
      price: 0.25,
      timeframe: '1h',
      status: 'Unusual Volume Detected',
      indicatorsSummary: 'Vol20 2.30x',
      reason: 'Unusual volume',
      riskFactors: 'Low',
      binanceUrl: 'https://www.binance.com/en/trade/DOGE_USDT?type=spot',
    });
    expect(directBlocked).toBeNull();
  });
});
