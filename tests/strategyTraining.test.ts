import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuthMiddlewares, verifyCsrfOrigin } from '../server/authMiddleware.ts';
import { createAuthRouter } from '../server/authRoutes.ts';
import { createAdminPlatformRouter } from '../server/platformRoutes.ts';
import { PlatformStore } from '../server/platformStore.ts';
import {
  TrainingCollectorStore,
  sanitizeTrainingValue,
  type TrainingCollectionInput,
} from '../server/trainingCollector.ts';
import { createTrainingRouter } from '../server/trainingRoutes.ts';
import { createDefaultSettings } from '../src/engine/defaultSettings.ts';
import {
  DEFAULT_PAPER_CONFIG,
  createInitialPaperPortfolio,
} from '../src/engine/paperTrading.ts';
import {
  analyzeTrainingDataset,
  classifyLossCause,
  classifyStrategyVerdict,
  computeMetricsBucket,
  detectStrategyDegradation,
} from '../src/engine/trainingAnalyzer.ts';
import {
  evaluateAppliedRecommendationsImpact,
  generateTrainingRecommendations,
  simulateRecommendationComparison,
} from '../src/engine/trainingRecommender.ts';
import {
  MIN_TRAINING_SAMPLE_SIZE,
  TRAINING_DISCLAIMER_AR,
  type TrainingRecord,
} from '../src/engine/trainingTypes.ts';
import type {
  Candle,
  PaperTradePosition,
  TrackedSignalRecord,
} from '../src/engine/types.ts';

function makeClosedPosition(
  overrides: Partial<PaperTradePosition> & { id: string; symbol: string }
): PaperTradePosition {
  const openedAt = overrides.openedAt ?? Date.UTC(2026, 2, 10, 12, 0, 0);
  const closedAt = overrides.closedAt ?? openedAt + 45 * 60_000;
  return {
    id: overrides.id,
    symbol: overrides.symbol,
    baseAsset: overrides.symbol.replace(/USDT$/, ''),
    timeframe: overrides.timeframe ?? '15m',
    stageAtEntry: overrides.stageAtEntry ?? 'AUTO_SCALP',
    scoreAtEntry: overrides.scoreAtEntry ?? 82,
    entryPrice: overrides.entryPrice ?? 100,
    initialQty: overrides.initialQty ?? 1,
    remainingQty: overrides.remainingQty ?? 0,
    initialNotionalUsd: overrides.initialNotionalUsd ?? 100,
    stopLoss: overrides.stopLoss ?? 98.5,
    currentStopLoss: overrides.currentStopLoss ?? 98.5,
    tp1: overrides.tp1 ?? 101.2,
    tp2: overrides.tp2 ?? 102.2,
    tp3: overrides.tp3 ?? 103,
    tp1Hit: overrides.tp1Hit ?? true,
    tp2Hit: overrides.tp2Hit ?? false,
    tp3Hit: overrides.tp3Hit ?? false,
    currentPrice: overrides.currentPrice ?? 103,
    realizedPnlUsd: overrides.realizedPnlUsd ?? 2.8,
    unrealizedPnlUsd: overrides.unrealizedPnlUsd ?? 0,
    netPnlUsd: overrides.netPnlUsd ?? 2.8,
    netPnlPct: overrides.netPnlPct ?? 2.8,
    feesPaidUsd: overrides.feesPaidUsd ?? 0.2,
    status: overrides.status ?? 'closed_tp3',
    executionMode: overrides.executionMode ?? 'paper',
    dcaCount: overrides.dcaCount ?? 0,
    peakProfitPrice: overrides.peakProfitPrice ?? 103.5,
    openedAt,
    updatedAt: closedAt,
    closedAt,
  };
}

