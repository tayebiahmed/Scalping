import { describe, expect, it } from 'vitest';
import {
  getBacktestWarmupBars,
  getCausallyAvailableConfirmationCandles,
  isBacktestPhaseAllowed,
  runBacktest,
  runPreExplosionPillarAblations,
} from '../src/engine/backtest.ts';
import { calculateMomentumDivergences } from '../src/engine/indicators.ts';
import type { Candle, MacdResult } from '../src/engine/types.ts';

const MINUTE = 60_000;

function makeCandles(count: number, intervalMs = MINUTE): Candle[] {
  return Array.from({ length: count }, (_, index) => {
    const openTime = 1_710_000_000_000 + index * intervalMs;
    const price = 100;
    return {
      openTime,
      closeTime: openTime + intervalMs - 1,
      o: price,
      h: price * 1.002,
      l: price * 0.998,
      c: price,
      v: 1_000,
    };
  });
}

function makeDivergenceCandles(count: number): Candle[] {
  const start = 1_710_000_000_000;
  return Array.from({ length: count }, (_, index) => {
    let low = 9 + index * 0.01;
    if (index === 20) low = 8;
    if (index >= 21 && index <= 27) low = 8.1 - ((index - 21) / 7) * 0.5;
    if (index === 28) low = 7.5;
    if (index === 29) low = 7.7;
    if (index === 30) low = 7.8;
    const close = 9.4 + index * 0.001;
    return {
      openTime: start + index * MINUTE,
      closeTime: start + (index + 1) * MINUTE - 1,
      o: close,
      h: 10 + index * 0.001,
      l: low,
      c: close,
      v: 1_000,
    };
  });
}

function flatMacd(length: number): MacdResult[] {
  return Array.from({ length }, () => ({
    line: 0,
    signal: 0,
    histogram: 0,
    prevLine: 0,
    prevSignal: 0,
    prevHistogram: 0,
    improving: false,
  }));
}

