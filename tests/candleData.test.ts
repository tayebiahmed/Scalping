import { describe, expect, it, vi } from 'vitest';
import { parseClosedKlineRows } from '../src/engine/candleData.ts';
import { BinanceService } from '../server/binanceService.ts';

function rawKline(
  openTime: number,
  closeTime: number,
  takerBuyVolume?: number,
  high = 102,
  low = 99
): Array<string | number> {
  const row: Array<string | number> = [
    openTime,
    '100',
    String(high),
    String(low),
    '101',
    '1000',
    closeTime,
    '100000',
    '10',
  ];
  if (takerBuyVolume !== undefined) {
    row.push(takerBuyVolume, '50000', '0');
  }
  return row;
}

describe('closed Binance kline parsing', () => {
  it('keeps only rows closed by the supplied timestamp, including the exact close boundary', () => {
    const rows = [
      rawKline(0, 299_999, 100),
      rawKline(300_000, 599_999, 0),
      rawKline(600_000, 899_999, 20),
    ];

    const candles = parseClosedKlineRows(rows, 599_999);
    expect(candles).toHaveLength(2);
    expect(candles[1].closeTime).toBe(599_999);
  });

  it('preserves explicit zero taker-buy volume but leaves a missing field undefined', () => {
    const rows = [
      rawKline(0, 299_999),
      rawKline(300_000, 599_999, 0),
      rawKline(600_000, 899_999, 20),
    ];

    const candles = parseClosedKlineRows(rows, 599_999);
    expect(candles).toHaveLength(2);
    expect(candles[0].takerBuyVol).toBeUndefined();
    expect(candles[1].takerBuyVol).toBe(0);
  });

  it('conservatively drops the newest row when every returned row is already closed', () => {
    const rows = [
      rawKline(0, 299_999, 100),
      rawKline(300_000, 599_999, 200),
      rawKline(600_000, 899_999, 300),
    ];

    const candles = parseClosedKlineRows(rows, 1_000_000);
    expect(candles).toHaveLength(2);
    expect(candles.map((candle) => candle.openTime)).toEqual([0, 300_000]);
  });

  it('rejects malformed OHLC rows instead of passing invalid prices downstream', () => {
    const rows = [
      rawKline(0, 299_999, 100),
      rawKline(300_000, 599_999, 100, 98, 99),
      rawKline(600_000, 899_999, 300),
    ];

    const candles = parseClosedKlineRows(rows, 599_999);
    expect(candles).toHaveLength(1);
    expect(candles[0].openTime).toBe(0);
  });

  it('reuses the cached closed-kline result for the same symbol/timeframe/limit', async () => {
    const service = new BinanceService();
    const rows = [
      rawKline(0, 299_999, 100),
      rawKline(300_000, 599_999, 200),
      rawKline(600_000, 899_999, 300),
    ];
    const fetchSpy = vi
      .spyOn(service as any, 'fetchWithFailover')
      .mockResolvedValue(rows);

    const first = await service.getClosedKlines('BTCUSDT', '5m', 60);
    const second = await service.getClosedKlines('BTCUSDT', '5m', 60);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
  });
});
