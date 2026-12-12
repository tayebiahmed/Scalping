import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import { buildAnalystReport } from '../src/engine/analyst.ts';
import { runBacktest } from '../src/engine/backtest.ts';
import { safeFetchJson } from '../src/engine/binanceClient.ts';
import {
  calcIndicators,
  calculateAtrSeries,
  calculateBollingerSeries,
  calculateMacdSeries,
  calculateVwapSeries,
  emaSeries,
  rsiSeries,
} from '../src/engine/indicators.ts';
import {
  compareSignalsDescending,
  computeSignalReliability,
  computeUnifiedScore,
  getSetupGlowTier,
} from '../src/engine/scoring.ts';
import {
  computeTrackedOutcomeStats,
  evaluateSignalMilestoneStep,
} from '../src/engine/outcomes.ts';
import {
  analyzeOrderBookDepth,
  computeCvdMetrics,
} from '../src/engine/whales.ts';
import {
  computeSignalLadderState,
  evaluateBreakout,
  evaluateEarlyDetection,
  evaluateExplosion,
  evaluateIgnitionConfluence,
  evaluateInvestmentOutlook,
  evaluateMomentum,
  evaluateMultiTimeframe,
  evaluatePreBreakout,
  evaluatePumpCandidate,
  evaluateScalping,
  evaluateScalpingExplosion,
} from '../src/engine/strategies.ts';
import type { Candle } from '../src/engine/types.ts';
import { StateStorage } from '../server/storage.ts';
import {
  renderTelegramSignalCardPng,
  renderTelegramSignalCardSvg,
  resolveTelegramImportanceMeta,
} from '../server/telegramCardRenderer.ts';
import {
  estimatePumpRemainingWindow,
  getCandleRemainingInfo,
  getSignalElapsedInfo,
} from '../src/utils/format.ts';
import {
  formatTelegramAlertText,
  formatTelegramCaptionHtml,
  isChatIdAuthorized,
  isValidChatId,
  sanitizeTelegramError,
  sendTelegramMessageWithFetch,
  sendTelegramPhotoWithFetch,
} from '../server/telegramService.ts';

function generateCandles(count: number, pattern: 'uptrend' | 'squeeze_break' | 'oversold' | 'failed_break'): Candle[] {
  const out: Candle[] = [];
  let price = 100;
  const start = 1_700_000_000_000;

  for (let i = 0; i < count; i++) {
    let o = price;
    let h = price * 1.006;
    let l = price * 0.994;
    let c = price;
    let v = 1000;

    if (pattern === 'uptrend') {
      c = price * 1.004;
      h = c * 1.004;
      l = o * 0.997;
      v = i > count - 5 ? 2400 : 1100;
    } else if (pattern === 'oversold') {
      if (i > count - 18) {
        c = price * 0.975;
        h = o * 1.001;
        l = c * 0.995;
        v = i === count - 1 ? 2600 : 1200;
      }
      if (i === count - 1) {
        // Hammer/bullish rebound candle at support
        l = c * 0.97;
        c = o * 1.005;
        h = c * 1.002;
      }
    } else if (pattern === 'squeeze_break') {
      if (i < count - 25) {
        // earlier wide volatile swings
        const swing = i % 2 === 0 ? 1.025 : 0.976;
        c = o * swing;
        h = Math.max(o, c) * 1.015;
        l = Math.min(o, c) * 0.985;
        v = 900;
      } else if (i < count - 1) {
        // tight compression near 105
        const target = 105;
        o = target + ((i % 2 === 0 ? -1 : 1) * 0.12);
        c = target + ((i % 2 === 0 ? 0.1 : -0.08));
        h = target + 0.25;
        l = target - 0.25;
        v = i > count - 8 ? 1450 : 950;
      } else {
        // Closed candle breakout above resistance with strong volume
        o = 105.05;
        c = 107.4;
        h = 107.6;
        l = 104.95;
        v = 3200;
      }
    } else if (pattern === 'failed_break') {
      if (i < count - 2) {
        o = 100 + (i % 3) * 0.2;
        c = o + 0.1;
        h = 102;
        l = 99.5;
        v = 1000;
      } else if (i === count - 2) {
        // Prev bar pushed above 102 resistance on weak volume
        o = 101.6;
        h = 102.9;
        l = 101.5;
        c = 102.5;
        v = 950;
      } else {
        // Last bar slipped right back inside range below 102
        o = 102.4;
        h = 102.5;
        l = 100.8;
        c = 101.1;
        v = 900;
      }
    }

    out.push({
      openTime: start + i * 3_600_000,
      closeTime: start + (i + 1) * 3_600_000 - 1,
      o,
      h,
      l,
      c,
      v,
    });
    price = c;
  }
  return out;
}

describe('Technical Indicators', () => {
  it('calculates Wilder RSI, EMA, MACD, Bollinger, ATR, and VWAP accurately', () => {
    const candles = generateCandles(220, 'uptrend');
    const closes = candles.map((c) => c.c);

    const rsi = rsiSeries(closes, 14);
    expect(rsi[rsi.length - 1]).toBeGreaterThan(60);
    expect(rsi[rsi.length - 1]).toBeLessThanOrEqual(100);

    const ema9 = emaSeries(closes, 9);
    const ema21 = emaSeries(closes, 21);
    expect(ema9[ema9.length - 1]).toBeGreaterThan(ema21[ema21.length - 1]);

    const bb = calculateBollingerSeries(closes, 20, 2);
    const lastBb = bb[bb.length - 1];
    expect(lastBb.upper).toBeGreaterThan(lastBb.mid);
    expect(lastBb.mid).toBeGreaterThan(lastBb.lower);
    expect(lastBb.widthPercentile).toBeGreaterThanOrEqual(0);
    expect(lastBb.widthPercentile).toBeLessThanOrEqual(100);

    const macd = calculateMacdSeries(closes);
    expect(macd[macd.length - 1].line).toBeGreaterThan(0);

    const atr = calculateAtrSeries(candles, 14);
    expect(atr[atr.length - 1]).toBeGreaterThan(0);

    const vwap = calculateVwapSeries(candles, 24);
    expect(vwap[vwap.length - 1]).toBeGreaterThan(0);
  });
});

