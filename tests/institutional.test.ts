import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { shouldBlockStaleTelegramAlert } from '../server/scannerRunner.ts';
import { maskTelegramToken, StateStorage } from '../server/storage.ts';
import {
  formatTelegramAlertText,
  isValidTelegramBotToken,
  resolveActiveChatTargets,
} from '../server/telegramService.ts';
import {
  compareBaselineVsPreExplosionBacktest,
  runBacktest,
} from '../src/engine/backtest.ts';
import {
  applyBtcGuardToPreExplosion,
  evaluateBtcRegimeGuard,
} from '../src/engine/btcGuard.ts';
import {
  buildCalibrationReport,
  wilsonConfidenceInterval,
} from '../src/engine/calibration.ts';
import {
  closePaperPositionManually,
  computePaperPortfolioStats,
  createInitialPaperPortfolio,
  evaluatePaperPortfolioTick,
  openPaperPosition,
} from '../src/engine/paperTrading.ts';
import {
  calcIndicators,
  calculateMomentumDivergences,
  filterClosedCandles,
} from '../src/engine/indicators.ts';
import { evaluateBreakoutLifecycle } from '../src/engine/lifecycle.ts';
import {
  analyzeAccumulation,
  analyzeVolatilitySqueeze,
  detectLiquiditySweep,
  evaluateMtfRoleMatrix,
  evaluatePreExplosionEngine,
} from '../src/engine/preExplosion.ts';
import type { Candle, PreExplosionWeights } from '../src/engine/types.ts';
import {
  analyzeOrderBookDepth,
  clearOrderBookSnapshotHistory,
  computeOrderFlowIntelligence,
  getOrderBookSnapshotCount,
} from '../src/engine/whales.ts';

const START_MS = 1_710_000_000_000;
const HOUR_MS = 3_600_000;

function makeBar(
  idx: number,
  o: number,
  h: number,
  l: number,
  c: number,
  v: number,
  extra?: Partial<Candle>
): Candle {
  return {
    openTime: START_MS + idx * HOUR_MS,
    closeTime: START_MS + (idx + 1) * HOUR_MS - 1,
    o,
    h,
    l,
    c,
    v,
    quoteVol: v * c,
    takerBuyVol: v * 0.52,
    tradesCount: 220,
    ...extra,
  };
}

/**
 * Generates realistic multi-regime institutional benchmark series (~480 hourly bars) with:
 * - Sideways volatile chop & downtrend pullbacks
 * - Upside Bull Traps / Distribution (brief break above 20-bar high on negative taker buy delta before selloff)
 * - Controlled Institutional Accumulation & Volatility Squeeze bases (HL + contracting range + rising buy delta)
 * - Post-compression real breakouts & exhaustion mean-reversion
 */
function generateMultiRegimeBenchmarkCandles(): Candle[] {
  const out: Candle[] = [];
  let price = 100;

  for (let i = 0; i < 480; i++) {
    const cycle = i % 80;
    let o = price;
    let c = price;
    let h = price * 1.005;
    let l = price * 0.995;
    let v = 1000;
    let takerBuyShare = 0.5;
    let tradesCount = 180;

    if (cycle < 18) {
      // Quiet range / choppy pullback
      const drift = cycle % 2 === 0 ? -0.0045 : 0.003;
      c = o * (1 + drift);
      h = Math.max(o, c) * 1.011;
      l = Math.min(o, c) * 0.989;
      v = 900;
      takerBuyShare = 0.48;
    } else if (cycle >= 18 && cycle < 32) {
      // Bull Trap / Distribution fakeout: steadily lifts toward high then breaks above on weak taker flow before dumping
      if (cycle < 24) {
        c = o * 1.0065;
        h = c * 1.005;
        l = o * 0.997;
        v = 1350;
        takerBuyShare = 0.44;
      } else if (cycle === 24) {
        // Closed bar breaks above recent resistance, enticing naive momentum detectors, while flow is sell-heavy!
        c = o * 1.018;
        h = c * 1.012;
        l = o * 0.998;
        v = 2300;
        takerBuyShare = 0.37;
      } else {
        // Immediate bull trap unwind / selloff (-1.6% per bar)
        c = o * 0.984;
        h = o * 1.001;
        l = c * 0.994;
        v = 1850;
        takerBuyShare = 0.39;
      }
    } else if (cycle >= 32 && cycle < 54) {
      // Tight Institutional Accumulation & Squeeze Coil (Higher lows + contracting range + rising buy delta)
      const prog = (cycle - 32) / 22;
      const step = cycle % 2 === 0 ? 0.0028 : -0.0008;
      c = o * (1 + step);
      const band = 0.007 * (1 - prog * 0.58);
      h = Math.max(o, c) * (1 + band);
      l = Math.min(o, c) * (1 - band * 0.72);
      v = cycle >= 46 ? 1650 : 1050;
      takerBuyShare = cycle >= 44 ? 0.64 : 0.57;
      tradesCount = cycle >= 46 ? 340 : 210;
    } else if (cycle >= 54 && cycle < 62) {
      // Clean Post-Compression Breakout & Expansion (+1.2% per bar for 6 bars, then stalling)
      const move = cycle < 60 ? 1.012 : 1.002;
      c = o * move;
      h = c * 1.005;
      l = o * 0.998;
      v = cycle === 54 ? 3100 : 2000;
      takerBuyShare = cycle < 60 ? 0.66 : 0.49;
      tradesCount = 420;
    } else {
      // Overextended exhaustion reversal back down
      c = o * (cycle < 70 ? 0.989 : 0.996);
      h = Math.max(o, c) * 1.006;
      l = Math.min(o, c) * 0.993;
      v = 1250;
      takerBuyShare = 0.43;
    }

    out.push(
      makeBar(i, o, h, l, c, v, {
        takerBuyVol: v * takerBuyShare,
        tradesCount,
      })
    );
    price = c;
  }

  return out;
}

