import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PRE_EXPLOSION_WEIGHTS } from '../src/engine/defaultSettings.ts';
import { calcIndicators } from '../src/engine/indicators.ts';
import {
  answerFiveTradeQuestions,
  applyAdaptiveRecommendations,
  buildQuantStrategyPlaybooks,
  buildUnifiedPerformanceLedger,
  evaluateAdaptiveIntelligence,
  huntEarlyOpportunities,
  resetAdaptiveToBaseline,
  runStrategyLabExperiment,
} from '../src/engine/quantIntelligence.ts';
import {
  compareByEntryProximity,
  computeUnifiedScore,
} from '../src/engine/scoring.ts';
import {
  evaluateBreakout,
  evaluateEarlyDetection,
  evaluateExplosion,
  evaluateIgnitionConfluence,
  evaluateMomentum,
  evaluateMultiTimeframe,
  evaluatePreBreakout,
  evaluatePumpCandidate,
  evaluateScalping,
  evaluateScalpingExplosion,
} from '../src/engine/strategies.ts';
import type {
  Candle,
  PaperTradePosition,
  TrackedSignalRecord,
  UnifiedScanResult,
} from '../src/engine/types.ts';
import { StateStorage } from '../server/storage.ts';

function makeCandles(count = 220): Candle[] {
  const out: Candle[] = [];
  let price = 100;
  const start = 1_700_000_000_000;
  for (let i = 0; i < count; i++) {
    const step = i % 15 === 0 ? 1.015 : i % 7 === 0 ? 0.992 : 1.003;
    const o = price;
    const c = o * step;
    const h = Math.max(o, c) * 1.004;
    const l = Math.min(o, c) * 0.996;
    out.push({
      openTime: start + i * 900_000,
      closeTime: start + (i + 1) * 900_000 - 1,
      o,
      h,
      l,
      c,
      v: i % 15 === 0 ? 3200 : 1100,
      quoteVol: (i % 15 === 0 ? 3200 : 1100) * c,
      takerBuyVol: (i % 15 === 0 ? 3200 : 1100) * 0.62,
      tradesCount: i % 15 === 0 ? 360 : 160,
    });
    price = c;
  }
  return out;
}

function makeTrackedSignal(
  overrides: Partial<TrackedSignalRecord>
): TrackedSignalRecord {
  const now = 1_700_050_000_000;
  const isActive = overrides.status === 'active';
  const isSl = overrides.status === 'sl_hit';
  return {
    id: `sig-${Math.random()}`,
    symbol: 'SOLUSDT',
    baseAsset: 'SOL',
    strategy: 'scalpingExplosion',
    timeframe: '15m',
    source: 'telegram',
    score: 84,
    reliabilityScore: 81,
    alertType: 'IGNITION ENTRY',
    alertTypeAr: 'بداية انفجار',
    entryPrice: 100,
    stopLoss: 97,
    tp1: 103,
    tp2: 106,
    tp3: 110,
    riskRewardRatio: 2.0,
    currentPrice: isActive ? 100.4 : isSl ? 97.2 : 103.2,
    highestPrice: isActive ? 100.8 : isSl ? 100.5 : 103.5,
    lowestPrice: isSl ? 96.9 : 99.6,
    currentPnlPct: isActive ? 0.4 : isSl ? -2.8 : 3.2,
    maxGainPct: isActive ? 0.8 : isSl ? 0.5 : 3.5,
    status: 'tp1_hit',
    tp1HitAt: isActive || isSl ? undefined : now + 45 * 60_000,
    createdAt: now,
    updatedAt: now + (isActive ? 5 * 60_000 : 45 * 60_000),
    closedAt: isActive ? undefined : now + 45 * 60_000,
    ...overrides,
  };
}

