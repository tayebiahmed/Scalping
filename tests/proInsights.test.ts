import { describe, expect, it } from 'vitest';
import {
  buildProInsightsSnapshot,
  evaluateCoinProInsights,
  mergeUnifiedStrategyRegistry,
} from '../src/engine/proInsights.ts';
import type { BtcRegimeSnapshot, UnifiedScanResult } from '../src/engine/types.ts';
import { PRO_DATABASE_DDL, ensureProDatabaseSchema } from '../server/proDatabase.ts';
import { formatTelegramAlertText } from '../server/telegramService.ts';

function makeSampleCoin(overrides: Partial<UnifiedScanResult> = {}): UnifiedScanResult {
  const base: UnifiedScanResult = {
    symbol: 'SOLUSDT',
    baseAsset: 'SOL',
    rank: 1,
    price: 150,
    priceChangePercent: 4.5,
    quoteVolume: 25_000_000,
    volume24h: 165_000,
    sparkline: [145, 147, 149, 150],
    unusualVolume: true,
    totalScore: 84,
    reliabilityScore: 82,
    grade: 'very_high_alignment',
    gradeAr: 'توافق مرتفع جداً',
    gradeEn: 'Very High Alignment',
    riskLevel: 'low',
    riskLevelAr: 'منخفضة',
    riskLevelEn: 'Low',
    scoreBreakdown: {
      baseStrategyComponent: 50,
      mtfComponent: 15,
      volumeMomentumComponent: 12,
      volatilityComponent: 7,
      penaltiesTotal: 0,
    },
    penalties: [],
    appearanceReasonsAr: ['توافق متعدد على 5m و1h'],
    appearanceReasonsEn: ['Confluence across 5m and 1h'],
    negativeFactorsAr: [],
    negativeFactorsEn: [],
    earlyDetection: {
      score: 76,
      classification: 'Near Breakout',
      classificationAr: 'قريب من الاختراق',
      timeframe: '1h',
      confirmTimeframe: '4h',
      mtfAligned: true,
      mtfConflictDetailAr: null,
      mtfConflictDetailEn: null,
      resistanceLevel: 151.5,
      volumeRatio: 2.1,
      volumeRatio50: 1.9,
      bbWidthPercentile: 18,
      rsi: 61,
      macdHistogram: 0.4,
      atr: 2.1,
      atrPct: 1.4,
      confirmationStatus: 'confirmed',
      confirmationStatusAr: 'مؤكد',
      reasonsAr: ['تجميع فوق الدعم'],
      reasonsEn: ['Accumulation above support'],
      negativeFactorsAr: [],
      negativeFactorsEn: [],
      metConditions: [],
      unmetConditions: [],
    },
    preBreakout: {
      strategy: 'preBreakout',
      score: 74,
      timeframe: '4h',
      phase: 'coiling',
      phaseAr: 'تضييق',
      phaseEn: 'Coiling',
      metConditions: [],
      unmetConditions: [],
      reasonsAr: ['ضغط بولينجر'],
      reasonsEn: ['BB squeeze'],
      negativeFactorsAr: [],
      negativeFactorsEn: [],
    },
    breakout: {
      strategy: 'breakout',
      score: 72,
      timeframe: '1h',
      phase: 'confirmed_breakout',
      phaseAr: 'اختراق مؤكد',
      phaseEn: 'Confirmed Breakout',
      metConditions: [],
      unmetConditions: [],
      reasonsAr: ['إغلاق أعلى المقاومة'],
      reasonsEn: ['Closed above resistance'],
      negativeFactorsAr: [],
      negativeFactorsEn: [],
    },
    momentum: {
      strategy: 'momentum',
      score: 75,
      timeframe: '1h',
      phase: 'accelerating',
      phaseAr: 'تسارع',
      phaseEn: 'Accelerating',
      metConditions: [],
      unmetConditions: [],
      reasonsAr: ['زخم إيجابي'],
      reasonsEn: ['Positive momentum'],
      negativeFactorsAr: [],
      negativeFactorsEn: [],
    },
    scalping: {
      strategy: 'scalping',
      score: 73,
      timeframe: '5m',
      phase: 'ready',
      phaseAr: 'جاهز',
      phaseEn: 'Ready',
      metConditions: [],
      unmetConditions: [],
      reasonsAr: ['فوق VWAP'],
      reasonsEn: ['Above VWAP'],
      negativeFactorsAr: [],
      negativeFactorsEn: [],
    },
    explosion: {
      strategy: 'explosion',
      score: 64,
      timeframe: '1h',
      phase: 'rebound',
      phaseAr: 'ارتداد',
      phaseEn: 'Rebound',
      metConditions: [],
      unmetConditions: [],
      reasonsAr: ['دعم متماسك'],
      reasonsEn: ['Support holding'],
      negativeFactorsAr: [],
      negativeFactorsEn: [],
    },
    scalpingExplosion: {
      score: 82,
      phase: 'ignition_starting',
      phaseAr: 'شرارة انطلاق',
      phaseEn: 'Ignition Starting',
      timeframe: '5m',
      impulseAtrMultiple: 1.4,
      volumeSurgeRatio: 2.3,
      priceExpansionPct: 1.8,
      vwapDistancePct: 0.4,
      brokeMicroResistance: true,
      brokeUpperBand: false,
      rsi: 60,
      macdHistogram: 0.3,
      reasonsAr: ['قفزة حجم لحظية'],
      reasonsEn: ['Instant volume surge'],
      negativeFactorsAr: [],
      negativeFactorsEn: [],
      metConditions: [],
      unmetConditions: [],
    },
    mtf: {
      primaryTimeframe: '1h',
      confirmTimeframe: '4h',
      aligned: true,
      score: 80,
      conflictSummaryAr: '',
      conflictSummaryEn: '',
      rows: [],
    },
    ignition: {
      score: 83,
      stage: 'ignition_entry',
      stageAr: 'دخول متوافق',
      stageEn: 'Ignition Entry',
      takerBuyPct: 62,
      prevTakerBuyPct: 54,
      tradesSurgeRatio: 2.1,
      spreadPct: 0.04,
      orderbookBuyPct: 61,
      bbCompressionPct: 22,
      alignedStrategiesCount: 6,
      totalStrategies: 8,
      strategyVotes: [],
      entryProximityAr: 'ضمن نطاق الدخول',
      entryProximityEn: 'Inside Watch Zone',
      distanceToEntryPct: 0.1,
      ladderPhase: 'in_entry_zone',
      ladderLabelAr: 'جاهز',
      ladderLabelEn: 'Ready',
      ladderProgressPct: 50,
      reasonsAr: ['تدفق شرائي قوي'],
      reasonsEn: ['Strong buyer flow'],
      warningsAr: [],
      warningsEn: [],
    },
    referenceLevels: {
      closedCandlePrice: 149.8,
      entryPrice: 150,
      watchZoneLow: 149.2,
      watchZoneHigh: 150.6,
      stopLoss: 146,
      invalidationLevel: 145.5,
      tp1: 156,
      tp2: 160,
      tp3: 165,
      riskRewardRatio: 1.5,
      upperRef1: 155,
      upperRef2: 161,
      lowerRef1: 145,
    },
    primaryIndicators: {
      rsi: 60,
      volumeRatio20: 2.2,
      bollinger: { widthPercentile: 18, upper: 152, mid: 148, lower: 144 },
      macd: { line: 0.6, signal: 0.3, histogram: 0.3 },
    } as unknown as UnifiedScanResult['primaryIndicators'],
    updatedAt: Date.now(),
    binanceUrl: 'https://www.binance.com/en/trade/SOL_USDT?type=spot',
  };
  return { ...base, ...overrides };
}