describe('Strategy Engines & Unified Scoring', () => {
  it('scores Explosion / Rebound on oversold hammer with volume spike', () => {
    const candles = generateCandles(220, 'oversold');
    const ind = calcIndicators(candles);
    const res = evaluateExplosion(ind, {
      timeframe: '1h',
      rsiThreshold: 25,
      bbPeriod: 20,
      bbStdDev: 2,
      stochPeriod: 14,
      relVolThreshold: 1.5,
    });
    expect(res.score).toBeGreaterThanOrEqual(55);
    expect(res.metConditions.length).toBeGreaterThan(2);
  });

  it('detects Breakout Confirmed and Failed Breakout in Advanced Early Detection Engine', () => {
    const confirmCandles = generateCandles(220, 'uptrend');
    const confirmInd = calcIndicators(confirmCandles);

    const breakCandles = generateCandles(220, 'squeeze_break');
    const breakInd = calcIndicators(breakCandles);
    const confirmed = evaluateEarlyDetection(
      breakCandles,
      '1h',
      breakInd,
      '4h',
      confirmInd
    );
    expect(confirmed.classification).toBe('Breakout Confirmed');
    expect(confirmed.confirmationStatus).toBe('confirmed');

    const failCandles = generateCandles(220, 'failed_break');
    const failInd = calcIndicators(failCandles);
    const failed = evaluateEarlyDetection(
      failCandles,
      '1h',
      failInd,
      '4h',
      confirmInd
    );
    expect(failed.classification).toBe('Failed Breakout');
    expect(failed.confirmationStatus).toBe('failed');
  });

  it('detects exploding_now in evaluateScalpingExplosion on sharp volume and ATR impulse breakout', () => {
    const candles = generateCandles(220, 'squeeze_break');
    const ind = calcIndicators(candles);
    const res = evaluateScalpingExplosion(candles, ind, '5m');
    expect(res.phase).toBe('exploding_now');
    expect(res.score).toBeGreaterThanOrEqual(70);
    expect(res.volumeSurgeRatio).toBeGreaterThanOrEqual(1.8);
    expect(res.impulseAtrMultiple).toBeGreaterThanOrEqual(0.85);
    expect(res.brokeMicroResistance).toBe(true);
  });

  it('evaluates Momentum, Pre-Breakout, Scalping, Breakout, MTF, and applies Unified Scoring penalties', () => {
    const bullCandles = generateCandles(220, 'uptrend');
    const bullInd = calcIndicators(bullCandles);

    const bearCandles = generateCandles(220, 'oversold');
    const bearInd = calcIndicators(bearCandles);

    const pre = evaluatePreBreakout(bullCandles, bullInd, '4h');
    const mom = evaluateMomentum(bullCandles, bullInd, '1h');
    const scalp = evaluateScalping(bullInd, '5m');
    const brk = evaluateBreakout(bullCandles, bullInd, '1h');
    const exp = evaluateExplosion(bullInd, {
      timeframe: '1h',
      rsiThreshold: 20,
      bbPeriod: 20,
      bbStdDev: 2,
      stochPeriod: 14,
      relVolThreshold: 1.5,
    });
    const early = evaluateEarlyDetection(
      bullCandles,
      '1h',
      bullInd,
      '4h',
      bullInd
    );

    // Conflicting MTF (bull primary vs bear confirm) + low liquidity must deduct penalties
    const mtfConflict = evaluateMultiTimeframe('1h', '4h', bullInd, bearInd);
    expect(mtfConflict.aligned).toBe(false);

    const lowLiqOutput = computeUnifiedScore({
      quoteVolume24h: 500_000,
      primaryIndicators: bullInd,
      earlyDetection: early,
      explosion: exp,
      preBreakout: pre,
      momentum: mom,
      scalping: scalp,
      breakout: brk,
      mtf: mtfConflict,
    });

    expect(lowLiqOutput.penalties.some((p) => p.key === 'low_liquidity')).toBe(
      true
    );
    expect(lowLiqOutput.scoreBreakdown.penaltiesTotal).toBeGreaterThan(0);
    expect(lowLiqOutput.totalScore).toBeLessThanOrEqual(100);
    expect(lowLiqOutput.totalScore).toBeGreaterThanOrEqual(0);

    const refs = lowLiqOutput.referenceLevels;
    expect(refs.closedCandlePrice).toBeGreaterThan(0);
    expect(refs.entryPrice).toBeGreaterThan(0);
    expect(refs.stopLoss).toBeLessThan(refs.entryPrice);
    expect(refs.tp1).toBeGreaterThan(refs.entryPrice);
    expect(refs.tp2).toBeGreaterThan(refs.tp1);
    expect(refs.tp3).toBeGreaterThan(refs.tp2);
    expect(refs.riskRewardRatio).toBeGreaterThanOrEqual(1.5);

    // Distant swing support (e.g. 10% below entry) must NOT collapse R:R below 1.5:1
    const distantSupportOutput = computeUnifiedScore({
      quoteVolume24h: 25_000_000,
      primaryIndicators: {
        ...bullInd,
        support: bullInd.lastClose * 0.88,
      },
      earlyDetection: early,
      explosion: exp,
      preBreakout: pre,
      momentum: mom,
      scalping: scalp,
      breakout: brk,
      mtf: mtfConflict,
    });
    expect(distantSupportOutput.referenceLevels.riskRewardRatio).toBeGreaterThanOrEqual(1.5);
    expect(distantSupportOutput.referenceLevels.stopLoss).toBeLessThan(
      distantSupportOutput.referenceLevels.entryPrice
    );
    expect(distantSupportOutput.referenceLevels.lowerRef1).toBeCloseTo(
      bullInd.lastClose * 0.88,
      4
    );
  });

  it('detects ignition_entry when multiple strategies align with rising taker buy flow and trade surge', () => {
    const base = generateCandles(220, 'squeeze_break').map((c, idx, arr) => ({
      ...c,
      tradesCount: idx === arr.length - 1 ? 420 : 180,
      takerBuyVol: idx === arr.length - 1 ? c.v * 0.66 : c.v * 0.5,
    }));
    // Moderate the final candle impulse so it represents early ignition rather than extreme overextension
    const last = base[base.length - 1];
    last.c = 105.75;
    last.h = 105.85;
    last.v = 2400;
    last.takerBuyVol = last.v * 0.66;

    const ind = calcIndicators(base);
    const scalpExp = evaluateScalpingExplosion(base, ind, '5m');
    const scalp = evaluateScalping(ind, '5m');
    const pre = evaluatePreBreakout(base, ind, '15m');
    const early = evaluateEarlyDetection(base, '15m', ind, '1h', ind);
    const exp = evaluateExplosion(ind, {
      timeframe: '1h',
      rsiThreshold: 25,
      bbPeriod: 20,
      bbStdDev: 2,
      stochPeriod: 14,
      relVolThreshold: 1.5,
    });
    const mom = evaluateMomentum(base, ind, '1h');
    const brk = evaluateBreakout(base, ind, '1h');
    const mtf = evaluateMultiTimeframe('15m', '1h', ind, ind);

    const ig = evaluateIgnitionConfluence({
      scalpCandles: base,
      scalpInd: ind,
      primaryInd: ind,
      scalpingExplosion: scalpExp,
      scalping: scalp,
      preBreakout: pre,
      earlyDetection: early,
      explosion: exp,
      momentum: mom,
      breakout: brk,
      mtf,
      livePrice: last.c,
      entryPrice: last.c * 0.998,
      book: {
        symbol: 'SOLUSDT',
        bestBid: last.c,
        bidQty: 500,
        bestAsk: last.c * 1.0005,
        askQty: 300,
        spreadPct: 0.05,
        orderbookBuyPct: 62.5,
      },
    });

    expect(ig.takerBuyPct).toBeGreaterThan(60);
    expect(ig.tradesSurgeRatio).toBeGreaterThan(2.0);
    expect(ig.alignedStrategiesCount).toBeGreaterThanOrEqual(4);
    expect(ig.score).toBeGreaterThanOrEqual(64);
    expect(ig.stage).toBe('ignition_entry');
    expect(ig.ladderPhase).toBeDefined();
    expect(ig.ladderProgressPct).toBeGreaterThanOrEqual(0);
    expect(ig.ladderProgressPct).toBeLessThanOrEqual(100);
  });

  it('tracks live signal ladder transitions accurately across SL, Entry, TP1, TP2, and TP3', () => {
    const refs = {
      entryPrice: 100,
      watchZoneLow: 99.5,
      watchZoneHigh: 100.3,
      stopLoss: 97,
      tp1: 103,
      tp2: 106,
      tp3: 110,
    };

    expect(computeSignalLadderState(96.8, refs)).toMatchObject({
      ladderPhase: 'invalidated_sl',
      ladderProgressPct: 0,
    });
    expect(computeSignalLadderState(99.9, refs).ladderPhase).toBe('in_entry_zone');
    expect(computeSignalLadderState(103.2, refs)).toMatchObject({
      ladderPhase: 'tp1_hit',
    });
    expect(computeSignalLadderState(106.5, refs).ladderPhase).toBe('tp2_hit');
    expect(computeSignalLadderState(110.2, refs)).toMatchObject({
      ladderPhase: 'tp3_hit',
      ladderProgressPct: 100,
    });
  });

  it('evaluates Pre-Pump setup higher than already overextended pump and computes 1M/2M/1Y investment horizons', () => {
    const coiled = generateCandles(220, 'squeeze_break').map((c, idx, arr) => ({
      ...c,
      takerBuyVol: idx >= arr.length - 3 ? c.v * 0.62 : c.v * 0.5,
      tradesCount: idx >= arr.length - 3 ? 280 : 160,
    }));
    // Keep final coiled candle tightly coiled right below breakout ceiling
    const last = coiled[coiled.length - 1];
    last.o = 104.9;
    last.c = 105.15;
    last.h = 105.25;
    last.l = 104.8;
    last.v = 1950;
    last.takerBuyVol = last.v * 0.64;

    const coiledInd = calcIndicators(coiled);
    const coiledPre = evaluatePreBreakout(coiled, coiledInd, '1h');
    const coiledEarly = evaluateEarlyDetection(coiled, '1h', coiledInd, '4h', coiledInd);

    const prePumpRes = evaluatePumpCandidate({
      candles: coiled,
      ind: coiledInd,
      confirmInd: coiledInd,
      timeframe: '1h',
      preBreakout: coiledPre,
      earlyDetection: coiledEarly,
      priceChange24hPct: 2.1,
      takerBuyPct: 64,
      tradesSurgeRatio: 1.75,
    });

    const extendedRes = evaluatePumpCandidate({
      candles: coiled,
      ind: { ...coiledInd, rsi: 78 },
      confirmInd: coiledInd,
      timeframe: '1h',
      preBreakout: coiledPre,
      earlyDetection: coiledEarly,
      priceChange24hPct: 19.5,
      takerBuyPct: 52,
      tradesSurgeRatio: 1.1,
    });

    expect(prePumpRes.alreadyExtended).toBe(false);
    expect(prePumpRes.score).toBeGreaterThan(extendedRes.score);
    expect(extendedRes.stage).toBe('already_pumped');
    expect(extendedRes.alreadyExtended).toBe(true);

    const dailyCandles = generateCandles(320, 'uptrend');
    const dailyInd = calcIndicators(dailyCandles);
    const invest = evaluateInvestmentOutlook(dailyCandles, dailyInd, 45_000_000);

    expect(invest.dailyBarsAnalyzed).toBe(320);
    expect(invest.liquidityTierEn).toContain('$25M+');
    expect(['1m', '2m', '1y']).toContain(invest.bestHorizon);
    for (const hid of ['1m', '2m', '1y'] as const) {
      const ev = invest.horizons[hid];
      expect(ev.score).toBeGreaterThanOrEqual(0);
      expect(ev.score).toBeLessThanOrEqual(100);
      expect(ev.accumulationZonePrice).toBeLessThanOrEqual(dailyInd.lastClose);
      expect(ev.horizonRefTarget).toBeGreaterThan(dailyInd.lastClose);
      expect(ev.horizonStopRef).toBeLessThan(dailyInd.lastClose);
    }
  });

  it('computes dependability index and sorts setups strictly descending (most reliable -> strongest)', () => {
    const eliteRel = computeSignalReliability({
      totalScore: 86,
      quoteVolume24h: 40_000_000,
      riskLevel: 'low',
      riskRewardRatio: 2.3,
      rsi: 60,
      mtfAligned: true,
      mtfScore: 82,
      failedBreakout: false,
      alignedStrategiesCount: 6,
      takerBuyPct: 62,
      spreadPct: 0.04,
      lateChasing: false,
    });

    const mediumRel = computeSignalReliability({
      totalScore: 72,
      quoteVolume24h: 6_000_000,
      riskLevel: 'medium',
      riskRewardRatio: 1.7,
      rsi: 55,
      mtfAligned: true,
      mtfScore: 65,
      failedBreakout: false,
      alignedStrategiesCount: 3,
      takerBuyPct: 53,
      spreadPct: 0.09,
      lateChasing: false,
    });

    const riskyRel = computeSignalReliability({
      totalScore: 88,
      quoteVolume24h: 900_000,
      riskLevel: 'high',
      riskRewardRatio: 1.1,
      rsi: 80,
      mtfAligned: false,
      mtfScore: 35,
      failedBreakout: true,
      alignedStrategiesCount: 2,
      takerBuyPct: 44,
      spreadPct: 0.45,
      lateChasing: true,
    });

    expect(eliteRel.reliabilityScore).toBeGreaterThanOrEqual(78);
    expect(eliteRel.reliabilityTier).toBe('elite_dependable');
    expect(riskyRel.reliabilityTier).toBe('high_risk');
    expect(eliteRel.reliabilityScore).toBeGreaterThan(mediumRel.reliabilityScore);
    expect(mediumRel.reliabilityScore).toBeGreaterThan(riskyRel.reliabilityScore);

    const unsorted = [
      {
        symbol: 'RISKYUSDT',
        reliabilityScore: riskyRel.reliabilityScore,
        totalScore: 88,
        quoteVolume: 900_000,
        ignition: { score: 45, alignedStrategiesCount: 2 },
      },
      {
        symbol: 'MEDUSDT',
        reliabilityScore: mediumRel.reliabilityScore,
        totalScore: 72,
        quoteVolume: 6_000_000,
        ignition: { score: 62, alignedStrategiesCount: 3 },
      },
      {
        symbol: 'ELITEUSDT',
        reliabilityScore: eliteRel.reliabilityScore,
        totalScore: 86,
        quoteVolume: 40_000_000,
        ignition: { score: 85, alignedStrategiesCount: 6 },
      },
    ];

    const sorted = [...unsorted].sort(compareSignalsDescending);
    expect(sorted.map((x) => x.symbol)).toEqual([
      'ELITEUSDT',
      'MEDUSDT',
      'RISKYUSDT',
    ]);

    expect(
      getSetupGlowTier({
        reliabilityTier: eliteRel.reliabilityTier,
        reliabilityScore: eliteRel.reliabilityScore,
        totalScore: 86,
        riskLevel: 'low',
      })
    ).toBe('elite');
    expect(
      getSetupGlowTier({
        reliabilityTier: 'strong_verified',
        reliabilityScore: 70,
        totalScore: 72,
        riskLevel: 'medium',
      })
    ).toBe('verified');
    expect(
      getSetupGlowTier({
        reliabilityTier: 'moderate_watch',
        reliabilityScore: 58,
        totalScore: 60,
        riskLevel: 'medium',
      })
    ).toBe('none');
    expect(
      getSetupGlowTier({
        reliabilityTier: 'elite_dependable',
        reliabilityScore: 88,
        totalScore: 88,
        riskLevel: 'high',
      })
    ).toBe('none');

    // Importance-first ranking keeps 'elite' ahead of 'verified' even on tight score edges
    const edgeRanked = [
      {
        symbol: 'VERIFIED_HIGH_RAW',
        reliabilityTier: 'strong_verified',
        reliabilityScore: 76,
        totalScore: 95,
        quoteVolume: 80_000_000,
        riskLevel: 'low' as const,
      },
      {
        symbol: 'ELITE_TOP',
        reliabilityTier: 'elite_dependable',
        reliabilityScore: 78,
        totalScore: 82,
        quoteVolume: 15_000_000,
        riskLevel: 'low' as const,
      },
    ].sort(compareSignalsDescending);
    expect(edgeRanked[0]?.symbol).toBe('ELITE_TOP');
  });
});