describe('Pre-Explosion Accumulation & Squeeze Engines', () => {
  it('separates genuine bullish accumulation from high-volume distribution traps', () => {
    // 1. Construct genuine institutional accumulation pattern: rising HL, contracting range, strong taker buy
    const accCandles: Candle[] = [];
    let p = 100;
    for (let i = 0; i < 110; i++) {
      let o = p;
      let h = p * 1.022;
      let l = p * 0.978;
      let c = p * (i % 2 === 0 ? 1.004 : 0.997);
      let v = 1000;
      let buyRatio = 0.51;

      if (i >= 85) {
        // Higher lows, tight range contraction, steady price + high taker buy
        const baseFloor = 100 + (i - 85) * 0.14;
        o = baseFloor + (i % 2 === 0 ? 0.1 : 0.25);
        c = baseFloor + (i % 2 === 0 ? 0.3 : 0.2);
        h = Math.max(o, c) + 0.35;
        l = baseFloor - 0.1;
        v = i >= 102 ? 1950 : 1350;
        buyRatio = 0.64;
      }

      accCandles.push(makeBar(i, o, h, l, c, v, { takerBuyVol: v * buyRatio }));
      p = c;
    }

    const accInd = calcIndicators(accCandles);
    const accRes = analyzeAccumulation(accCandles, accInd);
    expect(accRes.regime).toBe('accumulation');
    expect(accRes.accumulationScore).toBeGreaterThanOrEqual(60);
    expect(accRes.takerBuyPct).toBeGreaterThanOrEqual(60);
    expect(accRes.higherLowsCount).toBeGreaterThanOrEqual(1);
    expect(accRes.rangeContractionPct).toBeGreaterThan(15);

    // 2. Construct high-volume selling distribution: huge volume + low taker buy + heavy upper wicks / price drop
    const distCandles: Candle[] = [];
    let dp = 100;
    for (let i = 0; i < 110; i++) {
      let o = dp;
      let c = dp * 1.001;
      let h = dp * 1.005;
      let l = dp * 0.995;
      let v = 1000;
      let buyRatio = 0.5;

      if (i >= 100) {
        o = dp;
        h = dp * 1.032; // heavy upper rejection wick
        c = dp * 0.986; // dropping close
        l = c * 0.997;
        v = 3400; // huge turnover spike
        buyRatio = 0.36; // aggressive taker selling
      }
      distCandles.push(makeBar(i, o, h, l, c, v, { takerBuyVol: v * buyRatio }));
      dp = c;
    }

    const distInd = calcIndicators(distCandles);
    const distRes = analyzeAccumulation(distCandles, distInd);
    expect(distRes.regime).toBe('distribution');
    expect(distRes.distributionScore).toBeGreaterThan(distRes.accumulationScore);
    expect(distRes.accumulationScore).toBeLessThan(45);
  });

  it('detects BB-inside-Keltner squeeze on liquid setups and rejects illiquid dead markets', () => {
    // 1. Healthy high-volatility history transitioning into tight Keltner squeeze
    const squeezeCandles: Candle[] = [];
    let p = 50;
    for (let i = 0; i < 110; i++) {
      if (i < 90) {
        const swing = i % 2 === 0 ? 1.028 : 0.974;
        const c = p * swing;
        squeezeCandles.push(
          makeBar(i, p, Math.max(p, c) * 1.015, Math.min(p, c) * 0.985, c, 2400)
        );
        p = c;
      } else {
        const o = 52 + (i % 2 === 0 ? -0.04 : 0.04);
        const c = 52 + (i % 2 === 0 ? 0.03 : -0.02);
        squeezeCandles.push(makeBar(i, o, 52.18, 51.82, c, 2600));
        p = c;
      }
    }
    const squeezeInd = calcIndicators(squeezeCandles);
    const liquidSqueeze = analyzeVolatilitySqueeze(squeezeCandles, squeezeInd, 12_000_000);
    expect(liquidSqueeze.illiquidDeadMarket).toBe(false);
    expect(liquidSqueeze.isSqueezeOn).toBe(true);
    expect(liquidSqueeze.bbWidthPercentile).toBeLessThan(25);
    expect(liquidSqueeze.squeezeScore).toBeGreaterThanOrEqual(60);

    // 2. Dead illiquid coin (< $350K 24h & zero-range / zero-volume bars) must be rejected
    const deadCandles: Candle[] = Array.from({ length: 110 }, (_, i) =>
      makeBar(i, 1.0, 1.0, 1.0, 1.0, i >= 95 ? 0 : 10)
    );
    const deadInd = calcIndicators(deadCandles);
    const deadSqueeze = analyzeVolatilitySqueeze(deadCandles, deadInd, 120_000);
    expect(deadSqueeze.illiquidDeadMarket).toBe(true);
    expect(deadSqueeze.isSqueezeOn).toBe(false);
    expect(deadSqueeze.squeezeScore).toBeLessThanOrEqual(15);
  });
});

