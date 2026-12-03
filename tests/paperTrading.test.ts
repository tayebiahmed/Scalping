import { describe, expect, it } from 'vitest';
import {
  createInitialPaperPortfolio,
  openPaperPosition,
} from '../src/engine/paperTrading.ts';

describe('paper trading safety validation', () => {
  it('rejects incomplete or invalid price levels instead of inventing replacements', () => {
    const portfolio = createInitialPaperPortfolio();
    const result = openPaperPosition(portfolio, {
      symbol: 'BTCUSDT',
      timeframe: '1h',
      stageAtEntry: 'confirmed',
      scoreAtEntry: 85,
      entryPrice: 100,
      stopLoss: 0,
      tp1: 103,
      tp2: 0,
      tp3: 110,
    });

    expect(result.ok).toBe(false);
    expect(result.reason).toContain('valid entry');
    expect(result.portfolio).toEqual(portfolio);
  });

  it('opens a virtual position only when stop-loss and all targets are valid', () => {
    const portfolio = createInitialPaperPortfolio();
    const result = openPaperPosition(portfolio, {
      symbol: 'BTCUSDT',
      timeframe: '1h',
      stageAtEntry: 'confirmed',
      scoreAtEntry: 85,
      entryPrice: 100,
      stopLoss: 96,
      tp1: 103,
      tp2: 106,
      tp3: 110,
      nowMs: 1_710_000_000_000,
    });

    expect(result.ok).toBe(true);
    expect(result.position?.stopLoss).toBe(96);
    expect(result.position?.tp1).toBe(103);
    expect(result.position?.tp2).toBe(106);
    expect(result.position?.tp3).toBe(110);
  });

  it('rejects a stop-loss at or above entry and targets that are not ascending', () => {
    const portfolio = createInitialPaperPortfolio();
    const result = openPaperPosition(portfolio, {
      symbol: 'ETHUSDT',
      timeframe: '15m',
      stageAtEntry: 'confirmed',
      scoreAtEntry: 72,
      entryPrice: 100,
      stopLoss: 101,
      tp1: 105,
      tp2: 104,
      tp3: 110,
    });

    expect(result.ok).toBe(false);
  });
});
