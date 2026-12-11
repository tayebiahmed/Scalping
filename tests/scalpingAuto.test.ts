import { describe, expect, it } from 'vitest';
import {
  computeAdaptiveSpotExitLevels,
  computeConfiguredSignalExitLevels,
  computeDynamicOrderSizeUsd,
  computePinnedScalpExitLevels,
  evaluateAutoBotInspectionList,
  evaluateConditionBasedAutoScanner,
  evaluateLiveProtectionGuards,
  evaluatePinnedCoinScalpSetup,
  evaluatePreExecutionLiquidity,
  evaluateQueuedAutoOpportunities,
  evaluateScalpEntryPriceTrigger,
  evaluateSmartConditionalDca,
  evaluateSmartScalpSniperEntry,
  evaluateStagnantPositionExit,
  evaluateTargetProfitFeasibility,
  extractMonitoredAutoWatchlist,
  extractSuggestedScalpingCoins,
  extractTopStrategyOpportunities,
  FAMOUS_VOLATILE_SCALP_SYMBOLS,
  isFamousVolatileScalpPair,
  normalizeUsdtSymbol,
  rankSmartAutoScalpCandidates,
  resolveAdaptiveOrderSizeForBalance,
  selectBestPaperScalpingSetup,
  selectBestSuggestedScalpRotationTarget,
  selectSingleStrongestSpotOpportunity,
  selectSmartAutoScalpCandidate,
  summarizeOpportunityFilterDiagnostics,
  validateAutoTradingBalanceGate,
  type VerifiedExternalSignalRef,
} from '../src/engine/scalpingAuto.ts';
import { createInitialPaperPortfolio, openPaperPosition } from '../src/engine/paperTrading.ts';
import type { BtcRegimeSnapshot, UnifiedScanResult } from '../src/engine/types.ts';

function makeResult(overrides: Record<string, unknown> = {}) {
  const base = {
    reliabilityScore: 82,
    riskLevel: 'medium',
    quoteVolume: 25_000_000,
    preExplosion: { dataQuality: 'complete', closedCandlesOnly: true, mtfMatrix: { hasConflict: false, alignmentScore: 72 } },
    ignition: {
      stage: 'ignition_entry',
      alignedStrategiesCount: 3,
      takerBuyPct: 56,
      spreadPct: 0.05,
      orderbookBuyPct: 55,
    },
    mtf: { aligned: true },
    scalpingByTimeframe: {
      '3m': { timeframe: '3m', score: 84, metConditions: Array(6).fill({}) },
      '5m': { timeframe: '5m', score: 90, metConditions: Array(6).fill({}) },
      '15m': { timeframe: '15m', score: 85, metConditions: Array(6).fill({}) },
    },
    scalpingExplosionByTimeframe: {
      '3m': { timeframe: '3m', score: 80, phase: 'ignition_starting', volumeSurgeRatio: 1.3, impulseAtrMultiple: 0.8, rsi: 58, macdHistogram: 0.2, brokeMicroResistance: true, brokeUpperBand: false },
      '5m': { timeframe: '5m', score: 86, phase: 'exploding_now', volumeSurgeRatio: 1.6, impulseAtrMultiple: 1.1, rsi: 63, macdHistogram: 0.4, brokeMicroResistance: true, brokeUpperBand: true },
      '15m': { timeframe: '15m', score: 78, phase: 'consolidating', volumeSurgeRatio: 1.1, impulseAtrMultiple: 0.2, rsi: 55, macdHistogram: 0.1, brokeMicroResistance: false, brokeUpperBand: false },
    },
  };
  return { ...base, ...overrides } as unknown as Pick<
    UnifiedScanResult,
    'scalpingByTimeframe' | 'scalpingExplosionByTimeframe' | 'reliabilityScore' |
    'riskLevel' | 'ignition' | 'mtf' | 'quoteVolume' | 'preExplosion'
  >;
}

function makeFullScanResult(
  symbol: string,
  overrides: Record<string, unknown> = {}
): UnifiedScanResult {
  const base = {
    symbol,
    baseAsset: symbol.replace(/USDT$/, ''),
    price: 100,
    priceChangePercent: 4.5,
    quoteVolume: 25_000_000,
    totalScore: 84,
    reliabilityScore: 86,
    riskLevel: 'medium',
    gradeEn: 'Strong',
    primaryIndicators: { volumeRatio20: 2.1, rsi: 60 },
    referenceLevels: {
      entryPrice: 100,
      stopLoss: 97,
      tp1: 104,
      tp2: 107,
      tp3: 111,
      riskRewardRatio: 2.3,
    },
    preExplosion: {
      preExplosionScore: 78,
      dataQuality: 'complete',
      closedCandlesOnly: true,
      mtfMatrix: { hasConflict: false, alignmentScore: 75 },
      lifecycle: { transitionReasonAr: 'تراكم قبل الاختراق', transitionReasonEn: 'Pre-breakout accumulation' },
    },
    preBreakout: { timeframe: '15m', score: 76, reasonsAr: ['انضغاط'], reasonsEn: ['Compression'] },
    breakout: { timeframe: '15m', score: 81, phase: 'confirmed_breakout', phaseAr: 'اختراق', phaseEn: 'Breakout', reasonsAr: ['اختراق واضح'], reasonsEn: ['Clean breakout'] },
    momentum: { timeframe: '1h', score: 79, phase: 'rising', phaseAr: 'صاعد', phaseEn: 'Rising', reasonsAr: ['زخم إيجابي'], reasonsEn: ['Positive momentum'] },
    scalping: { timeframe: '5m', score: 88, metConditions: Array(6).fill({}), reasonsAr: ['توافق سكالبينغ'], reasonsEn: ['Scalping confluence'] },
    scalpingExplosion: { timeframe: '5m', score: 85, phase: 'exploding_now', phaseAr: 'انفجار', phaseEn: 'Exploding', reasonsAr: ['قفزة سيولة'], reasonsEn: ['Volume surge'] },
    earlyDetection: { timeframe: '1h', score: 70, classification: 'Accumulation', reasonsAr: ['تجميع'], reasonsEn: ['Accumulation'] },
    ignition: {
      stage: 'ignition_entry',
      alignedStrategiesCount: 4,
      totalStrategies: 7,
      takerBuyPct: 58,
      prevTakerBuyPct: 54,
      tradesSurgeRatio: 1.8,
      spreadPct: 0.04,
      orderbookBuyPct: 57,
    },
    mtf: { aligned: true },
    scalpingByTimeframe: {
      '5m': { timeframe: '5m', score: 88, metConditions: Array(6).fill({}) },
    },
    scalpingExplosionByTimeframe: {
      '5m': { timeframe: '5m', score: 86, phase: 'exploding_now', volumeSurgeRatio: 1.6, impulseAtrMultiple: 1.0, rsi: 62, macdHistogram: 0.3, brokeMicroResistance: true, brokeUpperBand: true },
    },
  };
  return { ...base, ...overrides } as unknown as UnifiedScanResult;
}