describe('Order Flow Intelligence & Wall Persistence Tracking', () => {
  it('flags single snapshots, tracks multi-snapshot persistence, and detects spoofing', () => {
    clearOrderBookSnapshotHistory('TESTUSDT');

    const candles: Candle[] = Array.from({ length: 40 }, (_, i) =>
      makeBar(i, 100, 100.8, 99.6, 100.1, 1500, {
        takerBuyVol: 1500 * 0.62,
        tradesCount: i >= 35 ? 360 : 180,
      })
    );

    // Snapshot #1: Large bid wall at 99.2
    const snap1 = analyzeOrderBookDepth(
      'TESTUSDT',
      100,
      [
        [99.6, 200],
        [99.2, 1200], // $119,040 bid wall within ±1%
        [98.4, 300],
        [96.0, 400],
      ],
      [
        [100.4, 150],
        [101.5, 220],
        [103.5, 180],
      ],
      { trackSnapshot: true, timestamp: 1_000_000 }
    );

    expect(getOrderBookSnapshotCount('TESTUSDT')).toBe(1);
    expect(snap1.wallTracking?.singleSnapshotWarning).toBe(true);
    expect(snap1.multiLevelDepth?.band1Pct.bidUsd).toBeGreaterThan(
      snap1.multiLevelDepth!.band1Pct.askUsd
    );

    // Snapshot #2 (+5s): Bid wall vanishes almost completely -> spoof risk detected
    const snap2 = analyzeOrderBookDepth(
      'TESTUSDT',
      100,
      [
        [99.6, 40],
        [98.1, 35],
      ],
      [
        [100.4, 150],
        [101.5, 220],
      ],
      { trackSnapshot: true, timestamp: 1_005_000 }
    );

    expect(getOrderBookSnapshotCount('TESTUSDT')).toBe(2);
    expect(snap2.wallTracking?.singleSnapshotWarning).toBe(false);
    expect(snap2.wallTracking?.spoofRiskDetected).toBe(true);

    const intel = computeOrderFlowIntelligence(candles, snap2, null);
    expect(intel.cvd20Usd).toBeGreaterThan(0);
    expect(intel.takerBuySellRatio).toBeGreaterThan(1.4);
    expect(intel.wallTracking?.spoofRiskDetected).toBe(true);

    clearOrderBookSnapshotHistory('TESTUSDT');
  });
});