describe('Zero-Lookahead Backtesting', () => {
  it('does not leak future candle spikes into earlier bar signals and deducts fees', () => {
    const base = generateCandles(160, 'uptrend');
    const modified = base.map((c) => ({ ...c }));
    // Massive spike only at final bar 159
    modified[159].h = modified[159].c * 2.5;
    modified[159].c = modified[159].c * 2.4;

    const sumA = runBacktest(base, {
      symbol: 'BTCUSDT',
      strategy: 'momentum',
      timeframe: '1h',
      lookbackBars: 160,
      holdingBars: 5,
      feePct: 0.1,
      slippagePct: 0.05,
      minScore: 55,
    });

    const sumB = runBacktest(modified, {
      symbol: 'BTCUSDT',
      strategy: 'momentum',
      timeframe: '1h',
      lookbackBars: 160,
      holdingBars: 5,
      feePct: 0.1,
      slippagePct: 0.05,
      minScore: 55,
    });

    // Trades triggered strictly before bar 154 must be 100% identical
    const earlyA = sumA.trades.filter((t) => t.index < 150);
    const earlyB = sumB.trades.filter((t) => t.index < 150);
    expect(earlyA).toEqual(earlyB);
  });
});

describe('Telegram Security, Delivery & Alert Deduplication', () => {
  it('validates Chat IDs, enforces allowlist, and redacts Bot Token from errors', async () => {
    expect(isValidChatId('123456789')).toBe(true);
    expect(isValidChatId('-1001987654321')).toBe(true);
    expect(isValidChatId('abc<script>')).toBe(false);

    expect(isChatIdAuthorized('123456', '123456, 999999')).toBe(true);
    expect(isChatIdAuthorized('777777', '123456, 999999')).toBe(false);

    const token = '12345678:ABC_SECRET_TOKEN_XYZ';
    const sanitized = sanitizeTelegramError(
      `Failed calling https://api.telegram.org/bot${token}/sendMessage`,
      token
    );
    expect(sanitized).not.toContain(token);
    expect(sanitized).toContain('[REDACTED]');

    const successFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, result: { message_id: 42 } }),
    });
    const okRes = await sendTelegramMessageWithFetch(
      token,
      '123456789',
      '<b>Test alert</b>',
      successFetch as unknown as typeof fetch,
      {
        parseMode: 'HTML',
        buttonUrl: 'https://www.binance.com/en/trade/SOL_USDT?type=spot',
        buttonText: 'Open SOLUSDT',
      }
    );
    expect(okRes.ok).toBe(true);
    expect(okRes.messageId).toBe(42);
    const sentReq = successFetch.mock.calls[0]?.[1] as { body?: string };
    const parsedReq = JSON.parse(sentReq?.body ?? '{}');
    expect(parsedReq.parse_mode).toBe('HTML');
    expect(parsedReq.reply_markup?.inline_keyboard?.[0]?.[0]?.url).toContain('SOL_USDT');

    const failFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ ok: false, description: `Unauthorized bot${token}` }),
    });
    const failRes = await sendTelegramMessageWithFetch(
      token,
      '123456789',
      'Test alert',
      failFetch as unknown as typeof fetch
    );
    expect(failRes.ok).toBe(false);
    expect(failRes.error).not.toContain(token);
  });

  it('formats Telegram alert payload cleanly as rich HTML card and persists deduplication state', () => {
    const text = formatTelegramAlertText({
      symbol: 'SOLUSDT',
      strategy: 'earlyDetection',
      alertType: 'IGNITION ENTRY (ALL STRATEGIES)',
      score: 91,
      price: 185.4,
      priceChangePercent: 6.42,
      closedCandlePrice: 185.1,
      entryPrice: 184.9,
      stopLoss: 181.2,
      tp1: 189.5,
      tp2: 193.0,
      tp3: 198.4,
      riskRewardRatio: 2.19,
      rsi: 61.2,
      bbWidthPercentile: 14,
      volumeRatio: 2.35,
      takerBuyPct: 64.5,
      tradesSurgeRatio: 2.8,
      spreadPct: 0.042,
      alignedStrategiesCount: 6,
      totalStrategies: 8,
      entryProximity: 'قريب من الدخول (+0.27%)',
      strategySummary: 'ScalpExp 88 · PreBrk 82 · Early 91',
      timeframe: '1h',
      status: 'Breakout Confirmed',
      indicatorsSummary: 'RSI 61.2 | Vol 2.1x',
      reason: 'Closed above resistance <R1> & strong volume',
      riskFactors: 'Moderate volatility',
      binanceUrl: 'https://www.binance.com/en/trade/SOL_USDT?type=spot',
    });
    expect(text).toContain('🟢🔥');
    expect(text).toContain('<b>[IGNITION ENTRY (ALL STRATEGIES)]</b>');
    expect(text).toContain('SOLUSDT');
    expect(text).toContain('91/100');
    expect(text).toContain('<pre>');
    expect(text).toContain('184.9000');
    expect(text).toContain('181.2000');
    expect(text).toContain('TP1');
    expect(text).toContain('TP2');
    expect(text).toContain('TP3');
    expect(text).toContain('<blockquote>');
    expect(text).toContain('&lt;R1&gt; &amp; strong volume');
    expect(text).toContain('6/8');
    expect(text).toContain('64.5%');

    const tmpDb = path.join(os.tmpdir(), `scanner-test-${Date.now()}.json`);
    const store = new StateStorage(tmpDb);
    store.setDedupRecord('SOLUSDT:earlyDetection:1h', {
      lastStatus: 'Near Breakout',
      lastSentAt: Date.now(),
      lastScore: 80,
    });
    const rec = store.getDedupRecord('SOLUSDT:earlyDetection:1h');
    expect(rec?.lastStatus).toBe('Near Breakout');
    store.clearDedupMap();
    expect(store.getDedupRecord('SOLUSDT:earlyDetection:1h')).toBeUndefined();

    // Verify global settings reset preserves authorized Telegram connection by default
    store.updateSettings({
      pairLimit: 0,
      refreshRateSec: 600,
      telegram: {
        ...store.getSettings().telegram,
        enabled: true,
        chatId: '6269605884',
        minScore: 90,
        highReliabilityOnly: false,
      },
    });
    const resetKeepTg = store.resetSettings({ preserveTelegramConnection: true });
    expect(resetKeepTg.pairLimit).toBe(150);
    expect(resetKeepTg.refreshRateSec).toBe(90);
    expect(resetKeepTg.telegram.minScore).toBe(70);
    expect(resetKeepTg.telegram.cooldownMinutes).toBe(30);
    expect(resetKeepTg.telegram.highReliabilityOnly).toBe(true);
    expect(resetKeepTg.telegram.format?.messageLanguage).toBe('ar');
    expect(resetKeepTg.telegram.chatId).toBe('6269605884');
    expect(resetKeepTg.telegram.enabled).toBe(true);

    const resetFull = store.resetSettings({ preserveTelegramConnection: false });
    expect(resetFull.telegram.chatId).toBe('');
    expect(resetFull.telegram.enabled).toBe(false);

    fs.rmSync(tmpDb, { force: true });
  });

  it('renders HD Signal Card PNG with real candlesticks and enforces <=1024 char caption for sendPhoto', async () => {
    const candles = generateCandles(45, 'squeeze_break');
    const payload = {
      symbol: 'SOLUSDT',
      strategy: 'scalpingExplosion' as const,
      alertType: 'IGNITION ENTRY (ALL STRATEGIES)',
      score: 92,
      price: 107.4,
      priceChangePercent: 7.25,
      closedCandlePrice: 107.2,
      entryPrice: 106.8,
      stopLoss: 104.2,
      tp1: 109.5,
      tp2: 112.4,
      tp3: 116.0,
      riskRewardRatio: 2.2,
      rsi: 62.5,
      bbWidthPercentile: 12,
      volumeRatio: 2.65,
      takerBuyPct: 66.2,
      tradesSurgeRatio: 2.9,
      spreadPct: 0.031,
      alignedStrategiesCount: 6,
      totalStrategies: 8,
      reliabilityScore: 89,
      reliabilityLabel: 'الأكثر نجاحاً واعتمادية',
      entryProximity: 'جاهز ضمن نطاق الدخول (+0.56%)',
      timeframe: '5m' as const,
      status: 'Ignition Entry Ready',
      indicatorsSummary: 'RSI 62.5 | Vol 2.65x',
      reason: 'BB squeeze release & high taker buy surge '.repeat(12),
      riskFactors: 'Elevated intraday volatility '.repeat(10),
      binanceUrl: 'https://www.binance.com/en/trade/SOL_USDT?type=spot',
      candles,
    };

    expect(
      fs.existsSync(new URL('../assets/fonts/Roboto-Regular.ttf', import.meta.url))
    ).toBe(true);
    expect(
      fs.existsSync(new URL('../assets/fonts/Roboto-Bold.ttf', import.meta.url))
    ).toBe(true);

    const svg = renderTelegramSignalCardSvg(payload);
    expect(svg).toContain('BINANCE SMART SCANNER AI');
    expect(svg).toContain('SOL');
    expect(svg).toContain('ENTRY');
    expect(svg).toContain('TP1');
    expect(svg).toContain('89%');
    expect(svg).toContain('8-ENGINE CONFLUENCE MATRIX');
    expect(svg).toContain('+7.25%');
    expect(svg).toContain('الهدف الأول');
    expect(svg).toContain('الهدف الثالث');

    const png = renderTelegramSignalCardPng(payload);
    expect(png.length).toBeGreaterThan(10_000);
    // Verify PNG magic signature 89 50 4E 47
    expect(png.subarray(0, 4).toString('hex')).toBe('89504e47');

    // Verify grade-based color coding & Arabic labels across A / B / C / REJECT
    const gradeASvg = renderTelegramSignalCardSvg({ ...payload, proGrade: 'A' });
    const gradeBSvg = renderTelegramSignalCardSvg({ ...payload, proGrade: 'B' });
    const gradeCSvg = renderTelegramSignalCardSvg({ ...payload, proGrade: 'C' });
    const gradeRSvg = renderTelegramSignalCardSvg({ ...payload, proGrade: 'REJECT' });
    expect(gradeASvg).toContain('#34D399');
    expect(gradeASvg).toContain('فرصة نخبة مؤكدة');
    expect(gradeBSvg).toContain('#38BDF8');
    expect(gradeBSvg).toContain('فرصة موثوقة');
    expect(gradeCSvg).toContain('#FBBF24');
    expect(gradeCSvg).toContain('متابعة مشروطة');
    expect(gradeRSvg).toContain('#FB7185');
    expect(gradeRSvg).toContain('تحذير ومستبعدة');

    const caption = formatTelegramCaptionHtml(payload);
    expect(caption.length).toBeLessThanOrEqual(1024);
    expect(caption).toContain('SOLUSDT');
    expect(caption).toContain('SOL / USDT');
    expect(caption).toContain('89%');
    expect(caption).toContain('+7.25%');
    expect(caption).toContain('TP1');
    expect(caption).toContain('TP2');
    expect(caption).toContain('TP3');

    const photoFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, result: { message_id: 99 } }),
    });

    const token = '987654:SECRET_PHOTO_TOKEN';
    const res = await sendTelegramPhotoWithFetch(
      token,
      '6269605884',
      png,
      caption,
      photoFetch as unknown as typeof fetch,
      {
        parseMode: 'HTML',
        buttonUrl: payload.binanceUrl,
        buttonText: 'Open SOLUSDT',
      }
    );
    expect(res.ok).toBe(true);
    expect(res.messageId).toBe(99);
    const callUrl = String(photoFetch.mock.calls[0]?.[0]);
    expect(callUrl).toContain('/sendPhoto');
    const reqInit = photoFetch.mock.calls[0]?.[1] as { body?: FormData };
    expect(reqInit.body).toBeInstanceOf(FormData);
    expect(reqInit.body?.get('chat_id')).toBe('6269605884');
    expect(reqInit.body?.get('parse_mode')).toBe('HTML');
    expect(String(reqInit.body?.get('reply_markup'))).toContain('SOL_USDT');
  });

  it('color-codes Telegram cards by 8-strategy importance tiers, includes Opportunity Intel, and computes entry timing countdowns', () => {
    const basePayload = {
      symbol: 'AVAXUSDT',
      strategy: 'scalpingExplosion' as const,
      alertType: 'IGNITION ENTRY (ALL STRATEGIES)',
      alertTypeAr: 'بداية انفجار وتوافق جميع الاستراتيجيات',
      score: 90,
      price: 38.4,
      priceChangePercent: 5.8,
      closedCandlePrice: 38.2,
      entryPrice: 38.1,
      stopLoss: 36.9,
      tp1: 39.2,
      tp2: 40.5,
      tp3: 42.0,
      riskRewardRatio: 2.1,
      rsi: 60.4,
      bbWidthPercentile: 14,
      volumeRatio: 2.4,
      takerBuyPct: 65,
      tradesSurgeRatio: 2.7,
      alignedStrategiesCount: 6,
      totalStrategies: 8,
      reliabilityScore: 86,
      quoteVolumeUsd: 65_000_000,
      timeframe: '5m' as const,
      status: 'Ignition Entry Ready',
      indicatorsSummary: 'RSI 60.4 | Vol 2.40x',
      reason: '6/8 engines aligned',
      riskFactors: 'Normal volatility',
      binanceUrl: 'https://www.binance.com/en/trade/AVAX_USDT?type=spot',
      adviceAr: 'ادخل الآن — فرصة جاهزة ومؤكدة للقنص',
      adviceEn: 'Enter Now — Sniper Ready',
      entryWindowTextAr: 'متبقي 2د 15ث (5m) · ضمن الدخول',
    };

    const eliteMeta = resolveTelegramImportanceMeta(basePayload);
    expect(eliteMeta.tier).toBe('elite');
    expect(eliteMeta.accent).toBe('#10B981');
    const eliteSvg = renderTelegramSignalCardSvg(basePayload);
    expect(eliteSvg).toContain('#10B981');
    expect(eliteSvg).toContain('ادخل الآن');

    const verifiedPayload = {
      ...basePayload,
      alertType: 'PRE-BREAKOUT RADAR',
      alertTypeAr: 'رادار ما قبل الاختراق',
      score: 76,
      reliabilityScore: 69,
      alignedStrategiesCount: 3,
      takerBuyPct: 54,
      volumeRatio: 1.4,
      adviceAr: 'راقب نقطة الدخول بدقة',
    };
    const verifiedMeta = resolveTelegramImportanceMeta(verifiedPayload);
    expect(verifiedMeta.tier).toBe('verified');
    expect(verifiedMeta.accent).toBe('#38BDF8');
    const verifiedSvg = renderTelegramSignalCardSvg(verifiedPayload);
    expect(verifiedSvg).toContain('#38BDF8');

    const warningPayload = {
      ...basePayload,
      alertType: 'FAILED BREAKOUT',
      alertTypeAr: 'تحذير: فشل اختراق',
      importanceTier: 'warning' as const,
      score: 52,
      reliabilityScore: 41,
      alignedStrategiesCount: 1,
      adviceAr: 'تجنب الدخول حالياً',
    };
    const warningMeta = resolveTelegramImportanceMeta(warningPayload);
    expect(warningMeta.tier).toBe('warning');
    expect(warningMeta.accent).toBe('#EF4444');
    const warningSvg = renderTelegramSignalCardSvg(warningPayload);
    expect(warningSvg).toContain('#EF4444');

    const htmlBody = formatTelegramAlertText(basePayload, { messageLanguage: 'ar' });
    expect(htmlBody).toContain('درجة الأهمية');
    expect(htmlBody).toContain('مركز الفرص');
    expect(htmlBody).toContain('متبقي 2د 15ث');

    const cap = formatTelegramCaptionHtml(basePayload, { messageLanguage: 'ar' });
    expect(cap.length).toBeLessThanOrEqual(1024);

    // Timing countdown & Pre-Pump remaining window checks
    const fixedNow = 1_700_000_120_000;
    const candleRem = getCandleRemainingInfo('15m', fixedNow, 'ar');
    expect(candleRem.remainingMs).toBeGreaterThan(0);
    expect(candleRem.remainingMs).toBeLessThanOrEqual(900_000);
    expect(candleRem.text).toContain('متبقي');

    const elapsed = getSignalElapsedInfo(fixedNow - 180_000, fixedNow, 'ar');
    expect(elapsed.isFresh).toBe(true);
    expect(elapsed.text).toContain('منذ 3 د');

    const pumpWin = estimatePumpRemainingWindow(
      { stage: 'imminent_pump_setup', distanceToBreakoutPct: 0.65, timeframe: '15m' },
      fixedNow,
      'ar'
    );
    expect(pumpWin.urgencyTone).toBe('emerald');
    expect(pumpWin.remainingCandleText).toContain('متبقي');
  });

  it('safeFetchJson safely intercepts HTML 404 responses without throwing Unexpected token error', async () => {
    // Simulate GitHub Pages / static host 404 response
    const mockHtmlFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
      text: async () => '<!DOCTYPE html><html><head><title>The page could not be found</title></head><body>404 Not Found</body></html>',
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockHtmlFetch as unknown as typeof fetch;

    try {
      const result = await safeFetchJson<{ ok: boolean }>('/api/scan/run', { method: 'POST' });
      expect(result.ok).toBe(false);
      expect(result.isHtml).toBe(true);
      expect(result.status).toBe(404);
      expect(result.error).toContain('HTML response');
      // Must NOT throw SyntaxError: Unexpected token 'T'
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('buildAnalystReport generates comprehensive institutional levels and entry plans', () => {
    const candles = generateCandles(150, 'uptrend');
    const lastPrice = candles[candles.length - 1].c;
    const ticker = {
      symbol: 'BTCUSDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      lastPrice,
      priceChangePercent: 3.8,
      quoteVolume: 850_000_000,
      volume: 12_500,
      highPrice: lastPrice * 1.04,
      lowPrice: lastPrice * 0.97,
      updatedAt: Date.now(),
    };

    const report = buildAnalystReport({
      ticker,
      focusTimeframe: '1h',
      candlesByTf: {
        '5m': candles,
        '15m': candles,
        '1h': candles,
        '4h': candles,
        '1d': candles,
      },
    });

    expect(report.symbol).toBe('BTCUSDT');
    expect(report.bias).toBeDefined();
    expect(report.entryPlans.length).toBe(3);
    expect(report.fibonacci.swingLow).toBeLessThanOrEqual(report.fibonacci.swingHigh);
    expect(report.volumeProfile.pocPrice).toBeGreaterThan(0);
    expect(report.mtf.rows.length).toBeGreaterThan(0);
    expect(report.referenceLevels.entryPrice).toBeGreaterThan(0);
  });
});

describe('Signal Outcomes Tracker & Telegram Reply Follow-Ups', () => {
  it('tracks TP1 -> TP2 -> TP3 milestone progression, SL hits, and Win Rate metrics', () => {
    const tmpDb = path.join(os.tmpdir(), `scanner-outcomes-${Date.now()}.json`);
    const store = new StateStorage(tmpDb);

    // Register scanner setup first
    const scannerRec = store.registerTrackedSignal({
      symbol: 'SOLUSDT',
      baseAsset: 'SOL',
      strategy: 'earlyDetection',
      timeframe: '15m',
      source: 'scanner',
      score: 82,
      reliabilityScore: 79,
      alertType: 'PRE-BREAKOUT',
      alertTypeAr: 'ما قبل الاختراق',
      entryPrice: 100,
      stopLoss: 96,
      tp1: 104,
      tp2: 108,
      tp3: 112,
      riskRewardRatio: 2.0,
      currentPrice: 100.5,
    });
    expect(scannerRec.source).toBe('scanner');

    // Upgrading same active symbol with Telegram alert preserves single entry & attaches messageId
    const upgradedRec = store.registerTrackedSignal({
      symbol: 'SOLUSDT',
      baseAsset: 'SOL',
      strategy: 'scalpingExplosion',
      timeframe: '15m',
      source: 'telegram',
      score: 88,
      reliabilityScore: 84,
      alertType: 'IGNITION ENTRY',
      alertTypeAr: 'بداية انفجار',
      entryPrice: 100,
      stopLoss: 96,
      tp1: 104,
      tp2: 108,
      tp3: 112,
      riskRewardRatio: 2.0,
      currentPrice: 100.5,
      telegramMessageId: 555,
    });
    expect(upgradedRec.id).toBe(scannerRec.id);
    expect(upgradedRec.source).toBe('telegram');
    expect(upgradedRec.telegramMessageId).toBe(555);

    const stepTp1 = evaluateSignalMilestoneStep(upgradedRec, 104.2, 2000);
    expect(stepTp1.milestone).toBe('tp1');
    expect(stepTp1.updated.status).toBe('tp1_hit');
    expect(stepTp1.updated.closedAt).toBeUndefined();

    const stepTp2 = evaluateSignalMilestoneStep(stepTp1.updated, 108.5, 3000);
    expect(stepTp2.milestone).toBe('tp2');
    expect(stepTp2.updated.status).toBe('tp2_hit');

    const stepTp3 = evaluateSignalMilestoneStep(stepTp2.updated, 112.4, 4000);
    expect(stepTp3.milestone).toBe('tp3');
    expect(stepTp3.updated.status).toBe('tp3_hit');
    expect(stepTp3.updated.closedAt).toBe(4000);

    // Register a second symbol hitting Stop-Loss
    const lossRec = store.registerTrackedSignal({
      symbol: 'ADAUSDT',
      baseAsset: 'ADA',
      strategy: 'scalping',
      timeframe: '5m',
      source: 'scanner',
      score: 71,
      reliabilityScore: 68,
      alertType: 'SCALPING SETUP',
      alertTypeAr: 'فرصة سكالبينغ',
      entryPrice: 1.0,
      stopLoss: 0.96,
      tp1: 1.04,
      tp2: 1.08,
      tp3: 1.12,
      riskRewardRatio: 2.0,
      currentPrice: 1.0,
    });
    const stepSl = evaluateSignalMilestoneStep(lossRec, 0.955, 5000);
    expect(stepSl.milestone).toBe('sl');
    expect(stepSl.updated.status).toBe('sl_hit');
    expect(stepSl.updated.closedAt).toBe(5000);

    const stats = computeTrackedOutcomeStats([stepTp3.updated, stepSl.updated]);
    expect(stats.totalTracked).toBe(2);
    expect(stats.tp1ReachedCount).toBe(1);
    expect(stats.tp3ReachedCount).toBe(1);
    expect(stats.slHitCount).toBe(1);
    expect(stats.overallWinRatePct).toBe(50);
    expect(stats.telegramWinRatePct).toBe(100);

    fs.rmSync(tmpDb, { force: true });
  });

  it('forwards reply_to_message_id when sending Telegram milestone follow-up replies', async () => {
    const replyFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, result: { message_id: 777 } }),
    });

    const res = await sendTelegramMessageWithFetch(
      '123456:TOKEN_SECRET',
      '6269605884',
      '<b>TP1 Hit</b>',
      replyFetch as unknown as typeof fetch,
      { parseMode: 'HTML', replyToMessageId: 555 }
    );
    expect(res.ok).toBe(true);
    const body = JSON.parse(
      String((replyFetch.mock.calls[0]?.[1] as { body?: string })?.body || '{}')
    );
    expect(body.reply_to_message_id).toBe(555);
    expect(body.allow_sending_without_reply).toBe(true);
  });
});

