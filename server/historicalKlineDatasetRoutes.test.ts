import { describe, expect, it } from 'vitest';
import { parseHistoricalKlineImportRequest } from './historicalKlineDatasetRoutes.ts';

const now = new Date('2026-12-07T23:00:00.000Z');

describe('parseHistoricalKlineImportRequest', () => {
  it('normalizes a valid completed monthly archive request', () => {
    expect(parseHistoricalKlineImportRequest({
      symbol: ' btcusdt ',
      interval: '5m',
      year: 2026,
      month: 11,
    }, now)).toEqual({
      symbol: 'BTCUSDT',
      interval: '5m',
      year: 2026,
      month: 11,
    });
  });

  it.each([
    ['missing body', null],
    ['malformed body', 'BTCUSDT'],
    ['invalid symbol', { symbol: '../BTCUSDT', interval: '5m', year: 2026, month: 11 }],
    ['unsupported interval', { symbol: 'BTCUSDT', interval: '1m', year: 2026, month: 11 }],
    ['non-integer year', { symbol: 'BTCUSDT', interval: '5m', year: '2026', month: 11 }],
    ['non-integer month', { symbol: 'BTCUSDT', interval: '5m', year: 2026, month: 11.5 }],
    ['month below range', { symbol: 'BTCUSDT', interval: '5m', year: 2026, month: 0 }],
    ['month above range', { symbol: 'BTCUSDT', interval: '5m', year: 2026, month: 13 }],
    ['before archive history', { symbol: 'BTCUSDT', interval: '5m', year: 2016, month: 12 }],
    ['current incomplete month', { symbol: 'BTCUSDT', interval: '5m', year: 2026, month: 12 }],
    ['future month', { symbol: 'BTCUSDT', interval: '5m', year: 2027, month: 1 }],
  ])('rejects %s', (_label, body) => {
    expect(parseHistoricalKlineImportRequest(body, now)).toBeNull();
  });

  it('rejects an invalid clock rather than making a time-range decision', () => {
    expect(parseHistoricalKlineImportRequest({
      symbol: 'BTCUSDT', interval: '5m', year: 2026, month: 11,
    }, new Date(Number.NaN))).toBeNull();
  });

  it('accepts the latest completed month at the UTC year boundary', () => {
    expect(parseHistoricalKlineImportRequest({
      symbol: 'ETHUSDT', interval: '15m', year: 2025, month: 12,
    }, new Date('2026-01-01T00:00:00.000Z'))).toMatchObject({
      symbol: 'ETHUSDT', year: 2025, month: 12,
    });
  });
});