describe('Liquidity Sweep, Closed-Candle Divergences & 9-Stage Lifecycle', () => {
  it('detects bullish low-sweep reclaim vs bearish false upside breakout trap', () => {
    const base: Candle[] = Array.from({ length: 32 }, (_, i) =>
      makeBar(i, 100 + (i % 3) * 0.2, 102.0, 98.5, 100.3, 1200)
    );

    // Low sweep at -2 then strong reclaim close inside range
    const lowSweepSet = base.map((c) => ({ ...c }));
    lowSweepSet[lowSweepSet.length - 2] = makeBar(
      30,
      99.5,
      99.8,
      97.2, // Swept below 98.5 liquidity pool
      98.8,
      2100
    );
    lowSweepSet[lowSweepSet.length - 1] = makeBar(
      31,
      98.8,
      100.6,
      98.6,
      100.4, // Reclaimed above poolSupport with bounce
      2400
    );
    const sweepRes = detectLiquiditySweep(lowSweepSet, calcIndicators(lowSweepSet));
    expect(sweepRes.sweptPriorLow).toBe(true);
    expect(sweepRes.reclaimedInsideRange).toBe(true);
    expect(sweepRes.sweepType).toBe('bullish_low_sweep_reclaim');
    expect(sweepRes.bounceStrengthPct).toBeGreaterThan(2.0);

    // High sweep above resistance then slam back inside -> false breakout trap
    const trapSet = base.map((c) => ({ ...c }));
    trapSet[trapSet.length - 2] = makeBar(30, 101.4, 103.5, 101.2, 102.3, 1900);
    trapSet[trapSet.length - 1] = makeBar(31, 102.2, 102.6, 100.1, 100.4, 2100);
    const trapRes = detectLiquiditySweep(trapSet, calcIndicators(trapSet));
    expect(trapRes.sweptPriorHigh).toBe(true);
    expect(trapRes.falseBreakoutTrap).toBe(true);
    expect(trapRes.sweepType).toBe('bearish_high_sweep_trap');
  });

  it('strictly excludes unclosed bars and detects confirmed RSI bullish divergence on closed bars', () => {
    const nowMs = START_MS + 40 * HOUR_MS + 10_000;
    const candles: Candle[] = [];

    // Build downtrend into pivot low #1 at bar 26 (low=90), bounce to bar 31 (high=96), lower low #2 at bar 37 (low=88.5) on gentler slope -> RSI higher low, then rising closed bars 38..39
    for (let i = 0; i < 40; i++) {
      let o = 105;
      let c = 104.5;
      if (i < 24) {
        o = 112 - i * 0.65;
        c = o - 0.55;
      } else if (i >= 24 && i <= 26) {
        // Sharp drop into deep RSI oversold low #1
        o = 96 - (i - 24) * 2.3;
        c = o - 2.1;
      } else if (i >= 27 && i <= 32) {
        // Relief bounce
        o = 91 + (i - 27) * 0.9;
        c = o + 0.8;
      } else if (i >= 33 && i <= 37) {
        // Grinds down slowly to slightly lower low #2 so RSI stays higher than bar 26
        o = 95.5 - (i - 33) * 1.45;
        c = o - 0.9;
      } else {
        // Reversal upward closing candle confirmation
        o = 89.2 + (i - 38) * 1.2;
        c = o + 1.3;
      }
      const h = Math.max(o, c) + 0.4;
      const l = i === 37 ? 88.2 : i === 26 ? 89.4 : Math.min(o, c) - 0.3;
      candles.push(
        makeBar(i, o, h, l, c, i >= 35 ? 2200 : 1200, {
          takerBuyVol: i >= 36 ? 2200 * 0.64 : 1200 * 0.48,
        })
      );
    }

    // Append an unclosed future-closing bar whose closeTime > nowMs
    candles.push({
      openTime: START_MS + 40 * HOUR_MS,
      closeTime: START_MS + 41 * HOUR_MS - 1,
      o: 91,
      h: 91.2,
      l: 70, // massive fake intrabar wick that should be ignored while unclosed!
      c: 72,
      v: 9999,
      takerBuyVol: 1000,
    });

    const filtered = filterClosedCandles(candles, nowMs);
    expect(filtered.length).toBe(40);
    expect(filtered.some((c) => c.closeTime > nowMs)).toBe(false);

    const div = calculateMomentumDivergences(filtered);
    expect(['regular_bullish', 'hidden_bullish']).toContain(div.rsiDivergence);
    expect(div.confirmedOnClosedCandle).toBe(true);
    expect(div.bullishCount).toBeGreaterThanOrEqual(1);
  });

  it('classifies distinct Breakout Lifecycle stages and supports custom weights without NaN', () => {
    // Insufficient data guard (< 30 bars)
    const shortRes = evaluatePreExplosionEngine({
      candles: [makeBar(0, 10, 11, 9, 10.5, 100)],
      primaryTf: '1h',
      quoteVolume24h: 10_000_000,
    });
    expect(shortRes.dataQuality).toBe('insufficient');
    expect(shortRes.preExplosionScore).toBe(0);
    expect(Number.isNaN(shortRes.preExplosionScore)).toBe(false);

    // Exhaustion stage setup (RSI > 76 & extended > 8% above EMA21)
    const exhausted: Candle[] = [];
    let ep = 100;
    for (let i = 0; i < 80; i++) {
      const c = i < 65 ? ep * 1.001 : ep * 1.018;
      exhausted.push(makeBar(i, ep, c * 1.005, ep * 0.996, c, 1500));
      ep = c;
    }
    const exhResult = evaluatePreExplosionEngine({
      candles: exhausted,
      primaryTf: '1h',
      quoteVolume24h: 15_000_000,
      nowMs: START_MS + 90 * HOUR_MS,
    });
    expect(exhResult.lifecycle.stage).toBe('Exhaustion');
    expect(exhResult.earlyOpportunityPriorityScore).toBeLessThan(exhResult.preExplosionScore);

    // Custom weights comparison (squeeze-heavy vs MTF-heavy)
    const bench = generateMultiRegimeBenchmarkCandles().slice(0, 120);
    const sqWeights: PreExplosionWeights = {
      accumulation: 10,
      squeeze: 50,
      orderFlow: 10,
      structure: 10,
      momentum: 10,
      mtf: 5,
      liquidity: 5,
    };
    const resDefault = evaluatePreExplosionEngine({
      candles: bench,
      primaryTf: '1h',
      quoteVolume24h: 20_000_000,
      nowMs: START_MS + 200 * HOUR_MS,
    });
    const resCustom = evaluatePreExplosionEngine({
      candles: bench,
      primaryTf: '1h',
      quoteVolume24h: 20_000_000,
      weights: sqWeights,
      nowMs: START_MS + 200 * HOUR_MS,
    });
    expect(Number.isFinite(resDefault.preExplosionScore)).toBe(true);
    expect(Number.isFinite(resCustom.preExplosionScore)).toBe(true);
    expect(resDefault.lifecycle.nearestResistance).toBeGreaterThan(0);
    expect(resDefault.lifecycle.invalidationLevel).toBeLessThan(
      bench[bench.length - 1].c
    );
  });
});