function makePaperPos(
  overrides: Partial<PaperTradePosition>
): PaperTradePosition {
  const now = 1_700_060_000_000;
  return {
    id: `pos-${Math.random()}`,
    symbol: 'AVAXUSDT',
    baseAsset: 'AVAX',
    timeframe: '15m',
    stageAtEntry: 'PREBREAKOUT (15m)',
    scoreAtEntry: 79,
    entryPrice: 30,
    initialQty: 10,
    remainingQty: 0,
    initialNotionalUsd: 300,
    stopLoss: 29.1,
    currentStopLoss: 29.1,
    tp1: 31.2,
    tp2: 32.4,
    tp3: 33.8,
    tp1Hit: true,
    tp2Hit: false,
    tp3Hit: false,
    currentPrice: 31.2,
    realizedPnlUsd: 11.4,
    unrealizedPnlUsd: 0,
    netPnlUsd: 11.4,
    netPnlPct: 3.8,
    feesPaidUsd: 0.6,
    status: 'closed_tp3',
    executionMode: 'paper',
    openedAt: now,
    updatedAt: now + 30 * 60_000,
    closedAt: now + 30 * 60_000,
    ...overrides,
  };
}

const BASE_TEST_CANDLES = makeCandles(220);

function makeScanCoin(overrides: Partial<UnifiedScanResult>): UnifiedScanResult {
  const sym = overrides.symbol || 'SOLUSDT';
  const baseAsset = sym.replace('USDT', '');
  const ind = calcIndicators(BASE_TEST_CANDLES);
  const earlyDetection = evaluateEarlyDetection(
    BASE_TEST_CANDLES,
    '15m',
    ind,
    '1h',
    ind
  );
  const explosion = evaluateExplosion(ind, {
    timeframe: '1h',
    rsiThreshold: 22,
    bbPeriod: 20,
    bbStdDev: 2,
    stochPeriod: 14,
    relVolThreshold: 1.5,
  });
  const preBreakout = evaluatePreBreakout(BASE_TEST_CANDLES, ind, '15m');
  const momentum = evaluateMomentum(BASE_TEST_CANDLES, ind, '15m');
  const scalping = evaluateScalping(ind, '5m');
  const scalpingExplosion = evaluateScalpingExplosion(BASE_TEST_CANDLES, ind, '5m');
  const breakout = evaluateBreakout(BASE_TEST_CANDLES, ind, '15m');
  const mtf = evaluateMultiTimeframe('15m', '1h', ind, ind);

  const unified = computeUnifiedScore({
    quoteVolume24h: 48_000_000,
    primaryIndicators: ind,
    scalpingExplosion,
    earlyDetection,
    explosion,
    preBreakout,
    momentum,
    scalping,
    breakout,
    mtf,
  });

  const ignition = evaluateIgnitionConfluence({
    scalpCandles: BASE_TEST_CANDLES,
    scalpInd: ind,
    primaryInd: ind,
    scalpingExplosion,
    scalping,
    preBreakout,
    earlyDetection,
    explosion,
    momentum,
    breakout,
    mtf,
    livePrice: ind.lastClose,
    entryPrice: unified.referenceLevels.entryPrice,
  });

  const pumpCandidate = evaluatePumpCandidate({
    candles: BASE_TEST_CANDLES,
    ind,
    confirmInd: ind,
    timeframe: '15m',
    preBreakout,
    earlyDetection,
    priceChange24hPct: 4.2,
    takerBuyPct: 64,
    tradesSurgeRatio: 2.1,
  });

  const base: UnifiedScanResult = {
    symbol: sym,
    baseAsset,
    rank: 1,
    price: ind.lastClose,
    entryPrice: unified.referenceLevels.entryPrice,
    priceChangePercent: 4.2,
    quoteVolume: 48_000_000,
    volume24h: 320_000,
    binanceUrl: `https://www.binance.com/en/trade/${baseAsset}_USDT?type=spot`,
    updatedAt: 1_700_070_000_000,
    sparkline: BASE_TEST_CANDLES.slice(-24).map((c) => c.c),
    primaryIndicators: {
      ...ind,
      rsi: 59,
      volumeRatio20: 2.2,
      volumeRatio50: 1.9,
      bollinger: {
        ...ind.bollinger,
        widthPercentile: 16,
      },
    },
    scalpingExplosion: {
      ...scalpingExplosion,
      score: 85,
      phase: 'ignition_starting',
    },
    ignition: {
      ...ignition,
      score: 87,
      stage: 'ignition_entry',
      alignedStrategiesCount: 6,
      totalStrategies: 8,
      takerBuyPct: 64.5,
      prevTakerBuyPct: 58.2,
      tradesSurgeRatio: 2.4,
      spreadPct: 0.032,
      orderbookBuyPct: 61,
      bbCompressionPct: 16,
      distanceToEntryPct: 0.25,
      entryProximityAr: 'ضمن نطاق الدخول المثالي (+0.25%)',
      entryProximityEn: 'Inside optimal entry zone (+0.25%)',
      ladderPhase: 'in_entry_zone',
    },
    pumpCandidate: {
      ...pumpCandidate,
      score: 82,
      stage: 'imminent_pump_setup',
      compressionPercentile: 16,
      volumeAccumulationRatio: 2.1,
      takerBuyPct: 64,
      tradesSurgeRatio: 2.3,
      distanceToBreakoutPct: 0.7,
      alreadyExtended: false,
    },
    earlyDetection: {
      ...earlyDetection,
      classification: 'Near Breakout',
      classificationAr: 'قريب من الاختراق',
      score: 82,
      reasonsAr: ['ضغط بولينجر إيجابي'],
      reasonsEn: ['Positive BB squeeze'],
    },
    explosion,
    preBreakout: {
      ...preBreakout,
      score: 84,
      reasonsAr: ['تجميع صامت'],
      reasonsEn: ['Quiet accumulation'],
    },
    momentum: {
      ...momentum,
      score: 79,
    },
    scalping: {
      ...scalping,
      score: 77,
    },
    breakout: {
      ...breakout,
      score: 74,
    },
    mtf: {
      ...mtf,
      aligned: true,
      score: 82,
    },
    totalScore: 86,
    grade: 'very_high_alignment',
    gradeAr: 'قوي جداً',
    gradeEn: 'Strong',
    riskLevel: 'low',
    riskLevelAr: 'منخفضة',
    riskLevelEn: 'Low',
    reliabilityScore: 84,
    reliabilityTier: 'elite_dependable',
    reliabilityLabelAr: 'نخبة موثوقة',
    reliabilityLabelEn: 'Elite Dependable',
    scoreBreakdown: unified.scoreBreakdown,
    penalties: [],
    appearanceReasonsAr: ['توافق 6 استراتيجيات وتدفق شراء قوي'],
    appearanceReasonsEn: ['6/8 engine alignment & strong taker buy flow'],
    negativeFactorsAr: [],
    negativeFactorsEn: [],
    referenceLevels: unified.referenceLevels,
    unusualVolume: true,
    ...overrides,
  };

  return base;
}