describe('Paper scalping timeframe selector', () => {
  it('chooses the strongest fully-qualified setup from 3m, 5m, and 15m', () => {
    const selected = selectBestPaperScalpingSetup(makeResult());
    expect(selected?.timeframe).toBe('5m');
    expect(selected?.combinedScore).toBe(88);
  });

  it('rejects weak reliability, high risk, or unaligned market structure', () => {
    expect(selectBestPaperScalpingSetup(makeResult({ reliabilityScore: 74 }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({ riskLevel: 'high' }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({ mtf: { aligned: false } }))).toBeNull();
  });

  it('rejects insufficient liquidity and weak order-flow confluence', () => {
    expect(selectBestPaperScalpingSetup(makeResult({ quoteVolume: 999_999 }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({
      ignition: { stage: 'ignition_entry', alignedStrategiesCount: 1, takerBuyPct: 56, spreadPct: 0.05, orderbookBuyPct: 55 },
    }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({
      ignition: { stage: 'ignition_entry', alignedStrategiesCount: 3, takerBuyPct: 49, spreadPct: 0.05, orderbookBuyPct: 55 },
    }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({
      ignition: { stage: 'ignition_entry', alignedStrategiesCount: 3, takerBuyPct: 56, spreadPct: 0.2, orderbookBuyPct: 55 },
    }))).toBeNull();
  });

  it('rejects late, exhausted, or merely consolidating setups', () => {
    expect(selectBestPaperScalpingSetup(makeResult({
      ignition: { stage: 'late_chasing', alignedStrategiesCount: 3, takerBuyPct: 56, spreadPct: 0.05, orderbookBuyPct: 55 },
    }))).toBeNull();
    const result = makeResult({
      scalpingExplosionByTimeframe: {
        '3m': { timeframe: '3m', score: 90, phase: 'overextended_exhaustion', volumeSurgeRatio: 1.5, impulseAtrMultiple: 1, rsi: 70, macdHistogram: 0.3, brokeMicroResistance: true, brokeUpperBand: true },
        '5m': { timeframe: '5m', score: 70, phase: 'consolidating', volumeSurgeRatio: 1.2, impulseAtrMultiple: 0.5, rsi: 60, macdHistogram: 0.2, brokeMicroResistance: true, brokeUpperBand: false },
        '15m': { timeframe: '15m', score: 70, phase: 'consolidating', volumeSurgeRatio: 1.2, impulseAtrMultiple: 0.5, rsi: 60, macdHistogram: 0.2, brokeMicroResistance: true, brokeUpperBand: false },
      },
    });
    expect(selectBestPaperScalpingSetup(result)).toBeNull();
  });

  it('never accepts a timeframe outside the supported set', () => {
    const result = makeResult({
      scalpingByTimeframe: {
        '1m': { timeframe: '1m', score: 99, metConditions: Array(7).fill({}) },
      },
      scalpingExplosionByTimeframe: {
        '1m': { timeframe: '1m', score: 99, phase: 'exploding_now' },
      },
    });
    expect(selectBestPaperScalpingSetup(result)).toBeNull();
  });
  it('rejects weak impulse confirmation even when raw strategy scores are high', () => {
    const result = makeResult({
      scalpingExplosionByTimeframe: {
        '3m': { timeframe: '3m', score: 90, phase: 'ignition_starting', volumeSurgeRatio: 0.9, impulseAtrMultiple: 0.8, rsi: 58, macdHistogram: 0.2, brokeMicroResistance: true, brokeUpperBand: false },
        '5m': { timeframe: '5m', score: 91, phase: 'exploding_now', volumeSurgeRatio: 1.4, impulseAtrMultiple: 0.8, rsi: 82, macdHistogram: 0.2, brokeMicroResistance: true, brokeUpperBand: true },
        '15m': { timeframe: '15m', score: 89, phase: 'ignition_starting', volumeSurgeRatio: 1.4, impulseAtrMultiple: 0.8, rsi: 58, macdHistogram: -0.1, brokeMicroResistance: true, brokeUpperBand: false },
      },
    });
    expect(selectBestPaperScalpingSetup(result)).toBeNull();
  });

  it('rejects weakening order flow and low trade participation', () => {
    expect(selectBestPaperScalpingSetup(makeResult({
      ignition: { stage: 'ignition_entry', alignedStrategiesCount: 3, takerBuyPct: 52, prevTakerBuyPct: 57, tradesSurgeRatio: 1.2, spreadPct: 0.05, orderbookBuyPct: 55 },
    }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({
      ignition: { stage: 'ignition_entry', alignedStrategiesCount: 3, takerBuyPct: 56, prevTakerBuyPct: 0, tradesSurgeRatio: 0.8, spreadPct: 0.05, orderbookBuyPct: 55 },
    }))).toBeNull();
  });

  it('requires complete closed-candle structure when the deeper layer is available', () => {
    expect(selectBestPaperScalpingSetup(makeResult({
      preExplosion: { dataQuality: 'partial', closedCandlesOnly: true, mtfMatrix: { hasConflict: false, alignmentScore: 80 } },
    }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({
      preExplosion: { dataQuality: 'complete', closedCandlesOnly: false, mtfMatrix: { hasConflict: false, alignmentScore: 80 } },
    }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({
      preExplosion: { dataQuality: 'complete', closedCandlesOnly: true, mtfMatrix: { hasConflict: true, alignmentScore: 80 } },
    }))).toBeNull();
  });
});

describe('extractTopStrategyOpportunities', () => {
  it('ranks ready multi-strategy opportunities ahead of filtered/open ones and computes profit % metrics', () => {
    const strong = makeFullScanResult('SOLUSDT');
    const breakoutOnly = makeFullScanResult('AVAXUSDT', {
      totalScore: 79,
      reliabilityScore: 81,
      scalpingByTimeframe: {},
      scalpingExplosionByTimeframe: {},
      scalpingExplosion: { timeframe: '5m', score: 50, phase: 'consolidating', phaseAr: '', phaseEn: '' },
      preExplosion: { preExplosionScore: 40, dataQuality: 'complete', closedCandlesOnly: true, mtfMatrix: { hasConflict: false, alignmentScore: 70 } },
      preBreakout: { timeframe: '15m', score: 45, reasonsAr: [], reasonsEn: [] },
      breakout: { timeframe: '15m', score: 85, phase: 'confirmed_breakout', phaseAr: 'اختراق', phaseEn: 'Breakout', reasonsAr: ['اختراق قوي'], reasonsEn: ['Strong breakout'] },
    });
    const highRisk = makeFullScanResult('DOGEUSDT', {
      riskLevel: 'high',
      totalScore: 95,
      reliabilityScore: 95,
    });

    const opportunities = extractTopStrategyOpportunities([highRisk, breakoutOnly, strong], {
      mode: 'smart_confluence',
      minScore: 70,
      openSymbols: new Set(['AVAXUSDT']),
    });

    expect(opportunities.length).toBe(3);
    expect(opportunities[0].symbol).toBe('SOLUSDT');
    expect(opportunities[0].eligibleForAuto).toBe(true);
    expect(opportunities[0].eligibilityState).toBe('ready');
    expect(opportunities[0].expectedTp1Pct).toBe(4);
    expect(opportunities[0].expectedTp3Pct).toBe(11);
    expect(opportunities[0].riskPct).toBe(3);

    const avax = opportunities.find((o) => o.symbol === 'AVAXUSDT');
    expect(avax?.eligibilityState).toBe('open');
    expect(avax?.strategyKey).toBe('breakout');

    const doge = opportunities.find((o) => o.symbol === 'DOGEUSDT');
    expect(doge?.eligibilityState).toBe('filtered');
    expect(doge?.eligibleForAuto).toBe(false);
  });

  it('respects cooldown and mode filtering (pre_explosion vs breakout_momentum)', () => {
    const nowMs = Date.now();
    const coin = makeFullScanResult('LINKUSDT', {
      scalpingByTimeframe: {},
      scalpingExplosionByTimeframe: {},
      scalpingExplosion: { timeframe: '5m', score: 40, phase: 'consolidating', phaseAr: '', phaseEn: '' },
      preExplosion: { preExplosionScore: 86, dataQuality: 'complete', closedCandlesOnly: true, mtfMatrix: { hasConflict: false, alignmentScore: 80 }, lifecycle: { transitionReasonAr: 'تراكم سيولة', transitionReasonEn: 'Liquidity build' } },
      breakout: { timeframe: '15m', score: 83, phase: 'confirmed_breakout', phaseAr: 'اختراق', phaseEn: 'Breakout', reasonsAr: ['اختراق'], reasonsEn: ['Breakout'] },
    });

    const preMode = extractTopStrategyOpportunities([coin], {
      mode: 'pre_explosion',
      cooldownLastAtBySymbol: new Map([['LINKUSDT', nowMs - 30_000]]),
      cooldownMs: 300_000,
      nowMs,
    });
    expect(preMode[0].strategyKey).toBe('preExplosion');
    expect(preMode[0].eligibilityState).toBe('cooldown');
    expect(preMode[0].eligibleForAuto).toBe(false);

    const brkMode = extractTopStrategyOpportunities([coin], {
      mode: 'breakout_momentum',
      nowMs,
    });
    expect(brkMode[0].strategyKey).toBe('breakout');
    expect(brkMode[0].eligibleForAuto).toBe(true);
  });

  it('picks a single strongest Spot-only candidate with 6 verified analysis pillars and skips leveraged tokens', () => {
    const leveraged = makeFullScanResult('BTCUPUSDT', { totalScore: 99, reliabilityScore: 99 });
    const sol = makeFullScanResult('SOLUSDT');
    const runnerUp = makeFullScanResult('ETHUSDT', { totalScore: 76, reliabilityScore: 78 });

    const single = selectSingleStrongestSpotOpportunity([leveraged, runnerUp, sol], {
      mode: 'smart_confluence',
      minScore: 72,
    });

    expect(single).not.toBeNull();
    expect(single?.symbol).toBe('SOLUSDT');
    expect(single?.spotOnly).toBe(true);
    expect(single?.pillars?.length).toBe(6);
    expect(single?.pillars?.every((p) => p.passed)).toBe(true);
  });

  it('enforces >=2 distinct strategies, 5m/15m/1h trend alignment, anti-chop, no-chasing pullback, and net-after-fees targets', () => {
    // Rule 1: Single strategy only (< 2 distinct strategies aligned) is filtered
    const singleStrat = makeFullScanResult('ONEUSDT', {
      ignition: {
        stage: 'ignition_entry',
        alignedStrategiesCount: 1,
        totalStrategies: 7,
        takerBuyPct: 58,
        prevTakerBuyPct: 54,
        tradesSurgeRatio: 1.5,
        spreadPct: 0.04,
        orderbookBuyPct: 56,
      },
      preExplosion: { preExplosionScore: 30, dataQuality: 'complete', closedCandlesOnly: true, mtfMatrix: { hasConflict: false, alignmentScore: 70 } },
      preBreakout: { timeframe: '15m', score: 30, reasonsAr: [], reasonsEn: [] },
      breakout: { timeframe: '15m', score: 85, phase: 'confirmed_breakout', phaseAr: '', phaseEn: '', reasonsAr: [], reasonsEn: [] },
      momentum: { timeframe: '1h', score: 40, phase: 'flat', phaseAr: '', phaseEn: '', reasonsAr: [], reasonsEn: [] },
      scalping: { timeframe: '5m', score: 45, metConditions: [], reasonsAr: [], reasonsEn: [] },
      scalpingExplosion: { timeframe: '5m', score: 40, phase: 'consolidating', phaseAr: '', phaseEn: '', reasonsAr: [], reasonsEn: [] },
      earlyDetection: { timeframe: '1h', score: 40, classification: 'Neutral', reasonsAr: [], reasonsEn: [] },
      scalpingByTimeframe: {},
      scalpingExplosionByTimeframe: {},
    });

    // Rule 2: Bearish 1h row blocks entry even when 5m and 15m are bullish
    const bearish1h = makeFullScanResult('MTFUSDT', {
      mtf: {
        aligned: true,
        rows: [
          { timeframe: '5m', trend: 'bullish' },
          { timeframe: '15m', trend: 'bullish' },
          { timeframe: '1h', trend: 'bearish' },
        ],
      },
    });

    // Rule 3: Weak volume / choppy market is filtered
    const choppy = makeFullScanResult('CHOPUSDT', {
      primaryIndicators: { volumeRatio20: 0.85, atrPct: 0.12, ema21SlopePct: -0.1, rsi: 55 },
    });

    // Rule 4: Extended pump (24h >= 18% or overbought RSI >= 73) is filtered
    const chasingPump = makeFullScanResult('PUMPUSDT', {
      priceChangePercent: 21.5,
      primaryIndicators: { volumeRatio20: 2.0, rsi: 76 },
    });

    // Rule 5: Insufficient target after round-trip fees + slippage is filtered
    const tinyTarget = makeFullScanResult('FEEUSDT', {
      referenceLevels: {
        entryPrice: 100,
        stopLoss: 97,
        tp1: 100.6,
        tp2: 101.2,
        tp3: 102.0,
        riskRewardRatio: 0.2,
      },
    });

    // Clean pullback setup passing all 5 gates
    const cleanPullback = makeFullScanResult('SUIUSDT', {
      price: 100,
      priceChangePercent: 3.2,
      primaryIndicators: { volumeRatio20: 1.9, atrPct: 1.1, ema21SlopePct: 0.25, rsi: 54, ema21: 99 },
      mtf: {
        aligned: true,
        rows: [
          { timeframe: '5m', trend: 'bullish' },
          { timeframe: '15m', trend: 'bullish' },
          { timeframe: '1h', trend: 'bullish' },
        ],
      },
    });

    const ranked = extractTopStrategyOpportunities(
      [singleStrat, bearish1h, choppy, chasingPump, tinyTarget, cleanPullback],
      { mode: 'smart_confluence', minScore: 70, feePct: 0.1 }
    );

    expect(ranked[0].symbol).toBe('SUIUSDT');
    expect(ranked[0].eligibleForAuto).toBe(true);
    expect(ranked[0].netExpectedTp1Pct).toBeCloseTo(3.7, 2);

    for (const badSym of ['ONEUSDT', 'MTFUSDT', 'CHOPUSDT', 'PUMPUSDT', 'FEEUSDT']) {
      const opp = ranked.find((o) => o.symbol === badSym);
      expect(opp?.eligibleForAuto).toBe(false);
      expect(opp?.eligibilityState).toBe('filtered');
    }
  });

  it('enforces BTC Regime Guard (risk_off blocks altcoins), distribution/trap filters, and post-SL cooldown', () => {
    const nowMs = Date.now();
    const btc = makeFullScanResult('BTCUSDT');
    const alt = makeFullScanResult('SOLUSDT', { totalScore: 76, reliabilityScore: 76, scalping: { timeframe: '5m', score: 76, metConditions: Array(6).fill({}), reasonsAr: [], reasonsEn: [] }, scalpingExplosionByTimeframe: {}, scalpingByTimeframe: {} });
    const trappedAlt = makeFullScanResult('ADAUSDT', {
      preExplosion: {
        preExplosionScore: 84,
        dataQuality: 'complete',
        closedCandlesOnly: true,
        mtfMatrix: { hasConflict: false, alignmentScore: 80 },
        accumulation: { regime: 'distribution' },
        divergence: { volumeDivergence: 'bearish_exhaustion', bearishCount: 2, bullishCount: 0, rsiDivergence: 'regular_bearish', macdDivergence: 'none' },
      },
    });
    const slCoin = makeFullScanResult('BNBUSDT');

    const riskOffRegime: BtcRegimeSnapshot = {
      regime: 'risk_off',
      labelAr: 'بيتكوين هابط',
      labelEn: 'Risk-Off',
      reasonAr: 'هبوط حاد',
      reasonEn: 'Drop',
      btcPrice: 60000,
      change1hPct: -2.5,
      change4hPct: -4.1,
      change24hPct: -5.0,
      atrPct: 1.5,
      rsi: 34,
      aboveEma21: false,
      aboveEma50: false,
      altcoinScoreAdjustment: -12,
      blockNewAltcoinAlerts: true,
      updatedAt: nowMs,
    };

    const resRiskOff = extractTopStrategyOpportunities([alt, btc, trappedAlt, slCoin], {
      mode: 'smart_confluence',
      minScore: 74,
      btcRegime: riskOffRegime,
      respectBtcGuard: true,
      lossCooldownLastAtBySymbol: new Map([['BNBUSDT', nowMs - 120_000]]),
      lossCooldownMs: 900_000,
      nowMs,
    });

    expect(resRiskOff[0].symbol).toBe('BTCUSDT');
    expect(resRiskOff[0].eligibleForAuto).toBe(true);
    const solFiltered = resRiskOff.find((o) => o.symbol === 'SOLUSDT');
    expect(solFiltered?.filterCategory).toBe('btc_guard');
    expect(solFiltered?.eligibleForAuto).toBe(false);

    const summary = summarizeOpportunityFilterDiagnostics(resRiskOff);
    expect(summary.btcBlocked).toBeGreaterThanOrEqual(2);
    expect(summary.cooldownOrOpen).toBe(1);

    const resNormal = extractTopStrategyOpportunities([trappedAlt], {
      mode: 'smart_confluence',
      minScore: 70,
      nowMs,
    });
    expect(resNormal[0].filterCategory).toBe('divergence_trap');
    expect(resNormal[0].eligibleForAuto).toBe(false);
  });

  it('computes bounded adaptive SL/TP targets when useAdaptiveTargets is enabled and fixed targets when disabled', () => {
    const adaptive = computeAdaptiveSpotExitLevels(
      100,
      { riskPct: 3.2, expectedTp1Pct: 4.5, expectedTp3Pct: 10 },
      { stopLossPct: 2, targetProfitPct: 2.5, useAdaptiveTargets: true }
    );
    expect(adaptive.adaptiveApplied).toBe(true);
    expect(adaptive.stopLoss).toBeCloseTo(96.8, 1);
    expect(adaptive.tp1).toBeCloseTo(104.5, 1);
    expect(adaptive.tp2).toBeGreaterThan(adaptive.tp1);
    expect(adaptive.tp3).toBeGreaterThan(adaptive.tp2);

    const fixed = computeAdaptiveSpotExitLevels(
      100,
      { riskPct: 3.2, expectedTp1Pct: 4.5, expectedTp3Pct: 10 },
      { stopLossPct: 1.5, targetProfitPct: 2.0, useAdaptiveTargets: false }
    );
    expect(fixed.adaptiveApplied).toBe(false);
    expect(fixed.stopLoss).toBeCloseTo(98.5, 2);
    expect(fixed.tp1).toBeCloseTo(102.0, 2);
  });

  it('normalizes symbols, computes exact user profit-margin exit levels, and evaluates pinned single-coin scalping', () => {
    expect(normalizeUsdtSymbol('sol')).toBe('SOLUSDT');
    expect(normalizeUsdtSymbol('ETH/USDT')).toBe('ETHUSDT');
    expect(normalizeUsdtSymbol('bad!')).toBe('');

    const exits = computePinnedScalpExitLevels(100, 1.4, 1.5);
    expect(exits.tp1).toBeCloseTo(101.4, 4);
    expect(exits.stopLoss).toBeCloseTo(98.5, 4);
    expect(exits.tp2).toBeGreaterThan(exits.tp1);
    expect(exits.tp3).toBeGreaterThan(exits.tp2);

    const sol = makeFullScanResult('SOLUSDT');
    const okEval = evaluatePinnedCoinScalpSetup(sol, { symbol: 'SOLUSDT', respectBtcGuard: true });
    expect(okEval.ok).toBe(true);
    expect(okEval.timeframe).toBe('5m');

    const exhausted = makeFullScanResult('SOLUSDT', {
      primaryIndicators: { rsi: 78, volumeRatio20: 1.5, atrPct: 1.0 },
    });
    const blockedEval = evaluatePinnedCoinScalpSetup(exhausted, { symbol: 'SOLUSDT' });
    expect(blockedEval.ok).toBe(false);
  });

  it('extracts and ranks suggested scalping coins with liquidity, active volatility, and suggested profit margin', () => {
    const illiquid = makeFullScanResult('THINUSDT', { quoteVolume: 400_000 });
    const leveraged = makeFullScanResult('SOLUPUSDT', { quoteVolume: 50_000_000 });
    const strongEth = makeFullScanResult('ETHUSDT', {
      quoteVolume: 180_000_000,
      primaryIndicators: { volumeRatio20: 2.1, atrPct: 1.2, rsi: 55, ema21SlopePct: 0.2 },
    });
    const activeSol = makeFullScanResult('SOLUSDT', {
      quoteVolume: 90_000_000,
      primaryIndicators: { volumeRatio20: 1.6, atrPct: 0.95, rsi: 52, ema21SlopePct: 0.15 },
    });

    const suggested = extractSuggestedScalpingCoins([illiquid, leveraged, activeSol, strongEth], {
      feePct: 0.1,
      limit: 6,
    });

    expect(suggested.map((s) => s.symbol)).toEqual(['ETHUSDT', 'SOLUSDT']);
    expect(suggested[0].suggestedProfitPct).toBeGreaterThanOrEqual(0.8);
    expect(suggested[0].scalpScore).toBeGreaterThanOrEqual(70);

    const nextTop = selectBestSuggestedScalpRotationTarget(
      [activeSol, strongEth],
      { feePct: 0.1, respectBtcGuard: true }
    );
    expect(nextTop?.symbol).toBe('ETHUSDT');

    const skipOpenEth = selectBestSuggestedScalpRotationTarget(
      [activeSol, strongEth],
      { feePct: 0.1, openSymbols: new Set(['ETHUSDT']) }
    );
    expect(skipOpenEth?.symbol).toBe('SOLUSDT');
  });

  it('selects next strongest confirmed opportunity after profit close while honoring exact targetProfitPct when adaptive is off', () => {
    const nowMs = Date.now();
    const harvestedEth = makeFullScanResult('ETHUSDT', { totalScore: 92, reliabilityScore: 92 });
    const nextSol = makeFullScanResult('SOLUSDT', { totalScore: 86, reliabilityScore: 88 });

    const nextConfirmed = selectSingleStrongestSpotOpportunity([harvestedEth, nextSol], {
      mode: 'smart_confluence',
      minScore: 72,
      feePct: 0.1,
      cooldownLastAtBySymbol: new Map([['ETHUSDT', nowMs]]),
      cooldownMs: 300_000,
      nowMs,
    });
    expect(nextConfirmed?.symbol).toBe('SOLUSDT');
    expect(nextConfirmed?.eligibleForAuto).toBe(true);

    const exactExits = computeAdaptiveSpotExitLevels(100, nextConfirmed, {
      stopLossPct: 1.5,
      targetProfitPct: 1.8,
      useAdaptiveTargets: false,
    });
    expect(exactExits.adaptiveApplied).toBe(false);
    expect(exactExits.tp1).toBeCloseTo(101.8, 4);
    expect(exactExits.stopLoss).toBeCloseTo(98.5, 4);

    const noSlAdaptive = computeAdaptiveSpotExitLevels(100, nextConfirmed, {
      stopLossPct: 1.5,
      targetProfitPct: 1.8,
      useAdaptiveTargets: false,
      stopLossEnabled: false,
    });
    expect(noSlAdaptive.stopLoss).toBe(0);
    expect(noSlAdaptive.tp1).toBeCloseTo(101.8, 4);

    const noSlScalp = computePinnedScalpExitLevels(100, 1.4, 1.5, false);
    expect(noSlScalp.stopLoss).toBe(0);
    expect(noSlScalp.tp1).toBeCloseTo(101.4, 4);
  });

  it('waits for analyzed entryPrice when live price is above entry and triggers when price reaches zone', () => {
    const waitAbove = evaluateScalpEntryPriceTrigger({
      livePrice: 101.2,
      targetEntryPrice: 100,
      atrPct: 0.7,
    });
    expect(waitAbove.ready).toBe(false);
    expect(waitAbove.distancePct).toBeCloseTo(1.2, 2);

    const atEntry = evaluateScalpEntryPriceTrigger({
      livePrice: 100.15,
      targetEntryPrice: 100,
      atrPct: 0.7,
    });
    expect(atEntry.ready).toBe(true);

    const droppedBelowSupport = evaluateScalpEntryPriceTrigger({
      livePrice: 96.5,
      targetEntryPrice: 100,
      atrPct: 0.7,
    });
    expect(droppedBelowSupport.ready).toBe(false);
  });

  it('includes reference entryPrice on extracted suggested scalping coins', () => {
    const cand = makeFullScanResult('SOLUSDT', {
      price: 152,
      referenceLevels: {
        entryPrice: 149.5,
        stopLoss: 146.5,
        tp1: 154,
        tp2: 158,
        tp3: 162,
        riskRewardRatio: 2.1,
      },
      quoteVolume: 40_000_000,
      primaryIndicators: { volumeRatio20: 1.9, rsi: 56, atrPct: 0.9 },
    });
    const list = extractSuggestedScalpingCoins([cand], { feePct: 0.1, limit: 5 });
    expect(list.length).toBe(1);
    expect(list[0].symbol).toBe('SOLUSDT');
    expect(list[0].entryPrice).toBe(149.5);
  });

  it('strictly blocks auto-trading and auto-scalping when balance is 0 or insufficient in both Paper and Live modes', () => {
    const paperZero = validateAutoTradingBalanceGate({
      executionMode: 'paper',
      positionSizeUsd: 100,
      maxSingleOrderUsd: 250,
      paperCashBalanceUsd: 0,
    });
    expect(paperZero.ok).toBe(false);
    expect(paperZero.availableBalanceUsd).toBe(0);
    expect(paperZero.requiredOrderUsd).toBe(100);

    const paperShort = validateAutoTradingBalanceGate({
      executionMode: 'paper',
      positionSizeUsd: 150,
      maxSingleOrderUsd: 250,
      paperCashBalanceUsd: 85,
    });
    expect(paperShort.ok).toBe(false);

    const paperOk = validateAutoTradingBalanceGate({
      executionMode: 'paper',
      positionSizeUsd: 150,
      maxSingleOrderUsd: 250,
      paperCashBalanceUsd: 150,
    });
    expect(paperOk.ok).toBe(true);
    expect(paperOk.requiredOrderUsd).toBe(150);

    const liveUnconfigured = validateAutoTradingBalanceGate({
      executionMode: 'live_binance',
      positionSizeUsd: 100,
      maxSingleOrderUsd: 200,
      paperCashBalanceUsd: 1000,
      binanceConfigured: false,
      binanceCanTrade: false,
      binanceUsdtFreeBalance: null,
    });
    expect(liveUnconfigured.ok).toBe(false);

    const liveNoPerm = validateAutoTradingBalanceGate({
      executionMode: 'live_binance',
      positionSizeUsd: 100,
      maxSingleOrderUsd: 200,
      paperCashBalanceUsd: 1000,
      binanceConfigured: true,
      binanceCanTrade: false,
      binanceUsdtFreeBalance: 500,
    });
    expect(liveNoPerm.ok).toBe(false);

    const liveZeroBalance = validateAutoTradingBalanceGate({
      executionMode: 'live_binance',
      positionSizeUsd: 100,
      maxSingleOrderUsd: 200,
      paperCashBalanceUsd: 1000,
      binanceConfigured: true,
      binanceCanTrade: true,
      binanceUsdtFreeBalance: 0,
    });
    expect(liveZeroBalance.ok).toBe(false);

    const liveShortBalance = validateAutoTradingBalanceGate({
      executionMode: 'live_binance',
      positionSizeUsd: 120,
      maxSingleOrderUsd: 200,
      paperCashBalanceUsd: 1000,
      binanceConfigured: true,
      binanceCanTrade: true,
      binanceUsdtFreeBalance: 40,
    });
    expect(liveShortBalance.ok).toBe(false);

    const liveReady = validateAutoTradingBalanceGate({
      executionMode: 'live_binance',
      positionSizeUsd: 120,
      maxSingleOrderUsd: 200,
      paperCashBalanceUsd: 0,
      binanceConfigured: true,
      binanceCanTrade: true,
      binanceUsdtFreeBalance: 145,
    });
    expect(liveReady.ok).toBe(true);
    expect(liveReady.availableBalanceUsd).toBe(145);
    expect(liveReady.requiredOrderUsd).toBe(120);
  });

  it('algorithmically selects top scalping candidate blending strategies and Opportunity Intelligence while filtering open/trapped/risk-off assets', () => {
    const eliteSol = makeFullScanResult('SOLUSDT', {
      totalScore: 90,
      reliabilityScore: 91,
      quoteVolume: 120_000_000,
      primaryIndicators: { volumeRatio20: 2.3, atrPct: 1.1, ema21SlopePct: 0.28, rsi: 55, ema21: 99 },
    });
    const decentAvax = makeFullScanResult('AVAXUSDT', {
      totalScore: 79,
      reliabilityScore: 80,
      quoteVolume: 45_000_000,
      primaryIndicators: { volumeRatio20: 1.5, atrPct: 0.9, ema21SlopePct: 0.15, rsi: 57, ema21: 99 },
    });
    const openEth = makeFullScanResult('ETHUSDT', {
      totalScore: 95,
      reliabilityScore: 95,
      quoteVolume: 250_000_000,
    });
    const choppyCoin = makeFullScanResult('CHOPUSDT', {
      primaryIndicators: { volumeRatio20: 0.8, atrPct: 0.12, ema21SlopePct: -0.1, rsi: 52 },
    });

    const ranked = rankSmartAutoScalpCandidates([choppyCoin, decentAvax, openEth, eliteSol], {
      feePct: 0.1,
      openSymbols: new Set(['ETHUSDT']),
    });
    expect(ranked.map((c) => c.symbol)).toEqual(['SOLUSDT', 'AVAXUSDT']);
    expect(ranked[0].eligibleForIntelligence).toBe(true);
    expect(ranked[0].pillarsPassed).toBeGreaterThanOrEqual(5);
    expect(ranked[0].smartScore).toBeGreaterThan(ranked[1].smartScore);

    const best = selectSmartAutoScalpCandidate([choppyCoin, decentAvax, openEth, eliteSol], {
      feePct: 0.1,
      openSymbols: new Set(['ETHUSDT']),
    });
    expect(best?.symbol).toBe('SOLUSDT');

    const btc = makeFullScanResult('BTCUSDT');
    const riskOffRegime: BtcRegimeSnapshot = {
      regime: 'risk_off',
      labelAr: 'بيتكوين هابط',
      labelEn: 'Risk-Off',
      reasonAr: 'هبوط حاد',
      reasonEn: 'Drop',
      btcPrice: 60000,
      change1hPct: -2.4,
      change4hPct: -4.0,
      change24hPct: -5.2,
      atrPct: 1.5,
      rsi: 33,
      aboveEma21: false,
      aboveEma50: false,
      altcoinScoreAdjustment: -12,
      blockNewAltcoinAlerts: true,
      updatedAt: Date.now(),
    };

    const onlyBtcInRiskOff = selectSmartAutoScalpCandidate([eliteSol, decentAvax, btc], {
      btcRegime: riskOffRegime,
      respectBtcGuard: true,
    });
    expect(onlyBtcInRiskOff?.symbol).toBe('BTCUSDT');
  });

  it('analyzes selected coin and waits for sniper entry zone & buyer confirmation before firing', () => {
    const aboveEntry = makeFullScanResult('SOLUSDT', {
      price: 101.6,
      referenceLevels: {
        entryPrice: 100,
        stopLoss: 97,
        tp1: 104,
        tp2: 107,
        tp3: 111,
        riskRewardRatio: 2.3,
      },
      primaryIndicators: { volumeRatio20: 1.9, atrPct: 0.8, ema21SlopePct: 0.2, rsi: 56 },
    });
    const waitPullback = evaluateSmartScalpSniperEntry({
      result: aboveEntry,
      livePrice: 101.6,
    });
    expect(waitPullback.ready).toBe(false);
    expect(waitPullback.snipeState).toBe('waiting_pullback');
    expect(waitPullback.targetEntryPrice).toBe(100);

    const weakFlowAtEntry = makeFullScanResult('SOLUSDT', {
      price: 100.1,
      referenceLevels: {
        entryPrice: 100,
        stopLoss: 97,
        tp1: 104,
        tp2: 107,
        tp3: 111,
        riskRewardRatio: 2.3,
      },
      ignition: {
        stage: 'ignition_entry',
        alignedStrategiesCount: 4,
        totalStrategies: 7,
        takerBuyPct: 47,
        prevTakerBuyPct: 45,
        tradesSurgeRatio: 1.4,
        spreadPct: 0.04,
        orderbookBuyPct: 46,
      },
    });
    const waitBuyers = evaluateSmartScalpSniperEntry({
      result: weakFlowAtEntry,
      livePrice: 100.1,
    });
    expect(waitBuyers.ready).toBe(false);
    expect(waitBuyers.snipeState).toBe('waiting_buyer_flow');

    const readyAtEmaAnchor = makeFullScanResult('SOLUSDT', {
      price: 99.2,
      referenceLevels: undefined,
      primaryIndicators: { volumeRatio20: 2.1, atrPct: 0.9, ema21SlopePct: 0.25, rsi: 54, ema9: 99.1, ema21: 98.5 },
    });
    const sniped = evaluateSmartScalpSniperEntry({
      result: readyAtEmaAnchor,
      livePrice: 99.2,
    });
    expect(sniped.ready).toBe(true);
    expect(sniped.snipeState).toBe('sniper_triggered');
    expect(sniped.targetEntryPrice).toBeCloseTo(99.1, 2);
  });

  it('monitors all coins for target-profit feasibility and selects Tier-2 target-capable coins even when MTF is mixed', () => {
    const flatCoin = makeFullScanResult('FLATUSDT', {
      primaryIndicators: { volumeRatio20: 1.0, atrPct: 0.11, rsi: 50 },
      referenceLevels: { entryPrice: 100, stopLoss: 99.6, tp1: 100.3, tp2: 100.5, tp3: 100.8, riskRewardRatio: 0.8 },
    });
    expect(evaluateTargetProfitFeasibility(flatCoin, 1.2, 0.1).feasible).toBe(false);

    const mixedMtfTargetFit = makeFullScanResult('XRPUSDT', {
      mtf: { aligned: false },
      quoteVolume: 35_000_000,
      totalScore: 68,
      reliabilityScore: 71,
      primaryIndicators: { volumeRatio20: 0.88, atrPct: 0.72, rsi: 52, ema21SlopePct: 0.05 },
      referenceLevels: { entryPrice: 100, stopLoss: 98.6, tp1: 101.8, tp2: 103.0, tp3: 104.5, riskRewardRatio: 1.3 },
      ignition: {
        stage: 'neutral',
        alignedStrategiesCount: 1,
        totalStrategies: 7,
        takerBuyPct: 51,
        prevTakerBuyPct: 50,
        tradesSurgeRatio: 0.9,
        spreadPct: 0.05,
        orderbookBuyPct: 52,
      },
      scalping: { timeframe: '5m', score: 62, metConditions: [], reasonsAr: [], reasonsEn: [] },
      scalpingExplosion: { timeframe: '5m', score: 58, phase: 'consolidating', phaseAr: '', phaseEn: '' },
      scalpingByTimeframe: {},
      scalpingExplosionByTimeframe: {},
    });

    const feasibleRes = evaluateTargetProfitFeasibility(mixedMtfTargetFit, 1.2, 0.1);
    expect(feasibleRes.feasible).toBe(true);
    expect(feasibleRes.projectedMovePct).toBeGreaterThanOrEqual(1.2);

    const tier2Ranked = rankSmartAutoScalpCandidates([flatCoin, mixedMtfTargetFit], {
      targetProfitPct: 1.2,
      feePct: 0.1,
    });
    expect(tier2Ranked.length).toBe(1);
    expect(tier2Ranked[0].symbol).toBe('XRPUSDT');
    expect(tier2Ranked[0].selectionTier).toBe('tier2_target_capable');
    expect(tier2Ranked[0].projectedMovePct).toBeGreaterThanOrEqual(1.2);

    // Tier-2 candidate at entry zone can cleanly pass sniper entry for its configured target
    const snipedTier2 = evaluateSmartScalpSniperEntry({
      result: mixedMtfTargetFit,
      livePrice: 100.1,
      targetProfitPct: 1.2,
      feePct: 0.1,
    });
    expect(snipedTier2.ready).toBe(true);
    expect(snipedTier2.snipeState).toBe('sniper_triggered');

    // Asking for an unrealistic 6% target blocks coins whose upside room is much smaller
    const unreasonableTarget = rankSmartAutoScalpCandidates([mixedMtfTargetFit], {
      targetProfitPct: 6.0,
      feePct: 0.1,
    });
    expect(unreasonableTarget.length).toBe(0);
  });

  it('enforces Condition-Based Auto-Scanner gates: USDT balance confirmation -> strategy threshold -> optimal entry wait before execution', () => {
    const now = Date.now();
    const eliteSol = makeFullScanResult('SOLUSDT', {
      price: 100.1,
      totalScore: 90,
      reliabilityScore: 91,
      quoteVolume: 120_000_000,
      referenceLevels: {
        entryPrice: 100.0,
        stopLoss: 97.5,
        tp1: 103.5,
        tp2: 106.0,
        tp3: 109.0,
        riskRewardRatio: 2.2,
      },
      primaryIndicators: {
        volumeRatio20: 2.3,
        atrPct: 1.0,
        ema21SlopePct: 0.28,
        rsi: 55,
        ema9: 99.8,
        vwap: 99.6,
        ema21: 99.0,
      },
    });

    // Gate 1: Zero USDT balance blocks execution immediately even with elite coins
    const noPaperCash = evaluateConditionBasedAutoScanner({
      balance: {
        executionMode: 'paper',
        positionSizeUsd: 100,
        maxSingleOrderUsd: 250,
        paperCashBalanceUsd: 0,
      },
      results: [eliteSol],
      strategyThreshold: 72,
      targetProfitPct: 1.2,
      nowMs: now,
    });
    expect(noPaperCash.stage).toBe('blocked_no_balance');
    expect(noPaperCash.balanceConfirmed).toBe(false);
    expect(noPaperCash.shouldExecute).toBe(false);

    const noLiveUsdt = evaluateConditionBasedAutoScanner({
      balance: {
        executionMode: 'live_binance',
        positionSizeUsd: 100,
        maxSingleOrderUsd: 250,
        paperCashBalanceUsd: 500,
        binanceConfigured: true,
        binanceCanTrade: true,
        binanceUsdtFreeBalance: 25,
      },
      results: [eliteSol],
      strategyThreshold: 72,
      targetProfitPct: 1.2,
      nowMs: now,
    });
    expect(noLiveUsdt.stage).toBe('blocked_no_balance');
    expect(noLiveUsdt.balanceConfirmed).toBe(false);
    expect(noLiveUsdt.shouldExecute).toBe(false);

    // Gate 2: Balance confirmed, but strategy threshold exceeds candidate score
    const moderateCoin = makeFullScanResult('AVAXUSDT', {
      totalScore: 68,
      reliabilityScore: 70,
      quoteVolume: 35_000_000,
      scalping: { timeframe: '5m', score: 66, metConditions: [], reasonsAr: [], reasonsEn: [] },
      scalpingExplosion: { timeframe: '5m', score: 62, phase: 'consolidating', phaseAr: '', phaseEn: '' },
      scalpingByTimeframe: {
        '5m': { timeframe: '5m', score: 66, metConditions: Array(3).fill({}) },
      },
      scalpingExplosionByTimeframe: {
        '5m': { timeframe: '5m', score: 62, phase: 'consolidating', volumeSurgeRatio: 1.1, impulseAtrMultiple: 0.4, rsi: 54, macdHistogram: 0.1, brokeMicroResistance: false, brokeUpperBand: false },
      },
    });
    const belowThreshold = evaluateConditionBasedAutoScanner({
      balance: {
        executionMode: 'paper',
        positionSizeUsd: 100,
        maxSingleOrderUsd: 250,
        paperCashBalanceUsd: 500,
      },
      results: [moderateCoin],
      strategyThreshold: 90,
      targetProfitPct: 1.2,
      nowMs: now,
    });
    expect(belowThreshold.balanceConfirmed).toBe(true);
    expect(belowThreshold.stage).toBe('scanning_for_threshold');
    expect(belowThreshold.thresholdMetCount).toBe(0);
    expect(belowThreshold.shouldExecute).toBe(false);

    // Gate 3: Balance & threshold met, but live price stretched above optimal pullback anchor -> MUST wait
    const stretchedTickers = new Map([
      ['SOLUSDT', { lastPrice: 102.2, updatedAt: now, spreadPct: 0.04 }],
    ]);
    const waitingPullback = evaluateConditionBasedAutoScanner({
      balance: {
        executionMode: 'paper',
        positionSizeUsd: 100,
        maxSingleOrderUsd: 250,
        paperCashBalanceUsd: 500,
      },
      results: [eliteSol],
      liveTickers: stretchedTickers,
      strategyThreshold: 72,
      targetProfitPct: 1.2,
      nowMs: now,
    });
    expect(waitingPullback.balanceConfirmed).toBe(true);
    expect(waitingPullback.thresholdMetCount).toBe(1);
    expect(waitingPullback.stage).toBe('waiting_optimal_entry');
    expect(waitingPullback.targetSymbol).toBe('SOLUSDT');
    expect(waitingPullback.shouldExecute).toBe(false);
    expect(waitingPullback.optimalEntryPrice).toBeCloseTo(99.8, 1);

    // Gate 4: All conditions met — balance confirmed, threshold met, live price pulled into optimal entry zone
    const alignedTickers = new Map([
      ['SOLUSDT', { lastPrice: 100.1, updatedAt: now, spreadPct: 0.04 }],
    ]);
    const readyExec = evaluateConditionBasedAutoScanner({
      balance: {
        executionMode: 'live_binance',
        positionSizeUsd: 100,
        maxSingleOrderUsd: 250,
        paperCashBalanceUsd: 0,
        binanceConfigured: true,
        binanceCanTrade: true,
        binanceUsdtFreeBalance: 240,
      },
      results: [eliteSol],
      liveTickers: alignedTickers,
      strategyThreshold: 72,
      targetProfitPct: 1.2,
      nowMs: now,
    });
    expect(readyExec.balanceConfirmed).toBe(true);
    expect(readyExec.thresholdMetCount).toBe(1);
    expect(readyExec.stage).toBe('ready_to_execute');
    expect(readyExec.targetSymbol).toBe('SOLUSDT');
    expect(readyExec.shouldExecute).toBe(true);
  });

  it('guards live execution against wide spread/thin L2 book, detects ask walls, and supports percentage vs technical target modes', () => {
    const healthyBook = evaluatePreExecutionLiquidity({
      bids: [[100.0, 25]],
      asks: [
        [100.04, 10],
        [100.08, 12],
        [100.12, 10],
        [100.18, 10],
        [101.5, 90], // Major ask wall (~$9,135 vs ~$1,050 avg)
      ],
      orderUsd: 150,
      maxImpactPct: 0.18,
    });
    expect(healthyBook.ok).toBe(true);
    expect(healthyBook.spreadPct).toBeCloseTo(0.04, 2);
    expect(healthyBook.slippageImpactPct).toBeLessThan(0.05);
    expect(healthyBook.askWallPrice).toBe(101.5);

    const wideSpread = evaluatePreExecutionLiquidity({
      bids: [[100.0, 20]],
      asks: [[100.55, 20]],
      orderUsd: 100,
    });
    expect(wideSpread.ok).toBe(false);

    // Percentage targetMode pads TP1 cleanly by round-trip feePct * 2
    const strictPctExits = computeAdaptiveSpotExitLevels(
      100,
      null,
      {
        stopLossPct: 2,
        targetProfitPct: 1.5,
        useAdaptiveTargets: false,
        stopLossEnabled: false,
        targetMode: 'percentage',
      },
      { feePct: 0.1 }
    );
    expect(strictPctExits.stopLoss).toBe(0);
    expect(strictPctExits.tp1).toBeCloseTo(101.7, 3);

    // Technical targetMode front-runs detected ask wall (-0.15%) when wall sits below raw TP1
    const wallFrontRunExits = computeAdaptiveSpotExitLevels(
      100,
      { expectedTp1Pct: 2.2, expectedTp3Pct: 5, riskPct: 2 },
      {
        stopLossPct: 2,
        targetProfitPct: 1.4,
        useAdaptiveTargets: true,
        stopLossEnabled: false,
        targetMode: 'technical',
      },
      {
        feePct: 0.1,
        askWallPrice: 101.5,
      }
    );
    expect(wallFrontRunExits.tp1).toBeCloseTo(101.5 * 0.9985, 3);
  });

  it('evaluates Smart Conditional DCA recovery and builds Upcoming Auto-Trades Queue with expected net profit', () => {
    const pos = {
      symbol: 'SOLUSDT',
      entryPrice: 100,
      stopLoss: 0,
      currentStopLoss: 0,
      dcaCount: 0,
    };
    const reversalScan = makeFullScanResult('SOLUSDT', {
      primaryIndicators: { rsi: 34, volumeRatio20: 1.6, atrPct: 1.1 },
      ignition: {
        stage: 'ignition_entry',
        alignedStrategiesCount: 3,
        takerBuyPct: 56,
        spreadPct: 0.04,
        orderbookBuyPct: 57,
      },
    });

    // Drawdown -5.5% + oversold reversal buyer absorption -> triggers Smart DCA
    const dcaYes = evaluateSmartConditionalDca({
      position: pos,
      livePrice: 94.5,
      scanResult: reversalScan,
      config: {
        smartDcaEnabled: true,
        smartDcaTriggerPct: 5,
        smartDcaMaxAdds: 1,
        respectBtcGuard: true,
      },
      btcRegime: null,
    });
    expect(dcaYes.shouldDca).toBe(true);
    expect(dcaYes.drawdownPct).toBe(-5.5);

    // Shallow drawdown (-2%) -> does NOT trigger DCA
    const dcaShallow = evaluateSmartConditionalDca({
      position: pos,
      livePrice: 98,
      scanResult: reversalScan,
      config: {
        smartDcaEnabled: true,
        smartDcaTriggerPct: 5,
        smartDcaMaxAdds: 1,
        respectBtcGuard: true,
      },
    });
    expect(dcaShallow.shouldDca).toBe(false);

    // Upcoming queue computes expected net USD & % for top setups
    const sol = makeFullScanResult('SOLUSDT', {
      price: 100.05,
      quoteVolume: 120_000_000,
      primaryIndicators: {
        volumeRatio20: 2.2,
        atrPct: 1.1,
        ema21SlopePct: 0.25,
        rsi: 54,
        ema9: 99.9,
        vwap: 99.7,
        ema21: 99.0,
      },
    });
    const queue = evaluateQueuedAutoOpportunities({
      results: [sol],
      config: {
        autoStrategyMode: 'smart_confluence',
        minEntryScore: 70,
        feePct: 0.1,
        respectBtcGuard: true,
        pinnedScalpEnabled: true,
        pinnedScalpProfitPct: 1.4,
        targetProfitPct: 2.0,
        positionSizeUsd: 100,
        maxSingleOrderUsd: 250,
        useAdaptiveTargets: true,
        targetMode: 'percentage',
      },
      openSymbols: new Set(),
    });
    expect(queue.length).toBe(1);
    expect(queue[0].symbol).toBe('SOLUSDT');
    expect(queue[0].expectedNetPct).toBeCloseTo(1.4, 2);
    expect(queue[0].expectedNetUsd).toBeCloseTo(1.4, 2);
    expect(queue[0].readyToEnter).toBe(true);
  });

  it('extracts compact monitored auto watchlist showing btc_guard, orderflow_guard, waiting_pullback, below_score, and ready coins', () => {
    const readySol = makeFullScanResult('SOLUSDT', {
      totalScore: 88,
      quoteVolume: 85_000_000,
      primaryIndicators: { volumeRatio20: 2.0, atrPct: 1.0, ema21SlopePct: 0.2, rsi: 54 },
    });
    const chasingAvax = makeFullScanResult('AVAXUSDT', {
      totalScore: 84,
      quoteVolume: 40_000_000,
      ignition: {
        stage: 'late_chasing',
        alignedStrategiesCount: 3,
        takerBuyPct: 58,
        spreadPct: 0.04,
        orderbookBuyPct: 56,
      },
    });
    const trappedAda = makeFullScanResult('ADAUSDT', {
      totalScore: 82,
      quoteVolume: 30_000_000,
      preExplosion: {
        preExplosionScore: 76,
        dataQuality: 'complete',
        closedCandlesOnly: true,
        mtfMatrix: { hasConflict: false, alignmentScore: 75 },
        accumulation: { regime: 'distribution' },
      },
    });
    const lowScoreDot = makeFullScanResult('DOTUSDT', {
      totalScore: 55,
      reliabilityScore: 58,
      quoteVolume: 22_000_000,
      scalping: { timeframe: '5m', score: 54, metConditions: [], reasonsAr: [], reasonsEn: [] },
      scalpingExplosion: { timeframe: '5m', score: 50, phase: 'consolidating', phaseAr: '', phaseEn: '' },
      preExplosion: { preExplosionScore: 52, dataQuality: 'complete', closedCandlesOnly: true, mtfMatrix: { hasConflict: false, alignmentScore: 60 } },
    });

    const baseConfig = {
      minEntryScore: 72,
      feePct: 0.1,
      respectBtcGuard: true,
      pinnedScalpEnabled: true,
      pinnedScalpProfitPct: 1.2,
      targetProfitPct: 2.0,
    };

    const normalWatch = extractMonitoredAutoWatchlist({
      results: [readySol, chasingAvax, trappedAda, lowScoreDot],
      config: baseConfig,
      limit: 6,
    });
    expect(normalWatch.find((c) => c.symbol === 'SOLUSDT')?.state).toBe('ready');
    expect(normalWatch.find((c) => c.symbol === 'AVAXUSDT')?.state).toBe('waiting_pullback');
    expect(normalWatch.find((c) => c.symbol === 'ADAUSDT')?.state).toBe('orderflow_guard');
    expect(normalWatch.find((c) => c.symbol === 'DOTUSDT')?.state).toBe('below_score');

    const riskOffRegime: BtcRegimeSnapshot = {
      regime: 'risk_off',
      labelAr: 'بيتكوين هابط',
      labelEn: 'Risk-Off',
      reasonAr: 'هبوط',
      reasonEn: 'Drop',
      btcPrice: 60000,
      change1hPct: -1.6,
      change4hPct: -2.8,
      change24hPct: -3.5,
      atrPct: 1.4,
      rsi: 35,
      aboveEma21: false,
      aboveEma50: false,
      altcoinScoreAdjustment: -10,
      blockNewAltcoinAlerts: true,
      updatedAt: Date.now(),
    };

    const guardedWatch = extractMonitoredAutoWatchlist({
      results: [readySol, chasingAvax],
      config: baseConfig,
      btcRegime: riskOffRegime,
      limit: 6,
    });
    expect(guardedWatch.every((c) => c.state === 'btc_guard')).toBe(true);
  });

  it('prioritizes verified Telegram & Intelligence signals and strictly enforces configured profit percentage on exits', () => {
    const now = Date.now();
    const algoTop = makeFullScanResult('SOLUSDT', {
      totalScore: 91,
      reliabilityScore: 92,
      quoteVolume: 120_000_000,
      primaryIndicators: { volumeRatio20: 2.2, atrPct: 1.0, ema21SlopePct: 0.25, rsi: 55, ema9: 99.8, vwap: 99.6, ema21: 99.0 },
    });
    const intelCoin = makeFullScanResult('AVAXUSDT', {
      totalScore: 80,
      reliabilityScore: 81,
      quoteVolume: 45_000_000,
      primaryIndicators: { volumeRatio20: 1.8, atrPct: 0.9, ema21SlopePct: 0.18, rsi: 54, ema9: 99.8, vwap: 99.6, ema21: 99.0 },
    });
    const tgCoin = makeFullScanResult('LINKUSDT', {
      totalScore: 76,
      reliabilityScore: 78,
      quoteVolume: 35_000_000,
      primaryIndicators: { volumeRatio20: 1.6, atrPct: 0.85, ema21SlopePct: 0.14, rsi: 52, ema9: 99.8, vwap: 99.6, ema21: 99.0 },
    });

    const smartOnly = makeFullScanResult('XRPUSDT', {
      totalScore: 68,
      reliabilityScore: 71,
      quoteVolume: 25_000_000,
      mtf: { aligned: false },
      primaryIndicators: { volumeRatio20: 1.1, atrPct: 0.85, ema21SlopePct: 0.08, rsi: 52 },
      ignition: { stage: 'neutral', alignedStrategiesCount: 1, totalStrategies: 7, takerBuyPct: 52, prevTakerBuyPct: 50, tradesSurgeRatio: 1.0, spreadPct: 0.05, orderbookBuyPct: 52 },
      scalping: { timeframe: '5m', score: 62, metConditions: [], reasonsAr: [], reasonsEn: [] },
      scalpingExplosion: { timeframe: '5m', score: 58, phase: 'consolidating', phaseAr: '', phaseEn: '' },
      scalpingByTimeframe: {},
      scalpingExplosionByTimeframe: {},
    });

    const verifiedSignals: VerifiedExternalSignalRef[] = [
      {
        symbol: 'LINKUSDT',
        origin: 'telegram_verified',
        timeframe: '5m',
        score: 84,
        entryPrice: 100,
        createdAt: now - 60_000,
      },
      {
        symbol: 'AVAXUSDT',
        origin: 'intelligence_center',
        timeframe: '15m',
        score: 82,
        entryPrice: 100,
        createdAt: now - 120_000,
      },
    ];

    const ranked = rankSmartAutoScalpCandidates([algoTop, intelCoin, tgCoin, smartOnly], {
      verifiedSignals,
      prioritizeVerifiedSignals: true,
      feePct: 0.1,
    });
    expect(ranked[0].symbol).toBe('LINKUSDT');
    expect(ranked[0].signalOrigin).toBe('telegram_verified');
    expect(ranked[1].symbol).toBe('AVAXUSDT');
    expect(ranked[1].signalOrigin).toBe('intelligence_center');
    expect(ranked.find((c) => c.symbol === 'XRPUSDT')?.signalOrigin).toBe('smart_algorithm');

    const queue = evaluateQueuedAutoOpportunities({
      results: [algoTop, intelCoin, tgCoin],
      config: {
        autoStrategyMode: 'smart_confluence',
        minEntryScore: 70,
        feePct: 0.1,
        respectBtcGuard: true,
        pinnedScalpEnabled: true,
        pinnedScalpProfitPct: 1.6,
        targetProfitPct: 2.2,
        positionSizeUsd: 100,
        maxSingleOrderUsd: 250,
        useAdaptiveTargets: false,
        targetMode: 'percentage',
        prioritizeVerifiedSignals: true,
      },
      openSymbols: new Set(),
      verifiedSignals,
      limit: 6,
    });
    expect(queue[0].symbol).toBe('LINKUSDT');
    expect(queue[0].signalOrigin).toBe('telegram_verified');
    expect(queue[1].symbol).toBe('AVAXUSDT');
    expect(queue[1].signalOrigin).toBe('intelligence_center');

    // Enforce configured target profit % (+ round-trip fees) even when adaptive/technical ask wall sits lower
    const enforced = computeConfiguredSignalExitLevels(
      100,
      { riskPct: 2, expectedTp1Pct: 1.1, expectedTp3Pct: 3.5 },
      {
        stopLossPct: 1.5,
        targetProfitPct: 2.5,
        pinnedScalpEnabled: false,
        pinnedScalpProfitPct: 1.2,
        useAdaptiveTargets: true,
        stopLossEnabled: false,
        targetMode: 'technical',
        enforceTargetProfitForSignals: true,
      },
      {
        feePct: 0.1,
        askWallPrice: 101.2,
        isVerifiedSignal: true,
      }
    );
    expect(enforced.adaptiveApplied).toBe(false);
    expect(enforced.targetPctUsed).toBe(2.5);
    expect(enforced.tp1).toBeCloseTo(102.7, 3);
    expect(enforced.stopLoss).toBe(0);
  });

  it('computes dynamic order sizing, enforces live protection guards, and detects stagnant capital rotation', () => {
    const highConf = computeDynamicOrderSizeUsd({
      baseOrderUsd: 100,
      maxSingleOrderUsd: 200,
      availableBalanceUsd: 300,
      dynamicSizingEnabled: true,
      score: 90,
      atrPct: 1.1,
      isVerifiedSignal: true,
    });
    expect(highConf.multiplier).toBe(1.25);
    expect(highConf.orderUsd).toBe(125);

    const cappedByAvail = computeDynamicOrderSizeUsd({
      baseOrderUsd: 100,
      maxSingleOrderUsd: 200,
      availableBalanceUsd: 112,
      dynamicSizingEnabled: true,
      score: 92,
      atrPct: 1.0,
    });
    expect(cappedByAvail.orderUsd).toBe(112);

    const highVol = computeDynamicOrderSizeUsd({
      baseOrderUsd: 100,
      maxSingleOrderUsd: 200,
      availableBalanceUsd: 300,
      dynamicSizingEnabled: true,
      score: 82,
      atrPct: 3.4,
    });
    expect(highVol.multiplier).toBe(0.75);
    expect(highVol.orderUsd).toBe(75);

    const now = Date.UTC(2026, 5, 1, 14, 0, 0);
    const basePortfolio = createInitialPaperPortfolio({
      executionMode: 'live_binance',
      dailyLossLimitUsd: 50,
      dailyProfitTargetUsd: 30,
      maxConsecutiveLosses: 2,
      lossCooldownMinutes: 20,
    });

    const profitLockedPortfolio = {
      ...basePortfolio,
      positions: [
        {
          ...openPaperPosition(createInitialPaperPortfolio(), {
            symbol: 'SOLUSDT',
            timeframe: '5m',
            stageAtEntry: 'LIVE:TG_TEST',
            scoreAtEntry: 88,
            entryPrice: 100,
            stopLoss: 0,
            tp1: 103,
            tp2: 105,
            tp3: 108,
            nowMs: now - 120_000,
          }).position!,
          executionMode: 'live_binance' as const,
          status: 'closed_tp3' as const,
          netPnlUsd: 34.5,
          closedAt: now - 30_000,
          updatedAt: now - 30_000,
        },
      ],
    };
    const lockGuard = evaluateLiveProtectionGuards(profitLockedPortfolio, now);
    expect(lockGuard.allowed).toBe(false);
    expect(lockGuard.blockReason).toBe('daily_profit_locked');

    const consecLossPortfolio = {
      ...basePortfolio,
      positions: [1, 2].map((i) => ({
        ...openPaperPosition(createInitialPaperPortfolio(), {
          symbol: i === 1 ? 'SOLUSDT' : 'ETHUSDT',
          timeframe: '5m',
          stageAtEntry: 'LIVE:TEST',
          scoreAtEntry: 85,
          entryPrice: 100,
          stopLoss: 98,
          tp1: 103,
          tp2: 105,
          tp3: 108,
          nowMs: now - i * 120_000,
        }).position!,
        executionMode: 'live_binance' as const,
        status: 'closed_sl' as const,
        netPnlUsd: -4.2,
        closedAt: now - i * 60_000,
        updatedAt: now - i * 60_000,
      })),
    };
    const streakGuard = evaluateLiveProtectionGuards(consecLossPortfolio, now);
    expect(streakGuard.allowed).toBe(false);
    expect(streakGuard.blockReason).toBe('consecutive_loss_cooldown');
    expect(streakGuard.consecutiveLosses).toBe(2);

    const stagnantDecision = evaluateStagnantPositionExit({
      position: {
        symbol: 'ADAUSDT',
        entryPrice: 100,
        openedAt: now - 60 * 60_000,
        tp1: 102,
        dcaCount: 0,
      },
      livePrice: 100.1,
      stagnantExitMinutes: 45,
      feePct: 0.1,
      hasStrongerReadyCandidate: true,
      nowMs: now,
    });
    expect(stagnantDecision.shouldExit).toBe(true);

    const deepDipNoExit = evaluateStagnantPositionExit({
      position: {
        symbol: 'ADAUSDT',
        entryPrice: 100,
        openedAt: now - 60 * 60_000,
        tp1: 102,
        dcaCount: 0,
      },
      livePrice: 97,
      stagnantExitMinutes: 45,
      feePct: 0.1,
      hasStrongerReadyCandidate: true,
      nowMs: now,
    });
    expect(deepDipNoExit.shouldExit).toBe(false);
  });

  it('supports confirmed-momentum early entry up to +1.25% while keeping extended prices (>1.25%) in pullback wait and producing live inspection verdicts', () => {
    const confirmedMomentumCoin = makeFullScanResult('SOLUSDT', {
      price: 100.9,
      totalScore: 86,
      reliabilityScore: 88,
      quoteVolume: 95_000_000,
      referenceLevels: {
        entryPrice: 100.0,
        stopLoss: 97.5,
        tp1: 103.8,
        tp2: 106.0,
        tp3: 109.0,
        riskRewardRatio: 2.3,
      },
      ignition: {
        stage: 'ignition_entry',
        alignedStrategiesCount: 4,
        totalStrategies: 7,
        takerBuyPct: 58,
        prevTakerBuyPct: 52,
        tradesSurgeRatio: 1.5,
        spreadPct: 0.04,
        orderbookBuyPct: 57,
      },
      primaryIndicators: {
        volumeRatio20: 1.9,
        atrPct: 1.1,
        ema21SlopePct: 0.28,
        rsi: 57,
        ema9: 100.0,
        vwap: 99.8,
        ema21: 99.1,
        macd: { value: 0.5, signal: 0.2, histogram: 0.3, improving: true },
      },
    });

    // Without earlyMomentumEntryEnabled -> +0.9% waits for tighter pullback
    const waitDefault = evaluateSmartScalpSniperEntry({
      result: confirmedMomentumCoin,
      livePrice: 100.9,
      targetProfitPct: 1.5,
      feePct: 0.1,
      earlyMomentumEntryEnabled: false,
    });
    expect(waitDefault.ready).toBe(false);
    expect(waitDefault.snipeState).toBe('waiting_pullback');

    // With earlyMomentumEntryEnabled -> enters early on confirmed upward momentum at +0.9%
    const earlyEnter = evaluateSmartScalpSniperEntry({
      result: confirmedMomentumCoin,
      livePrice: 100.9,
      targetProfitPct: 1.5,
      feePct: 0.1,
      earlyMomentumEntryEnabled: true,
    });
    expect(earlyEnter.ready).toBe(true);
    expect(earlyEnter.snipeState).toBe('momentum_ignition_entry');

    // Extended +1.6% still waits even when earlyMomentumEntryEnabled is ON
    const tooHighWait = evaluateSmartScalpSniperEntry({
      result: confirmedMomentumCoin,
      livePrice: 101.6,
      targetProfitPct: 1.5,
      feePct: 0.1,
      earlyMomentumEntryEnabled: true,
    });
    expect(tooHighWait.ready).toBe(false);
    expect(tooHighWait.snipeState).toBe('waiting_pullback');

    // Inspection ledger accurately classifies coins for transparent UI display
    const lowScoreCoin = makeFullScanResult('DOTUSDT', {
      totalScore: 54,
      reliabilityScore: 56,
      quoteVolume: 20_000_000,
      scalping: { timeframe: '5m', score: 52, metConditions: [], reasonsAr: [], reasonsEn: [] },
      scalpingExplosion: { timeframe: '5m', score: 50, phase: 'consolidating', phaseAr: '', phaseEn: '' },
      breakout: { timeframe: '15m', score: 50, phase: 'range', phaseAr: '', phaseEn: '', reasonsAr: [], reasonsEn: [] },
      momentum: { timeframe: '1h', score: 52, phase: 'neutral', phaseAr: '', phaseEn: '', reasonsAr: [], reasonsEn: [] },
      preBreakout: { timeframe: '15m', score: 50, reasonsAr: [], reasonsEn: [] },
      preExplosion: { preExplosionScore: 50, dataQuality: 'complete', closedCandlesOnly: true, mtfMatrix: { hasConflict: false, alignmentScore: 60 } },
      ignition: { stage: 'neutral', alignedStrategiesCount: 1, totalStrategies: 7, takerBuyPct: 51, prevTakerBuyPct: 50, tradesSurgeRatio: 1.0, spreadPct: 0.05, orderbookBuyPct: 50 },
      scalpingByTimeframe: {
        '5m': { timeframe: '5m', score: 52, metConditions: Array(2).fill({}) },
      },
      scalpingExplosionByTimeframe: {
        '5m': { timeframe: '5m', score: 50, phase: 'consolidating', volumeSurgeRatio: 1.0, impulseAtrMultiple: 0.4, rsi: 51, macdHistogram: 0.05, brokeMicroResistance: false, brokeUpperBand: false },
      },
    });
    const overheatedCoin = makeFullScanResult('AVAXUSDT', {
      price: 103.5,
      totalScore: 84,
      quoteVolume: 55_000_000,
      referenceLevels: { entryPrice: 100.0, stopLoss: 97.5, tp1: 105.0, tp2: 107.0, tp3: 110.0, riskRewardRatio: 2.0 },
      primaryIndicators: { volumeRatio20: 1.6, atrPct: 1.0, rsi: 75, ema9: 100.2 },
    });

    const inspection = evaluateAutoBotInspectionList({
      results: [lowScoreCoin, overheatedCoin, confirmedMomentumCoin],
      config: {
        minEntryScore: 70,
        feePct: 0.1,
        respectBtcGuard: true,
        pinnedScalpEnabled: true,
        pinnedScalpProfitPct: 1.5,
        targetProfitPct: 2.0,
        prioritizeVerifiedSignals: true,
        earlyMomentumEntryEnabled: true,
      },
      limit: 6,
    });
    expect(inspection[0].symbol).toBe('SOLUSDT');
    expect(inspection[0].verdict).toBe('momentum_pre_entry');
    expect(inspection.find((c) => c.symbol === 'AVAXUSDT')?.verdict).toBe('waiting_pullback');
    expect(inspection.find((c) => c.symbol === 'DOTUSDT')?.verdict).toBe('blocked_score');
  });

  it('prioritizes famous volatile scalping pairs, adapts $100 default size for $70 balance, triggers relaxed momentum entry, enforces 15 inspection cards, and strips stop-loss when forceDisableStopLoss is true', () => {
    // 1. Famous volatile scalping set & ranking boost (while preserving Telegram/Intel priority)
    expect(FAMOUS_VOLATILE_SCALP_SYMBOLS.length).toBeGreaterThanOrEqual(20);
    expect(isFamousVolatileScalpPair('SOLUSDT')).toBe(true);
    expect(isFamousVolatileScalpPair('dogeusdt')).toBe(true);
    expect(isFamousVolatileScalpPair('RAREUNKNOWNUSDT')).toBe(false);

    const obscureCoin = makeFullScanResult('RARECOINUSDT', {
      totalScore: 82,
      reliabilityScore: 82,
      quoteVolume: 40_000_000,
      primaryIndicators: { volumeRatio20: 1.7, atrPct: 1.0, ema21SlopePct: 0.15, rsi: 55, ema9: 99.8, vwap: 99.6, ema21: 99.0 },
    });
    const famousCoin = makeFullScanResult('SOLUSDT', {
      totalScore: 81,
      reliabilityScore: 82,
      quoteVolume: 40_000_000,
      primaryIndicators: { volumeRatio20: 1.7, atrPct: 1.0, ema21SlopePct: 0.15, rsi: 55, ema9: 99.8, vwap: 99.6, ema21: 99.0 },
    });
    const tgObscure = makeFullScanResult('ANOTHERUSDT', {
      totalScore: 76,
      reliabilityScore: 78,
      quoteVolume: 35_000_000,
      primaryIndicators: { volumeRatio20: 1.5, atrPct: 0.95, ema21SlopePct: 0.12, rsi: 54, ema9: 99.8, vwap: 99.6, ema21: 99.0 },
    });

    const rankedWithFamous = rankSmartAutoScalpCandidates([obscureCoin, famousCoin, tgObscure], {
      verifiedSignals: [
        {
          symbol: 'ANOTHERUSDT',
          origin: 'telegram_verified',
          timeframe: '5m',
          score: 79,
          entryPrice: 100,
          createdAt: Date.now() - 30_000,
        },
      ],
      prioritizeVerifiedSignals: true,
      feePct: 0.1,
    });
    expect(rankedWithFamous[0].symbol).toBe('ANOTHERUSDT'); // Telegram signal still takes priority #1
    expect(rankedWithFamous[1].symbol).toBe('SOLUSDT'); // Famous scalping pair edges out equal/near-equal obscure pair
    expect(rankedWithFamous[1].isFamousScalpPair).toBe(true);
    expect(rankedWithFamous[2].isFamousScalpPair).toBe(false);

    // 2. Balance adaptation on $70 account with $100 default configured size
    const adapted70 = resolveAdaptiveOrderSizeForBalance({
      configuredOrderUsd: 100,
      maxSingleOrderUsd: 250,
      availableBalanceUsd: 70,
    });
    expect(adapted70.clampedToBalance).toBe(true);
    expect(adapted70.effectiveOrderUsd).toBe(69.5);

    const normal200 = resolveAdaptiveOrderSizeForBalance({
      configuredOrderUsd: 100,
      maxSingleOrderUsd: 250,
      availableBalanceUsd: 200,
    });
    expect(normal200.clampedToBalance).toBe(false);
    expect(normal200.effectiveOrderUsd).toBe(100);

    // 3. Relaxed upward momentum early entry (52% takerBuy, 1.0x volume, score 68) triggers under +1.25% while >1.25% waits
    const practicalMomentumCoin = makeFullScanResult('DOGEUSDT', {
      price: 100.85,
      totalScore: 69,
      reliabilityScore: 76,
      quoteVolume: 65_000_000,
      referenceLevels: {
        entryPrice: 100.0,
        stopLoss: 97.5,
        tp1: 103.5,
        tp2: 105.5,
        tp3: 108.5,
        riskRewardRatio: 2.0,
      },
      scalping: { timeframe: '5m', score: 68, metConditions: Array(4).fill({}), reasonsAr: [], reasonsEn: [] },
      scalpingExplosion: { timeframe: '5m', score: 66, phase: 'ignition_starting', phaseAr: '', phaseEn: '' },
      ignition: {
        stage: 'pre_ignition',
        alignedStrategiesCount: 2,
        totalStrategies: 7,
        takerBuyPct: 52,
        prevTakerBuyPct: 50,
        tradesSurgeRatio: 1.1,
        spreadPct: 0.04,
        orderbookBuyPct: 51,
      },
      primaryIndicators: {
        volumeRatio20: 1.0,
        atrPct: 0.95,
        ema21SlopePct: 0.14,
        rsi: 58,
        ema9: 100.0,
        vwap: 99.7,
        ema21: 99.4,
        macd: { value: 0.25, signal: 0.15, histogram: 0.1, improving: true },
      },
    });
    const earlyTrigger = evaluateSmartScalpSniperEntry({
      result: practicalMomentumCoin,
      livePrice: 100.85,
      targetProfitPct: 1.5,
      feePct: 0.1,
      earlyMomentumEntryEnabled: true,
    });
    expect(earlyTrigger.ready).toBe(true);
    expect(earlyTrigger.snipeState).toBe('momentum_ignition_entry');

    const stretchedWait = evaluateSmartScalpSniperEntry({
      result: practicalMomentumCoin,
      livePrice: 101.6,
      targetProfitPct: 1.5,
      feePct: 0.1,
      earlyMomentumEntryEnabled: true,
    });
    expect(stretchedWait.ready).toBe(false);
    expect(stretchedWait.snipeState).toBe('waiting_pullback');

    // 4. Inspection list returns up to 15 priority items & sets isFamousScalpPair
    const pool = Array.from({ length: 22 }, (_, i) => {
      const sym = i < FAMOUS_VOLATILE_SCALP_SYMBOLS.length ? FAMOUS_VOLATILE_SCALP_SYMBOLS[i] : `PAIR${i}USDT`;
      return makeFullScanResult(sym, {
        totalScore: 88 - i,
        reliabilityScore: 84,
        quoteVolume: 30_000_000,
      });
    });
    const inspection15 = evaluateAutoBotInspectionList({
      results: pool,
      config: {
        minEntryScore: 64,
        feePct: 0.1,
        respectBtcGuard: true,
        pinnedScalpEnabled: true,
        pinnedScalpProfitPct: 1.5,
        targetProfitPct: 1.8,
        earlyMomentumEntryEnabled: true,
      },
      limit: 15,
    });
    expect(inspection15.length).toBe(15);
    expect(inspection15[0].isFamousScalpPair).toBe(true);

    // 5. forceDisableStopLoss forces stopLoss === 0 even when config.stopLossEnabled is true
    const forcedNoSl = computeConfiguredSignalExitLevels(
      100,
      { riskPct: 2.5, expectedTp1Pct: 2.0, expectedTp3Pct: 4.5 },
      {
        stopLossPct: 2.0,
        targetProfitPct: 1.8,
        pinnedScalpEnabled: true,
        pinnedScalpProfitPct: 1.6,
        useAdaptiveTargets: false,
        stopLossEnabled: true,
        targetMode: 'percentage',
        enforceTargetProfitForSignals: true,
      },
      {
        feePct: 0.1,
        forceDisableStopLoss: true,
      }
    );
    expect(forcedNoSl.stopLoss).toBe(0);
    expect(forcedNoSl.tp1).toBeCloseTo(101.8, 3);
  });

  it('includes open unrealized losses in evaluateLiveProtectionGuards dailyLossUsd and blocks weak choppy Tier-2 coins', () => {
    const now = Date.now();
    const portfolioWithUnrealizedLoss = {
      ...createInitialPaperPortfolio({
        executionMode: 'live_binance',
        dailyLossLimitUsd: 25,
        dailyProfitTargetUsd: 100,
      }),
      positions: [
        {
          ...openPaperPosition(createInitialPaperPortfolio(), {
            symbol: 'SOLUSDT',
            timeframe: '5m',
            stageAtEntry: 'LIVE:TREND_PULLBACK_5M',
            scoreAtEntry: 90,
            entryPrice: 100,
            stopLoss: 99,
            tp1: 101.2,
            tp2: 102,
            tp3: 103,
            nowMs: now - 60_000,
          }).position!,
          executionMode: 'live_binance' as const,
          status: 'open' as const,
          unrealizedPnlUsd: -26.5,
        },
      ],
    };

    const guard = evaluateLiveProtectionGuards(portfolioWithUnrealizedLoss, now);
    expect(guard.allowed).toBe(false);
    expect(guard.blockReason).toBe('daily_loss_limit');
    expect(guard.dailyLossUsd).toBeGreaterThanOrEqual(25);

    const weakChopCoin = makeFullScanResult('WEAKUSDT', {
      quoteVolume: 5_000_000,
      totalScore: 47,
      reliabilityScore: 52,
      mtf: { aligned: false },
      primaryIndicators: { volumeRatio20: 0.75, atrPct: 0.35, rsi: 49, ema21SlopePct: 0.01 },
      referenceLevels: { entryPrice: 100, stopLoss: 99.2, tp1: 101.1, tp2: 102, tp3: 103, riskRewardRatio: 1.3 },
      ignition: {
        stage: 'neutral',
        alignedStrategiesCount: 1,
        totalStrategies: 7,
        takerBuyPct: 47,
        prevTakerBuyPct: 47,
        tradesSurgeRatio: 0.7,
        spreadPct: 0.12,
        orderbookBuyPct: 49,
      },
      scalping: { timeframe: '5m', score: 49, metConditions: [], reasonsAr: [], reasonsEn: [] },
      scalpingExplosion: { timeframe: '5m', score: 46, phase: 'consolidating', phaseAr: '', phaseEn: '' },
      scalpingByTimeframe: {},
      scalpingExplosionByTimeframe: {},
    });
    const ranked = rankSmartAutoScalpCandidates([weakChopCoin], {
      targetProfitPct: 1.2,
      feePct: 0.1,
    });
    expect(ranked.length).toBe(0);
  });

  it('enriches inspected coins with importance score, aligned strategy signals, expected net profit, auto-exit price, and returns [] on empty market results', () => {
    const emptyQueue = evaluateQueuedAutoOpportunities({
      results: [],
      config: {
        feePct: 0.1,
        positionSizeUsd: 100,
        maxSingleOrderUsd: 250,
        targetProfitPct: 1.5,
      },
    });
    expect(emptyQueue).toEqual([]);

    const emptyWatchlist = extractMonitoredAutoWatchlist({
      results: [],
      config: {
        minEntryScore: 64,
        feePct: 0.1,
        respectBtcGuard: true,
        pinnedScalpEnabled: true,
        pinnedScalpProfitPct: 1.5,
        targetProfitPct: 2.0,
      },
    });
    expect(emptyWatchlist).toEqual([]);

    const strongLeader = makeFullScanResult('SOLUSDT', {
      price: 100.1,
      totalScore: 88,
      reliabilityScore: 86,
      quoteVolume: 120_000_000,
      mtf: { aligned: true },
      referenceLevels: { entryPrice: 100, stopLoss: 97.5, tp1: 103.5, tp2: 106, tp3: 109, riskRewardRatio: 2.2 },
      primaryIndicators: {
        volumeRatio20: 1.85,
        atrPct: 1.25,
        rsi: 56,
        ema9: 99.9,
        vwap: 99.6,
        ema21: 99.1,
        macd: { value: 0.35, signal: 0.18, histogram: 0.17, improving: true },
      },
      scalping: { timeframe: '5m', score: 82, metConditions: Array(5).fill({}), reasonsAr: [], reasonsEn: [] },
      scalpingExplosion: { timeframe: '5m', score: 80, phase: 'ignition_starting', phaseAr: '', phaseEn: '' },
      breakout: { timeframe: '15m', score: 74, phase: 'breakout_confirmed', phaseAr: '', phaseEn: '', reasonsAr: [], reasonsEn: [] },
      ignition: { stage: 'ignition_entry', alignedStrategiesCount: 4, totalStrategies: 7, takerBuyPct: 62, prevTakerBuyPct: 55, tradesSurgeRatio: 1.7, spreadPct: 0.03, orderbookBuyPct: 60 },
    });
    const weakerSecondary = makeFullScanResult('ADAUSDT', {
      price: 100.05,
      totalScore: 71,
      reliabilityScore: 72,
      quoteVolume: 15_000_000,
      referenceLevels: { entryPrice: 100, stopLoss: 98, tp1: 102, tp2: 103, tp3: 105, riskRewardRatio: 1.5 },
      primaryIndicators: { volumeRatio20: 1.25, atrPct: 0.9, rsi: 53, ema9: 99.9, vwap: 99.7, ema21: 99.2 },
      scalping: { timeframe: '5m', score: 70, metConditions: Array(3).fill({}), reasonsAr: [], reasonsEn: [] },
      ignition: { stage: 'pre_ignition', alignedStrategiesCount: 2, totalStrategies: 7, takerBuyPct: 54, prevTakerBuyPct: 52, tradesSurgeRatio: 1.1, spreadPct: 0.05, orderbookBuyPct: 53 },
    });

    const list = evaluateAutoBotInspectionList({
      results: [weakerSecondary, strongLeader],
      config: {
        minEntryScore: 63,
        feePct: 0.1,
        respectBtcGuard: true,
        pinnedScalpEnabled: false,
        pinnedScalpProfitPct: 1.6,
        targetProfitPct: 1.6,
        prioritizeVerifiedSignals: true,
        earlyMomentumEntryEnabled: true,
        orderSizeUsd: 100,
        useAdaptiveTargets: true,
        targetMode: 'technical',
      },
      limit: 10,
    });

    expect(list.length).toBe(2);
    expect(list[0].symbol).toBe('SOLUSDT');
    expect(list[0].importanceScore ?? 0).toBeGreaterThan(list[1].importanceScore ?? 0);
    expect(list[0].importanceTier).toBe('elite');
    expect(list[0].strengthGrade).toBe('A');
    expect(list[0].alignedStrategiesCount).toBeGreaterThanOrEqual(4);
    expect(list[0].strategySignalsAr?.length).toBeGreaterThan(0);
    expect(list[0].expectedNetProfitPct ?? 0).toBeGreaterThanOrEqual(1.6);
    expect(list[0].expectedNetProfitUsd ?? 0).toBeGreaterThan(1.5);
    expect(list[0].autoExitTargetPrice ?? 0).toBeGreaterThan(list[0].livePrice);
  });
});