describe('Institutional Backtest, Conservative SL/TP, Calibration & Telegram Guard', () => {
  it('enforces conservative intrabar tie-breaker (SL hit first when both SL and TP touch same bar)', () => {
    const candles = generateMultiRegimeBenchmarkCandles().slice(0, 180);

    // Run once to locate first triggered bar
    const probe = runBacktest(candles, {
      symbol: 'ETHUSDT',
      strategy: 'preExplosion',
      timeframe: '1h',
      lookbackBars: 180,
      holdingBars: 10,
      feePct: 0.1,
      slippagePct: 0.05,
      minScore: 45,
      stopLossPct: 2.0,
      takeProfitPct: 3.0,
    });
    expect(probe.signalCount).toBeGreaterThan(0);

    // Inject BOTH massive lower shadow (hits SL) and massive upper shadow (hits TP) on exact entry+1 bar
    const firstTradeIdx = probe.trades[0].index;
    const rigged = candles.map((c) => ({ ...c }));
    const entryCandle = rigged[firstTradeIdx + 1];
    entryCandle.l = entryCandle.o * 0.90; // -10% low -> definitely <= SL (-2%)
    entryCandle.h = entryCandle.o * 1.15; // +15% high -> definitely >= TP (+3%)

    const checked = runBacktest(rigged, {
      symbol: 'ETHUSDT',
      strategy: 'preExplosion',
      timeframe: '1h',
      lookbackBars: 180,
      holdingBars: 10,
      feePct: 0.1,
      slippagePct: 0.05,
      minScore: 45,
      stopLossPct: 2.0,
      takeProfitPct: 3.0,
    });

    const firstOut = checked.trades[0];
    expect(firstOut.exitReason).toBe('sl');
    expect(firstOut.intrabarAmbiguousConservativeSl).toBe(true);
    expect(checked.conservativeTieBreakCount).toBeGreaterThanOrEqual(1);
    expect(checked.profitFactor).toBeTypeOf('number');
    expect(checked.expectancyPct).toBeTypeOf('number');
    expect(checked.inSample?.label).toContain('In-Sample');
    expect(checked.outOfSample?.label).toContain('Out-of-Sample');
    expect(checked.walkForwardFolds?.length).toBe(3);
    expect(checked.regimeBreakdown?.length).toBe(3);
    expect(checked.sensitivityMatrix?.length).toBe(9);
  });

  it('computes calibrated Wilson 95% CI buckets with small-sample flags and validates Telegram staleness guard', () => {
    const ci = wilsonConfidenceInterval(14, 20);
    expect(ci.lowPct).toBeGreaterThan(45);
    expect(ci.highPct).toBeLessThan(90);
    expect(ci.lowPct).toBeLessThan(ci.highPct);

    const report = buildCalibrationReport(
      [
        { score: 42, isWin: false, netReturnPct: -1.5, split: 'in_sample' },
        { score: 70, isWin: true, netReturnPct: 2.2, split: 'in_sample' },
        { score: 82, isWin: true, netReturnPct: 4.5, split: 'out_of_sample' },
        { score: 85, isWin: true, netReturnPct: 3.1, split: 'out_of_sample' },
      ],
      { source: 'historical_backtest', periodLabel: 'Test' }
    );
    expect(report.buckets.find((b) => b.bucket === '78-100')?.tradesCount).toBe(2);
    expect(report.buckets.find((b) => b.bucket === '78-100')?.smallSampleWarning).toBe(true);
    expect(report.noteEn).toContain('Wilson');

    // Telegram staleness guard
    const now = 2_000_000;
    expect(shouldBlockStaleTelegramAlert(null, now, 180_000)).toBe(true);
    expect(shouldBlockStaleTelegramAlert(now - 200_000, now, 180_000)).toBe(true);
    expect(shouldBlockStaleTelegramAlert(now - 60_000, now, 180_000)).toBe(false);
  });

  it('produces reproducible Before vs After historical benchmark metrics (legacy earlyDetection vs preExplosion)', () => {
    const candles = generateMultiRegimeBenchmarkCandles();
    const comparison = compareBaselineVsPreExplosionBacktest(candles, {
      symbol: 'BENCHUSDT',
      timeframe: '1h',
      lookbackBars: candles.length,
      holdingBars: 10,
      feePct: 0.1,
      slippagePct: 0.05,
      minScore: 55,
      stopLossPct: 2.5,
      takeProfitPct: 4.5,
    });

    console.log(
      '[BEFORE_AFTER_BENCHMARK]',
      JSON.stringify({
        bars: candles.length,
        before: {
          signals: comparison.baseline.signalCount,
          winRatePct: Number(comparison.baseline.winRateAfterFeesPct.toFixed(2)),
          falseSignalRatePct: comparison.falseSignalRateBeforePct,
          netProfitPct: comparison.baseline.netProfitPct,
          profitFactor: comparison.baseline.profitFactor,
          expectancyPct: comparison.baseline.expectancyPct,
          maxDrawdownPct: comparison.baseline.maxDrawdownPct,
        },
        after: {
          signals: comparison.enhanced.signalCount,
          winRatePct: Number(comparison.enhanced.winRateAfterFeesPct.toFixed(2)),
          falseSignalRatePct: comparison.falseSignalRateAfterPct,
          netProfitPct: comparison.enhanced.netProfitPct,
          profitFactor: comparison.enhanced.profitFactor,
          expectancyPct: comparison.enhanced.expectancyPct,
          maxDrawdownPct: comparison.enhanced.maxDrawdownPct,
          inSampleWinRatePct: comparison.enhanced.inSample?.winRatePct,
          outOfSampleWinRatePct: comparison.enhanced.outOfSample?.winRatePct,
        },
      })
    );

    expect(comparison.baseline.totalBars).toBe(480);
    expect(comparison.enhanced.totalBars).toBe(480);
    expect(comparison.baseline.signalCount).toBeGreaterThan(0);
    expect(comparison.enhanced.signalCount).toBeGreaterThan(0);
  });
});