const HEALTHY_BTC: BtcRegimeSnapshot = {
  regime: 'risk_on',
  labelAr: 'بيتكوين مستقر صاعد',
  labelEn: 'BTC Risk-On Bullish',
  btcPrice: 95000,
  change5mPct: 0.18,
  change15mPct: 0.42,
  change1hPct: 0.85,
  trend5m: 'bullish',
  trend15m: 'bullish',
  trend1h: 'bullish',
  blockNewAltcoinAlerts: false,
  updatedAt: Date.now(),
} as BtcRegimeSnapshot;

describe('ScalpingDZ PRO Unified Strategy Registry & Insights', () => {
  it('merges all 12 canonical strategies with explicit lifecycle defaults', () => {
    const registry = mergeUnifiedStrategyRegistry();
    expect(registry.length).toBeGreaterThanOrEqual(12);
    expect(registry.find((s) => s.id === 'momentumConfirmation')?.status).toBe('TESTING');
    expect(registry.find((s) => s.id === 'trendPullbackScalper')?.status).toBe('PAUSED');
    expect(registry.find((s) => s.id === 'scalpingExplosion')?.status).toBe('ACTIVE');
  });

  it('grants Grade A only when liquidity, spread, BTC, and strategy alignment gates all pass', () => {
    const registry = mergeUnifiedStrategyRegistry();
    const coin = makeSampleCoin();
    const insight = evaluateCoinProInsights(coin, HEALTHY_BTC, registry, Date.now());
    expect(insight.grade).toBe('A');
    expect(insight.alignedStrategies.length).toBeGreaterThanOrEqual(4);
    expect(insight.liquidityQualified).toBe(true);
    expect(insight.spreadAcceptable).toBe(true);
    expect(insight.paperEligible).toBe(true);
  });

  it('NEVER grants Grade A on score >= 75 alone when liquidity < $1M, spread > 0.15%, or BTC is risk_off', () => {
    const registry = mergeUnifiedStrategyRegistry();
    const lowLiq = evaluateCoinProInsights(
      makeSampleCoin({ totalScore: 88, quoteVolume: 450_000 }),
      HEALTHY_BTC,
      registry,
      Date.now()
    );
    expect(lowLiq.grade).not.toBe('A');

    const wideSpread = evaluateCoinProInsights(
      makeSampleCoin({
        totalScore: 88,
        ignition: { ...makeSampleCoin().ignition, spreadPct: 0.24 },
      }),
      HEALTHY_BTC,
      registry,
      Date.now()
    );
    expect(wideSpread.grade).not.toBe('A');

    const riskOffBtc: BtcRegimeSnapshot = {
      ...HEALTHY_BTC,
      regime: 'risk_off',
      blockNewAltcoinAlerts: true,
    } as BtcRegimeSnapshot;
    const blocked = evaluateCoinProInsights(
      makeSampleCoin({ totalScore: 90 }),
      riskOffBtc,
      registry,
      Date.now()
    );
    expect(blocked.grade).not.toBe('A');
    expect(blocked.btcContext.blocksNewEntries).toBe(true);
  });

  it('treats missing strategy fields as insufficientData (never scored positive)', () => {
    const registry = mergeUnifiedStrategyRegistry();
    const sparse = evaluateCoinProInsights(
      makeSampleCoin({
        totalScore: 78,
        quoteVolume: 0,
        momentumConfirmation: undefined,
      }),
      HEALTHY_BTC,
      registry,
      Date.now()
    );
    expect(sparse.grade).toBe('REJECT');
    const momConfVote = sparse.strategyVotes.find((v) => v.id === 'momentumConfirmation');
    expect(momConfVote?.insufficientData).toBe(true);
    expect(momConfVote?.aligned).toBe(false);
    expect(momConfVote?.score).toBe(0);
  });

  it('produces consistent snapshot counts and top3 for PRO & Classic summary', () => {
    const snapshot = buildProInsightsSnapshot(
      [
        makeSampleCoin({ symbol: 'SOLUSDT', totalScore: 85 }),
        makeSampleCoin({ symbol: 'ETHUSDT', quoteVolume: 800_000, totalScore: 70 }),
        makeSampleCoin({ symbol: 'DEADUSDT', quoteVolume: 120_000, totalScore: 82 }),
      ],
      HEALTHY_BTC
    );
    expect(snapshot.gradeCounts.A).toBe(1);
    expect(snapshot.gradeCounts.B).toBe(1);
    expect(snapshot.gradeCounts.REJECT).toBe(1);
    expect(snapshot.top3.map((x) => x.symbol)).toEqual(['SOLUSDT', 'ETHUSDT']);
    expect(snapshot.dataSource).toBe('LIVE MARKET DATA');
  });
});

