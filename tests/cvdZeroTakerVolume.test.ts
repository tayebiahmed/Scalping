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
  it('reports measured provenance and volume coverage for exchange taker-buy data', () => {
    const result = computeCvdMetrics(candlesWithTakerBuyVolume(4));

    expect(result.provenance).toEqual({
      classification: 'exchange_measured',
      measuredBarsCount: 20,
      estimatedBarsCount: 0,
      measuredVolumeCoveragePct: 100,
    });
  });

  it('reports mixed provenance and volume-weighted coverage when some bars are estimated', () => {
    const candles = candlesWithTakerBuyVolume(4);
    candles[0] = { ...candles[0], takerBuyVol: undefined };
    const result = computeCvdMetrics(candles);

    expect(result.provenance?.classification).toBe('mixed');
    expect(result.provenance?.measuredBarsCount).toBe(19);
    expect(result.provenance?.estimatedBarsCount).toBe(1);
    expect(result.provenance?.measuredVolumeCoveragePct).toBe(95);
  });

});
