import {
  calcIndicators,
  calculateAtrPctPercentile,
  calculateKeltnerSeries,
  calculateMomentumDivergences,
  calculateVolumeRatios,
  filterClosedCandles,
  sma,
} from './indicators.ts';
import { evaluateBreakoutLifecycle, isPreBreakoutStage } from './lifecycle.ts';
import { computeOrderFlowIntelligence } from './whales.ts';
import { DEFAULT_PRE_EXPLOSION_WEIGHTS } from './defaultSettings.ts';
import type {
  AccumulationAnalysis,
  BookTickerSnapshot,
  Candle,
  IndicatorSnapshot,
  LiquiditySweepAnalysis,
  MtfRoleMatrix,
  OpportunityCategory,
  OrderBookWallsAnalysis,
  PreExplosionEngineResult,
  PreExplosionWeights,
  RiskLevel,
  ScalpingExplosionResult,
  ScorePenalty,
  Timeframe,
  VolatilitySqueezeAnalysis,
} from './types.ts';

const TF_LADDER: Timeframe[] = ['1m', '3m', '5m', '15m', '30m', '1h', '4h', '1d'];

function resolveMtfTfs(primaryTf: Timeframe): {
  timingTf: Timeframe;
  momentumTf: Timeframe;
  macroTf: Timeframe;
} {
  const idx = TF_LADDER.indexOf(primaryTf);
  if (idx === -1) {
    return { timingTf: '15m', momentumTf: '1h', macroTf: '4h' };
  }
  const timingTf = TF_LADDER[Math.max(0, idx - 1)];
  const momentumTf = TF_LADDER[idx];
  const macroTf = TF_LADDER[Math.min(TF_LADDER.length - 1, idx + 1)];
  return { timingTf, momentumTf, macroTf };
}

function getTfBias(ind: IndicatorSnapshot | undefined): 'bullish' | 'bearish' | 'neutral' {
  if (!ind) return 'neutral';
  let pts = 0;
  if (ind.lastClose > ind.ema21) pts += 1;
  else pts -= 1;
  if (ind.ema9 > ind.ema21) pts += 1;
  else pts -= 1;
  if (ind.rsi >= 52 && ind.rsi <= 74) pts += 1;
  else if (ind.rsi < 44) pts -= 1;
  if (ind.macd.histogram > 0 || ind.macd.improving) pts += 1;
  else pts -= 1;

  if (pts >= 2) return 'bullish';
  if (pts <= -2) return 'bearish';
  return 'neutral';
}

export function evaluateMtfRoleMatrix(
  primaryTf: Timeframe,
  candlesByTf: Partial<Record<Timeframe, Candle[]>>,
  indByTf: Partial<Record<Timeframe, IndicatorSnapshot>>,
  fallbackInd: IndicatorSnapshot
): MtfRoleMatrix {
  const { timingTf, momentumTf, macroTf } = resolveMtfTfs(primaryTf);

  const ensureInd = (tf: Timeframe): IndicatorSnapshot => {
    if (indByTf[tf]) return indByTf[tf] as IndicatorSnapshot;
    const raw = candlesByTf[tf];
    if (raw && raw.length >= 30) {
      return calcIndicators(raw);
    }
    return fallbackInd;
  };

  const timingInd = ensureInd(timingTf);
  const momentumInd = ensureInd(momentumTf);
  const macroInd = ensureInd(macroTf);

  const timingBias = getTfBias(timingInd);
  const momentumBias = getTfBias(momentumInd);
  const macroBias = getTfBias(macroInd);

  const hasConflict =
    (momentumBias === 'bullish' && macroBias === 'bearish') ||
    (timingBias === 'bullish' && macroBias === 'bearish' && macroInd.rsi < 43);

  let alignmentScore = 50;
  if (macroBias === 'bullish') alignmentScore += 22;
  else if (macroBias === 'bearish') alignmentScore -= 24;

  if (momentumBias === 'bullish') alignmentScore += 18;
  else if (momentumBias === 'bearish') alignmentScore -= 16;

  if (timingBias === 'bullish') alignmentScore += 10;
  else if (timingBias === 'bearish') alignmentScore -= 8;

  if (hasConflict) alignmentScore -= 14;

  alignmentScore = Math.max(0, Math.min(100, Math.round(alignmentScore)));

  let conflictDetailAr = 'الأطر الزمنية متناغمة في أدوار التوقيت والزخم والاتجاه العام';
  let conflictDetailEn = 'Timing, Momentum, and Macro timeframes are constructively aligned';

  if (hasConflict) {
    conflictDetailAr = `تعارض إطار أعلى: ${momentumTf} صاعد بينما الإطار الأعلى ${macroTf} هابط`;
    conflictDetailEn = `MTF Conflict: ${momentumTf} turning bullish while higher ${macroTf} remains bearish`;
  } else if (macroBias === 'neutral' && momentumBias === 'bullish') {
    conflictDetailAr = `بداية تحوّل على ${momentumTf} مع حياد نسبي على الإطار الأعلى ${macroTf}`;
    conflictDetailEn = `Early turn on ${momentumTf} against neutral macro ${macroTf}`;
  }

  return {
    primaryTf,
    timingTf,
    momentumTf,
    macroTf,
    timingBias,
    momentumBias,
    macroBias,
    alignmentScore,
    hasConflict,
    conflictDetailAr,
    conflictDetailEn,
  };
}