describe('PRO Database DDL & Telegram Card Integration', () => {
  it('defines idempotent normalized CREATE TABLE IF NOT EXISTS DDL for all 11 PRO tables', async () => {
    const ddlText = PRO_DATABASE_DDL.join('\n');
    const requiredTables = [
      'strategies',
      'strategy_versions',
      'strategy_evaluations',
      'unified_signals',
      'paper_wallets',
      'paper_positions',
      'paper_trades',
      'paper_trade_events',
      'performance_snapshots',
      'telegram_delivery_logs',
      'system_health_logs',
    ];
    for (const table of requiredTables) {
      expect(ddlText).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }
    const res = await ensureProDatabaseSchema(null);
    expect(res.ok).toBe(false);
  });

  it('formats Telegram RTL card including PRO grade, aligned count, BTC 5m/15m/1h context, and warnings', () => {
    const html = formatTelegramAlertText({
      symbol: 'SOLUSDT',
      strategy: 'scalpingExplosion',
      alertType: 'IGNITION ENTRY',
      alertTypeAr: 'شرارة انطلاق موحدة',
      score: 84,
      price: 150,
      timeframe: '5m',
      status: 'Ready',
      statusAr: 'جاهز',
      indicatorsSummary: 'RSI 60 | Vol 2.2x',
      reason: 'Multi-engine alignment',
      reasonAr: 'توافق 5 استراتيجيات مع السيولة',
      riskFactors: 'Normal volatility',
      riskFactorsAr: 'مراقبة وقف الخسارة',
      binanceUrl: 'https://www.binance.com/en/trade/SOL_USDT?type=spot',
      proGrade: 'A',
      proAlignedCount: 6,
      proConflictingCount: 1,
      proBtcContextText: 'risk_on | 5m:+0.18% 15m:+0.42% 1h:+0.85%',
      proWarnings: ['تأكد من ثبات الحجم عند الإغلاق'],
    });
    expect(html).toContain('PRO Grade A');
    expect(html).toContain('risk_on | 5m:+0.18%');
    expect(html).toContain('تأكد من ثبات الحجم عند الإغلاق');
  });
});