describe('BTC Regime Guard, Paper Trading Simulator & Storage Migration', () => {
  it('classifies BTC risk_on vs risk_off dump and deducts altcoin score safely', () => {
    // 1. Healthy rising BTC 1H series -> risk_on
    const bullBtc: Candle[] = [];
    for (let i = 0; i < 65; i++) {
      const p = 60000 + i * 80;
      bullBtc.push(makeBar(i, p - 40, p + 60, p - 70, p, 500));
    }
    const riskOn = evaluateBtcRegimeGuard(bullBtc, {
      symbol: 'BTCUSDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      lastPrice: 65200,
      priceChangePercent: 3.1,
      quoteVolume: 1_000_000_000,
      volume: 15000,
      highPrice: 65400,
      lowPrice: 63000,
      updatedAt: Date.now(),
    });
    expect(riskOn.regime).toBe('risk_on');
    expect(riskOn.altcoinScoreAdjustment).toBe(0);
    expect(riskOn.blockNewAltcoinAlerts).toBe(false);

    // 2. Sudden BTC dump (-2.5% 1H drop) -> risk_off + -14 altcoin adjustment
    const dumpBtc = bullBtc.map((c) => ({ ...c }));
    const prevClose = dumpBtc[dumpBtc.length - 2].c;
    const dumpPrice = prevClose * 0.972; // -2.8% drop
    dumpBtc[dumpBtc.length - 1] = makeBar(64, prevClose, prevClose * 1.001, dumpPrice, dumpPrice, 1500);

    const riskOff = evaluateBtcRegimeGuard(dumpBtc, {
      symbol: 'BTCUSDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      lastPrice: dumpPrice,
      priceChangePercent: -2.9,
      quoteVolume: 1_400_000_000,
      volume: 22000,
      highPrice: prevClose,
      lowPrice: dumpPrice,
      updatedAt: Date.now(),
    });
    expect(riskOff.regime).toBe('risk_off');
    expect(riskOff.blockNewAltcoinAlerts).toBe(true);
    expect(riskOff.altcoinScoreAdjustment).toBe(-14);

    // Altcoin gets -14 penalty, BTCUSDT stays immune
    const bench = generateMultiRegimeBenchmarkCandles().slice(0, 90);
    const altBase = evaluatePreExplosionEngine({
      candles: bench,
      primaryTf: '1h',
      quoteVolume24h: 25_000_000,
    });
    const altGuarded = applyBtcGuardToPreExplosion('SOLUSDT', altBase, riskOff, true);
    const btcGuarded = applyBtcGuardToPreExplosion('BTCUSDT', altBase, riskOff, true);

    expect(altGuarded.preExplosionScore).toBe(Math.max(0, altBase.preExplosionScore - 14));
    expect(btcGuarded.preExplosionScore).toBe(altBase.preExplosionScore);
  });

  it('simulates virtual Paper Trading partial exits (TP1 BE trail -> TP2 -> TP3), SL, and manual close', () => {
    let pf = createInitialPaperPortfolio({
      startingBalanceUsd: 1000,
      positionSizePct: 20, // $200 per trade
      feePct: 0.1,
      maxOpenPositions: 3,
      autoEnterPreBreakout: true,
    }, 1_000_000);

    // Open SOLUSDT at $100
    const opened1 = openPaperPosition(pf, {
      symbol: 'SOLUSDT',
      timeframe: '15m',
      stageAtEntry: 'Pre-Breakout',
      scoreAtEntry: 82,
      entryPrice: 100,
      stopLoss: 96,
      tp1: 104,
      tp2: 108,
      tp3: 112,
      nowMs: 1_000_500,
    });
    expect(opened1.ok).toBe(true);
    pf = opened1.portfolio;
    expect(pf.cashBalanceUsd).toBe(799.8); // 1000 - 200 - 0.20 entry fee

    // Reject duplicate symbol
    const dup = openPaperPosition(pf, {
      symbol: 'SOLUSDT',
      timeframe: '15m',
      stageAtEntry: 'Pre-Breakout',
      scoreAtEntry: 82,
      entryPrice: 100,
      stopLoss: 96,
      tp1: 104,
      tp2: 108,
      tp3: 112,
    });
    expect(dup.ok).toBe(false);

    // Price hits TP1 ($104.2) -> sells 40% ($83.2) and trails SL to breakeven ($100.1)
    const tick1 = evaluatePaperPortfolioTick(pf, new Map([['SOLUSDT', 104.2]]), 1_020_000);
    expect(tick1.changed).toBe(true);
    pf = tick1.portfolio;
    expect(pf.positions[0].status).toBe('tp1_partial');
    expect(pf.positions[0].tp1Hit).toBe(true);
    expect(pf.positions[0].currentStopLoss).toBeGreaterThan(100);

    // Price hits TP3 ($112.5) -> closes remaining qty profitably
    const tick2 = evaluatePaperPortfolioTick(pf, new Map([['SOLUSDT', 112.5]]), 1_040_000);
    pf = tick2.portfolio;
    expect(pf.positions[0].status).toBe('closed_tp3');
    expect(pf.positions[0].remainingQty).toBe(0);
    expect(pf.positions[0].netPnlUsd).toBeGreaterThan(14);

    // Open & manually close second trade
    const opened2 = openPaperPosition(pf, {
      symbol: 'AVAXUSDT',
      timeframe: '1h',
      stageAtEntry: 'Building Momentum',
      scoreAtEntry: 76,
      entryPrice: 50,
      stopLoss: 48,
      tp1: 52,
      tp2: 54,
      tp3: 56,
      nowMs: 1_050_000,
    });
    expect(opened2.ok).toBe(true);
    const closedMan = closePaperPositionManually(
      opened2.portfolio,
      opened2.position!.id,
      49,
      1_060_000
    );
    expect(closedMan.ok).toBe(true);
    pf = closedMan.portfolio;

    const stats = computePaperPortfolioStats(pf);
    expect(stats.closedTradesCount).toBe(2);
    expect(stats.winsCount).toBe(1);
    expect(stats.lossesCount).toBe(1);
    expect(stats.winRatePct).toBe(50);
    expect(stats.profitFactor).toBeGreaterThan(2);
    expect(stats.totalEquityUsd).toBeGreaterThan(1000);
  });

  it('safely migrates legacy StateStorage files and persists Paper Portfolio + Telegram preBreakoutOnlyMode', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-state-test-'));
    const dbPath = path.join(tmpDir, 'scanner-state.json');

    try {
      // Simulate older persisted JSON without paperPortfolio or btcGuardEnabled
      fs.writeFileSync(
        dbPath,
        JSON.stringify({
          settings: {
            language: 'ar',
            telegram: {
              enabled: true,
              chatId: '123456789',
            },
          },
          watchlist: ['BTCUSDT'],
        }),
        'utf-8'
      );

      const store = new StateStorage(dbPath);
      const loaded = store.getSettings();
      expect(loaded.btcGuardEnabled).toBe(true);
      expect(loaded.telegram.preBreakoutOnlyMode).toBe(false);
      expect(loaded.telegram.alertOnPreBreakout).toBe(true);
      expect(store.getPaperPortfolio().cashBalanceUsd).toBe(1000);

      store.updateSettings({
        btcGuardEnabled: false,
        telegram: {
          ...loaded.telegram,
          preBreakoutOnlyMode: true,
        },
      });
      const reloaded = new StateStorage(dbPath);
      expect(reloaded.getSettings().btcGuardEnabled).toBe(false);
      expect(reloaded.getSettings().telegram.preBreakoutOnlyMode).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Telegram Bot Token Security, Multi-Member Recipients & Trade Display Preferences', () => {
  it('stores custom bot tokens strictly server-side with masking and validates format', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-token-test-'));
    const dbPath = path.join(tmpDir, 'scanner-state.json');

    try {
      expect(isValidTelegramBotToken('741928310:AAHbcdefghIjKlMnOpQrStUvWxYz12345678')).toBe(true);
      expect(isValidTelegramBotToken('invalid-token')).toBe(false);
      expect(maskTelegramToken('741928310:AAHbcdefghIjKlMnOpQrStUvWxYz12345678')).toBe('741928***...5678');

      const store = new StateStorage(dbPath);
      const sampleToken = '741928310:AAHbcdefghIjKlMnOpQrStUvWxYz12345678';
      store.setCustomTelegramToken(sampleToken);

      // Client-visible settings must NEVER contain the raw bot token
      const settingsJson = JSON.stringify(store.getSettings());
      expect(settingsJson).not.toContain(sampleToken);
      expect(store.getCustomTelegramToken()).toBe(sampleToken);

      const meta = store.getTelegramTokenMeta();
      expect(meta.configured).toBe(true);
      expect(meta.source).toBe('custom');
      expect(meta.masked).toBe('741928***...5678');

      // Survives reload without leaking into settings
      const reloaded = new StateStorage(dbPath);
      expect(reloaded.getCustomTelegramToken()).toBe(sampleToken);
      expect(JSON.stringify(reloaded.getSettings())).not.toContain(sampleToken);

      reloaded.setCustomTelegramToken(null);
      expect(reloaded.getCustomTelegramToken()).toBeUndefined();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('resolves unique enabled broadcast targets across primary Chat ID and bot members', () => {
    const targets = resolveActiveChatTargets({
      chatId: '123456789',
      recipients: [
        { id: '1', chatId: '123456789', label: 'Duplicate Primary', enabled: true, addedAt: 1 },
        { id: '2', chatId: '-1001122334455', label: 'VIP Channel', enabled: true, addedAt: 2 },
        { id: '3', chatId: '987654321', label: 'Paused Member', enabled: false, addedAt: 3 },
        { id: '4', chatId: 'bad-id', label: 'Invalid', enabled: true, addedAt: 4 },
        { id: '5', chatId: '555666777', label: 'Analyst Member', enabled: true, addedAt: 5 },
      ],
    });

    expect(targets.map((t) => t.chatId)).toEqual([
      '123456789',
      '-1001122334455',
      '555666777',
    ]);
    expect(targets[0].isPrimary).toBe(true);
    expect(targets[1].label).toBe('VIP Channel');
  });

  it('applies tpDisplayMode, includeWatchZone, and includeRiskRewardRatio in formatted alerts', () => {
    const payload = {
      symbol: 'SOLUSDT',
      strategy: 'preBreakout' as const,
      alertType: 'PRE-BREAKOUT RADAR',
      alertTypeAr: 'رادار ما قبل الانفجار',
      score: 88,
      price: 185.4,
      entryPrice: 184.9,
      stopLoss: 180.5,
      tp1: 189.2,
      tp2: 194.0,
      tp3: 199.5,
      riskRewardRatio: 2.45,
      entryProximity: 'ضمن الدخول (+0.27%)',
      timeframe: '1h' as const,
      status: 'Pre-Breakout',
      indicatorsSummary: 'RSI 61.2',
      reason: 'BB Squeeze + Accumulation',
      riskFactors: 'Standard volatility',
      binanceUrl: 'https://www.binance.com/en/trade/SOL_USDT?type=spot',
    };

    const tp1OnlyHtml = formatTelegramAlertText(payload, {
      messageLanguage: 'ar',
      includeEntryExitMatrix: true,
      includeWatchZone: false,
      includeRiskRewardRatio: false,
      tpDisplayMode: 'tp1_only',
    });
    expect(tp1OnlyHtml).toContain('TP1');
    expect(tp1OnlyHtml).not.toContain('TP2');
    expect(tp1OnlyHtml).not.toContain('TP3');
    expect(tp1OnlyHtml).not.toContain('R:R');
    expect(tp1OnlyHtml).not.toContain('نطاق الدخول الذكي');

    const fullHtml = formatTelegramAlertText(payload, {
      messageLanguage: 'ar',
      includeEntryExitMatrix: true,
      includeWatchZone: true,
      includeRiskRewardRatio: true,
      tpDisplayMode: 'all_3',
    });
    expect(fullHtml).toContain('TP1');
    expect(fullHtml).toContain('TP2');
    expect(fullHtml).toContain('TP3');
    expect(fullHtml).toContain('R:R');
    expect(fullHtml).toContain('نطاق الدخول الذكي');
  });
});


