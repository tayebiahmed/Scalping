import { describe, expect, it } from 'vitest';
import {
  evaluateBreakout,
  evaluateEarlyDetection,
  evaluateExplosion,
  evaluateMomentum,
  evaluatePreBreakout,
  evaluateScalping,
  evaluateScalpingExplosion,
} from '../src/engine/strategies.ts';
import type { Candle, ExplosionConfig, IndicatorSnapshot } from '../src/engine/types.ts';

const FIVE_MINUTES = 5 * 60_000;

function makeCandles(count = 120): Candle[] {
  const start = 1_710_000_000_000;
  return Array.from({ length: count }, (_, index) => {
    const openTime = start + index * FIVE_MINUTES;
    const isLast = index === count - 1;
    return {
      openTime,
      closeTime: openTime + FIVE_MINUTES - 1,
      o: 100,
      h: isLast ? 102 : 100.5,
      l: isLast ? 99 : 99.5,
      c: isLast ? 101 : 100,
      v: 1_500,
      quoteVol: 150_000,
      tradesCount: 100,
      takerBuyVol: 800,
    };
  });
}

function makeSnapshot(
  overrides: Omit<Partial<IndicatorSnapshot>, 'bollinger' | 'macd'> & {
    bollinger?: Partial<IndicatorSnapshot['bollinger']>;
    macd?: Partial<IndicatorSnapshot['macd']>;
  } = {}
): IndicatorSnapshot {
  const base: IndicatorSnapshot = {
    rsi: 60,
    prevRsi: 58,
    stochRsi: 50,
    bollinger: {
      mid: 100,
      upper: 110,
      lower: 90,
      width: 1,
      avgWidth: 1.2,
      widthPercentile: 50,
    },
    macd: {
      line: 1,
      signal: 0.5,
      histogram: 0.5,
      prevLine: 0.8,
      prevSignal: 0.4,
      prevHistogram: 0.4,
      improving: true,
    },
    ema9: 101,
    ema21: 100,
    ema50: 99,
    ema200: 98,
    ema9SlopePct: 0.1,
    ema21SlopePct: 0.05,
    vwap: 99,
    atr: 1,
    atrPct: 1,
    volumeRatio20: 1.8,
    volumeRatio50: 1.5,
    volumeAccumulating: true,
    support: 98,
    resistance: 100,
    priorHigh: 100,
    nearSupport: false,
    nearResistance: true,
    bullCandle: true,
    hammer: false,
    engulfing: false,
    upperWickRatio: 0.2,
    convergingStructure: true,
    lastClose: 101,
    lastHigh: 102,
    lastLow: 99,
    lastOpen: 100,
    prevClose: 100,
    lastCloseTime: 1_710_000_000_000 + 119 * FIVE_MINUTES - 1,
  };

  return {
    ...base,
    ...overrides,
    bollinger: { ...base.bollinger, ...overrides.bollinger },
    macd: { ...base.macd, ...overrides.macd },
  };
}

function hasCondition(
  result: { metConditions: Array<{ key: string }> },
  key: string
): boolean {
  return result.metConditions.some((condition) => condition.key === key);
}

const explosionConfig: ExplosionConfig = {
  timeframe: '5m',
  rsiThreshold: 20,
  bbPeriod: 20,
  bbStdDev: 2,
  stochPeriod: 14,
  relVolThreshold: 1.5,
};

