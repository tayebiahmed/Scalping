import { describe, expect, it } from 'vitest';
import {
  evaluateMomentumConfirmation,
  type MomentumConfirmationInput,
} from './momentumConfirmationStrategy.ts';

const baseInput: MomentumConfirmationInput = {
  timeframe: '15m',
  candleClosed: true,
  rsi: 64,
  previousRsi: 58,
  bollingerMid: 110,
  bollingerUpper: 115,
  bollingerWidth: 0.08,
  bollingerAverageWidth: 0.06,
  macdLine: 2,
  macdSignal: 1,
  macdHistogram: 0.5,
  previousMacdHistogram: 0.3,
  volumeRatio20: 2,
  close: 120,
  ema21: 105,
  ema21SlopePct: 0.12,
  bullishCandle: true,
};

describe('Momentum Confirmation strategy', () => {
  it('confirms a high-confluence bullish breakout on a closed candle', () => {
    const result = evaluateMomentumConfirmation(baseInput);
    expect(result.score).toBe(100);
    expect(result.phase).toBe('confirmed_breakout');
    expect(result.candleClosed).toBe(true);
    expect(result.researchOnly).toBe(true);
  });

  it('does not score an unfinished candle', () => {
    const result = evaluateMomentumConfirmation({
      ...baseInput,
      candleClosed: false,
    });
    expect(result.score).toBe(0);
    expect(result.phase).toBe('insufficient_data');
    expect(result.candleClosed).toBe(false);
  });

  it('does not label a weak setup as bullish confirmation', () => {
    const result = evaluateMomentumConfirmation({
      ...baseInput,
      rsi: 44,
      previousRsi: 49,
      macdLine: -1,
      macdSignal: 0,
      macdHistogram: -0.4,
      previousMacdHistogram: -0.2,
      volumeRatio20: 0.7,
      close: 98,
      ema21: 100,
      ema21SlopePct: -0.1,
      bullishCandle: false,
    });
    expect(result.phase).toBe('weak');
    expect(result.score).toBeLessThan(40);
  });
});
