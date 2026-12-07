import { describe, expect, it } from 'vitest';
import {
  calculateRollingQuoteVolume24h,
  calculateUnannualizedTradeSharpe,
  runBacktest,
} from '../src/engine/backtest.ts';
import type { Candle } from '../src/engine/types.ts';

const HOUR = 60 * 60 * 1000;

function makeCandles(count: number, intervalMs = HOUR): Candle[] {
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
      quoteVol: 100_000,
      takerBuyVol: 520,
      tradesCount: 200,
    };
  });
}

describe('Audited historical paper backtest', () => {
  it('reports an unannualized per-trade Sharpe ratio without sqrt(trade count) scaling', () => {
    expect(calculateUnannualizedTradeSharpe([2, 0])).toBe(0.71);
    expect(calculateUnannualizedTradeSharpe([1])).toBeNull();
    expect(calculateUnannualizedTradeSharpe([1, 1])).toBeNull();
    expect(calculateUnannualizedTradeSharpe([1, Number.NaN])).toBeNull();
  });

  it('requires a complete rolling 24-hour quote-volume window', () => {
    const full3m = makeCandles(500, 3 * 60 * 1000);
    const short3m = makeCandles(300, 3 * 60 * 1000);

    expect(calculateRollingQuoteVolume24h(full3m, '3m')).toBeGreaterThan(0);
    expect(calculateRollingQuoteVolume24h(short3m, '3m')).toBeNull();
  });

  it('never opens a second position before the previous position exits', () => {
    const candles = makeCandles(220);
    const result = runBacktest(candles, {
      symbol: 'TESTUSDT',
      strategy: 'momentum',
      timeframe: '1h',
      lookbackBars: candles.length,
      holdingBars: 8,
      feePct: 0.1,
      slippagePct: 0.05,
      minScore: 0,
    });

    expect(result.trades.length).toBeGreaterThan(1);
    for (let i = 1; i < result.trades.length; i++) {
      expect(result.trades[i].index).toBeGreaterThanOrEqual(
        result.trades[i - 1].exitIndex!
      );
    }
  });

  it('does not count a favorable intrabar excursion as a successful closed trade', () => {
    const candles = makeCandles(140);
    const firstEntry = candles[61].o;

    // The entry bar briefly moves favorably, but the position closes at a net loss.
    candles[61].h = firstEntry * 1.05;
    candles[61].c = firstEntry * 0.998;
    candles[61].l = firstEntry * 0.995;
    candles[63].c = firstEntry * 0.98;
    candles[63].l = firstEntry * 0.975;

    const result = runBacktest(candles, {
      symbol: 'TESTUSDT',
      strategy: 'momentum',
      timeframe: '1h',
      lookbackBars: candles.length,
      holdingBars: 3,
      feePct: 0.1,
      slippagePct: 0.05,
      minScore: 0,
    });

    const firstTrade = result.trades[0];
    expect(firstTrade.maxFavorablePct).toBeGreaterThan(1);
    expect(firstTrade.netReturnPct).toBeLessThan(0);
    expect(firstTrade.conditionMet).toBe(false);
  });
});
