import { describe, expect, it } from 'vitest';
import { computeCvdMetrics } from '../src/engine/whales.ts';
import type { Candle } from '../src/engine/types.ts';

function candlesWithTakerBuyVolume(
  takerBuyVol: number | undefined
): Candle[] {
  return Array.from({ length: 20 }, (_, index) => {
    const openTime = 1_710_000_000_000 + index * 60_000;
    return {
      openTime,
      closeTime: openTime + 59_999,
      o: 100,
      h: 102,
      l: 99,
      c: 101,
      v: 10,
      ...(takerBuyVol === undefined ? {} : { takerBuyVol }),
    };
  });
}

describe('CVD taker-volume provenance', () => {
  it('treats an explicit zero taker-buy volume as real sell-side data', () => {
    const result = computeCvdMetrics(candlesWithTakerBuyVolume(0));

    expect(result.takerBuyPct).toBe(0);
    expect(result.cvd20Usd).toBeLessThan(0);
    expect(result.bias).toBe('distribution');
  });

  it('keeps the candle-body approximation only when taker-buy volume is absent', () => {
    const result = computeCvdMetrics(candlesWithTakerBuyVolume(undefined));

    expect(result.takerBuyPct).toBeGreaterThan(50);
    expect(result.cvd20Usd).toBeGreaterThan(0);
  });
});