/**
 * A. Accumulation vs Distribution Detection Engine
 * - Measures volume vs 20, 50, and 100 bar averages
 * - Evaluates Taker Buy Volume delta (rejects assuming high volume == buying)
 * - Detects demand absorption into price stability + higher lows + contracting range
 * - Separates institutional accumulation from high-volume distribution / dumping
 */
export function analyzeAccumulation(
  candles: Candle[],
  ind: IndicatorSnapshot
): AccumulationAnalysis {
  const { volumeRatio20, volumeRatio50, volumeRatio100 } =
    calculateVolumeRatios(candles);

  const recent8 = candles.slice(-8);
  const prev16 = candles.slice(-24, -8);

  const sumVol8 = recent8.reduce((s, c) => s + Math.max(0, c.v), 0);
  const sumBuy8 = recent8.reduce((s, c) => {
    if (c.takerBuyVol !== undefined && Number.isFinite(c.takerBuyVol)) {
      return s + Math.min(c.v, Math.max(0, c.takerBuyVol));
    }
    const range = Math.max(1e-12, c.h - c.l);
    const share = Math.min(0.82, Math.max(0.18, 0.5 + 0.32 * ((c.c - c.o) / range)));
    return s + c.v * share;
  }, 0);
  const takerBuyPct = sumVol8 > 0 ? Number(((sumBuy8 / sumVol8) * 100).toFixed(1)) : 50;

  const sumVolPrev16 = prev16.reduce((s, c) => s + Math.max(0, c.v), 0);
  const sumBuyPrev16 = prev16.reduce((s, c) => {
    if (c.takerBuyVol !== undefined && Number.isFinite(c.takerBuyVol)) {
      return s + Math.min(c.v, Math.max(0, c.takerBuyVol));
    }
    const range = Math.max(1e-12, c.h - c.l);
    const share = Math.min(0.82, Math.max(0.18, 0.5 + 0.32 * ((c.c - c.o) / range)));
    return s + c.v * share;
  }, 0);
  const prevTakerBuyPct = sumVolPrev16 > 0 ? (sumBuyPrev16 / sumVolPrev16) * 100 : 50;
  const takerBuyTrendDelta = Number((takerBuyPct - prevTakerBuyPct).toFixed(1));

  // Price stability: contained net net move over 8 bars despite elevated turnover
  const firstClose8 = recent8[0]?.o ?? ind.lastClose;
  const netMove8Pct =
    firstClose8 > 0 ? ((ind.lastClose - firstClose8) / firstClose8) * 100 : 0;
  const avgBarRange8Pct = recent8.length
    ? (recent8.reduce((s, c) => s + (c.c > 0 ? (c.h - c.l) / c.c : 0), 0) /
        recent8.length) *
      100
    : 1;
  const priceStabilityScore = Math.max(
    0,
    Math.min(100, Math.round(100 - Math.abs(netMove8Pct) * 8 - avgBarRange8Pct * 10))
  );

  // Count Higher Lows & Lower Highs across 4-bar swing blocks inside last 20 closed candles
  const window20 = candles.slice(-20);
  let higherLowsCount = 0;
  let lowerHighsCount = 0;
  if (window20.length >= 16) {
    const segLows: number[] = [];
    const segHighs: number[] = [];
    for (let s = 0; s < 4; s++) {
      const seg = window20.slice(s * 5, (s + 1) * 5);
      if (seg.length) {
        segLows.push(Math.min(...seg.map((c) => c.l)));
        segHighs.push(Math.max(...seg.map((c) => c.h)));
      }
    }
    for (let k = 1; k < segLows.length; k++) {
      if (segLows[k] > segLows[k - 1] * 1.0005) higherLowsCount++;
      if (segHighs[k] < segHighs[k - 1] * 0.9995) lowerHighsCount++;
    }
  }

  // Range contraction % comparing last 10 bars vs preceding 15 bars
  const r10 = candles.slice(-10);
  const p15 = candles.slice(-25, -10);
  let rangeContractionPct = 0;
  if (r10.length >= 6 && p15.length >= 8) {
    const rRange =
      Math.max(...r10.map((c) => c.h)) - Math.min(...r10.map((c) => c.l));
    const pRange =
      Math.max(...p15.map((c) => c.h)) - Math.min(...p15.map((c) => c.l));
    if (pRange > 0) {
      rangeContractionPct = Number(
        Math.max(-100, Math.min(95, (1 - rRange / pRange) * 100)).toFixed(1)
      );
    }
  }

  // Average recent 5-bar volume vs 20/50/100 baseline
  const recent4Vol = sma(candles.slice(-4).map((c) => c.v), Math.min(4, candles.length));
  const prior40Vol = sma(
    candles.slice(-45, -4).map((c) => c.v),
    Math.max(1, Math.min(41, candles.length - 4))
  );
  const risingBaseTurnover = prior40Vol > 0 ? recent4Vol / prior40Vol : 1;

  // Compute explicit Accumulation Score vs Distribution Score (never equate raw volume alone with buying!)
  let acc = 20;
  let dist = 10;

  // Volume elevation only counts toward accumulation if Taker Buy dominates & price isn't dumping
  const volLift = Math.max(volumeRatio20, volumeRatio50, volumeRatio100, risingBaseTurnover);
  if (volLift >= 1.25 && takerBuyPct >= 53.5 && netMove8Pct >= -2.5) {
    acc += Math.min(26, Math.round((volLift - 1) * 20));
  } else if (volLift >= 1.25 && (takerBuyPct <= 47.5 || netMove8Pct <= -3.5)) {
    // High volume with selling flow = distribution / dumping!
    dist += Math.min(42, Math.round((volLift - 1) * 28));
    acc -= 12;
  }

  if (takerBuyPct >= 58) acc += 22;
  else if (takerBuyPct >= 53) acc += 14;
  else if (takerBuyPct <= 45) dist += 24;
  else if (takerBuyPct <= 48.5) dist += 10;

  if (takerBuyTrendDelta >= 2.5) acc += 10;
  else if (takerBuyTrendDelta <= -3.0) dist += 12;

  if (higherLowsCount >= 2) acc += 16;
  else if (higherLowsCount === 1) acc += 8;

  if (rangeContractionPct >= 20 && higherLowsCount >= 1) acc += 10;
  if (priceStabilityScore >= 62 && takerBuyPct >= 52.5) acc += 10;

  const recent3 = candles.slice(-3);
  const sumVol3 = recent3.reduce((s, c) => s + Math.max(0, c.v), 0);
  const sumBuy3 = recent3.reduce((s, c) => {
    if (c.takerBuyVol !== undefined && Number.isFinite(c.takerBuyVol)) {
      return s + Math.min(c.v, Math.max(0, c.takerBuyVol));
    }
    const range = Math.max(1e-12, c.h - c.l);
    const share = Math.min(0.82, Math.max(0.18, 0.5 + 0.32 * ((c.c - c.o) / range)));
    return s + c.v * share;
  }, 0);
  const recent3TakerBuyPct = sumVol3 > 0 ? (sumBuy3 / sumVol3) * 100 : takerBuyPct;

  // Upper wick selling rejection on elevated volume is a classic distribution signature
  if (ind.upperWickRatio >= 0.45 && volumeRatio20 >= 1.3 && ind.lastClose <= ind.lastOpen) {
    dist += 22;
  }
  if (ind.lastClose < ind.ema21 && takerBuyPct < 48) {
    dist += 12;
  }
  if (recent3TakerBuyPct <= 46 && takerBuyPct - recent3TakerBuyPct >= 6) {
    dist += 14;
    acc -= 10;
  }

  const accumulationScore = Math.max(0, Math.min(100, Math.round(acc)));
  const distributionScore = Math.max(0, Math.min(100, Math.round(dist)));

  let regime: AccumulationAnalysis['regime'] = 'neutral';
  if (accumulationScore >= 56 && accumulationScore > distributionScore + 12) {
    regime = 'accumulation';
  } else if (distributionScore >= 52 && distributionScore >= accumulationScore) {
    regime = 'distribution';
  }

  const reasonsAr: string[] = [];
  const reasonsEn: string[] = [];

  if (regime === 'accumulation') {
    reasonsAr.push(
      `تجميع واضح (${accumulationScore}/100): Taker Buy ${takerBuyPct}% مع ${higherLowsCount} قيعان صاعدة`
    );
    reasonsEn.push(
      `Accumulation active (${accumulationScore}/100): Taker Buy ${takerBuyPct}%, ${higherLowsCount} higher lows`
    );
  } else if (regime === 'distribution') {
    reasonsAr.push(
      `رصد تصريف/توزيع (${distributionScore}/100): حجم مرتفع بضغط بيعي (Taker Buy ${takerBuyPct}%)`
    );
    reasonsEn.push(
      `Distribution risk (${distributionScore}/100): elevated volume with sell-side flow (${takerBuyPct}% buy)`
    );
  }
  if (rangeContractionPct >= 20) {
    reasonsAr.push(`تضييق النطاق السعري بنسبة ${rangeContractionPct}%`);
    reasonsEn.push(`Price range contracted by ${rangeContractionPct}%`);
  }

  return {
    volumeRatio20: Number(volumeRatio20.toFixed(2)),
    volumeRatio50: Number(volumeRatio50.toFixed(2)),
    volumeRatio100: Number(volumeRatio100.toFixed(2)),
    takerBuyPct,
    takerBuyTrendDelta,
    priceStabilityScore,
    higherLowsCount,
    lowerHighsCount,
    rangeContractionPct,
    accumulationScore,
    distributionScore,
    regime,
    reasonsAr,
    reasonsEn,
  };
}