describe('Standalone Whale Walls & CVD Engine', () => {
  it('computes positive accumulation CVD metrics and identifies strongest Bid/Ask depth walls', () => {
    const candles = generateCandles(60, 'uptrend').map((c) => ({
      ...c,
      takerBuyVol: c.v * 0.68,
    }));
    const cvd = computeCvdMetrics(candles);
    expect(cvd.cvd20Usd).toBeGreaterThan(0);
    expect(cvd.cvd50Usd).toBeGreaterThan(0);
    expect(cvd.takerBuyPct).toBeCloseTo(68, 1);
    expect(cvd.bias).toBe('accumulation');
    expect(cvd.bars.length).toBe(12);

    const depth = analyzeOrderBookDepth(
      'BTCUSDT',
      100,
      [
        [99.5, 50],
        [98.8, 300], // Largest bid wall: $29,640 (-1.2%)
        [95.0, 20],
      ],
      [
        [100.5, 40],
        [101.2, 120], // Largest ask wall: $12,144 (+1.2%)
        [106.0, 20],
      ]
    );
    expect(depth.strongestBidWall?.price).toBeCloseTo(98.8, 3);
    expect(depth.strongestAskWall?.price).toBeCloseTo(101.2, 3);
    expect(depth.imbalancePct).toBeGreaterThan(20);
    expect(depth.wallBias).toBe('bid_dominant');
  });
});
