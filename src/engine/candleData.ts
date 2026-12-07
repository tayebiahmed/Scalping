import type { Candle } from './types.ts';

type RawKlineRow = Array<string | number>;

/**
 * Parse exchange kline rows into validated closed candles.
 *
 * Binance's taker-buy base volume is field 9. Preserve an explicit zero as a
 * measured value, but leave the field undefined when absent/invalid so CVD
 * provenance can correctly fall back to OHLCV estimation.
 *
 * The service's conservative latest-row policy is preserved: if every raw row
 * is valid and already closed, discard the newest row to avoid clock-boundary
 * ambiguity. If the final row is still open, retain all earlier closed rows.
 */
export function parseClosedKlineRows(
  raw: RawKlineRow[],
  nowMs = Date.now()
): Candle[] {
  if (!Array.isArray(raw) || raw.length < 2) return [];

  const parsed = raw.map((row): Candle => {
    const takerBuyValue = row[9] === undefined ? undefined : Number(row[9]);
    const quoteVolume = row[7] === undefined ? undefined : Number(row[7]);
    const tradeCount = row[8] === undefined ? undefined : Number(row[8]);

    return {
      openTime: Number(row[0]),
      o: Number(row[1]),
      h: Number(row[2]),
      l: Number(row[3]),
      c: Number(row[4]),
      v: Number(row[5]),
      closeTime: Number(row[6]),
      quoteVol: Number.isFinite(quoteVolume) && quoteVolume! >= 0 ? quoteVolume : undefined,
      tradesCount: Number.isFinite(tradeCount) && tradeCount! >= 0 ? tradeCount : 0,
      takerBuyVol:
        Number.isFinite(takerBuyValue) && takerBuyValue! >= 0 ? takerBuyValue : undefined,
    };
  });

  const isValid = (candle: Candle): boolean =>
    Number.isFinite(candle.openTime) &&
    Number.isFinite(candle.closeTime) &&
    candle.closeTime >= candle.openTime &&
    [candle.o, candle.h, candle.l, candle.c, candle.v].every(Number.isFinite) &&
    candle.o > 0 &&
    candle.h > 0 &&
    candle.l > 0 &&
    candle.c > 0 &&
    candle.v >= 0 &&
    candle.h >= Math.max(candle.o, candle.c, candle.l) &&
    candle.l <= Math.min(candle.o, candle.c, candle.h);

  const closedOnly = parsed.filter(
    (candle) => isValid(candle) && candle.closeTime <= nowMs
  );

  return closedOnly.length === raw.length ? closedOnly.slice(0, -1) : closedOnly;
}