/**
 * B. Volatility Squeeze Engine
 * - Bollinger Band Width Percentile
 * - Keltner Channels (EMA20 ± 1.5*ATR14)
 * - ATR % Percentile
 * - Squeeze onset vs expansion onset
 * - Separates genuine institutional squeeze from illiquid/dead market noise
 */
export function analyzeVolatilitySqueeze(
  candles: Candle[],
  ind: IndicatorSnapshot,
  quoteVolume24h: number
): VolatilitySqueezeAnalysis {
  const kcSeries = calculateKeltnerSeries(candles, 20, 14, 1.5);
  const lastKc = kcSeries[kcSeries.length - 1] ?? {
    mid: ind.lastClose,
    upper: ind.lastClose * 1.02,
    lower: ind.lastClose * 0.98,
    widthPct: 4,
  };
  const atrStats = calculateAtrPctPercentile(candles, 14, 100);
  const bbWidthPercentile = Number(
    (ind.bollinger.widthPercentile ?? 50).toFixed(1)
  );

  // Genuine BB inside Keltner squeeze check
  const bbInsideKc =
    Number.isFinite(ind.bollinger.upper) &&
    Number.isFinite(ind.bollinger.lower) &&
    ind.bollinger.upper <= lastKc.upper * 1.002 &&
    ind.bollinger.lower >= lastKc.lower * 0.998;

  // Count how many consecutive recent closed bars stayed compressed inside KC or tight BB
  let squeezeBarsCount = 0;
  const closes = candles.map((c) => c.c);
  if (closes.length >= 25 && kcSeries.length === candles.length) {
    // Check last 12 bars tight range condition vs ATR
    for (let i = candles.length - 1; i >= Math.max(20, candles.length - 16); i--) {
      const kc = kcSeries[i];
      const bar = candles[i];
      const inside = bar.h <= kc.upper * 1.005 && bar.l >= kc.lower * 0.995;
      if (inside) squeezeBarsCount++;
      else break;
    }
  }
  if (bbInsideKc && squeezeBarsCount === 0) squeezeBarsCount = 1;

  // Guard against dead / illiquid market masquerading as a "squeeze"
  const last10Vol = sma(candles.slice(-10).map((c) => c.v), Math.min(10, candles.length));
  const zeroBarCount = candles.slice(-12).filter((c) => c.v <= 0 || c.h === c.l).length;
  const illiquidDeadMarket =
    quoteVolume24h < 350_000 ||
    atrStats.currentAtrPct < 0.14 ||
    last10Vol <= 0 ||
    zeroBarCount >= 3;

  const isSqueezeOn =
    !illiquidDeadMarket &&
    (bbInsideKc || (bbWidthPercentile <= 28 && atrStats.atrPercentile <= 40));

  const expansionStarting =
    !illiquidDeadMarket &&
    (atrStats.expandingFromLow ||
      (bbWidthPercentile <= 35 &&
        ind.volumeRatio20 >= 1.25 &&
        ind.lastClose > ind.bollinger.mid));

  let score = 0;
  if (illiquidDeadMarket) {
    score = 8; // Explicitly reject dead low-liquidity compression
  } else {
    if (bbInsideKc) score += 36;
    if (bbWidthPercentile <= 15) score += 30;
    else if (bbWidthPercentile <= 28) score += 22;
    else if (bbWidthPercentile <= 42) score += 12;

    if (atrStats.atrPercentile <= 25) score += 18;
    else if (atrStats.atrPercentile <= 45) score += 10;

    if (squeezeBarsCount >= 5) score += 10;
    if (expansionStarting) score += 14;
  }

  const squeezeScore = Math.max(0, Math.min(100, Math.round(score)));
  const reasonsAr: string[] = [];
  const reasonsEn: string[] = [];

  if (illiquidDeadMarket) {
    reasonsAr.push('ضغط وهمي ناتج عن ضعف السيولة أو ركود التداول — غير صالح للاختراق');
    reasonsEn.push('Low-liquidity flat market — false compression ignored');
  } else {
    if (bbInsideKc) {
      reasonsAr.push(`انضغاط Bollinger داخل Keltner (${squeezeBarsCount} شمعة)`);
      reasonsEn.push(`Bollinger inside Keltner squeeze (${squeezeBarsCount} bars)`);
    }
    if (bbWidthPercentile <= 30) {
      reasonsAr.push(`عرض البولنجر في المئوية ${bbWidthPercentile}% (تاريخي منخفض)`);
      reasonsEn.push(`BB Width at ${bbWidthPercentile}th percentile`);
    }
    if (expansionStarting) {
      reasonsAr.push('بداية توسّع التذبذب بعد الانضغاط');
      reasonsEn.push('Early volatility expansion emerging from compression');
    }
  }

  return {
    bbWidthPercentile,
    kcUpper: Number(lastKc.upper.toFixed(8)),
    kcMid: Number(lastKc.mid.toFixed(8)),
    kcLower: Number(lastKc.lower.toFixed(8)),
    kcWidthPct: Number(lastKc.widthPct.toFixed(2)),
    atrPercentile: atrStats.atrPercentile,
    isSqueezeOn,
    squeezeBarsCount,
    expansionStarting,
    illiquidDeadMarket,
    squeezeScore,
    reasonsAr,
    reasonsEn,
  };
}