describe('strategy evaluator threshold contracts', () => {
  it('Explosion uses a strict RSI-below threshold', () => {
    const atThreshold = evaluateExplosion(makeSnapshot({ rsi: 20 }), explosionConfig);
    const belowThreshold = evaluateExplosion(makeSnapshot({ rsi: 19.99 }), explosionConfig);

    expect(hasCondition(atThreshold, 'rsi_oversold')).toBe(false);
    expect(hasCondition(belowThreshold, 'rsi_oversold')).toBe(true);
  });

  it('Scalping requires EMA9 strictly above EMA21', () => {
    const equal = evaluateScalping(makeSnapshot({ ema9: 100, ema21: 100 }), '5m');
    const above = evaluateScalping(makeSnapshot({ ema9: 100.001, ema21: 100 }), '5m');

    expect(hasCondition(equal, 'ema_9_21')).toBe(false);
    expect(hasCondition(above, 'ema_9_21')).toBe(true);
  });

  it('Breakout requires a close strictly above resistance', () => {
    const candles = makeCandles();
    const atResistance = evaluateBreakout(
      candles,
      makeSnapshot({ lastClose: 100, resistance: 100 }),
      '5m'
    );
    const aboveResistance = evaluateBreakout(
      candles,
      makeSnapshot({ lastClose: 100.001, resistance: 100 }),
      '5m'
    );

    expect(hasCondition(atResistance, 'closed_above_resistance')).toBe(false);
    expect(hasCondition(aboveResistance, 'closed_above_resistance')).toBe(true);
  });

  it('Momentum applies the prior-high buffer exactly as coded', () => {
    const candles = makeCandles();
    const atBoundary = evaluateMomentum(
      candles,
      makeSnapshot({ lastClose: 99.8, priorHigh: 100 }),
      '5m'
    );
    const aboveBoundary = evaluateMomentum(
      candles,
      makeSnapshot({ lastClose: 99.8001, priorHigh: 100 }),
      '5m'
    );

    expect(hasCondition(atBoundary, 'prior_high_break')).toBe(false);
    expect(hasCondition(aboveBoundary, 'prior_high_break')).toBe(true);
  });

  it('Pre-Breakout uses a strict less-than 0.88 Bollinger-width boundary', () => {
    const candles = makeCandles();
    const atBoundary = evaluatePreBreakout(
      candles,
      makeSnapshot({
        bollinger: { width: 0.88, avgWidth: 1, widthPercentile: 50 },
      }),
      '5m'
    );
    const aboveBoundary = evaluatePreBreakout(
      candles,
      makeSnapshot({
        bollinger: { width: 0.8799, avgWidth: 1, widthPercentile: 50 },
      }),
      '5m'
    );

    expect(hasCondition(atBoundary, 'bb_compression')).toBe(false);
    expect(hasCondition(aboveBoundary, 'bb_compression')).toBe(true);
  });

  it('Advanced Early Detection includes the 30th-percentile compression boundary', () => {
    const candles = makeCandles();
    const confirm = makeSnapshot();
    const atBoundary = evaluateEarlyDetection(
      candles,
      '5m',
      makeSnapshot({ bollinger: { widthPercentile: 30 } }),
      '15m',
      confirm
    );
    const aboveBoundary = evaluateEarlyDetection(
      candles,
      '5m',
      makeSnapshot({ bollinger: { widthPercentile: 30.01 } }),
      '15m',
      confirm
    );

    expect(hasCondition(atBoundary, 'volatility_compression')).toBe(true);
    expect(hasCondition(aboveBoundary, 'volatility_compression')).toBe(false);
  });

  it('Scalping Explosion base check does not compare the prior candle with a range containing itself', () => {
    const candles = makeCandles();
    candles[candles.length - 2] = {
      ...candles[candles.length - 2],
      h: 105,
    };
    const result = evaluateScalpingExplosion(
      candles,
      makeSnapshot({ convergingStructure: false }),
      '5m'
    );
    expect(hasCondition(result, 'scalp_base')).toBe(false);
  });

  it('Scalping Explosion includes the exact 1.8x volume-surge boundary', () => {
    const candles = makeCandles();
    const atBoundary = evaluateScalpingExplosion(
      candles,
      makeSnapshot({ volumeRatio20: 1.8 }),
      '5m'
    );
    const belowBoundary = evaluateScalpingExplosion(
      candles,
      makeSnapshot({ volumeRatio20: 1.799 }),
      '5m'
    );

    expect(hasCondition(atBoundary, 'scalp_vol_surge')).toBe(true);
    expect(hasCondition(belowBoundary, 'scalp_vol_surge')).toBe(false);
  });
});
