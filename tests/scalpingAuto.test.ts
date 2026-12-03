import { describe, expect, it } from 'vitest';
import {
  extractTopStrategyOpportunities,
  selectBestPaperScalpingSetup,
  selectSingleStrongestSpotOpportunity,
} from '../src/engine/scalpingAuto.ts';
import type { UnifiedScanResult } from '../src/engine/types.ts';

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
});