/**
 * D. Liquidity Sweep & Stop-Hunt Detection Engine
 * - Detects sweep below prior 20-bar lows followed by swift close back inside range (bullish reclaim)
 * - Detects sweep above prior 20-bar highs followed by rejection close back below resistance (false breakout trap)
 * - Measures post-sweep bounce strength %
 */
export function detectLiquiditySweep(
  candles: Candle[],
  ind: IndicatorSnapshot
): LiquiditySweepAnalysis {
  if (candles.length < 25) {
    return {
      sweptPriorLow: false,
      sweptPriorHigh: false,
      reclaimedInsideRange: false,
      falseBreakoutTrap: false,
      liquidityPoolSupport: null,
      liquidityPoolResistance: null,
      bounceStrengthPct: 0,
      sweepType: 'none',
      sweepScore: 40,
      reasonsAr: [],
      reasonsEn: [],
    };
  }

  const recentWindow = candles.slice(-3);
  const referenceRange = candles.slice(-26, -3);
  const poolSupport = Math.min(...referenceRange.map((c) => c.l));
  const poolResistance = Math.max(...referenceRange.map((c) => c.h));
  const last = candles[candles.length - 1];

  // Low sweep & reclaim
  const lowSweepBar = recentWindow.find((c) => c.l < poolSupport * 0.9985);
  const sweptPriorLow = Boolean(lowSweepBar);
  const reclaimedInsideRange =
    sweptPriorLow &&
    last.c > poolSupport * 1.001 &&
    last.c >= last.o * 0.998;

  const lowestSweptLow = lowSweepBar
    ? Math.min(...recentWindow.map((c) => c.l))
    : last.l;
  const bounceStrengthPct =
    lowestSweptLow > 0
      ? Number((((last.c - lowestSweptLow) / lowestSweptLow) * 100).toFixed(2))
      : 0;

  // High sweep / false breakout trap
  const sweptPriorHigh = recentWindow.some((c) => c.h > poolResistance * 1.0015);
  const falseBreakoutTrap =
    sweptPriorHigh &&
    last.c < poolResistance * 0.996 &&
    (ind.upperWickRatio >= 0.35 || last.c < last.o || last.c < candles[candles.length - 2].c);

  let sweepType: LiquiditySweepAnalysis['sweepType'] = 'none';
  let sweepScore = 45;
  const reasonsAr: string[] = [];
  const reasonsEn: string[] = [];

  if (reclaimedInsideRange && !falseBreakoutTrap) {
    sweepType = 'bullish_low_sweep_reclaim';
    sweepScore = bounceStrengthPct >= 1.2 ? 90 : 78;
    reasonsAr.push(
      `سحب سيولة أسفل القاع ${poolSupport.toPrecision(5)} ثم استرداد إيجابي وارتداد +${bounceStrengthPct}%`
    );
    reasonsEn.push(
      `Bullish liquidity sweep below ${poolSupport.toPrecision(5)} with +${bounceStrengthPct}% reclaim bounce`
    );
  } else if (falseBreakoutTrap) {
    sweepType = 'bearish_high_sweep_trap';
    sweepScore = 15;
    reasonsAr.push(
      `تحذير كسر كاذب أعلى المقاومة ${poolResistance.toPrecision(5)} وعودة السعر داخل النطاق`
    );
    reasonsEn.push(
      `False breakout trap above ${poolResistance.toPrecision(5)} closing back inside range`
    );
  }

  return {
    sweptPriorLow,
    sweptPriorHigh,
    reclaimedInsideRange,
    falseBreakoutTrap,
    liquidityPoolSupport: Number(poolSupport.toFixed(8)),
    liquidityPoolResistance: Number(poolResistance.toFixed(8)),
    bounceStrengthPct,
    sweepType,
    sweepScore,
    reasonsAr,
    reasonsEn,
  };
}