function makeSyntheticRecord(
  idx: number,
  overrides?: Partial<TrainingRecord> & {
    context?: Partial<TrainingRecord['entryContext']>;
  }
): TrainingRecord {
  const baseExit = Date.UTC(2026, 2, 15, 12, 0, 0);
  const entryTime = overrides?.entryTime ?? baseExit - (50 - idx) * 3_600_000;
  const exitTime = overrides?.exitTime ?? entryTime + 35 * 60_000;
  const { context, ...rest } = overrides || {};
  return {
    id: `syn-${idx}`,
    dedupKey: `syn:${idx}`,
    source: 'scalping_auto',
    environment: 'paper',
    symbol: 'SOLUSDT',
    strategyKey: 'scalpingExplosion',
    strategyLabelAr: 'انفجار السكالبينغ',
    strategyLabelEn: 'Scalping Explosion',
    timeframe: '15m',
    entryTime,
    exitTime,
    entryPrice: 100,
    exitPrice: 102,
    netPnlPct: 2.0,
    netPnlUsd: 2.0,
    feesPct: 0.2,
    exitReason: 'target',
    durationMs: Math.max(0, exitTime - entryTime),
    maxProfitPct: 2.4,
    maxDrawdownPct: -0.4,
    targetHit: true,
    originTable: 'paper_portfolio',
    originId: `orig-${idx}`,
    collectedAt: exitTime,
    ...rest,
    entryContext: {
      score: 82,
      reliabilityScore: 80,
      mtfAligned: true,
      btcRegime: 'bullish',
      btcChange1hPct: 0.4,
      quoteVolume24h: 25_000_000,
      spreadPct: 0.06,
      hourUtc: 14,
      dayOfWeek: 2,
      rsi: 54,
      volumeRatio20: 2.3,
      atrPct: 1.4,
      takerBuyPct: 62,
      ...(context || {}),
    },
  };
}

function makeSyntheticCandles(count = 260, startTs = Date.UTC(2026, 1, 1, 0, 0, 0)): Candle[] {
  const candles: Candle[] = [];
  let price = 100;
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i / 6) * 1.4 + (i % 19 === 0 ? 3.2 : 0.12);
    const open = price;
    const close = Math.max(10, Number((open * (1 + wave / 100)).toFixed(4)));
    const high = Number((Math.max(open, close) * 1.008).toFixed(4));
    const low = Number((Math.min(open, close) * 0.992).toFixed(4));
    const spike = i % 19 === 0 ? 4.5 : 1;
    candles.push({
      openTime: startTs + i * 900_000,
      closeTime: startTs + (i + 1) * 900_000,
      o: open,
      h: high,
      l: low,
      c: close,
      v: 100_000 * spike,
      quoteVol: 10_000_000 * spike,
      tradesCount: Math.round(1200 * spike),
      takerBuyVol: 65_000 * spike,
    });
    price = close;
  }
  return candles;
}