describe('P0 causal safeguards for research backtests', () => {
  it('only exposes higher-timeframe candles after their close timestamp', () => {
    const higher = makeCandles(4, 15 * MINUTE);
    const decisionCloseTime = higher[1].closeTime;
    const available = getCausallyAvailableConfirmationCandles(higher, decisionCloseTime);
    expect(available).toHaveLength(2);
    expect(available.every((candle) => candle.closeTime <= decisionCloseTime)).toBe(true);
    expect(available[available.length - 1]?.closeTime).toBe(decisionCloseTime);
  });

  it('requires and applies a separately closed higher-timeframe history for Early Detection', () => {
    const primary = makeCandles(400, 5 * MINUTE);
    const higher = makeCandles(140, 15 * MINUTE);
    const config = {
      symbol: 'BTCUSDT',
      strategy: 'earlyDetection' as const,
      timeframe: '5m' as const,
      confirmTimeframe: '15m' as const,
      lookbackBars: 400,
      holdingBars: 4,
      feePct: 0.1,
      slippagePct: 0.05,
      minScore: 100,
    };

    expect(() => runBacktest(primary, config)).toThrow(
      'Higher-timeframe confirmation candles are required'
    );

    const summary = runBacktest(primary, config, undefined, higher);
    expect(summary.confirmationTimeframeUsed).toBe('15m');
    expect(summary.confirmationEvaluations).toBeGreaterThan(0);
  });

  it('does not confirm a swing pivot until both right-side bars exist', () => {
    const candles = makeDivergenceCandles(31);
    const rsi = Array.from({ length: candles.length }, () => 50);
    rsi[20] = 30;
    rsi[28] = 40;
    const macd = flatMacd(candles.length);
    const nowMs = candles[candles.length - 1].closeTime;

    const beforeRightConfirmation = calculateMomentumDivergences(
      candles.slice(0, 30),
      rsi.slice(0, 30),
      macd.slice(0, 30),
      nowMs
    );
    expect(beforeRightConfirmation.rsiDivergence).toBe('none');

    const afterRightConfirmation = calculateMomentumDivergences(
      candles,
      rsi,
      macd,
      nowMs
    );
    expect(afterRightConfirmation.rsiDivergence).toBe('regular_bullish');
    expect(afterRightConfirmation.confirmedOnClosedCandle).toBe(true);
  });

  it('excludes an open final candle before calculating divergence', () => {
    const candles = makeDivergenceCandles(28);
    const nowMs = candles[26].closeTime;
    candles[27].closeTime = nowMs + MINUTE;

    const result = calculateMomentumDivergences(candles, undefined, undefined, nowMs);

    expect(result.confirmedOnClosedCandle).toBe(false);
    expect(result.rsiDivergence).toBe('none');
    expect(result.macdDivergence).toBe('none');
  });

  it('rejects non-entry and failure phases even when the score threshold is met', () => {
    expect(isBacktestPhaseAllowed('preBreakout', 'Compression Only')).toBe(false);
    expect(
      isBacktestPhaseAllowed('preBreakout', 'Failed Breakout / Return Inside Range')
    ).toBe(false);
    expect(isBacktestPhaseAllowed('breakout', 'False Breakout Risk')).toBe(false);
    expect(isBacktestPhaseAllowed('earlyDetection', 'High Volatility Risk')).toBe(false);
  });

  it('requires a confirmed phase for breakout backtests by default', () => {
    expect(isBacktestPhaseAllowed('breakout', 'Testing Resistance')).toBe(false);
    expect(isBacktestPhaseAllowed('breakout', 'No Breakout')).toBe(false);
    expect(isBacktestPhaseAllowed('breakout', 'Breakout Confirmed')).toBe(true);
  });

  it('supports a narrower explicit phase allowlist without bypassing failure guards', () => {
    expect(
      isBacktestPhaseAllowed('preBreakout', 'Near Breakout', ['Near Breakout'])
    ).toBe(true);
    expect(
      isBacktestPhaseAllowed('preBreakout', 'Compression with Improving Momentum', [
        'Near Breakout',
      ])
    ).toBe(false);
    expect(
      isBacktestPhaseAllowed('preBreakout', 'Failed Breakout', ['Failed Breakout'])
    ).toBe(false);
  });

  it('filters candles that had not closed at the configured historical cutoff', () => {
    const candles = makeCandles(140);
    const asOfMs = candles[138].closeTime;
    const result = runBacktest(candles, {
      symbol: 'TESTUSDT',
      strategy: 'scalping',
      timeframe: '1m',
      lookbackBars: candles.length,
      holdingBars: 3,
      feePct: 0.1,
      slippagePct: 0.05,
      minScore: 101,
      asOfMs,
    });

    expect(result.totalBars).toBe(139);
    expect(result.trades).toHaveLength(0);
  });


  it('uses exactly the requested trailing lookback window', () => {
    const extendedHistory = makeCandles(260);
    const sameTrailingWindow = extendedHistory.slice(-140);
    const config = {
      symbol: 'TESTUSDT',
      strategy: 'momentum' as const,
      timeframe: '1m' as const,
      lookbackBars: 140,
      holdingBars: 3,
      feePct: 0.1,
      slippagePct: 0.05,
      minScore: 101,
    };

    const fromExtendedInput = runBacktest(extendedHistory, config);
    const fromWindowOnly = runBacktest(sameTrailingWindow, config);

    const normalizeCalibrationTimestamp = (result: typeof fromExtendedInput) => ({
      ...result,
      calibration: result.calibration
        ? { ...result.calibration, generatedAt: 0 }
        : undefined,
    });

    expect(normalizeCalibrationTimestamp(fromExtendedInput)).toEqual(
      normalizeCalibrationTimestamp(fromWindowOnly)
    );
    expect(fromExtendedInput.totalBars).toBe(140);
  });

  it('uses strategy-specific indicator readiness instead of a universal 60-bar warmup', () => {
    expect(getBacktestWarmupBars('scalping', '1m')).toBe(200);
    expect(getBacktestWarmupBars('earlyDetection', '1m')).toBe(120);
    expect(getBacktestWarmupBars('preBreakout', '5m')).toBe(120);
    expect(getBacktestWarmupBars('scalpingExplosion', '3m')).toBe(120);
    expect(getBacktestWarmupBars('momentum', '1m')).toBe(60);
    expect(getBacktestWarmupBars('preExplosion', '1m')).toBe(1440);
    expect(getBacktestWarmupBars('preExplosion', '5m')).toBe(288);
  });


  it('reports no evaluation bars when the selected window is shorter than warmup', () => {
    const result = runBacktest(makeCandles(80), {
      symbol: 'TESTUSDT',
      strategy: 'scalping',
      timeframe: '1m',
      lookbackBars: 80,
      holdingBars: 3,
      feePct: 0.1,
      slippagePct: 0.05,
      minScore: 0,
    });

    expect(result.totalBars).toBe(80);
    expect(result.trades).toHaveLength(0);
    expect(result.inSample?.barsCount).toBe(0);
    expect(result.outOfSample?.barsCount).toBe(0);
    expect(result.walkForwardFolds?.every((fold) => fold.barsCount === 0)).toBe(true);
  });

  it('runs seven controlled Pre-Explosion leave-one-pillar-out variants on the same window', () => {
    const candles = makeCandles(130, 60 * MINUTE);
    const report = runPreExplosionPillarAblations(candles, {
      symbol: 'TESTUSDT',
      timeframe: '1h',
      lookbackBars: 130,
      holdingBars: 3,
      feePct: 0.1,
      slippagePct: 0.05,
      minScore: 101,
      preExplosionWeights: { accumulation: 30 },
    });

    expect(report.variants).toHaveLength(7);
    expect(report.baseline.config.preExplosionWeights?.accumulation).toBeCloseTo(27.27, 1);
    expect(report.baseline.totalBars).toBe(130);
    for (const variant of report.variants) {
      expect(variant.summary.totalBars).toBe(130);
      expect(variant.effectiveWeights[variant.omittedPillar]).toBe(0);
      expect(
        Object.values(variant.effectiveWeights).reduce((sum, value) => sum + value, 0)
      ).toBeCloseTo(100, 1);
      expect(variant.summary.config.feePct).toBe(report.baseline.config.feePct);
      expect(variant.summary.config.slippagePct).toBe(report.baseline.config.slippagePct);
    }
    expect(report.noteEn).toContain('out-of-sample');
  });
});