function normalizeWeights(weights?: PreExplosionWeights): PreExplosionWeights {
  const base = { ...DEFAULT_PRE_EXPLOSION_WEIGHTS, ...weights };
  const sum =
    base.accumulation +
    base.squeeze +
    base.orderFlow +
    base.structure +
    base.momentum +
    base.mtf +
    base.liquidity;

  if (sum <= 0) return { ...DEFAULT_PRE_EXPLOSION_WEIGHTS };
  if (Math.abs(sum - 100) < 0.01) return base;

  const scale = 100 / sum;
  return {
    accumulation: Number((base.accumulation * scale).toFixed(2)),
    squeeze: Number((base.squeeze * scale).toFixed(2)),
    orderFlow: Number((base.orderFlow * scale).toFixed(2)),
    structure: Number((base.structure * scale).toFixed(2)),
    momentum: Number((base.momentum * scale).toFixed(2)),
    mtf: Number((base.mtf * scale).toFixed(2)),
    liquidity: Number((base.liquidity * scale).toFixed(2)),
  };
}

export interface PreExplosionEvalInput {
  candles: Candle[];
  primaryTf: Timeframe;
  quoteVolume24h: number;
  candlesByTf?: Partial<Record<Timeframe, Candle[]>>;
  indByTf?: Partial<Record<Timeframe, IndicatorSnapshot>>;
  primaryInd?: IndicatorSnapshot;
  orderBook?: OrderBookWallsAnalysis | null;
  bookTicker?: BookTickerSnapshot | null;
  scalpingExplosion?: ScalpingExplosionResult | null;
  weights?: PreExplosionWeights;
  nowMs?: number;
}

/**
 * Unified Institutional Pre-Explosion Engine
 * - Uses strictly closed candles
 * - Computes 7 orthogonal component scores (0..100 raw each)
 * - Applies configurable weights normalized to 100 points + explicit penalties
 * - Classifies 9-Stage Breakout Lifecycle + 3 Opportunity Categories without forcing inflation
 */
