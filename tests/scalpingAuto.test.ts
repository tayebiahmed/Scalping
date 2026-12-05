import { describe, expect, it } from 'vitest';
import {
  computeAdaptiveSpotExitLevels,
  computePinnedScalpExitLevels,
  evaluateConditionBasedAutoScanner,
  evaluatePinnedCoinScalpSetup,
  evaluatePreExecutionLiquidity,
  evaluateQueuedAutoOpportunities,
  evaluateScalpEntryPriceTrigger,
  evaluateSmartConditionalDca,
  evaluateSmartScalpSniperEntry,
  evaluateTargetProfitFeasibility,
  extractMonitoredAutoWatchlist,
  extractSuggestedScalpingCoins,
  extractTopStrategyOpportunities,
  normalizeUsdtSymbol,
  rankSmartAutoScalpCandidates,
  selectBestPaperScalpingSetup,
  selectBestSuggestedScalpRotationTarget,
  selectSingleStrongestSpotOpportunity,
  selectSmartAutoScalpCandidate,
  summarizeOpportunityFilterDiagnostics,
  validateAutoTradingBalanceGate,
} from '../src/engine/scalpingAuto.ts';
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
});