describe('Strategy Training Collector — Unification, Isolation, Sanitization & Idempotency', () => {
  it('unifies closed positions, tracked signals, platform outcomes (excluding demo) & audit logs idempotently', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'training-collect-'));
    try {
      const storeFile = path.join(tmpDir, 'training.json');
      const collector = new TrainingCollectorStore({
        filePath: storeFile,
        useDatabase: false,
      });

      const portfolio = createInitialPaperPortfolio(DEFAULT_PAPER_CONFIG);
      portfolio.positions = [
        makeClosedPosition({
          id: 'pos-paper-1',
          symbol: 'SOLUSDT',
          stageAtEntry: 'PINNED_SCALP',
          executionMode: 'paper',
          netPnlPct: 1.8,
          netPnlUsd: 1.8,
          status: 'closed_tp3',
        }),
        makeClosedPosition({
          id: 'pos-testnet-1',
          symbol: 'ETHUSDT',
          stageAtEntry: 'AUTO_TESTNET',
          executionMode: 'live_binance',
          netPnlPct: -1.1,
          netPnlUsd: -1.1,
          status: 'closed_sl',
          tp1Hit: false,
        }),
        makeClosedPosition({
          id: 'pos-real-1',
          symbol: 'BTCUSDT',
          stageAtEntry: 'PRE_EXPLOSION',
          executionMode: 'live_binance',
          netPnlPct: 3.1,
          netPnlUsd: 6.2,
          status: 'closed_manual',
          tp1Hit: true,
        }),
        // Open trade must be excluded
        makeClosedPosition({
          id: 'pos-open-skip',
          symbol: 'ADAUSDT',
          status: 'open',
          closedAt: undefined,
        }),
      ];

      const trackedSignals: TrackedSignalRecord[] = [
        {
          id: 'tsig-tg-1',
          symbol: 'AVAXUSDT',
          baseAsset: 'AVAX',
          timeframe: '15m',
          strategy: 'scalpingExplosion',
          alertType: 'SCALPING EXPLOSION',
          alertTypeAr: 'انفجار سكالبينغ',
          source: 'telegram',
          telegramMessageId: 777,
          score: 84,
          reliabilityScore: 81,
          entryPrice: 30,
          stopLoss: 29.4,
          tp1: 30.6,
          tp2: 31.2,
          tp3: 32.0,
          riskRewardRatio: 2.2,
          currentPrice: 30.6,
          highestPrice: 30.8,
          lowestPrice: 29.9,
          maxGainPct: 2.6,
          currentPnlPct: 2.0,
          status: 'tp1_hit',
          createdAt: Date.UTC(2026, 2, 12, 8, 0, 0),
          updatedAt: Date.UTC(2026, 2, 12, 8, 30, 0),
          tp1HitAt: Date.UTC(2026, 2, 12, 8, 30, 0),
          closedAt: Date.UTC(2026, 2, 12, 8, 30, 0),
        },
      ];

      const input: TrainingCollectionInput = {
        paperPortfolio: portfolio,
        trackedSignals,
        platformSignals: [],
        platformOutcomes: [
          {
            id: 'po-real-1',
            signalId: 'sig-1',
            symbol: 'LINKUSDT',
            timeframe: '15m',
            strategyId: 'preExplosion',
            referencePrice: 15,
            stopLossPrice: 14.5,
            tp1Price: 15.3,
            tp2Price: 15.6,
            tp3Price: 16.0,
            milestoneHit: 'tp1',
            finalReturnPct: 2.4,
            maxFavorableMovePct: 2.9,
            maxAdverseMovePct: -0.4,
            feePctIncluded: 0.1,
            slippagePctIncluded: 0.05,
            durationSeconds: 3600,
            marketRegime: 'uptrend',
            success: true,
            isDemo: false,
            evaluationStatus: 'completed',
            metrics: {},
            createdAt: Date.UTC(2026, 2, 12, 10, 0, 0),
            updatedAt: Date.UTC(2026, 2, 12, 11, 0, 0),
            evaluatedAt: Date.UTC(2026, 2, 12, 11, 0, 0),
          },
          {
            id: 'po-demo-skip',
            signalId: 'sig-demo',
            symbol: 'DOGEUSDT',
            timeframe: '15m',
            strategyId: 'explosion',
            referencePrice: 0.2,
            stopLossPrice: 0.19,
            tp1Price: 0.21,
            tp2Price: 0.22,
            tp3Price: 0.23,
            milestoneHit: 'tp1',
            finalReturnPct: 5,
            maxFavorableMovePct: 5,
            maxAdverseMovePct: 0,
            feePctIncluded: 0.1,
            slippagePctIncluded: 0.05,
            durationSeconds: 1800,
            marketRegime: 'uptrend',
            success: true,
            isDemo: true,
            evaluationStatus: 'completed',
            metrics: {},
            createdAt: Date.UTC(2026, 2, 12, 10, 0, 0),
            updatedAt: Date.UTC(2026, 2, 12, 10, 30, 0),
            evaluatedAt: Date.UTC(2026, 2, 12, 10, 30, 0),
          },
        ],
        auditLogs: [
          {
            id: 'aud-1',
            actorUserId: 'adm',
            actorUsername: 'admin',
            action: 'paper_trade.close',
            targetType: 'paper_trade',
            targetId: 'pos-paper-1',
            summary: 'Manual close',
            details: {},
            ipHash: 'test-hash',
            createdAt: Date.UTC(2026, 2, 10, 12, 50, 0),
          },
        ],
        binanceTestnetActive: false,
        nowMs: Date.UTC(2026, 2, 12, 12, 0, 0),
      };

      const firstRun = collector.collectFromSources(input);
      // 3 closed positions + 1 tracked signal + 1 non-demo platform outcome = 5 records
      expect(firstRun.added).toBe(5);
      expect(firstRun.total).toBe(5);

      const all = collector.getRecords();
      expect(all.find((r) => r.originId === 'pos-open-skip')).toBeUndefined();
      expect(all.find((r) => r.originId === 'po-demo-skip')).toBeUndefined();

      const paperRec = all.find((r) => r.originId === 'pos-paper-1')!;
      expect(paperRec.environment).toBe('paper');
      expect(paperRec.source).toBe('scalping_pinned');
      // Enriched via audit log action paper_trade.close
      expect(paperRec.exitReason).toBe('manual');

      const testnetRec = all.find((r) => r.originId === 'pos-testnet-1')!;
      expect(testnetRec.environment).toBe('live_testnet');
      expect(testnetRec.source).toBe('live_testnet');

      const realRec = all.find((r) => r.originId === 'pos-real-1')!;
      expect(realRec.environment).toBe('live_real');
      expect(realRec.source).toBe('live_real');

      const tgRec = all.find((r) => r.originId === 'tsig-tg-1')!;
      expect(tgRec.source).toBe('telegram_signal');
      expect(tgRec.environment).toBe('signal_tracking');

      // Re-running with identical data must be strictly idempotent
      const secondRun = collector.collectFromSources(input);
      expect(secondRun.added).toBe(0);
      expect(secondRun.updated).toBe(0);
      expect(secondRun.total).toBe(5);

      // Verify secret stripping helper
      const scrubbed = sanitizeTrainingValue({
        symbol: 'BTCUSDT',
        apiKey: 'secret-key-val',
        apiSecret: 'secret-val',
        database_url: 'postgres://...',
        nested: { telegramBotToken: '123:abc', safeVal: 42 },
      }) as Record<string, unknown>;
      expect(scrubbed.apiKey).toBeUndefined();
      expect(scrubbed.apiSecret).toBeUndefined();
      expect(scrubbed.database_url).toBeUndefined();
      expect((scrubbed.nested as Record<string, unknown>).telegramBotToken).toBeUndefined();
      expect((scrubbed.nested as Record<string, unknown>).safeVal).toBe(42);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Strategy Training Analyzer — Exact Math, Loss Diagnosis, Degradation & Guards', () => {
  it('computes exact metrics on a known 30-trade dataset (win rate, PF, expectancy, Wilson CI)', () => {
    // 20 wins of +3.0%, 10 losses of -1.5% => Net = 60 - 15 = +45%, PF = 60 / 15 = 4.0, Exp = 45 / 30 = 1.5%
    const records: TrainingRecord[] = Array.from({ length: 30 }, (_, idx) => {
      const isWin = idx < 20;
      return makeSyntheticRecord(idx, {
        netPnlPct: isWin ? 3.0 : -1.5,
        netPnlUsd: isWin ? 3.0 : -1.5,
        exitReason: isWin ? 'target' : 'stop_loss',
        targetHit: isWin,
        durationMs: 30 * 60_000,
      });
    });

    const bucket = computeMetricsBucket({
      key: 'known',
      labelAr: 'اختبار',
      labelEn: 'Test',
      records,
    });

    expect(bucket.count).toBe(30);
    expect(bucket.winsCount).toBe(20);
    expect(bucket.lossesCount).toBe(10);
    expect(bucket.sufficientSample).toBe(true);
    expect(bucket.winRatePct).toBe(66.67);
    expect(bucket.avgWinPct).toBe(3.0);
    expect(bucket.avgLossPct).toBe(-1.5);
    expect(bucket.profitFactor).toBe(4.0);
    expect(bucket.netPnlPct).toBe(45);
    expect(bucket.netPnlUsd).toBe(45);
    expect(bucket.expectancyPct).toBe(1.5);
    expect(bucket.targetHitRatePct).toBe(66.67);
    expect(bucket.ciLow95Pct!).toBeGreaterThan(45);
    expect(bucket.ciLow95Pct!).toBeLessThan(bucket.winRatePct!);
    expect(bucket.ciHigh95Pct!).toBeGreaterThan(bucket.winRatePct!);
    expect(bucket.ciHigh95Pct!).toBeLessThanOrEqual(100);
  });

  it('blocks judgment and recommendations whenever sample size < 30', () => {
    const smallSample = Array.from({ length: 29 }, (_, idx) =>
      makeSyntheticRecord(idx, {
        environment: 'paper',
        netPnlPct: 4.5,
      })
    );

    const bucket = computeMetricsBucket({
      key: 'small',
      labelAr: 'عينة صغيرة',
      labelEn: 'Small',
      records: smallSample,
    });
    expect(bucket.sufficientSample).toBe(false);
    expect(bucket.insufficientLabelAr).toContain('غير كافٍ للحكم');

    const verdict = classifyStrategyVerdict({
      metrics: bucket,
      degradation: null,
    });
    expect(verdict.action).toBe('collect_more_data');
    expect(verdict.actionLabelAr).toBe('اجمع بيانات أكثر');
    expect(verdict.reasonAr).toContain('غير كافٍ للحكم');

    const recs = generateTrainingRecommendations({
      allRecords: smallSample,
      environment: 'paper',
      currentPaperConfig: DEFAULT_PAPER_CONFIG,
      currentScannerSettings: createDefaultSettings(),
    });
    expect(recs.length).toBe(1);
    expect(recs[0].type).toBe('collect_more_data');
    expect(recs[0].confidenceLabelAr).toBe('غير كافٍ للحكم');
    expect(recs[0].disclaimerAr).toBe(TRAINING_DISCLAIMER_AR);
  });

  it('classifies all loss causes accurately & detects 7-day strategy degradation', () => {
    const nowMs = Date.UTC(2026, 2, 20, 12, 0, 0);

    expect(
      classifyLossCause(
        makeSyntheticRecord(1, {
          netPnlPct: -2.0,
          context: { btcRegime: 'bearish' },
        })
      )
    ).toBe('btc_reversal');

    expect(
      classifyLossCause(
        makeSyntheticRecord(2, {
          netPnlPct: -1.8,
          context: { btcRegime: 'neutral', spreadPct: 0.35 },
        })
      )
    ).toBe('weak_liquidity');

    expect(
      classifyLossCause(
        makeSyntheticRecord(3, {
          netPnlPct: -1.5,
          context: { btcRegime: 'neutral', rsi: 76 },
        })
      )
    ).toBe('late_entry');

    expect(
      classifyLossCause(
        makeSyntheticRecord(4, {
          netPnlPct: -1.1,
          maxProfitPct: 0.7,
          exitReason: 'stop_loss',
          context: { btcRegime: 'neutral', rsi: 52 },
        })
      )
    ).toBe('tight_stop');

    expect(
      classifyLossCause(
        makeSyntheticRecord(5, {
          netPnlPct: -0.4,
          exitReason: 'stagnant',
          durationMs: 5 * 3_600_000,
          maxProfitPct: 0.2,
          context: { btcRegime: 'neutral', rsi: 50 },
        })
      )
    ).toBe('stagnant');

    // 7d degradation check: 16 baseline winners (10-14d ago), 10 recent losers (1-3d ago)
    const baseline = Array.from({ length: 16 }, (_, i) => {
      const exitTime = nowMs - (9 + i) * 86_400_000;
      return makeSyntheticRecord(100 + i, {
        entryTime: exitTime - 30 * 60_000,
        exitTime,
        netPnlPct: 2.5,
      });
    });
    const recent = Array.from({ length: 10 }, (_, i) => {
      const exitTime = nowMs - (i + 1) * 3_600_000 * 6;
      return makeSyntheticRecord(200 + i, {
        entryTime: exitTime - 30 * 60_000,
        exitTime,
        netPnlPct: -1.8,
        exitReason: 'stop_loss',
        targetHit: false,
      });
    });

    const alerts = detectStrategyDegradation([...baseline, ...recent], nowMs);
    expect(alerts.length).toBe(1);
    expect(alerts[0].severity).toBe('critical');
    expect(alerts[0].expectancyDeltaPct!).toBeLessThan(-1);
  });

  it('strictly isolates live_real from testnet and paper across analytics and recommendations', () => {
    // 35 winning paper/testnet records + 10 losing live_real records
    const mixedRecords: TrainingRecord[] = [
      ...Array.from({ length: 20 }, (_, i) =>
        makeSyntheticRecord(i, {
          environment: 'paper',
          source: 'scalping_auto',
          netPnlPct: i < 15 ? 2.4 : -1.0,
          context: { score: i < 15 ? 84 : 65 },
        })
      ),
      ...Array.from({ length: 15 }, (_, i) =>
        makeSyntheticRecord(100 + i, {
          environment: 'live_testnet',
          source: 'live_testnet',
          netPnlPct: 2.2,
        })
      ),
      ...Array.from({ length: 10 }, (_, i) =>
        makeSyntheticRecord(200 + i, {
          environment: 'live_real',
          source: 'live_real',
          netPnlPct: -2.0,
          exitReason: 'stop_loss',
          targetHit: false,
        })
      ),
    ];

    const liveRealSummary = analyzeTrainingDataset({
      allRecords: mixedRecords,
      environment: 'live_real',
    });
    // Must ONLY see the 10 live_real trades and block judgment (< 30)
    expect(liveRealSummary.totalClosedRecords).toBe(10);
    expect(liveRealSummary.overall.count).toBe(10);
    expect(liveRealSummary.overall.winRatePct).toBe(0);
    expect(liveRealSummary.sufficientForJudgment).toBe(false);
    expect(liveRealSummary.isolatedLiveRealCount).toBe(10);
    expect(liveRealSummary.isolatedTestnetPaperCount).toBe(35);

    const liveRecs = generateTrainingRecommendations({
      allRecords: mixedRecords,
      environment: 'live_real',
      currentPaperConfig: { ...DEFAULT_PAPER_CONFIG, minEntryScore: 62 },
      currentScannerSettings: createDefaultSettings(),
    });
    expect(liveRecs.length).toBe(1);
    expect(liveRecs[0].type).toBe('collect_more_data');
    expect(liveRecs[0].environment).toBe('live_real');

    // Even in 'all_isolated', live_real stays strictly isolated with collect_more_data
    const allRecs = generateTrainingRecommendations({
      allRecords: mixedRecords,
      environment: 'all_isolated',
      currentPaperConfig: { ...DEFAULT_PAPER_CONFIG, minEntryScore: 62 },
      currentScannerSettings: createDefaultSettings(),
    });
    const realRec = allRecs.find((r) => r.environment === 'live_real');
    expect(realRec?.type).toBe('collect_more_data');
  });

  it('produces OOS parameter recommendations on >= 30 records and simulates safely via backtest', () => {
    // 45 chronological records: score >= 78 wins +2.8%, score < 78 loses -1.8%
    const records: TrainingRecord[] = Array.from({ length: 45 }, (_, idx) => {
      const highScore = idx % 3 !== 0; // 30 high score, 15 low score evenly spread across train & test
      return makeSyntheticRecord(idx, {
        environment: 'paper',
        netPnlPct: highScore ? 2.8 : -1.8,
        exitReason: highScore ? 'target' : 'stop_loss',
        targetHit: highScore,
        context: {
          score: highScore ? 82 : 66,
          btcRegime: idx % 7 === 0 ? 'bearish' : 'bullish',
        },
      });
    });

    const paperCfg = { ...DEFAULT_PAPER_CONFIG, minEntryScore: 64 };
    const scannerCfg = createDefaultSettings();

    const recs = generateTrainingRecommendations({
      allRecords: records,
      environment: 'paper',
      currentPaperConfig: paperCfg,
      currentScannerSettings: scannerCfg,
      minSampleSize: MIN_TRAINING_SAMPLE_SIZE,
    });

    const minScoreRec = recs.find((r) => r.type === 'raise_min_score');
    expect(minScoreRec).toBeDefined();
    expect(minScoreRec!.sampleSize).toBe(45);
    expect(minScoreRec!.beforeOos).not.toBeNull();
    expect(minScoreRec!.afterOos).not.toBeNull();
    expect(minScoreRec!.afterOos!.expectancyPct).toBeGreaterThan(
      minScoreRec!.beforeOos!.expectancyPct
    );
    expect(minScoreRec!.disclaimerAr).toBe(TRAINING_DISCLAIMER_AR);
    expect(minScoreRec!.suggestedPaperPatch?.minEntryScore).toBeGreaterThanOrEqual(70);
    expect(minScoreRec!.suggestedPaperPatch?.minEntryScore).toBeLessThanOrEqual(82);

    // Simulation using synthetic candles without mutating anything
    const candles = makeSyntheticCandles(240);
    const sim = simulateRecommendationComparison({
      candles,
      recommendationId: minScoreRec!.id,
      symbol: 'SOLUSDT',
      timeframe: '15m',
      strategy: 'scalpingExplosion',
      baselineMinScore: 64,
      proposedMinScore: minScoreRec!.suggestedPaperPatch!.minEntryScore!,
    });
    expect(sim.lookbackBars).toBe(240);
    expect(typeof sim.delta.expectancyPct).toBe('number');
    expect(sim.disclaimerAr).toBe(TRAINING_DISCLAIMER_AR);

    // Post-apply impact evaluator
    const appliedAt = records[30].exitTime;
    const impacts = evaluateAppliedRecommendationsImpact({
      logs: [
        {
          id: 'app-1',
          recommendationId: minScoreRec!.id,
          strategyKey: 'scalpingExplosion',
          titleAr: minScoreRec!.titleAr,
          paramKey: 'minEntryScore',
          previousValue: '64',
          appliedValue: '78',
          appliedAt,
          actorUsername: 'admin',
          baselineSnapshot: {
            count: 31,
            winRatePct: 67,
            expectancyPct: 1.2,
            profitFactor: 2.1,
          },
        },
      ],
      records,
    });
    expect(impacts).toHaveLength(1);
    expect(impacts[0].postCount).toBe(14);
    expect(impacts[0].sufficientPostSample).toBe(true);
  });
});