export function evaluatePreExplosionEngine(
  input: PreExplosionEvalInput
): PreExplosionEngineResult {
  const nowMs = input.nowMs ?? Date.now();
  const closedCandles = filterClosedCandles(input.candles, nowMs);
  const weights = normalizeWeights(input.weights);

  if (closedCandles.length < 30) {
    const emptyInd = calcIndicators(
      input.candles.length >= 2
        ? input.candles
        : [
            {
              openTime: nowMs - 120_000,
              closeTime: nowMs - 60_000,
              o: 1,
              h: 1,
              l: 1,
              c: 1,
              v: 0,
            },
            {
              openTime: nowMs - 60_000,
              closeTime: nowMs,
              o: 1,
              h: 1,
              l: 1,
              c: 1,
              v: 0,
            },
          ]
    );
    return {
      preExplosionScore: 0,
      rawComponentScores: {
        accumulation: 0,
        squeeze: 0,
        orderFlow: 0,
        structure: 0,
        momentum: 0,
        mtf: 0,
        liquidity: 0,
      },
      weightedContributions: {
        accumulation: 0,
        squeeze: 0,
        orderFlow: 0,
        structure: 0,
        momentum: 0,
        mtf: 0,
        liquidity: 0,
      },
      penalties: [
        {
          key: 'insufficient_data',
          deduction: 30,
          reasonAr: 'بيانات الشموع المغلقة غير كافية للتحليل (< 30 شمعة)',
          reasonEn: 'Insufficient closed candle history (< 30 bars)',
        },
      ],
      penaltiesTotal: 30,
      accumulation: {
        volumeRatio20: 1,
        volumeRatio50: 1,
        volumeRatio100: 1,
        takerBuyPct: 50,
        takerBuyTrendDelta: 0,
        priceStabilityScore: 0,
        higherLowsCount: 0,
        lowerHighsCount: 0,
        rangeContractionPct: 0,
        accumulationScore: 0,
        distributionScore: 0,
        regime: 'neutral',
        reasonsAr: [],
        reasonsEn: [],
      },
      squeeze: {
        bbWidthPercentile: 50,
        kcUpper: emptyInd.lastClose,
        kcMid: emptyInd.lastClose,
        kcLower: emptyInd.lastClose,
        kcWidthPct: 0,
        atrPercentile: 50,
        isSqueezeOn: false,
        squeezeBarsCount: 0,
        expansionStarting: false,
        illiquidDeadMarket: true,
        squeezeScore: 0,
        reasonsAr: ['بيانات غير كافية'],
        reasonsEn: ['Insufficient data'],
      },
      orderFlow: computeOrderFlowIntelligence([], input.orderBook, input.bookTicker),
      liquiditySweep: {
        sweptPriorLow: false,
        sweptPriorHigh: false,
        reclaimedInsideRange: false,
        falseBreakoutTrap: false,
        liquidityPoolSupport: null,
        liquidityPoolResistance: null,
        bounceStrengthPct: 0,
        sweepType: 'none',
        sweepScore: 0,
        reasonsAr: [],
        reasonsEn: [],
      },
      divergence: {
        rsiDivergence: 'none',
        macdDivergence: 'none',
        volumeDivergence: 'none',
        confirmedOnClosedCandle: false,
        bullishCount: 0,
        bearishCount: 0,
        labelsAr: [],
        labelsEn: [],
      },
      lifecycle: {
        stage: 'Accumulation',
        stageAr: 'مرحلة التجميع',
        stageEn: 'Accumulation',
        stageOrder: 1,
        confidence: 10,
        nearestResistance: emptyInd.lastClose,
        distanceToBreakoutPct: 0,
        invalidationLevel: emptyInd.lastClose,
        transitionReasonAr: 'بيانات تاريخية غير كافية',
        transitionReasonEn: 'Insufficient historical bars',
      },
      categories: ['NONE'],
      primaryCategory: 'NONE',
      earlyOpportunityPriorityScore: 0,
      mtfMatrix: {
        primaryTf: input.primaryTf,
        timingTf: input.primaryTf,
        momentumTf: input.primaryTf,
        macroTf: input.primaryTf,
        timingBias: 'neutral',
        momentumBias: 'neutral',
        macroBias: 'neutral',
        alignmentScore: 0,
        hasConflict: false,
        conflictDetailAr: 'بيانات غير كافية',
        conflictDetailEn: 'Insufficient data',
      },
      closedCandlesOnly: true,
      dataQuality: 'insufficient',
    };
  }

  // Ensure closed-candle indicators (recompute if passed candles included an open bar)
  const ind =
    input.primaryInd && closedCandles.length === input.candles.length
      ? input.primaryInd
      : calcIndicators(closedCandles);

  const accumulation = analyzeAccumulation(closedCandles, ind);
  const squeeze = analyzeVolatilitySqueeze(
    closedCandles,
    ind,
    input.quoteVolume24h
  );
  const orderFlow = computeOrderFlowIntelligence(
    closedCandles,
    input.orderBook,
    input.bookTicker
  );
  const liquiditySweep = detectLiquiditySweep(closedCandles, ind);
  const divergence = calculateMomentumDivergences(closedCandles);

  // Clean closed candles per TF for MTF Role Matrix
  const closedByTf: Partial<Record<Timeframe, Candle[]>> = {};
  if (input.candlesByTf) {
    for (const [tf, list] of Object.entries(input.candlesByTf) as Array<
      [Timeframe, Candle[] | undefined]
    >) {
      if (list) closedByTf[tf] = filterClosedCandles(list, nowMs);
    }
  }
  const mtfMatrix = evaluateMtfRoleMatrix(
    input.primaryTf,
    closedByTf,
    input.indByTf ?? {},
    ind
  );

  const lifecycle = evaluateBreakoutLifecycle({
    candles: closedCandles,
    ind,
    accumulation,
    squeeze,
    orderFlow,
    liquiditySweep,
    divergence,
  });

  // 7 orthogonal component scores (0..100 each)
  // Pillar 1: Accumulation
  const rawAccumulation = accumulation.accumulationScore;

  // Pillar 2: Squeeze
  const rawSqueeze = squeeze.squeezeScore;

  // Pillar 3: Order Flow
  const rawOrderFlow = orderFlow.orderFlowScore;

  // Pillar 4: Market Structure (proximity under resistance, higher lows, sweep reclaim, clean R:R)
  let structScore = 30;
  if (
    lifecycle.distanceToBreakoutPct >= -0.2 &&
    lifecycle.distanceToBreakoutPct <= 3.0
  ) {
    structScore += 24;
  } else if (
    lifecycle.distanceToBreakoutPct > 3.0 &&
    lifecycle.distanceToBreakoutPct <= 5.5
  ) {
    structScore += 12;
  } else if (lifecycle.distanceToBreakoutPct < -2.5) {
    structScore += 6; // already extended past resistance
  }
  if (ind.lastClose >= ind.vwap) structScore += 10;
  if (ind.lastClose >= ind.ema21) structScore += 8;
  if (ind.convergingStructure) structScore += 10;
  if (liquiditySweep.reclaimedInsideRange) structScore += 18;
  else if (liquiditySweep.falseBreakoutTrap) structScore -= 25;
  const rawStructure = Math.max(0, Math.min(100, Math.round(structScore)));

  // Pillar 5: Momentum & Confirmed Closed-Candle Divergences
  let momScore = 25;
  if (ind.rsi >= 48 && ind.rsi <= 67) momScore += 24;
  else if (ind.rsi >= 40 && ind.rsi < 48 && ind.rsi > ind.prevRsi) momScore += 18;
  else if (ind.rsi > 74) momScore -= 10;

  if (ind.macd.improving) momScore += 18;
  if (ind.macd.line > ind.macd.signal) momScore += 10;
  if (divergence.confirmedOnClosedCandle) {
    momScore += Math.min(25, divergence.bullishCount * 14);
    momScore -= Math.min(28, divergence.bearishCount * 16);
  }
  const rawMomentum = Math.max(0, Math.min(100, Math.round(momScore)));

  // Pillar 6: MTF Alignment Matrix
  const rawMtf = mtfMatrix.alignmentScore;

  // Pillar 7: Liquidity & Execution Quality
  let liqScore = 25;
  if (input.quoteVolume24h >= 25_000_000) liqScore += 35;
  else if (input.quoteVolume24h >= 5_000_000) liqScore += 27;
  else if (input.quoteVolume24h >= 1_500_000) liqScore += 18;
  else if (input.quoteVolume24h >= 600_000) liqScore += 10;
  else liqScore -= 15;

  const spreadPct = input.bookTicker?.spreadPct ?? null;
  if (spreadPct !== null) {
    if (spreadPct <= 0.08) liqScore += 22;
    else if (spreadPct <= 0.2) liqScore += 14;
    else if (spreadPct > 0.45) liqScore -= 18;
  } else {
    liqScore += 10;
  }

  const depth2Pct = input.orderBook?.totalBidDepth2PctUsd ?? null;
  if (depth2Pct !== null) {
    if (depth2Pct >= 40_000) liqScore += 18;
    else if (depth2Pct >= 12_000) liqScore += 10;
    else if (depth2Pct < 2_500) liqScore -= 12;
  } else if (input.quoteVolume24h >= 3_000_000) {
    liqScore += 10;
  }
  const rawLiquidity = Math.max(0, Math.min(100, Math.round(liqScore)));

  const rawComponentScores: PreExplosionWeights = {
    accumulation: rawAccumulation,
    squeeze: rawSqueeze,
    orderFlow: rawOrderFlow,
    structure: rawStructure,
    momentum: rawMomentum,
    mtf: rawMtf,
    liquidity: rawLiquidity,
  };

  const weightedContributions: PreExplosionWeights = {
    accumulation: Number(((rawAccumulation / 100) * weights.accumulation).toFixed(1)),
    squeeze: Number(((rawSqueeze / 100) * weights.squeeze).toFixed(1)),
    orderFlow: Number(((rawOrderFlow / 100) * weights.orderFlow).toFixed(1)),
    structure: Number(((rawStructure / 100) * weights.structure).toFixed(1)),
    momentum: Number(((rawMomentum / 100) * weights.momentum).toFixed(1)),
    mtf: Number(((rawMtf / 100) * weights.mtf).toFixed(1)),
    liquidity: Number(((rawLiquidity / 100) * weights.liquidity).toFixed(1)),
  };

  const grossScore =
    weightedContributions.accumulation +
    weightedContributions.squeeze +
    weightedContributions.orderFlow +
    weightedContributions.structure +
    weightedContributions.momentum +
    weightedContributions.mtf +
    weightedContributions.liquidity;

  // Independent explicit penalties
  const penalties: ScorePenalty[] = [];
  if (input.quoteVolume24h < 500_000 || squeeze.illiquidDeadMarket) {
    penalties.push({
      key: 'low_liquidity',
      deduction: 14,
      reasonAr: 'سيولة ضعيفة أو سوق راكد (< 500K USDT أو تذبذب ميت)',
      reasonEn: 'Low liquidity or dead range (< $500K 24h or flat ATR)',
    });
  }
  if (spreadPct !== null && spreadPct > 0.35) {
    penalties.push({
      key: 'high_spread',
      deduction: 10,
      reasonAr: `فارق سعري واسع Spread ${spreadPct.toFixed(2)}% يرفع الانزلاق`,
      reasonEn: `Wide bid-ask spread (${spreadPct.toFixed(2)}%) raises execution slippage`,
    });
  }
  if (lifecycle.stage === 'Failed Breakout' || liquiditySweep.falseBreakoutTrap) {
    penalties.push({
      key: 'fake_breakout',
      deduction: 22,
      reasonAr: 'رصد كسر كاذب / مصيدة صعود فوق المقاومة',
      reasonEn: 'False upside breakout / bull trap detected',
    });
  }
  const ema21DistPct =
    ind.ema21 > 0 ? ((ind.lastClose - ind.ema21) / ind.ema21) * 100 : 0;
  if (lifecycle.stage === 'Exhaustion' || ind.rsi >= 75 || ema21DistPct >= 7.0) {
    penalties.push({
      key: 'overextension',
      deduction: 14,
      reasonAr: 'تمدد سعري مرتفع بعيداً عن المتوسط (تجنّب مطاردة القمة)',
      reasonEn: 'Overextended move far above EMA21 / overbought RSI',
    });
  }
  if (mtfMatrix.hasConflict) {
    penalties.push({
      key: 'mtf_conflict',
      deduction: 9,
      reasonAr: mtfMatrix.conflictDetailAr,
      reasonEn: mtfMatrix.conflictDetailEn,
    });
  }
  if (accumulation.regime === 'distribution') {
    penalties.push({
      key: 'distribution_flow',
      deduction: 18,
      reasonAr: 'ضغط بيعي / تصريف على حجم مرتفع',
      reasonEn: 'High-volume distribution / sell-side pressure detected',
    });
  }

  const penaltiesTotal = penalties.reduce((s, p) => s + p.deduction, 0);
  const preExplosionScore = Math.max(
    0,
    Math.min(100, Math.round(grossScore - penaltiesTotal))
  );

  // Independent 3-category classification (no duplicate bloat)
  const categories: OpportunityCategory[] = [];
  const isPreStage = isPreBreakoutStage(lifecycle.stage);

  if (
    isPreStage &&
    preExplosionScore >= 58 &&
    !squeeze.illiquidDeadMarket &&
    ema21DistPct <= 4.5 &&
    ind.rsi <= 70
  ) {
    categories.push('BEST_PRE_EXPLOSION');
  }

  if (
    (lifecycle.stage === 'Breakout Confirmation' ||
      lifecycle.stage === 'Retest' ||
      (lifecycle.stage === 'Expansion' && ema21DistPct <= 5.5)) &&
    preExplosionScore >= 54 &&
    orderFlow.takerBuyPct >= 52
  ) {
    categories.push('BREAKOUT_NOW');
  }

  const scalpExpScore = input.scalpingExplosion?.score ?? 0;
  if (
    (scalpExpScore >= 60 ||
      (ind.atrPct >= 0.4 &&
        ind.atrPct <= 3.5 &&
        orderFlow.takerBuyPct >= 54 &&
        (spreadPct === null || spreadPct <= 0.16))) &&
    input.quoteVolume24h >= 1_000_000 &&
    lifecycle.stage !== 'Failed Breakout' &&
    lifecycle.stage !== 'Exhaustion'
  ) {
    categories.push('BEST_SCALPING');
  }

  if (!categories.length) categories.push('NONE');
  const primaryCategory: OpportunityCategory = categories[0];

  // Early Opportunity Priority Score boosts clean pre-breakout setups BEFORE explosion over already-pumped extensions
  let priorityBonus = 0;
  if (lifecycle.stage === 'Pre-Breakout') priorityBonus = 14;
  else if (lifecycle.stage === 'Building Momentum') priorityBonus = 11;
  else if (lifecycle.stage === 'Compression') priorityBonus = 9;
  else if (lifecycle.stage === 'Accumulation') priorityBonus = 6;
  else if (lifecycle.stage === 'Retest') priorityBonus = 8;
  else if (lifecycle.stage === 'Breakout Confirmation') priorityBonus = 4;
  else if (lifecycle.stage === 'Expansion') priorityBonus = -6;
  else if (lifecycle.stage === 'Exhaustion') priorityBonus = -18;
  else if (lifecycle.stage === 'Failed Breakout') priorityBonus = -24;

  const earlyOpportunityPriorityScore = Math.max(
    0,
    Math.min(100, Math.round(preExplosionScore + priorityBonus))
  );

  const dataQuality: PreExplosionEngineResult['dataQuality'] =
    closedCandles.length >= 100 && Boolean(input.candlesByTf && Object.keys(input.candlesByTf).length >= 2)
      ? 'complete'
      : 'partial';

  return {
    preExplosionScore,
    rawComponentScores,
    weightedContributions,
    penalties,
    penaltiesTotal,
    accumulation,
    squeeze,
    orderFlow,
    liquiditySweep,
    divergence,
    lifecycle,
    categories,
    primaryCategory,
    earlyOpportunityPriorityScore,
    mtfMatrix,
    closedCandlesOnly: true,
    dataQuality,
  };
}