describe('SCALPINGDZ QUANT INTELLIGENCE Engine', () => {
  it('Phase 1: builds Unified Performance Ledger across tracked signals and spot positions with failure patterns', () => {
    const signals: TrackedSignalRecord[] = [
      makeTrackedSignal({ id: 's1', strategy: 'scalpingExplosion', status: 'tp1_hit' }),
      makeTrackedSignal({ id: 's2', strategy: 'scalpingExplosion', status: 'tp2_hit', currentPnlPct: 5.1 }),
      makeTrackedSignal({
        id: 's3',
        strategy: 'scalpingExplosion',
        status: 'sl_hit',
        currentPnlPct: -2.8,
        createdAt: 1_700_050_000_000,
        closedAt: 1_700_050_600_000, // 10 min fast whipsaw
      }),
      makeTrackedSignal({ id: 's4', strategy: 'earlyDetection', status: 'active' }),
    ];

    const positions: PaperTradePosition[] = [
      makePaperPos({ id: 'p1', stageAtEntry: 'PREBREAKOUT (15m)', netPnlUsd: 18, netPnlPct: 4.5, status: 'closed_tp3' }),
      makePaperPos({ id: 'p2', stageAtEntry: 'PREBREAKOUT (15m)', netPnlUsd: 12, netPnlPct: 3.0, status: 'closed_tp3' }),
      makePaperPos({ id: 'p3', stageAtEntry: 'PREBREAKOUT (15m)', netPnlUsd: 10, netPnlPct: 2.5, status: 'closed_tp3' }),
    ];

    const ledger = buildUnifiedPerformanceLedger({
      trackedSignals: signals,
      paperPositions: positions,
      nowMs: 1_700_080_000_000,
    });

    expect(ledger.totalRecords).toBe(7);
    expect(ledger.resolvedRecords).toBe(6);
    expect(ledger.activeRecords).toBe(1);
    expect(ledger.overallWinRatePct).toBeCloseTo(83.3, 1);
    expect(ledger.overallProfitFactor).toBeGreaterThan(1.5);
    expect(ledger.failurePatterns.length).toBe(1);
    expect(ledger.failurePatterns[0].key).toBe('fast_whipsaw_sl');

    const preBrk = ledger.strategies.find((s) => s.strategyKey === 'preBreakout');
    expect(preBrk?.resolvedCount).toBe(3);
    expect(preBrk?.healthStatus).toBe('strong');
  });

  it('Phase 2 & 5Q Engine: answers all 5 core questions accurately and filters Early Opportunity Hunter', () => {
    const eliteCoin = makeScanCoin({
      symbol: 'SOLUSDT',
      totalScore: 90,
      reliabilityScore: 88,
      reliabilityTier: 'elite_dependable',
    });
    const secondaryCoin = makeScanCoin({
      symbol: 'ADAUSDT',
      totalScore: 75,
      reliabilityScore: 71,
      reliabilityTier: 'strong_verified',
      primaryIndicators: {
        ...eliteCoin.primaryIndicators,
        rsi: 66,
      },
    });
    const overheatedCoin = makeScanCoin({
      symbol: 'DOGEUSDT',
      totalScore: 80,
      reliabilityScore: 60,
      primaryIndicators: {
        ...eliteCoin.primaryIndicators,
        rsi: 78,
      },
      ignition: {
        ...eliteCoin.ignition,
        stage: 'late_chasing',
      },
      pumpCandidate: {
        ...eliteCoin.pumpCandidate!,
        alreadyExtended: true,
      },
    });

    const ledger = buildUnifiedPerformanceLedger({
      trackedSignals: [
        makeTrackedSignal({ strategy: 'scalpingExplosion', status: 'tp1_hit' }),
        makeTrackedSignal({ strategy: 'scalpingExplosion', status: 'tp2_hit' }),
        makeTrackedSignal({ strategy: 'scalpingExplosion', status: 'tp1_hit' }),
      ],
      paperPositions: [],
    });

    const allResults = [secondaryCoin, overheatedCoin, eliteCoin];

    const fiveQSecondary = answerFiveTradeQuestions({
      coin: secondaryCoin,
      allResults,
      ledger,
    });
    expect(fiveQSecondary.q4BetterAlternative.hasBetter).toBe(true);
    expect(fiveQSecondary.q4BetterAlternative.betterSymbol).toBe('SOLUSDT');
    expect(fiveQSecondary.q1WhyCoin.pointsAr.length).toBeGreaterThanOrEqual(3);
    expect(fiveQSecondary.q2WhyTiming.remainingCandleTextAr).toContain('متبقي');
    expect(fiveQSecondary.q3FailureRisks.invalidationPrice).toBeGreaterThan(0);
    expect(fiveQSecondary.q5LearnedFromPast.strategySampleCount).toBe(3);

    const fiveQElite = answerFiveTradeQuestions({
      coin: eliteCoin,
      allResults,
      ledger,
    });
    expect(fiveQElite.q4BetterAlternative.hasBetter).toBe(false);
    expect(fiveQElite.verdictAction).toBe('enter_now');

    const squeezeCoin = makeScanCoin({
      symbol: 'LINKUSDT',
      totalScore: 79,
      reliabilityScore: 76,
      ignition: {
        ...eliteCoin.ignition,
        stage: 'pre_ignition',
        distanceToEntryPct: 1.4,
      },
      primaryIndicators: {
        ...eliteCoin.primaryIndicators,
        bollinger: {
          ...eliteCoin.primaryIndicators.bollinger,
          widthPercentile: 12,
        },
      },
    });

    const developingCoin = makeScanCoin({
      symbol: 'XRPUSDT',
      totalScore: 48,
      reliabilityScore: 49,
      reliabilityTier: 'moderate_watch',
      preBreakout: {
        ...eliteCoin.preBreakout,
        score: 48,
      },
      ignition: {
        ...eliteCoin.ignition,
        stage: 'pre_ignition',
        distanceToEntryPct: 1.9,
        ladderPhase: 'waiting_pullback',
      },
    });

    const nowAnchor = 1_700_070_000_000;
    const earlyList = huntEarlyOpportunities({
      results: [...allResults, squeezeCoin, developingCoin],
      ledger,
      nowMs: nowAnchor,
    });
    expect(earlyList.some((x) => x.symbol === 'SOLUSDT')).toBe(true);
    expect(earlyList.some((x) => x.symbol === 'XRPUSDT')).toBe(true);
    expect(earlyList.some((x) => x.symbol === 'DOGEUSDT')).toBe(false);
    // Developing watchlist pair ranks cleanly below elite/strong setups
    const solIdx = earlyList.findIndex((x) => x.symbol === 'SOLUSDT');
    const xrpIdx = earlyList.findIndex((x) => x.symbol === 'XRPUSDT');
    expect(solIdx).toBeLessThan(xrpIdx);

    const first = earlyList[0];
    expect(first.triggerDeadlineMs).toBeGreaterThan(nowAnchor);
    expect(first.triggerReasonAr.length).toBeGreaterThan(15);
    expect(first.convincingProofAr.length).toBe(3);
    expect(first.entryPlan.tp1).toBeGreaterThan(first.entryPlan.optimalEntry);
    expect(first.entryPlan.optimalEntry).toBeGreaterThan(first.entryPlan.invalidation);

    // Entry proximity sort prioritizes non-chasing in-entry-zone coins closest to optimal entry
    const proximitySorted = [overheatedCoin, developingCoin, squeezeCoin, eliteCoin].sort(
      compareByEntryProximity
    );
    expect(proximitySorted[0].symbol).toBe('SOLUSDT');
    expect(proximitySorted[proximitySorted.length - 1].symbol).toBe('DOGEUSDT');

    const playbooks = buildQuantStrategyPlaybooks(ledger, earlyList);
    expect(playbooks).toHaveLength(4);
    expect(playbooks.some((p) => p.id === 'instant_ignition')).toBe(true);
    expect(playbooks.some((p) => p.id === 'pre_explosion_squeeze')).toBe(true);
  });

  it('Phase 3 & 4: Strategy Lab enforces safety gate and Adaptive Intelligence respects strict bounds and rollback', () => {
    const candles = makeCandles(220);
    const exp = runStrategyLabExperiment({
      candles,
      symbol: 'SOLUSDT',
      timeframe: '15m',
      strategy: 'earlyDetection',
      hypothesisName: 'Tighter Threshold Test',
      baselineMinScore: 60,
      candidateMinScore: 99, // impossibly high -> should reject due to < 3 trades
      candidateHoldingBars: 8,
    });
    expect(exp.approvedForDeploy).toBe(false);
    expect(exp.gateReasonEn).toContain('Rejected');

    // Insufficient closed data -> adjustments remain locked
    const emptyLedger = buildUnifiedPerformanceLedger({
      trackedSignals: [makeTrackedSignal({ status: 'tp1_hit' })],
      paperPositions: [],
    });
    const lockedAdaptive = evaluateAdaptiveIntelligence({
      ledger: emptyLedger,
      experiments: [],
      currentWeights: DEFAULT_PRE_EXPLOSION_WEIGHTS,
      currentMinEntryScore: 72,
    });
    expect(
      lockedAdaptive.adjustments.every((a) => a.status === 'locked_insufficient_data')
    ).toBe(true);

    // Rich ledger -> produces bounded recommendations and supports apply + baseline reset
    const richLedger = buildUnifiedPerformanceLedger({
      trackedSignals: [
        makeTrackedSignal({ id: 'a1', strategy: 'scalpingExplosion', status: 'tp1_hit' }),
        makeTrackedSignal({ id: 'a2', strategy: 'scalpingExplosion', status: 'tp2_hit' }),
        makeTrackedSignal({ id: 'a3', strategy: 'scalpingExplosion', status: 'tp1_hit' }),
        makeTrackedSignal({ id: 'a4', strategy: 'scalpingExplosion', status: 'tp3_hit' }),
      ],
      paperPositions: [
        makePaperPos({ id: 'b1', stageAtEntry: 'PREBREAKOUT (15m)', netPnlUsd: 15, status: 'closed_tp3' }),
        makePaperPos({ id: 'b2', stageAtEntry: 'PREBREAKOUT (15m)', netPnlUsd: 14, status: 'closed_tp3' }),
        makePaperPos({ id: 'b3', stageAtEntry: 'PREBREAKOUT (15m)', netPnlUsd: 12, status: 'closed_tp3' }),
        makePaperPos({ id: 'b4', stageAtEntry: 'PREBREAKOUT (15m)', netPnlUsd: 10, status: 'closed_tp3' }),
      ],
    });

    const evaluated = evaluateAdaptiveIntelligence({
      ledger: richLedger,
      experiments: [],
      currentWeights: DEFAULT_PRE_EXPLOSION_WEIGHTS,
      currentMinEntryScore: 72,
    });
    const squeezeAdj = evaluated.adjustments.find((a) => a.paramKey === 'squeeze');
    expect(squeezeAdj?.status).toBe('recommended');
    expect(squeezeAdj?.recommendedValue).toBeGreaterThanOrEqual(squeezeAdj!.minBound);
    expect(squeezeAdj?.recommendedValue).toBeLessThanOrEqual(squeezeAdj!.maxBound);

    const applied = applyAdaptiveRecommendations({
      state: evaluated,
      currentWeights: DEFAULT_PRE_EXPLOSION_WEIGHTS,
      currentMinEntryScore: 72,
      actor: 'admin',
    });
    expect(applied.appliedCount).toBeGreaterThan(0);
    expect(applied.nextState.auditTrail[0]?.action).toBe('apply');

    const reset = resetAdaptiveToBaseline({
      prevState: applied.nextState,
      actor: 'admin',
    });
    expect(reset.baselineWeights).toEqual(DEFAULT_PRE_EXPLOSION_WEIGHTS);
    expect(reset.baselineMinEntryScore).toBe(72);
    expect(reset.nextState.auditTrail[0]?.action).toBe('reset');

    // Persistence verification
    const tmpDb = path.join(os.tmpdir(), `quant-intel-${Date.now()}.json`);
    const store = new StateStorage(tmpDb);
    store.addQuantExperiment(exp);
    store.updateAdaptiveState(reset.nextState);
    const reloaded = new StateStorage(tmpDb).getQuantIntelligence();
    expect(reloaded.experiments.length).toBe(1);
    expect(reloaded.adaptiveState.auditTrail[0]?.action).toBe('reset');
    fs.rmSync(tmpDb, { force: true });
  });
});