describe('Strategy Training HTTP Router — RBAC & Strict Non-Mutation', () => {
  let tmpDir: string;
  let store: PlatformStore;
  let collector: TrainingCollectorStore;
  let server: http.Server;
  let baseUrl: string;
  let adminCookie = '';
  let memberCookie = '';
  let demoCookie = '';

  const fixedPaperConfig = { ...DEFAULT_PAPER_CONFIG, minEntryScore: 64 };
  const fixedScannerSettings = createDefaultSettings();
  const syntheticCandles = makeSyntheticCandles(240);
  const portfolioSnapshot = createInitialPaperPortfolio(fixedPaperConfig);
  portfolioSnapshot.positions = Array.from({ length: 36 }, (_, idx) => {
    const high = idx % 3 !== 0;
    const openedAt = Date.UTC(2026, 2, 1, 0, 0, 0) + idx * 3_600_000;
    return makeClosedPosition({
      id: `http-pos-${idx}`,
      symbol: idx % 2 === 0 ? 'SOLUSDT' : 'ETHUSDT',
      scoreAtEntry: high ? 82 : 66,
      netPnlPct: high ? 2.5 : -1.5,
      netPnlUsd: high ? 2.5 : -1.5,
      status: high ? 'closed_tp3' : 'closed_sl',
      tp1Hit: high,
      openedAt,
      closedAt: openedAt + 25 * 60_000,
    });
  });

  async function req(
    method: string,
    urlPath: string,
    opts?: { cookie?: string; body?: unknown }
  ): Promise<{ status: number; cookie?: string; body: Record<string, unknown> }> {
    const headers: Record<string, string> = {};
    if (opts?.cookie) headers.Cookie = opts.cookie;
    if (opts?.body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers,
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const setCookie = res.headers.get('set-cookie');
    const cookieVal = setCookie ? setCookie.split(';')[0] : undefined;
    const body = (await res.json()) as Record<string, unknown>;
    return { status: res.status, cookie: cookieVal, body };
  }

  const previousAdminEnv = {
    username: process.env.ADMIN_USERNAME,
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  };

  beforeAll(async () => {
    process.env.ADMIN_EMAIL = 'training-admin@local.dev';
    process.env.ADMIN_PASSWORD = 'TrainingAdminPass!2026';
    delete process.env.ADMIN_USERNAME;

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'training-http-'));
    store = new PlatformStore(path.join(tmpDir, 'platform.json'));
    await store.initialize();

    collector = new TrainingCollectorStore({
      filePath: path.join(tmpDir, 'training.json'),
      useDatabase: false,
    });

    const app = express();
    const mw = createAuthMiddlewares(store);
    app.use(express.json());
    app.use('/api', mw.attachAuthContext);
    app.use('/api', verifyCsrfOrigin);
    app.use('/api/auth', createAuthRouter(store));
    app.use('/api/admin', createAdminPlatformRouter(store));
    app.use(
      '/api/training',
      createTrainingRouter({
        store,
        collector,
        getCollectionInput: () => ({
          paperPortfolio: portfolioSnapshot,
          trackedSignals: [],
          platformSignals: [],
          platformOutcomes: [],
          auditLogs: [],
        }),
        getConfigs: () => ({
          paperConfig: fixedPaperConfig,
          scannerSettings: fixedScannerSettings,
          explosionConfig: fixedScannerSettings.explosionConfig,
        }),
        fetchCandles: async () => syntheticCandles,
      })
    );

    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => {
      server.once('listening', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    const adminLogin = await req('POST', '/api/auth/login', {
      body: { identifier: 'training-admin@local.dev', password: 'TrainingAdminPass!2026' },
    });
    adminCookie = adminLogin.cookie || '';

    await req('POST', '/api/admin/users', {
      cookie: adminCookie,
      body: {
        displayName: 'Member Two',
        username: 'member2',
        email: 'member2@local.dev',
        password: 'MemberPass123!Strong',
        role: 'member',
        status: 'active',
        groupId: 'grp-standard',
      },
    });
    const mLogin = await req('POST', '/api/auth/login', {
      body: { identifier: 'member2', password: 'MemberPass123!Strong' },
    });
    memberCookie = mLogin.cookie || '';

    const dLogin = await req('POST', '/api/auth/demo-login', { body: {} });
    demoCookie = dLogin.cookie || '';
  });

  afterAll(async () => {
    if (server?.listening) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (previousAdminEnv.username === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = previousAdminEnv.username;
    if (previousAdminEnv.email === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = previousAdminEnv.email;
    if (previousAdminEnv.password === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = previousAdminEnv.password;
  });

  it('rejects unauthenticated (401), member (403), and demo (403) requests across /api/training', async () => {
    expect((await req('GET', '/api/training/summary')).status).toBe(401);
    expect(
      (await req('GET', '/api/training/summary', { cookie: memberCookie })).status
    ).toBe(403);
    expect(
      (await req('GET', '/api/training/summary', { cookie: demoCookie })).status
    ).toBe(403);
    expect(
      (
        await req('POST', '/api/training/simulate', {
          cookie: memberCookie,
          body: {},
        })
      ).status
    ).toBe(403);
  });

  it('serves summary, paginated records, recommendations, and backtest simulations without mutating trading configs', async () => {
    const beforePaperCfg = structuredClone(fixedPaperConfig);
    const beforeScannerCfg = structuredClone(fixedScannerSettings);
    const beforePositionsCount = portfolioSnapshot.positions.length;

    const sumRes = await req('GET', '/api/training/summary?environment=paper', {
      cookie: adminCookie,
    });
    expect(sumRes.status).toBe(200);
    expect(sumRes.body.ok).toBe(true);
    const summary = sumRes.body.summary as {
      totalClosedRecords: number;
      sufficientForJudgment: boolean;
    };
    expect(summary.totalClosedRecords).toBe(36);
    expect(summary.sufficientForJudgment).toBe(true);

    const recPage = await req(
      'GET',
      '/api/training/records?environment=paper&page=1&pageSize=10',
      { cookie: adminCookie }
    );
    expect(recPage.status).toBe(200);
    expect((recPage.body.records as unknown[]).length).toBe(10);
    expect(recPage.body.total).toBe(36);
    expect(recPage.body.totalPages).toBe(4);

    const recListRes = await req(
      'GET',
      '/api/training/recommendations?environment=paper',
      { cookie: adminCookie }
    );
    expect(recListRes.status).toBe(200);
    const recommendations = recListRes.body.recommendations as Array<{
      id: string;
      strategyKey: string;
      titleAr: string;
      paramKey: string;
    }>;
    expect(recommendations.length).toBeGreaterThanOrEqual(1);

    const simRes = await req('POST', '/api/training/simulate', {
      cookie: adminCookie,
      body: {
        recommendationId: recommendations[0].id,
        symbol: 'SOLUSDT',
        timeframe: '15m',
        strategy: 'scalpingExplosion',
        lookbackBars: 240,
        baselineMinScore: 64,
        proposedMinScore: 78,
      },
    });
    expect(simRes.status).toBe(200);
    expect(simRes.body.ok).toBe(true);

    const applyLogRes = await req('POST', '/api/training/recommendations/applied', {
      cookie: adminCookie,
      body: {
        recommendationId: recommendations[0].id,
        strategyKey: recommendations[0].strategyKey,
        titleAr: recommendations[0].titleAr,
        paramKey: recommendations[0].paramKey,
        previousValue: '64',
        appliedValue: '78',
      },
    });
    expect(applyLogRes.status).toBe(200);
    expect(applyLogRes.body.ok).toBe(true);

    // Strictly read-only: configs & portfolio positions must remain untouched
    expect(fixedPaperConfig).toEqual(beforePaperCfg);
    expect(fixedScannerSettings).toEqual(beforeScannerCfg);
    expect(portfolioSnapshot.positions.length).toBe(beforePositionsCount);
    // Cleanly reject invalid symbols on simulation
    const badSim = await req('POST', '/api/training/simulate', {
      cookie: adminCookie,
      body: {
        symbol: 'BAD$$',
        timeframe: '15m',
        strategy: 'scalpingExplosion',
      },
    });
    expect(badSim.status).toBe(400);
  });
});
